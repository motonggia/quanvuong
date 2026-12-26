// Supabase Postgres through Vercel's server-only pooled POSTGRES_URL.
export function adaptSql(statement) {
  let sql=statement;
  if(sql.startsWith('INSERT OR IGNORE INTO accounts ')) {
    sql=sql.replace('INSERT OR IGNORE','INSERT')+' ON CONFLICT (username) DO NOTHING';
  }
  sql=sql.replace(/\b(accounts|sessions|login_limits)\b/g,'qv_private.$1');
  let n=0;
  return sql.replace(/\?/g,()=>'$'+(++n));
}
export function databaseAdapter(pool) {
  return {
    prepare(statement){
      const text=adaptSql(statement);
      return {bind(...params){
        return {text,params,
          run:()=>pool.query(text,params),
          first:async()=>(await pool.query(text,params)).rows[0]??null
        };
      }};
    },
    async batch(statements){
      const client=await pool.connect();
      try{
        await client.query('BEGIN');
        const results=[];
        for(const s of statements) results.push(await client.query(s.text,s.params));
        await client.query('COMMIT');
        return results;
      }catch(error){
        try{await client.query('ROLLBACK')}catch{}
        throw error;
      }finally{client.release()}
    }
  };
}
let pooled;
export async function getEnvironment(env=process.env) {
  if(!env.POSTGRES_URL||!env.QV_SEED_SALT||!env.QV_SEED_HASH||!env.QV_PASSWORD_PEPPER) return null;
  const {Pool}=await import('pg');
  if(!pooled) pooled=new Pool({connectionString:env.POSTGRES_URL,max:2,idleTimeoutMillis:10000,connectionTimeoutMillis:8000,allowExitOnIdle:true});
  return {DB:databaseAdapter(pooled),HNT_SEED_SALT:env.QV_SEED_SALT,HNT_SEED_HASH:env.QV_SEED_HASH,HNT_PEPPER:env.QV_PASSWORD_PEPPER};
}
