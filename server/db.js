
export function adaptSql(statement) {
  let sql = statement;

  if (sql.startsWith('INSERT OR IGNORE INTO accounts ')) {
    sql = sql.replace('INSERT OR IGNORE', 'INSERT')
      + ' ON CONFLICT (username) DO NOTHING';
  }

  sql = sql.replace(
    /\b(accounts|sessions|login_limits)\b/g,
    'qv_private.$1'
  );

  let n = 0;
  return sql.replace(/\?/g, () => '$' + (++n));
}

export function databaseAdapter(pool) {
  return {
    prepare(statement) {
      const text = adaptSql(statement);

      return {
        bind(...params) {
          return {
            text,
            params,
            run: () => pool.query(text, params),
            first: async () =>
              (await pool.query(text, params)).rows[0] ?? null
          };
        }
      };
    },

    // Transaction-scoped lock works with transaction poolers; no connection-state lock.
    // Serialize the mirror snapshot across serverless instances without locking account writes.
    async withCustomerSyncLock(task, lockKey=815202604) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const lock = await client.query(
          'SELECT pg_try_advisory_xact_lock($1) AS acquired',
          [lockKey]
        );
        if (!lock.rows[0]?.acquired) {
          await client.query('ROLLBACK');
          return { status: 'pending', reason: 'busy' };
        }
        const result = await task(databaseAdapter(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch {}
        throw error;
      } finally {
        client.release();
      }
    },

    async withMonthlyExportLock(task) {
      return this.withCustomerSyncLock(task,815202606);
    },

    async batch(statements) {
      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        const results = [];

        for (const s of statements) {
          results.push(
            await client.query(s.text, s.params)
          );
        }

        await client.query('COMMIT');
        return results;

      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {}

        throw error;

      } finally {
        client.release();
      }
    }
  };
}

let pooled;

export async function getEnvironment(env = process.env) {
  if (
    !env.POSTGRES_URL ||
    !env.QV_SEED_SALT ||
    !env.QV_SEED_HASH ||
    !env.QV_PASSWORD_PEPPER
  ) {
    return null;
  }

  const { Pool } = await import('pg');

  if (!pooled) {
    const url = new URL(env.POSTGRES_URL);

    url.searchParams.delete('sslmode');
    url.searchParams.delete('sslrootcert');
    url.searchParams.delete('sslcert');
    url.searchParams.delete('sslkey');

    pooled = new Pool({
      connectionString: url.toString(),

      ssl: {
        rejectUnauthorized: true,
        ca: env.SUPABASE_CA_CERT?.replace(/\\n/g, '\n')
      },

      max: 2,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 8000,
      allowExitOnIdle: true
    });
  }

  return {
    DB: databaseAdapter(pooled),
    HNT_SEED_SALT: env.QV_SEED_SALT,
    HNT_SEED_HASH: env.QV_SEED_HASH,
    HNT_PEPPER: env.QV_PASSWORD_PEPPER
  };
}
