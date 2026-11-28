import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from '../worker.mjs';
import {setupAccounts} from './accounts.test.mjs';
test('customer catalog stays under the account route on the branded domain',async()=>{
 const{env,db}=setupAccounts();env.CUSTOM_SITE_ORIGIN='https://zikap.site';
 try{
  const response=await worker.fetch(new Request('https://zikap.site/account-api/catalog',{headers:{Origin:'https://zikap.site'}}),env);assert.equal(response.status,200);const catalog=await response.json();assert.equal(catalog.services.length,4);assert.equal(response.headers.get('Cache-Control'),'no-store');
  const old=await worker.fetch(new Request('https://api.example/catalog'),env);assert.deepEqual(await old.json(),catalog);
  const denied=await worker.fetch(new Request('https://zikap.site/account-api/catalog',{headers:{Origin:'https://evil.example'}}),env);assert.equal(denied.status,403);
 }finally{db.close();}
});
test('branded-domain Google sign-in keeps state and callback on the same origin',async()=>{
 const{env,db}=setupAccounts();env.CUSTOM_SITE_ORIGIN='https://zikap.site';env.GOOGLE_CLIENT_ID='fixture-client';env.GOOGLE_CLIENT_SECRET='fixture-secret';db.exec(readFileSync(new URL('../migrations/0016_social_login.sql',import.meta.url),'utf8'));
 try{
  const response=await worker.fetch(new Request('https://zikap.site/account-api/oauth/google/start',{method:'POST',headers:{Origin:'https://zikap.site','Content-Type':'application/json'},body:JSON.stringify({consent:true})}),env);assert.equal(response.status,200);const body=await response.json(),target=new URL(body.url);assert.equal(target.searchParams.get('redirect_uri'),'https://zikap.site/account-api/oauth/google/callback');assert.match(response.headers.get('set-cookie'),/^__Host-zikap_oauth_google=/);assert.equal(response.headers.get('set-cookie').includes('Domain='),false);assert.equal(target.origin,'https://accounts.google.com');
 }finally{db.close();}
});
