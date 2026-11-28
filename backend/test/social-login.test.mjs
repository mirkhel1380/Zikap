import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateKeyPair,exportJWK,SignJWT,createLocalJWKSet} from 'jose';
import {setupAccounts,call} from './accounts.test.mjs';
import worker from '../worker.mjs';
import {verifyIdentity,tokenRequestOptions} from '../social-login.mjs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {deployWithRuntimeSecret} from '../deploy.mjs';
const rsa=await generateKeyPair('RS256',{extractable:true}),jwk={...await exportJWK(rsa.publicKey),kid:'fixture-key',alg:'RS256',use:'sig'},keys=createLocalJWKSet({keys:[jwk]});
const origin='https://api.example';
function setup(){const f=setupAccounts();f.db.exec(readFileSync(new URL('../migrations/0016_social_login.sql',import.meta.url),'utf8'));Object.assign(f.env,{GOOGLE_CLIENT_ID:'fixture.google.client',GOOGLE_CLIENT_SECRET:'fixture-google-secret'});return f;}
const begin=(env,p='google',body={consent:true},cookie)=>call(env,'/account-api/oauth/'+p+'/start','POST',body,cookie);
async function token(nonce,override={},issuer='https://accounts.google.com'){return new SignJWT({nonce,email:'social@example.com',email_verified:true,name:'Social customer',...override}).setProtectedHeader({alg:'RS256',kid:'fixture-key'}).setIssuer(issuer).setAudience('fixture.google.client').setSubject('fixture-subject').setIssuedAt().setExpirationTime('5m').sign(rsa.privateKey);}
async function callback(env,flow,extra={}) {
 const params=new URLSearchParams({state:new URL(flow.body.url).searchParams.get('state'),code:'fixture-code',...extra});
 return worker.fetch(new Request(origin+'/account-api/oauth/google/callback?'+params,{headers:{Cookie:flow.cookie||''}}),env);
}
test('OIDC requires valid signature, issuer, audience, nonce and verified email',async()=>{
 assert.equal((await verifyIdentity(await token('n'),'google','fixture.google.client','n',keys)).email,'social@example.com');
 for(const o of [{nonce:'wrong'},{email_verified:false},{email:'invalid'}])await assert.rejects(verifyIdentity(await token('n',o),'google','fixture.google.client','n',keys));
 await assert.rejects(verifyIdentity(await token('n'),'google','other-client','n',keys));await assert.rejects(verifyIdentity(await token('n',{},'https://other.example'),'google','fixture.google.client','n',keys));const jwt=await token('n');await assert.rejects(verifyIdentity(jwt.slice(0,-8)+'aaaaaaaa','google','fixture.google.client','n',keys));
});
test('start fails closed without configuration and requires same-origin consent and authenticated linking',async()=>{
 const{env,db}=setup();try{delete env.GOOGLE_CLIENT_SECRET;assert.equal((await begin(env)).status,503);env.GOOGLE_CLIENT_SECRET='fixture';assert.equal((await begin(env,'google',{})).status,400);assert.equal((await call(env,'/account-api/oauth/google/start','POST',{consent:true},null,'https://evil.example')).status,403);assert.equal((await begin(env,'google',{consent:true,link:true})).status,401);const flow=await begin(env),url=new URL(flow.body.url);assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('redirect_uri'),origin+'/account-api/oauth/google/callback');assert.match(flow.headers.get('set-cookie'),/HttpOnly; SameSite=Lax/);assert.equal(url.searchParams.has('client_secret'),false);}finally{db.close();}
});
test('state and browser binding block login CSRF, cancellation and expired flows',async()=>{
 const{env,db}=setup();try{const flow=await begin(env);assert.equal((await callback(env,{...flow,cookie:''})).headers.get('location'),'/account/?social=expired');assert.equal(db.prepare('SELECT count(*) n FROM customer_oauth_flows').get().n,1);assert.equal((await callback(env,flow,{error:'access_denied'})).headers.get('location'),'/account/?social=authorization_denied');const expired=await begin(env);db.prepare('UPDATE customer_oauth_flows SET expires_at=0').run();assert.equal((await callback(env,expired)).headers.get('location'),'/account/?social=expired');assert.equal(db.prepare('SELECT count(*) n FROM customer_sessions').get().n,0);}finally{db.close();}
});
test('Google callback verifies a signed identity and blocks replay and email merging',async()=>{
 const {env,db}=setup(),original=globalThis.fetch;
 let nonce;
 globalThis.fetch=async(input,options)=>{
  if(String(input).endsWith('/certs'))return Response.json({keys:[jwk]});
  assert.equal(String(input),'https://oauth2.googleapis.com/token');
  assert.equal(new URLSearchParams(options.body).get('grant_type'),'authorization_code');
  return Response.json({id_token:await token(nonce)});
 };
 try{
  let flow=await begin(env);
  nonce=new URL(flow.body.url).searchParams.get('nonce');
  const success=await callback(env,flow);
  assert.equal(success.headers.get('location'),'/account/?social=success');
  assert.match(success.headers.get('set-cookie'),/__Host-zikap_session=/);
  assert.equal((await callback(env,flow)).headers.get('location'),'/account/?social=expired');
  db.prepare('DELETE FROM customer_identities').run();
  flow=await begin(env);
  nonce=new URL(flow.body.url).searchParams.get('nonce');
  assert.equal((await callback(env,flow)).headers.get('location'),'/account/?social=existing');
  assert.equal(db.prepare('SELECT count(*) n FROM customer_users').get().n,1);
 }finally{globalThis.fetch=original;db.close();}
});
test('removed Apple option is never advertised or authorized',async()=>{
 const {env,db}=setup();
 try{
  const providers=await call(env,'/account-api/oauth/providers','GET');
  assert.deepEqual(providers.body,{google:true,microsoft:false});
  const removed=await begin(env,'apple');
  assert.ok(removed.status>=400);
  assert.equal(db.prepare('SELECT count(*) n FROM customer_oauth_flows').get().n,0);
 }finally{db.close();}
});
test('social credentials go only to primary runtime via stdin, never child environment or logs',async()=>{
 const env={ADMIN_TOKEN:'fixture-owner-secret-longer-than-thirty-two-characters',GOOGLE_CLIENT_ID:'fixture-client-id',GOOGLE_CLIENT_SECRET:'fixture-google-secret',MICROSOFT_CLIENT_ID:'microsoft-client',MICROSOFT_CLIENT_SECRET:'microsoft-secret',APPLE_CLIENT_ID:'fixture-service-id',APPLE_TEAM_ID:'fixture-team-id',APPLE_KEY_ID:'fixture-key-id',APPLE_PRIVATE_KEY:'fixture-private-material'},calls=[],logs=[];await deployWithRuntimeSecret({env,run:async(args,input,childEnv)=>calls.push({args,input,childEnv}),log:v=>logs.push(v)});for(const c of calls)for(const [name,value]of Object.entries(env)){assert.equal(name in c.childEnv,false);assert.equal(c.args.join(' ').includes(value),false);assert.equal(logs.join('\n').includes(value),false);}const primary=calls.find(c=>c.args[0]==='secret'&&c.args.includes('./wrangler.jsonc'));assert.equal(JSON.parse(primary.input).GOOGLE_CLIENT_SECRET,env.GOOGLE_CLIENT_SECRET);assert.equal(JSON.parse(primary.input).MICROSOFT_CLIENT_SECRET,env.MICROSOFT_CLIENT_SECRET);assert.equal(JSON.parse(primary.input).APPLE_PRIVATE_KEY,undefined);assert.equal(JSON.parse(calls.at(-1).input).GOOGLE_CLIENT_SECRET,undefined);
});
test('existing customers explicitly link a provider; password changes invalidate pending link requests',async()=>{
 const{env,db}=setup(),original=globalThis.fetch;let nonce;
 globalThis.fetch=async(input)=>String(input).includes('/certs')?Response.json({keys:[jwk]}):Response.json({id_token:await token(nonce)});
 try{
  const account=await call(env,'/account-api/register','POST',{name:'Existing customer',email:'existing@example.com',password:'fixture-password-long-enough',consent:true});assert.equal(account.status,201);
  let flow=await begin(env,'google',{consent:true,link:true},account.cookie);nonce=new URL(flow.body.url).searchParams.get('nonce');const linked=await callback(env,flow);assert.equal(linked.headers.get('location'),'/account/?social=linked#my-account');assert.equal(db.prepare('SELECT count(*) n FROM customer_users').get().n,1);assert.equal(db.prepare('SELECT user_id FROM customer_identities').get().user_id,db.prepare('SELECT id FROM customer_users').get().id);
  const login=await begin(env);nonce=new URL(login.body.url).searchParams.get('nonce');assert.equal((await callback(env,login)).headers.get('location'),'/account/?social=success');
  flow=await begin(env,'google',{consent:true,link:true},account.cookie);nonce=new URL(flow.body.url).searchParams.get('nonce');db.prepare("UPDATE customer_users SET password_hash='changed-fixture-hash'").run();assert.equal((await callback(env,flow)).headers.get('location'),'/account/?social=conflict');
 }finally{globalThis.fetch=original;db.close();}
});
test('provider failures expose only safe categories and trim pasted credential whitespace',async()=>{
 const{env,db}=setup(),original=globalThis.fetch;let error='invalid_client',throws=false;
 env.GOOGLE_CLIENT_ID='  fixture.google.client\n';env.GOOGLE_CLIENT_SECRET=' fixture-google-secret\n';
 globalThis.fetch=async(input,options)=>{assert.equal(new URLSearchParams(options.body).get('client_secret'),'fixture-google-secret');assert.equal(new URLSearchParams(options.body).get('client_id'),'fixture.google.client');if(throws)throw Error('sensitive-provider-response');return Response.json({error,error_description:'sensitive-provider-response',access_token:'sensitive-fixture-token'},{status:400});};
 try{
  for(const [providerError,category]of [['invalid_client','client_config'],['invalid_grant','grant_expired'],['redirect_uri_mismatch','redirect_config'],['unknown-sensitive-value','exchange_failed']]){error=providerError;const flow=await begin(env);assert.equal(new URL(flow.body.url).searchParams.get('client_id'),'fixture.google.client');const result=await callback(env,flow);assert.equal(result.headers.get('location'),'/account/?social='+category);assert.equal([...result.headers.values()].join('').includes('sensitive-'),false);}
  throws=true;assert.equal((await callback(env,await begin(env))).headers.get('location'),'/account/?social=exchange_failed');assert.equal(db.prepare('SELECT count(*) n FROM customer_sessions').get().n,0);
 }finally{globalThis.fetch=original;db.close();}
});

test('provider token request is accepted by actual Cloudflare runtime and refuses redirects',async()=>{
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:`${tokenRequestOptions.toString()}
export default{async fetch(){const req=new Request('https://provider.example/token',tokenRequestOptions(new URLSearchParams({code:'fixture-code',client_secret:'fixture-secret'})));return Response.json({redirect:req.redirect,method:req.method,type:req.headers.get('Content-Type'),body:await req.text()});}}`,compatibilityDate:'2026-10-29'}));
 try{const result=await(await mf.dispatchFetch('https://test.example/')).json();assert.equal(result.redirect,'manual');assert.equal(result.method,'POST');assert.equal(result.type,'application/x-www-form-urlencoded');assert.equal(new URLSearchParams(result.body).get('code'),'fixture-code');}finally{await mf.dispose();}
 const{env,db}=setup(),original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(input,options)=>{calls++;assert.equal(input,'https://oauth2.googleapis.com/token');assert.equal(options.redirect,'manual');return new Response(null,{status:302,headers:{Location:'https://untrusted.example/collect'}});};
 try{const result=await callback(env,await begin(env));assert.equal(result.headers.get('location'),'/account/?social=exchange_failed');assert.equal(calls,1);assert.equal(db.prepare('SELECT count(*) n FROM customer_sessions').get().n,0);}finally{globalThis.fetch=original;db.close();}
});

test('provider authorization errors are not misreported as user cancellation',async()=>{
 const{env,db}=setup();
 try{
  const expected={access_denied:'authorization_denied',user_cancelled_authorize:'cancelled',invalid_request:'authorization_request',invalid_scope:'authorization_request',unauthorized_client:'client_config',server_error:'provider_unavailable',temporarily_unavailable:'provider_unavailable',unknown_sensitive_response:'authorization_failed'};
  for(const [error,category]of Object.entries(expected)){
   const flow=await begin(env,'google',{consent:true,reauthorize:true});assert.equal(new URL(flow.body.url).searchParams.get('prompt'),'select_account consent');
   const response=await callback(env,flow,{error,error_description:'sensitive-provider-description'});assert.equal(response.headers.get('location'),'/account/?social='+category);assert.equal([...response.headers.values()].join('').includes('sensitive'),false);assert.equal(db.prepare('SELECT count(*) n FROM customer_oauth_flows').get().n,0);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM customer_sessions').get().n,0);
 }finally{db.close();}
});

test('personal Microsoft sign-in requires an explicit link and uses the signed subject',async()=>{
 const {env,db}=setup(),original=globalThis.fetch;
 Object.assign(env,{MICROSOFT_CLIENT_ID:'ms-client',MICROSOFT_CLIENT_SECRET:'ms-secret'});
 let nonce;
 const issuer='https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0';
 globalThis.fetch=async(input,options)=>{
  if(String(input).endsWith('/keys'))return Response.json({keys:[jwk]});
  assert.equal(String(input),'https://login.microsoftonline.com/consumers/oauth2/v2.0/token');
  const exchanged=new URLSearchParams(options.body);
  assert.equal(exchanged.get('client_secret'),'ms-secret');
  assert.match(exchanged.get('code_verifier'),/^[a-f0-9]{64}$/);
  const id_token=await new SignJWT({nonce}).setIssuer(issuer).setSubject('ms-customer').setAudience('ms-client')
   .setIssuedAt().setExpirationTime('5m').setProtectedHeader({alg:'RS256',kid:'fixture-key'}).sign(rsa.privateKey);
  return Response.json({id_token});
 };
 async function finish(flow,sessionCookie=''){
  const url=new URL(flow.body.url);
  assert.equal(url.origin,'https://login.microsoftonline.com');
  assert.equal(url.searchParams.get('scope'),'openid');
  assert.equal(url.searchParams.get('redirect_uri'),origin+'/account-api/oauth/microsoft/callback');
  nonce=url.searchParams.get('nonce');
  const params=new URLSearchParams({state:url.searchParams.get('state'),code:'fixture-code'});
  const res=await worker.fetch(new Request(origin+'/account-api/oauth/microsoft/callback?'+params,{
   headers:{Cookie:[flow.cookie,sessionCookie].filter(Boolean).join('; ')}
  }),env);
  return res.headers.get('location');
 }
 try{
  assert.equal((await call(env,'/account-api/oauth/providers')).body.microsoft,true);
  assert.equal(await finish(await begin(env,'microsoft')),'/account/?social=connect_microsoft');
  const account=await call(env,'/account-api/register','POST',{name:'Customer',email:'customer@example.com',password:'fixture-password',consent:true});
  const link=await begin(env,'microsoft',{consent:true,link:true},account.cookie);
  assert.equal(await finish(link,account.cookie),'/account/?social=linked#my-account');
  const signin=await begin(env,'microsoft');
  assert.equal(await finish(signin),'/account/?social=success');
  assert.equal(await finish(signin),'/account/?social=expired');
  assert.equal(db.prepare('SELECT count(*) AS n FROM customer_users').get().n,1);
  const wrongIssuer=await token('n',{},'https://other.example');
  await assert.rejects(verifyIdentity(wrongIssuer,'microsoft','fixture.google.client','n',keys));
 }finally{globalThis.fetch=original;db.close();}
});
