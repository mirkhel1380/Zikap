import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker.mjs';
const host='https://api.example',site='https://mirkhel1380.github.io';
export function setupAccounts(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 for(const file of ['0001_orders.sql','0002_customer_accounts.sql'])db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const DB={prepare(sql){let args=[];return{bind(...values){args=values;return this;},execute(){const r=db.prepare(sql).run(...args);return{meta:{changes:r.changes}};},async first(){return db.prepare(sql).get(...args)||null;},async all(){return{results:db.prepare(sql).all(...args)};},async run(){return this.execute();}};},async batch(statements){db.exec('BEGIN');try{const results=statements.map(s=>s.execute());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}};
 const env={ALLOWED_ORIGIN:site,ADMIN_TOKEN:'fixture-owner-key-longer-than-thirty-two-characters',DB};return{db,env};
}
export async function call(env,path,method='GET',body,cookie,origin=host,token){
 const headers={Origin:origin};if(body)headers['Content-Type']='application/json';if(cookie)headers.Cookie=cookie;if(token)headers.Authorization='Bearer '+token;
 const response=await worker.fetch(new Request(host+path,{method,headers,body:body?JSON.stringify(body):undefined}),env);
 return{status:response.status,body:await response.json(),headers:response.headers,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
const password='Local-fixture-password-2026-only';
const register=(env,email='one@example.com')=>call(env,'/account-api/register','POST',{name:'Fixture customer',email,password,consent:true});
const project={packageId:'audit',website:'https://example.com',pages:'https://example.com/',topic:'Gardening',language:'English',market:'Test only',goals:'Fixture review only',consent:true,company:''};
test('registration persists salted hashes, protects the session cookie and never returns credentials',async()=>{
 const{env,db}=setupAccounts();assert.equal((await call(env,'/account-api/session')).status,401);
 const a=await register(env);assert.equal(a.status,201);assert.equal(a.body.recoveryKey,undefined);assert.equal(a.body.user.emailVerified,false);
 const header=a.headers.get('set-cookie');for(const flag of ['__Host-zikap_session=','Path=/','Secure','HttpOnly','SameSite=Lax'])assert.ok(header.includes(flag));
 const stored=db.prepare('SELECT * FROM customer_users').get();assert.notEqual(stored.password_hash,password);assert.equal(stored.password_hash.length,64);assert.notEqual(stored.recovery_hash,a.body.recoveryKey);
 const session=await call(env,'/account-api/session','GET',null,a.cookie);assert.equal(session.status,200);assert.equal(session.body.user.email,'one@example.com');assert.equal('password_hash' in session.body,false);assert.equal(JSON.stringify(session.body).includes(password),false);
 assert.equal((await register(env)).status,409);assert.equal((await call(env,'/account-api/login','POST',{email:'one@example.com',password:'wrong-password-long-enough'})).status,401);
 const login=await call(env,'/account-api/login','POST',{email:'ONE@example.com',password});assert.equal(login.status,200);assert.equal('recoveryKey' in login.body,false);
 db.close();
});
test('account writes reject cross-site requests and unavailable account schema is reported separately',async()=>{
 const{env,db}=setupAccounts();const body={name:'Fixture',email:'one@example.com',password,consent:true};
 assert.equal((await call(env,'/account-api/register','POST',body,null,site)).status,403);assert.equal((await call(env,'/account-api/register','POST',body,null,'https://evil.example')).status,403);
 assert.equal((await call(env,'/health')).body.customerAccounts,true);db.exec('DROP TABLE customer_order_links');const health=await call(env,'/health');assert.equal(health.body.ready,true);assert.equal(health.body.customerAccounts,false);
 assert.equal((await call(env,'/account-api/status')).body.ready,false);assert.equal((await register(env)).status,503);db.close();
});
test('projects are isolated by account and retries do not create or claim another customer order',async()=>{
 const{env,db}=setupAccounts(),a=await register(env),b=await register(env,'two@example.com'),id=crypto.randomUUID();
 const created=await call(env,'/account-api/orders','POST',{...project,requestId:id,email:'forged@example.com',name:'Forged'},a.cookie);assert.equal(created.status,201);assert.equal(created.body.order.price,29);
 assert.equal(db.prepare('SELECT email FROM orders').get().email,'one@example.com');assert.equal((await call(env,'/account-api/orders/'+id,'GET',null,b.cookie)).status,404);assert.equal((await call(env,'/account-api/orders','GET',null,b.cookie)).body.orders.length,0);
 assert.equal((await call(env,'/account-api/orders','POST',{...project,requestId:id},b.cookie)).status,409);
 assert.equal((await call(env,'/account-api/orders','POST',{...project,requestId:id},a.cookie)).status,201);assert.equal(db.prepare('SELECT count(*) AS n FROM orders').get().n,1);
 assert.equal((await call(env,'/account-api/orders','POST',{...project,requestId:id,goals:'Different request'},a.cookie)).status,409);
 assert.equal((await call(env,'/account-api/orders','GET',null,a.cookie)).body.orders.length,1);assert.equal((await call(env,'/account-api/orders/'+id,'GET',null,a.cookie)).body.order.goals,project.goals);db.close();
});
test('legacy orders require the private receipt; email and ID alone never attach an order',async()=>{
 const{env,db}=setupAccounts(),a=await register(env),b=await register(env,'two@example.com');
 const legacy=await call(env,'/orders','POST',{...project,name:'Guest',email:'different@example.com'},null,site);assert.equal(legacy.status,201);
 const body={orderId:legacy.body.id,receiptKey:legacy.body.token};
 assert.equal((await call(env,'/account-api/orders/attach','POST',{...body,receiptKey:'x'.repeat(72)},a.cookie)).status,404);
 assert.equal((await call(env,'/account-api/orders/attach','POST',body,a.cookie)).status,200);assert.equal((await call(env,'/account-api/orders/attach','POST',body,a.cookie)).status,200);
 assert.equal((await call(env,'/account-api/orders/attach','POST',body,b.cookie)).status,409);
 assert.equal((await call(env,'/account-api/orders/'+body.orderId,'GET',null,b.cookie)).status,404);
 assert.equal((await call(env,'/orders/'+body.orderId,'GET',null,null,site,body.receiptKey)).status,200);db.close();
});
test('owner delivery is readable in the account and the one-revision rule remains atomic',async()=>{
 const{env,db}=setupAccounts(),a=await register(env),id=crypto.randomUUID();await call(env,'/account-api/orders','POST',{...project,requestId:id},a.cookie);
 const report='Fixture report\n<script>literal text only</script>';
 assert.equal((await call(env,'/admin/orders/'+id,'PATCH',{status:'delivered',report,note:'Review ready'},null,site,env.ADMIN_TOKEN)).status,200);
 const result=await call(env,'/account-api/orders/'+id,'GET',null,a.cookie);assert.equal(result.body.order.report,report);assert.equal(result.body.order.pages[0],'https://example.com/');
 assert.equal((await call(env,'/account-api/orders/'+id+'/revision','POST',{note:'Clarify the first action'},a.cookie)).status,200);assert.equal((await call(env,'/account-api/orders/'+id+'/revision','POST',{note:'Again'},a.cookie)).status,409);
 assert.equal((await call(env,'/account-api/logout','POST',{},a.cookie)).status,200);assert.equal((await call(env,'/account-api/session','GET',null,a.cookie)).status,401);db.close();
});
test('email reset covers existing accounts, unknown mailboxes, single use, and session revocation',async t=>{
 const {env,db}=setupAccounts(),account=await register(env),email='one@example.com',next='Replacement-fixture-password-only';
 t.after(()=>db.close());
 env.RESEND_API_KEY='re_fixture_abcdefgh';
 env.EMAIL_SETTINGS=JSON.stringify({enabled:true,from:'orders@example.com',startAt:'2026-01-01T00:00:00Z'});
 const sent=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(url,'https://api.resend.com/emails');sent.push(JSON.parse(options.body));return new Response('{}');
 });
 const request=address=>call(env,'/account-api/request-reset','POST',{email:address});
 const reset=code=>call(env,'/account-api/recover','POST',{email,password:next,code});
 const legacy='a'.repeat(64);
 db.prepare('UPDATE customer_users SET recovery_hash=?').run(legacy);
 assert.equal((await reset(legacy)).status,400);
 const unknown=await request('unknown@example.com');assert.equal(unknown.status,202);assert.equal(sent.length,0);
 const issued=await request(email);assert.deepEqual(issued.body,unknown.body);assert.equal(issued.status,202);
 assert.deepEqual(sent[0].to,[email]);const code=sent[0].text.match(/code is (\d{6})/)[1];
 await request(email);assert.equal(sent.length,1);
 const record=db.prepare('SELECT recovery_hash FROM customer_users').get().recovery_hash;
 assert.match(record,/^email:\d+:[a-f0-9-]+:[a-f0-9]{64}$/);
 assert.equal((await reset(code==='000000'?'111111':'000000')).status,400);
 assert.equal((await call(env,'/account-api/session','GET',null,account.cookie)).status,200);
 assert.equal((await reset(code)).status,200);assert.equal((await reset(code)).status,400);
 assert.equal((await call(env,'/account-api/session','GET',null,account.cookie)).status,401);
 assert.equal((await call(env,'/account-api/login','POST',{email,password})).status,401);
 assert.equal((await call(env,'/account-api/login','POST',{email,password:next})).status,200);
 await request(email);
 const expired=db.prepare('SELECT recovery_hash FROM customer_users').get().recovery_hash.replace(/^email:\d+:/,'email:1:');
 db.prepare('UPDATE customer_users SET recovery_hash=?').run(expired);
 assert.equal((await reset(sent[1].text.match(/code is (\d{6})/)[1])).status,400);
});
test('changing a password clears outstanding reset codes and revokes old sessions',async()=>{
 const {env,db}=setupAccounts(),a=await register(env);
 db.prepare('UPDATE customer_users SET recovery_hash=?').run('pending-challenge');
 const changed=await call(env,'/account-api/password','POST',{currentPassword:password,newPassword:'New-fixture-password-for-tests'},a.cookie);
 assert.equal(changed.status,200);assert.equal(changed.body.recoveryKey,undefined);
 assert.equal(db.prepare('SELECT recovery_hash FROM customer_users').get().recovery_hash,'');
 assert.equal((await call(env,'/account-api/session','GET',null,a.cookie)).status,401);
 assert.equal((await call(env,'/account-api/session','GET',null,changed.cookie)).status,200);db.close();
});
test('account login throttling and session expiry are enforced by the server',async()=>{
 const{env,db}=setupAccounts(),a=await register(env);db.prepare('UPDATE customer_sessions SET expires_at=0').run();assert.equal((await call(env,'/account-api/session','GET',null,a.cookie)).status,401);
 for(let i=0;i<10;i++)assert.equal((await call(env,'/account-api/login','POST',{email:'unknown@example.com',password})).status,401);
 assert.equal((await call(env,'/account-api/login','POST',{email:'unknown@example.com',password})).status,429);db.close();
});

test('customers can inspect session dates and revoke only their other sessions after password confirmation',async()=>{
 const{env,db}=setupAccounts();try{
  const a=await register(env),otherA=await call(env,'/account-api/login','POST',{email:'one@example.com',password}),b=await register(env,'two@example.com');
  const list=await call(env,'/account-api/sessions','GET',null,a.cookie);assert.equal(list.status,200);assert.equal(list.body.sessions.length,2);assert.equal(list.body.sessions.filter(s=>s.current).length,1);
  for(const row of list.body.sessions)assert.deepEqual(Object.keys(row).sort(),['createdAt','current','expiresAt']);
  assert.equal(JSON.stringify(list.body).includes('token_hash'),false);assert.equal(JSON.stringify(list.body).includes(a.cookie.split('=')[1]),false);
  assert.equal((await call(env,'/account-api/sessions')).status,401);assert.equal((await call(env,'/account-api/sessions','POST',{},a.cookie)).status,405);
  assert.equal((await call(env,'/account-api/sessions/revoke-others','GET',null,a.cookie)).status,405);
  assert.equal((await call(env,'/account-api/sessions/revoke-others','POST',{currentPassword:password},a.cookie,'https://evil.example')).status,403);
  assert.equal((await call(env,'/account-api/sessions/revoke-others','POST',{currentPassword:'Wrong-fixture-password-2026'},a.cookie)).status,403);
  assert.equal((await call(env,'/account-api/session','GET',null,otherA.cookie)).status,200);
  const revoked=await call(env,'/account-api/sessions/revoke-others','POST',{currentPassword:password},a.cookie);assert.equal(revoked.status,200);assert.equal(revoked.body.signedOutOtherSessions,true);assert.equal(revoked.body.sessions.length,1);assert.equal(revoked.body.sessions[0].current,true);
  assert.equal((await call(env,'/account-api/session','GET',null,a.cookie)).status,200);assert.equal((await call(env,'/account-api/session','GET',null,otherA.cookie)).status,401);assert.equal((await call(env,'/account-api/session','GET',null,b.cookie)).status,200);
  const repeated=await call(env,'/account-api/sessions/revoke-others','POST',{currentPassword:password},a.cookie);assert.equal(repeated.status,200);assert.equal(repeated.body.sessions.length,1);
 }finally{db.close();}
});
test('a session revoked during password verification cannot sign out a newer session',async()=>{
 const{env,db}=setupAccounts();try{
  const a=await register(env),newer=await call(env,'/account-api/login','POST',{email:'one@example.com',password});
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(a.cookie.split('=')[1])),hash=[...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');
  const prepare=env.DB.prepare.bind(env.DB);env.DB.prepare=sql=>{const statement=prepare(sql);if(sql.startsWith('DELETE FROM customer_sessions WHERE user_id=? AND token_hash<>? AND EXISTS')){const run=statement.run.bind(statement);statement.run=async()=>{db.prepare('DELETE FROM customer_sessions WHERE token_hash=?').run(hash);return run();};}return statement;};
  const result=await call(env,'/account-api/sessions/revoke-others','POST',{currentPassword:password},a.cookie);assert.equal(result.status,401);assert.equal((await call(env,'/account-api/session','GET',null,newer.cookie)).status,200);
 }finally{db.close();}
});

test('profile dates are private and name edits are account-scoped, stale-protected and preserve old project records',async()=>{
 const {env,db}=setupAccounts();try{
  const a=await register(env),b=await register(env,'two@example.com');
  const projectResult=await call(env,'/account-api/orders','POST',{...project,requestId:crypto.randomUUID()},a.cookie);assert.equal(projectResult.status,201);
  const read=await call(env,'/account-api/profile','GET',null,a.cookie);assert.equal(read.status,200);assert.deepEqual(Object.keys(read.body.profile).sort(),['createdAt','email','name']);assert.equal(read.body.profile.email,'one@example.com');assert.equal(Number.isFinite(Date.parse(read.body.profile.createdAt)),true);
  assert.equal((await call(env,'/account-api/profile')).status,401);
  assert.equal((await call(env,'/account-api/profile','PATCH',{name:'Updated customer',expectedName:'Fixture customer'},a.cookie,'https://evil.example')).status,403);
  const saved=await call(env,'/account-api/profile','PATCH',{name:'  Updated customer  ',expectedName:'Fixture customer'},a.cookie);assert.equal(saved.status,200);assert.equal(saved.body.profile.name,'Updated customer');assert.equal(saved.body.profile.email,'one@example.com');
  assert.equal((await call(env,'/account-api/session','GET',null,a.cookie)).body.user.name,'Updated customer');assert.equal((await call(env,'/account-api/session','GET',null,b.cookie)).body.user.name,'Fixture customer');
  assert.equal(db.prepare('SELECT name FROM orders WHERE id=?').get(projectResult.body.order.id).name,'Fixture customer');
  assert.equal((await call(env,'/account-api/profile','PATCH',{name:'Stale edit',expectedName:'Fixture customer'},a.cookie)).status,409);
  assert.equal((await call(env,'/account-api/profile','PATCH',{name:'Other account',expectedName:'Updated customer'},b.cookie)).status,409);
  assert.equal((await call(env,'/account-api/profile','GET',null,a.cookie)).body.profile.name,'Updated customer');
 }finally{db.close();}
});
test('profile editing rejects invalid names, credential changes and unsupported methods',async()=>{
 const {env,db}=setupAccounts();try{const a=await register(env);
  for(const name of ['', '   ', 'x'.repeat(101), 'Two\nlines', 'A\u0000B'])assert.equal((await call(env,'/account-api/profile','PATCH',{name,expectedName:'Fixture customer'},a.cookie)).status,400);
  for(const patch of [{name:'New',expectedName:'Fixture customer',email:'changed@example.com'},{name:'New',expectedName:null}])assert.equal((await call(env,'/account-api/profile','PATCH',patch,a.cookie)).status,400);
  for(const method of ['POST','DELETE'])assert.equal((await call(env,'/account-api/profile',method,{},a.cookie)).status,405);
  assert.equal((await call(env,'/account-api/profile','GET',null,a.cookie)).body.profile.name,'Fixture customer');
 }finally{db.close();}
});

test('customer passwords accept eight characters across registration, login and password changes; seven are rejected',async()=>{
 const {env,db}=setupAccounts();
 try{
  for(const password of ['Abc1234','Abc12345']){
   const result=await call(env,'/account-api/register','POST',{name:'Boundary fixture',email:'eight@example.com',password,consent:true});
   assert.equal(result.status,password.length===7?400:201);
  }
  const login=await call(env,'/account-api/login','POST',{email:'eight@example.com',password:'Abc12345'});assert.equal(login.status,200);
  assert.equal((await call(env,'/account-api/password','POST',{currentPassword:'Abc12345',newPassword:'Short77'},login.cookie)).status,400);
  assert.equal((await call(env,'/account-api/password','POST',{currentPassword:'Abc12345',newPassword:'Newpass8'},login.cookie)).status,200);
  assert.equal((await call(env,'/account-api/login','POST',{email:'eight@example.com',password:'Newpass8'})).status,200);
 }finally{db.close();}
});
