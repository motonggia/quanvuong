// Adapter for the existing parameterized SQLite-style account queries,
// using a persistent Neon PostgreSQL database and atomic transactions.
export function adaptSql(statement) {
  let sql=statement;
  if(sql.startsWith('INSERT OR IGNORE INTO accounts ')) {
    sql=sql.replace('INSERT OR IGNORE','INSERT')+' ON CONFLICT (username) DO NOTHING';
  }
  // All query strings originate from the server, not request input.
  let n=0;
  return sql.replace(/\?/g,()=>'$'+(++n));
}
export function databaseAdapter(sql) {
  return {
    prepare(statement){
      const text=adaptSql(statement);
      return {bind(...params){
        return {text,params,
          run:()=>sql.query(text,params),
          first:async()=>(await sql.query(text,params))[0]??null
        };
      }};
    },
    batch(statements){return sql.transaction(tx=>statements.map(s=>tx.query(s.text,s.params)));}
  };
}
export async function getEnvironment(env=process.env) {
  if(!env.DATABASE_URL||!env.QV_SEED_SALT||!env.QV_SEED_HASH||!env.QV_PASSWORD_PEPPER) return null;
  const {neon}=await import('@neondatabase/serverless');
  return {DB:databaseAdapter(neon(env.DATABASE_URL)),HNT_SEED_SALT:env.QV_SEED_SALT,HNT_SEED_HASH:env.QV_SEED_HASH,HNT_PEPPER:env.QV_PASSWORD_PEPPER};
}
