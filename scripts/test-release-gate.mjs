import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const json=file=>JSON.parse(readFileSync(file,'utf8'));
assert.equal(json('vercel.json').buildCommand,'npm test');
assert.equal(json('package.json').scripts.test,'node scripts/run-tests.mjs');
// Exercise the actual runner in a temporary project with no credentials or network calls.
const cwd=mkdtempSync(join(tmpdir(),'qv-gate-'));
try{
 const scripts=join(cwd,'scripts');
 mkdirSync(scripts);
 copyFileSync('scripts/run-tests.mjs',join(scripts,'run-tests.mjs'));
 copyFileSync('scripts/isolated-tests.mjs',join(scripts,'isolated-tests.mjs'));
 const run=env=>spawnSync(process.execPath,['scripts/run-tests.mjs'],{cwd,env,encoding:'utf8',timeout:15000});
 const production={VERCEL_ENV:'production'};
 const missing=run(production);
 assert.equal(missing.status,1);
 assert.match(missing.stderr,/QV_REQUIRED_CONFIG/);
 for(const k of ['QV_BRIDGE_URL','QV_BRIDGE_SECRET','TELEGRAM_BOT_TOKEN','TELEGRAM_MANAGER_CHAT_ID','TELEGRAM_GROUP_CHAT_ID','TELEGRAM_WEBHOOK_SECRET'])production[k]='fixture';
 production.QV_INVOICE_ENABLED='true';
 production.QV_ZALO_ENABLED='true';
 for(const key of Object.keys(production).filter(k=>k!=='VERCEL_ENV')){
  const invalid=run({...production,[key]:''});
  assert.equal(invalid.status,1);
  assert.match(invalid.stderr,/QV_REQUIRED_CONFIG/);
 }
 writeFileSync(join(scripts,'test-pos-live.mjs'),'process.exit(38)');
 assert.equal(run(production).status,38);
 writeFileSync(join(scripts,'test-pos-live.mjs'),'process.exit(0)');
 writeFileSync(join(scripts,'test-mona.mjs'),'process.exit(37)');
 writeFileSync(join(scripts,'test-mona-income.mjs'),'console.log("SHOULD_NOT_RUN")');
 const failed=run(production);
 assert.equal(failed.status,37);
 assert.doesNotMatch(failed.stdout,/SHOULD_NOT_RUN/);
 console.log('PASS production gate rejects missing configuration and stops on failed test');
}finally{rmSync(cwd,{recursive:true,force:true})}
