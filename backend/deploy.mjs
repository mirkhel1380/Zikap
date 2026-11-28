import {emailSettings} from './notifications.mjs';
// Cloudflare Builds keeps its environment separate from Worker runtime bindings.
// Transfer the existing build secret through stdin; never write or log its value.
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {readFileSync} from 'node:fs';
const directory=dirname(fileURLToPath(import.meta.url));
function runWrangler(args,input,env){
 return new Promise((resolveRun,reject)=>{
  const child=spawn('wrangler',args,{cwd:directory,env:{...env,CI:'true'},shell:false,stdio:[input===undefined?'ignore':'pipe','ignore','ignore']});
  child.once('error',()=>reject(new Error('Could not start Wrangler. Check that build dependencies are installed.')));
  child.once('close',code=>code===0?resolveRun():reject(new Error(args[0]==='secret'?'Runtime secret upload failed. Check the build token has permission to edit this Worker.':args[0]==='d1'?'Customer account schema preparation failed. Check the migration and the build token D1 permissions. The Worker was not changed.':'Worker deployment failed. Check the Wrangler configuration and build token permissions.')));
  if(input!==undefined){child.stdin.on('error',()=>{});child.stdin.end(input);}
 });
}
export async function deployWithRuntimeSecret({env=process.env,run=runWrangler,log=console.log}={}){
 const secret=env.ADMIN_TOKEN;
 if(typeof secret!=='string'||secret.length<32)throw new Error('ADMIN_TOKEN must be a Cloudflare build secret containing at least 32 characters. No deployment was started.');
 const secrets={ADMIN_TOKEN:secret};
 for(const name of ['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET'])if(env[name]){
  if(typeof env[name]!=='string'||(name==='STRIPE_SECRET_KEY'?!/^(sk|rk)_(test|live)_/.test(env[name]):!env[name].startsWith('whsec_')))throw new Error(name+' is not in the expected format. No deployment was started.');
  secrets[name]=env[name];
 }
 if(env.RESEND_API_KEY){if(typeof env.RESEND_API_KEY!=='string'||!/^re_[A-Za-z0-9_-]{8,200}$/.test(env.RESEND_API_KEY))throw new Error('RESEND_API_KEY has an invalid format. No deployment was started.');secrets.RESEND_API_KEY=env.RESEND_API_KEY;}
 if(env.EMAIL_SETTINGS){const email=emailSettings(env);if(!email.checks.settings||(email.enabled&&(!email.checks.sender||!email.checks.startAt)))throw new Error('EMAIL_SETTINGS needs valid notification settings before deployment.');secrets.EMAIL_SETTINGS=env.EMAIL_SETTINGS;}
 if(env.AI_FREE_PLAN_CONFIRMED!==undefined){if(!['true','false'].includes(env.AI_FREE_PLAN_CONFIRMED))throw new Error('AI_FREE_PLAN_CONFIRMED must be true or false. No deployment was started.');secrets.AI_FREE_PLAN_CONFIRMED=env.AI_FREE_PLAN_CONFIRMED;}
 else secrets.AI_FREE_PLAN_CONFIRMED='true'; // Owner confirmed Workers Free on 2026-11-07. Set the build override to false to disable.
 for(const name of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','MICROSOFT_CLIENT_ID','MICROSOFT_CLIENT_SECRET'])if(env[name])secrets[name]=env[name];
 const config=JSON.parse(readFileSync(resolve(directory,'wrangler.jsonc'),'utf8'));
 if(config.name!=='zikap'||config.main!=='worker.mjs'||config.assets?.binding!=='ACCOUNT_ASSETS'||config.assets?.directory!=='./account-static'||config.assets?.run_worker_first!==true)throw new Error('Expected the zikap API Worker with main worker.mjs and its account assets binding. No deployment was started.');
 const adminConfig=JSON.parse(readFileSync(resolve(directory,'admin.wrangler.jsonc'),'utf8'));
 if(adminConfig.name!=='zikap-admin'||adminConfig.main!=='admin-worker.mjs'||adminConfig.assets?.binding!=='ADMIN_ASSETS'||adminConfig.services?.[0]?.service!=='zikap'||adminConfig.d1_databases?.[0]?.database_id!==config.d1_databases?.[0]?.database_id)throw new Error('Expected the separate zikap-admin Worker bound to the existing orders service and database. No deployment was started.');
 const childEnv={...env};for(const name of ['ADMIN_TOKEN','STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','RESEND_API_KEY','EMAIL_SETTINGS','AI_FREE_PLAN_CONFIRMED','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','MICROSOFT_CLIENT_ID','MICROSOFT_CLIENT_SECRET','APPLE_CLIENT_ID','APPLE_TEAM_ID','APPLE_KEY_ID','APPLE_PRIVATE_KEY'])delete childEnv[name];
 log('Applying the additive customer-account schema to the existing orders database.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0002_customer_accounts.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying the additive Stripe payment-record schema.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0003_stripe_payments.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying the additive project action-plan schema.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0004_project_actions.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying the additive project-message schema.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0005_project_messages.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying the additive message-read schema.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0006_message_reads.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying the separate administration account schema.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0007_admin_accounts.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying saved project history and version protection.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0008_order_history.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying the additive transactional email outbox schema.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0009_email_notifications.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying the private limited AI-review workspace schema.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0010_ai_reviews.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying the private owner project workspace schema.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0011_private_work.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying the editable service catalog and immutable order package snapshots.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0012_service_catalog.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying short-lived customer data download authorizations.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0013_customer_exports.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying account-scoped support requests and conversation read tracking.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0014_support_requests.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying persistent owner AI controls.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0015_ai_controls.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Applying provider identities and short-lived social sign-in state.');
 await run(['d1','execute','zikap-orders','--remote','--file','./migrations/0016_social_login.sql','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Deploying the zikap API Worker with its explicit backend configuration.');
 await run(['deploy','--config','./wrangler.jsonc'],undefined,childEnv);
 log('Registering the existing build secret as an encrypted Worker runtime secret.');
 await run(['secret','bulk','--config','./wrangler.jsonc'],JSON.stringify(secrets),childEnv);
 const adminEnv={...childEnv};for(const name of ['WRANGLER_CI_OVERRIDE_NAME','WRANGLER_CI_MATCH_TAG','WRANGLER_CI_GENERATE_PREVIEW_ALIAS','WRANGLER_OUTPUT_FILE_PATH','WRANGLER_OUTPUT_FILE_DIRECTORY'])delete adminEnv[name];
 log('Deploying the separate zikap-admin application.');
 await run(['deploy','--config','./admin.wrangler.jsonc'],undefined,adminEnv);
 log('Registering the existing owner secret for the private server-to-server administration bridge.');
 await run(['secret','bulk','--config','./admin.wrangler.jsonc'],JSON.stringify({ADMIN_TOKEN:secret}),adminEnv);
 log('Worker deployment and runtime secret registration completed.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 deployWithRuntimeSecret().catch(error=>{console.error(error.message);process.exitCode=1;});
}
