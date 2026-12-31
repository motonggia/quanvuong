import {Client} from 'pg';
import {handleSandbox} from '../server/mona-sandbox.js';

export async function record(client,p,match){
 await client.query('BEGIN');
 try{
  const {rows}=await client.query('SELECT code, amount, pending FROM qv_mona_sbx.documents WHERE pending ORDER BY code FOR UPDATE');
  const r=match(p,rows);
  const insert=async(status,preview)=>client.query(
   'INSERT INTO qv_mona_sbx.receipts(transaction_code,amount,code,status,preview) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING status',
   [p.transaction_code,p.amount,r.code??null,status,preview??null]);
  const first=await insert(r.status,r.text);
  const status=first.rows[0]?.status??(await insert('check_duplicate_payment')).rows[0]?.status??'duplicate';
  await client.query('COMMIT');
  return status;
 }catch(e){await client.query('ROLLBACK');throw e}
}
export async function POST(req){
 return handleSandbox(req,process.env,async(p,match)=>{
  const connectionString=process.env.MONA_SBX_DATABASE_URL;
  if(!connectionString)throw Error('NO_SANDBOX_DB');
  const client=new Client({connectionString,connectionTimeoutMillis:2500,statement_timeout:3500});
  try{await client.connect();return await record(client,p,match)}finally{await client.end()}
 });
}
