import {createRemoteJWKSet,jwtVerify,SignJWT,importPKCS8} from 'jose';
const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const appleKeys=createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));
const providers={google:{authorize:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',issuer:['https://accounts.google.com','accounts.google.com']},apple:{authorize:'https://appleid.apple.com/auth/authorize',token:'https://appleid.apple.com/auth/token',issuer:'https://appleid.apple.com'}};
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const flowCookie=(provider,value,age=600)=>`__Host-zikap_oauth_${provider}=${value}; Path=/; Secure; HttpOnly; SameSite=${provider==='apple'?'None':'Lax'}; Max-Age=${age}`;
const setting=(env,name)=>typeof env[name]==='string'&&env[name].trim().length>0;
export async function socialReady(env){try{await env.DB.prepare('SELECT provider,subject,user_id FROM customer_identities LIMIT 1').first();await env.DB.prepare('SELECT state_hash FROM customer_oauth_flows LIMIT 1').first();return true;}catch{return false;}}
export async function socialProviders(env){const schema=await socialReady(env);return{google:schema&&setting(env,'GOOGLE_CLIENT_ID')&&setting(env,'GOOGLE_CLIENT_SECRET'),apple:schema&&['APPLE_CLIENT_ID','APPLE_TEAM_ID','APPLE_KEY_ID','APPLE_PRIVATE_KEY'].every(n=>setting(env,n))};}
// Workerd rejects redirect:error before dispatch. Manual mode also prevents forwarding secrets.
export function tokenRequestOptions(body){return{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,redirect:'manual',signal:AbortSignal.timeout(10000)};}
export async function verifyIdentity(token,provider,clientId,nonce,keys){
 const {payload}=await jwtVerify(token,keys||(provider==='google'?googleKeys:appleKeys),{issuer:providers[provider].issuer,audience:clientId,algorithms:['RS256'],requiredClaims:['sub','iat','exp','nonce'],clockTolerance:5});
 if(payload.nonce!==nonce||typeof payload.sub!=='string'||!payload.sub||payload.sub.length>255||payload.azp&&payload.azp!==clientId)throw new Error('Identity mismatch');
 const verified=payload.email_verified===true||payload.email_verified==='true';
 if(!verified||typeof payload.email!=='string'||payload.email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email))throw new Error('Verified email required');
 return{subject:payload.sub,email:payload.email.toLowerCase(),name:typeof payload.name==='string'?payload.name.slice(0,100):''};
}
async function appleSecret(env){return new SignJWT({}).setProtectedHeader({alg:'ES256',kid:env.APPLE_KEY_ID}).setIssuer(env.APPLE_TEAM_ID).setSubject(env.APPLE_CLIENT_ID).setAudience('https://appleid.apple.com').setIssuedAt().setExpirationTime('5m').sign(await importPKCS8(env.APPLE_PRIVATE_KEY.replace(/\\n/g,'\n'),'ES256'));}
async function callbackParams(req,ApiError){
 if(req.method==='GET')return new URL(req.url).searchParams;
 if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))throw new ApiError('Invalid sign-in response.',400);
 const reader=req.body?.getReader();if(!reader)throw new ApiError('Invalid sign-in response.');let total=0,parts=[];
 while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>16000){await reader.cancel();throw new ApiError('Sign-in response too large.',413);}parts.push(value);}
 const bytes=new Uint8Array(total);let at=0;for(const p of parts){bytes.set(p,at);at+=p.length;}return new URLSearchParams(new TextDecoder().decode(bytes));
}
export async function socialRoute(req,env,h,{session,startSession,passwordHash,random:accountRandom}){
 const {ApiError,hash,rate,jsonBody}=h,url=new URL(req.url),path=url.pathname;
 if(path==='/account-api/oauth/providers'&&req.method==='GET')return{body:await socialProviders(env)};
 const match=path.match(/^\/account-api\/oauth\/(google|apple)\/(start|callback)$/);if(!match)return null;
 const [,provider,action]=match,config=providers[provider];
 const redirect=(status,headers={})=>new Response(null,{status:303,headers:{Location:'/account/?social='+status,...headers}});
 if(action==='start'){
  if(req.method!=='POST')throw new ApiError('Method not allowed.',405);
  if(req.headers.get('origin')!==url.origin)throw new ApiError('Open the account page and try again.',403);
  await rate(req,env,'oauth-start',20);
  if(!(await socialProviders(env))[provider])throw new ApiError('This sign-in option is not connected yet. Please use email for now.',503);
  const body=await jsonBody(req,1000);if(body.consent!==true)throw new ApiError('Agree to store your account details before continuing.');
  let user=null;if(body.link===true){user=await session();user=await env.DB.prepare('SELECT id,password_hash FROM customer_users WHERE id=?').bind(user.id).first();}
  const state=random(),browser=random(),nonce=random(),verifier=random(),now=Math.floor(Date.now()/1000);
  await env.DB.prepare('DELETE FROM customer_oauth_flows WHERE expires_at<=?').bind(now).run();
  await env.DB.prepare('INSERT INTO customer_oauth_flows (state_hash,browser_hash,provider,nonce,verifier,user_id,credential_hash,expires_at) VALUES (?,?,?,?,?,?,?,?)').bind(await hash(state),await hash(browser),provider,nonce,verifier,user?.id||null,user?.password_hash||null,now+600).run();
  const target=new URL(config.authorize),clientId=env[provider.toUpperCase()+'_CLIENT_ID'].trim();
  const params={client_id:clientId,redirect_uri:url.origin+'/account-api/oauth/'+provider+'/callback',response_type:'code',scope:provider==='google'?'openid email profile':'name email',state,nonce};
  if(provider==='google'){params.code_challenge=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');params.code_challenge_method='S256';params.prompt=body.reauthorize===true?'select_account consent':'select_account';}else params.response_mode='form_post';
  for(const [key,value] of Object.entries(params))target.searchParams.set(key,value);
  return{body:{url:target.href},headers:{'Set-Cookie':flowCookie(provider,browser)}};
 }
 const clear={'Set-Cookie':flowCookie(provider,'',0)};
 if(req.method!==(provider==='apple'?'POST':'GET'))return redirect('failed',clear);
 let phase='response';
 try{
  await rate(req,env,'oauth-callback',40);
  const params=await callbackParams(req,ApiError),state=params.get('state')||'',browser=(req.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('__Host-zikap_oauth_'+provider+'='))?.split('=')[1]||'';
  if(!/^[a-f0-9]{64}$/.test(state)||!/^[a-f0-9]{64}$/.test(browser))return redirect('expired',clear);
  // Atomic consumption prevents replays, including concurrent callback requests.
  const flow=await env.DB.prepare('DELETE FROM customer_oauth_flows WHERE state_hash=? AND browser_hash=? AND provider=? AND expires_at>? RETURNING *').bind(await hash(state),await hash(browser),provider,Math.floor(Date.now()/1000)).first();
  if(!flow)return redirect('expired',clear);
  const authorizationError=params.get('error');
  if(authorizationError){
   const category=authorizationError==='user_cancelled_authorize'?'cancelled':authorizationError==='access_denied'?'authorization_denied':['invalid_request','invalid_scope','unsupported_response_type'].includes(authorizationError)?'authorization_request':['invalid_client','unauthorized_client','deleted_client'].includes(authorizationError)?'client_config':['server_error','temporarily_unavailable'].includes(authorizationError)?'provider_unavailable':'authorization_failed';
   return redirect(category,clear);
  }
  if(!(await socialProviders(env))[provider])return redirect('unavailable',clear);
  const code=params.get('code');if(!code||code.length>4096)return redirect('failed',clear);
  const clientId=env[provider.toUpperCase()+'_CLIENT_ID'].trim();
  const body=new URLSearchParams({grant_type:'authorization_code',code,client_id:clientId,client_secret:provider==='google'?env.GOOGLE_CLIENT_SECRET.trim():await appleSecret(env),redirect_uri:url.origin+'/account-api/oauth/'+provider+'/callback'});
  if(provider==='google')body.set('code_verifier',flow.verifier);
  phase='exchange';
  const response=await fetch(config.token,tokenRequestOptions(body));
  if(!response.ok){
   let error='';try{error=(await response.json()).error;}catch{}
   const status=['invalid_client','unauthorized_client','deleted_client'].includes(error)?'client_config':error==='invalid_grant'?'grant_expired':error==='redirect_uri_mismatch'?'redirect_config':'exchange_failed';
   return redirect(status,clear);
  }
  const tokens=await response.json();
  phase='identity';
  const identity=await verifyIdentity(tokens.id_token,provider,clientId,flow.nonce);
  phase='account';
  let user=await env.DB.prepare('SELECT u.* FROM customer_identities i JOIN customer_users u ON u.id=i.user_id WHERE i.provider=? AND i.subject=?').bind(provider,identity.subject).first();
  if(flow.user_id){
   const owner=await env.DB.prepare('SELECT * FROM customer_users WHERE id=? AND password_hash=?').bind(flow.user_id,flow.credential_hash).first();
   if(!owner||user&&user.id!==owner.id)return redirect('conflict',clear);
   await env.DB.prepare('INSERT INTO customer_identities (provider,subject,user_id,created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING').bind(provider,identity.subject,owner.id,new Date().toISOString()).run();
   const linked=await env.DB.prepare('SELECT user_id FROM customer_identities WHERE provider=? AND subject=?').bind(provider,identity.subject).first();
   if(linked?.user_id!==owner.id)return redirect('conflict',clear);user=owner;
  }else if(!user){
   // Never silently merge with an email/password account, even for a verified provider email.
   if(await env.DB.prepare('SELECT id FROM customer_users WHERE email=?').bind(identity.email).first())return redirect('existing',clear);
   const salt=accountRandom(),id=crypto.randomUUID(),created=new Date().toISOString();
   let name=identity.name;
   if(provider==='apple'&&params.has('user')){try{const supplied=JSON.parse(params.get('user'));name=[supplied.name?.firstName,supplied.name?.lastName].filter(v=>typeof v==='string').join(' ').slice(0,100);}catch{}}
   name=name.replace(/[\x00-\x1f\x7f]/g,'').trim()||'Zikap customer';
   const password=await passwordHash(accountRandom(),salt);
   await env.DB.batch([
    env.DB.prepare('INSERT INTO customer_users (id,email,name,password_hash,password_salt,recovery_hash,created_at) VALUES (?,?,?,?,?,?,?)').bind(id,identity.email,name,password,salt,'',created),
    env.DB.prepare('INSERT INTO customer_identities (provider,subject,user_id,created_at) VALUES (?,?,?,?)').bind(provider,identity.subject,id,created)
   ]);
   user=await env.DB.prepare('SELECT * FROM customer_users WHERE id=?').bind(id).first();
  }
  phase='session';
  const responseHeaders=new Headers(clear);for(const [name,value] of Object.entries(await startSession(user)))responseHeaders.append(name,value);
  responseHeaders.set('Location','/account/?social='+(flow.user_id?'linked':'success')+(flow.user_id?'#my-account':''));return new Response(null,{status:303,headers:responseHeaders});
 }catch{return redirect({exchange:'exchange_failed',identity:'identity_failed',account:'account_failed',session:'session_failed'}[phase]||'failed',clear);}
}
