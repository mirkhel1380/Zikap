import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';
import admin from '../admin-worker.mjs';
import {setupAccounts} from './accounts.test.mjs';
function check(r){assert.equal(r.headers.get('Strict-Transport-Security'),'max-age=31536000');assert.match(r.headers.get('Permissions-Policy'),/camera=\(\)/);assert.equal(r.headers.get('Cross-Origin-Resource-Policy'),'same-origin');}
test('security headers cover API errors, preflight and private assets',async()=>{
 for(const method of ['GET','OPTIONS'])check(await worker.fetch(new Request('https://api.example/health',{method}),{}));
 check(await worker.fetch(new Request('https://api.example/health',{headers:{Origin:'https://evil.example'}}),{}));
 const assets={fetch:async()=>new Response('<!doctype html>')};
 const customer=await worker.fetch(new Request('https://api.example/account/'),{ACCOUNT_ASSETS:assets});check(customer);assert.match(customer.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
 check(await admin.fetch(new Request('https://admin.example/'),{ADMIN_ASSETS:assets}));
 check(await admin.fetch(new Request('https://admin.example/admin-api/login',{method:'POST',headers:{Origin:'https://evil.example'}}),{}));
});
test('changing IP cannot bypass the customer identity login limit',async()=>{
 const {env,db}=setupAccounts();
 const login=(email,i)=>worker.fetch(new Request('https://api.example/account-api/login',{method:'POST',headers:{Origin:'https://api.example','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.'+i},body:JSON.stringify({email,password:'wrong-password-long-enough'})}),env);
 try{for(let i=1;i<=11;i++)assert.equal((await login('distributed@example.com',i)).status,i<=10?401:429);assert.equal((await login('other@example.com',12)).status,401);}finally{db.close();}
});
