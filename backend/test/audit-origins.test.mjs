import test from 'node:test';
import assert from 'node:assert/strict';
import {auditRoute} from '../website-audit.mjs';
class ApiError extends Error{constructor(message,status=400){super(message);this.status=status;}}
const env={ALLOWED_ORIGIN:'https://mirkhel1380.github.io',CUSTOM_SITE_ORIGIN:'https://zikap.site'};
const make=origin=>new Request('https://zikap.example/website-audit',{method:'POST',headers:origin?{origin}:{},body:'{}'});
test('custom Zikap domain, configured legacy domain and same-origin reach consent validation',async()=>{
 for(const origin of ['https://zikap.site','https://mirkhel1380.github.io','https://zikap.example']){
  let rates=0;
  await assert.rejects(auditRoute(make(origin),env,{ApiError,rate:async()=>{rates++},jsonBody:async()=>({consent:false})}),e=>e.status===400&&/Confirm/.test(e.message));
  assert.equal(rates,1);
 }
});
test('unconfigured origins, prefix tricks and missing Origin cannot invoke a public audit',async()=>{
 for(const origin of ['https://zikap.site.attacker.example','https://other.example','null',null]){
  await assert.rejects(auditRoute(make(origin),env,{ApiError,rate:async()=>{throw Error('must not reach rate or network')}}),e=>e.status===403);
 }
 await assert.rejects(auditRoute(make('https://zikap.site'),{ALLOWED_ORIGIN:'https://other.example'},{ApiError}),e=>e.status===403);
});
