'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const names={audit:'Technical SEO Starter',keywords:'Keyword Research Starter',onpage:'On-page SEO Starter',bundle:'SEO Starter Bundle'};
 const scopes={audit:'One website, up to 5 public URLs. A prioritized technical findings report and action checklist.',keywords:'25 curated keyword ideas for one topic, language and market; mapped to up to 5 pages. No live volume or difficulty data.',onpage:'Proposed metadata, content and internal-link improvements for up to 3 existing pages. No publishing or full article writing.',bundle:'Technical review of up to 5 URLs, 25 keyword ideas with a page map, and on-page briefs for up to 3 pages on the same website.'};
 const states={requested:'Request received',accepted:'Accepted',in_progress:'In progress',delivered:'Report delivered',revision_requested:'Revision requested',declined:'Declined'};
 function projectStatus(order){
  if(['requested','accepted'].includes(order.status)&&order.payment?.status==='paid')return order.payment.testMode?'Test payment confirmed':'Payment confirmed';
  return states[order.status]||order.status;
 }

 let user=null,epoch=0,listVersion=0,cursor=null,pending=null,paymentTestMode=null,detailVersion=0,requestSubmitting=false,requestChecking=false,receiptReadVersion=0,authBusy=false,authRequestVersion=0,projectsReadState='loading',projectsHaveSnapshot=false,accountTab='profile',activeView='overview';
 const revisionDrafts=window.ZikapRevisionDrafts.create();
 const intakeHandoff=window.ZikapIntake.create(location.search);
 const headerRefreshBusy=new Set();
 const projects=new Map(),requestBaseline={packageId:'audit',language:'English'};let currentCatalog=null,catalogReadVersion=0;
 const makeUUID=()=>{if(typeof crypto.randomUUID==='function')return crypto.randomUUID();const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=[...bytes].map(v=>v.toString(16).padStart(2,'0')).join('');return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);};
 const node=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=value;if(cls)n.className=cls;return n;};
 const button=(value,cls='btn ghost')=>{const b=node('button',value,cls);b.type='button';return b;};
 const reveal=el=>{el.focus({preventScroll:true});el.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});};
 const download=(filename,content)=>{const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 async function api(path,method='GET',body){
  const response=await fetch('/account-api'+path,{method,credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});
  let data;try{data=await response.json();}catch{throw new Error('The account service could not respond. Please try again.');}
  if(!response.ok){const e=new Error(data.error||'The account service is unavailable.');e.status=response.status;throw e;}return data;
 }
 const support=window.ZikapSupport.mount($('customer-support'),{role:'customer',api:(suffix,method,body)=>api('/support'+suffix,method,body),onError:sessionError});
 const profileEditor=window.ZikapProfile.mount($('profile-editor'),{api,onError:sessionError,onProfile:profile=>{if(!user)return;user.name=profile.name;user.email=profile.email;$('profile-full-name').textContent=profile.name;$('profile-email').textContent=profile.email;$('profile-monogram').textContent=profile.name.trim().slice(0,1).toUpperCase();$('profile-created-at').textContent=new Date(profile.createdAt).toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'});$('greeting').textContent='Welcome back, '+profile.name.split(/\s+/)[0]+'.';}});
 const nextSteps=window.ZikapNextSteps.mount($('customer-next-steps'),{openProject});
 const billing=window.ZikapPayments.mount($('customer-payments'),{api,openProject,onError:sessionError});
 const accountSessions=window.ZikapSessions.mount($('account-sessions-panel'),{api,onError:sessionError});
 let authLoading=null,requestLoading=null;
 function authLock(busy){authLoading?.stop();authLoading=busy?window.ZikapLoading?.start($('auth').querySelector('form:not([hidden]) button[type=submit]'),'ring'):null;authBusy=busy;for(const control of $('auth').querySelectorAll('input,button'))control.disabled=busy;}
 function clearAuthSecrets(){for(const input of $('auth').querySelectorAll('input[type=password],input[autocomplete=current-password],input[autocomplete=new-password]'))input.value='';}
 function errorText(e){return e.name==='TimeoutError'?'The request timed out. Please try again.':e.message||'Could not connect. Please try again.';}
 function hasRequestDraft(){return !!user&&(['website','pages','topic','market','goals'].some(key=>$('project-'+key).value.trim())||$('project-package').value!==requestBaseline.packageId||$('project-language').value!==requestBaseline.language||$('project-consent').checked);}
 function updateRequestDraft(){
  const text=requestSubmitting?'Submitting your request. Keep this page open until the result is confirmed.':requestChecking?'Checking your previous submission. Your form details stay here.':hasRequestDraft()?'Unsubmitted details on this page. Moving between workspace sections keeps them here. Signing out or ending your session clears them.':'Your form stays on this page as you move around your workspace. Submit it to create a project. It is not automatically saved.';
  if($('request-draft-status').textContent!==text)$('request-draft-status').textContent=text;
  $('clear-request-form').disabled=requestSubmitting||requestChecking||!hasRequestDraft();$('check-request-submission').hidden=!pending?.uncertain;$('check-request-submission').disabled=requestSubmitting||requestChecking;
 }
 function requestBusy(busy,mode='submit'){requestLoading?.stop();requestLoading=busy?window.ZikapLoading?.start($('project-form').querySelector('button[type=submit]'),'ring'):null;requestSubmitting=busy&&mode==='submit';requestChecking=busy&&mode==='check';for(const input of $('project-form').querySelectorAll('input,textarea,select,button[type=submit]'))input.disabled=busy;updateRequestDraft();}
 function resetSavedBrief(packageId){pending=null;$('project-form').reset();$('project-package').value=packageId;requestBaseline.packageId=packageId;requestBaseline.language='English';scope();}
 function resetRequestForm(){pending=null;requestBaseline.packageId='audit';requestBaseline.language='English';$('project-form').reset();$('project-package').value='audit';$('project-language').value='English';scope();updateRequestDraft();}
 $('clear-request-form').addEventListener('click',()=>{if(requestSubmitting||requestChecking||!hasRequestDraft())return;if(!confirm((pending?.uncertain?'A previous submission is still unconfirmed. ':'')+'Clear these unsubmitted form details? Any request already received by Zikap will remain in My projects.'))return;resetRequestForm();$('project-message').textContent='Form cleared. Any request already submitted remains in My projects.';$('project-website').focus();});
 addEventListener('beforeunload',event=>{if(hasRequestDraft()||requestSubmitting||revisionDrafts.has()){event.preventDefault();event.returnValue='';}});

 function authMode(mode){
  if(authBusy)return;clearAuthSecrets();$('recover-code').value='';$('recover-message').textContent='';$('reset-message').textContent='';
  ['login','register','request-reset','recover'].forEach(name=>{$(name+'-form').hidden=name!==mode;});
  $('show-login').setAttribute('aria-pressed',String(mode==='login'));$('show-register').setAttribute('aria-pressed',String(mode==='register'));
 }
 function clearIntakeURL(){const url=new URL(location.href);for(const key of ['package','website','pages'])url.searchParams.delete(key);history.replaceState(null,'',url.pathname+url.search+url.hash);}
 function applyIntakeHandoff(){const intent=intakeHandoff.take();clearIntakeURL();if(!intent)return;if(intent.packageId){$('project-package').value=intent.packageId;requestBaseline.packageId=intent.packageId;}if(intent.website)$('project-website').value=intent.website;if(intent.pages)$('project-pages').value=intent.pages;scope();if(intent.packageId||intent.website)$('project-message').textContent='Your linked selection is ready. Review the package, current price and page URLs before submitting. Nothing has been submitted or charged.';}
 function clearAccount(message,{preserveInitialSelection=false}={}){
  if(!preserveInitialSelection){intakeHandoff.clear();clearIntakeURL();}$('intake-selection-notice').hidden=!intakeHandoff.hasSelection();
  revisionDrafts.clearAll();authRequestVersion++;headerRefreshBusy.clear();activeView='overview';authLock(false);profileEditor.clear();$('profile-created-at').textContent='—';nextSteps.clear();projectsReadState='loading';projectsHaveSnapshot=false;
  support.clear();billing.clear();accountSessions.clear();$('logout').disabled=false;$('password-form').querySelector('button[type=submit]').disabled=false;$('password-message').textContent='';closeReport();$('getting-started').hidden=true;document.title='My account | Zikap';$('report-search').value='';$('report-package').value='all';$('report-sort').value='updated';$('report-results').textContent='';
  document.body.classList.remove('signed-in','sidebar-open');document.dispatchEvent(new Event('zikap-session-cleared'));user=null;epoch++;receiptReadVersion++;listVersion++;detailVersion++;pending=null;cursor=null;projects.clear();$('dashboard').hidden=true;$('logout').hidden=true;$('auth').hidden=false;
  for(const id of ['recent-projects','recent-updates','report-library','status-breakdown'])$(id).replaceChildren();$('profile-full-name').textContent='—';$('profile-email').textContent='—';$('profile-monogram').textContent='Z';setAccountTab('profile');$('greeting').textContent='Welcome back.';$('nav-unread-badge').hidden=true;$('unread-count').textContent='0';$('project-search').value='';$('project-filter').value='all';$('project-results').textContent='';$('project-list').replaceChildren();$('project-detail').replaceChildren();$('project-detail').hidden=true;
  requestBusy(false);resetRequestForm();$('project-message').textContent='';$('link-form').reset();$('link-message').textContent='';
  document.querySelectorAll('input[type=password],input[autocomplete=current-password],input[autocomplete=new-password]').forEach(input=>{input.value='';});$('app-status').textContent=message;authMode('login');
 }
 document.addEventListener('zikap-account-expired',()=>clearAccount('Your session ended. Sign in to continue.'));
 function sessionError(e){if(e.status===401){clearAccount('Your session ended. Sign in to continue.');return true;}return false;}
 async function enter(data){
  clearAuthSecrets();profileEditor.clear();$('profile-created-at').textContent='—';projects.clear();nextSteps.clear();projectsReadState='loading';projectsHaveSnapshot=false;document.body.classList.add('signed-in');user=data.user;epoch++;pending=null;billing.clear();accountSessions.clear();$('auth').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;$('app-status').textContent='Signed in. Your projects are available below.';
  $('profile-full-name').textContent=user.name;$('profile-email').textContent=user.email;$('profile-monogram').textContent=user.name.trim().slice(0,1).toUpperCase();setAccountTab('profile');$('greeting').textContent='Welcome back, '+user.name.split(/\s+/)[0]+'.';applyIntakeHandoff();$('intake-selection-notice').hidden=true;setView();updateRequestDraft();document.dispatchEvent(new Event('zikap-session-ready'));
  await loadProjects();
  const params=new URLSearchParams(location.search),id=params.get('order');
  if(params.get('payment')==='return'&&/^[a-f0-9-]{36}$/.test(id||'')){try{await api('/orders/'+id+'/payment-status','POST',{});await loadProjects();await openProject(id);}catch(e){$('projects-message').textContent='Check your project payment status. '+errorText(e);}}
  if(params.get('payment')==='cancel')$('projects-message').textContent='Checkout was closed. Open your project to check its current payment status.';
 }
 function requestFields(){return {packageId:$('project-package').value,...Object.fromEntries(['website','pages','topic','language','market','goals'].map(key=>[key,$('project-'+key).value])),consent:$('project-consent').checked};}
 for(const key of ['website','pages','topic','language','market','goals']){const input=$('project-'+key),message=node('p','','request-field-error');message.id=input.id+'-error';message.hidden=true;input.setAttribute('aria-describedby',[input.getAttribute('aria-describedby'),message.id].filter(Boolean).join(' '));input.after(message);}
 const pageHint=node('p','','tiny');pageHint.id='project-pages-hint';$('project-pages').before(pageHint);$('project-pages').setAttribute('aria-describedby','project-pages-hint project-pages-error');
 function requestReadiness(){
  const data=requestFields(),validation=window.ZikapRequestValidation.check(data),errors=validation.errors;
  for(const key of ['website','pages','topic','language','market','goals']){const input=$('project-'+key),message=$(input.id+'-error'),error=errors[key]||'';input.setCustomValidity(error);const show=!!error&&!!input.value;message.textContent=show?error:'';message.hidden=!show;if(show)input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid');}
  pageHint.textContent=validation.pageCount+' / '+validation.pageLimit+' page URLs supplied. '+(data.packageId==='keywords'?'Optional reference pages for keyword mapping. ':'At least one page is required. ')+'Use the same protocol, hostname and port as the website URL.';
  const items=[['Current package and price loaded',!!currentCatalog?.find(s=>s.id===data.packageId)],['Website and scoped pages',!errors.website&&!errors.pages],['Topic and target audience',!errors.topic&&!errors.language&&!errors.market],['Goals and consent',!errors.goals&&!errors.consent]];
  const box=$('request-readiness');box.replaceChildren();for(const [label,ready]of items){const row=node('div','','readiness-item'+(ready?' ready':''));row.append(node('span',ready?'Done':'To do','readiness-state'),node('span',label));box.append(row);}
  updateRequestDraft();return validation;
 }
 $('project-form').addEventListener('input',requestReadiness);$('project-form').addEventListener('change',requestReadiness);
 function scope(){$('project-payment-confirm').checked=false;const value=$('project-package').value,item=currentCatalog?.find(s=>s.id===value);$('package-scope').textContent=item?item.title+' / $'+item.price+' USD / one-time. '+item.description+' '+scopes[value]:'Current package price is unavailable. Load package details before submitting.';$('project-page-limit').textContent=value==='onpage'?'(up to 3)':'(up to 5)';$('project-pages').required=value!=='keywords';$('project-topic').required=['keywords','bundle'].includes(value);requestReadiness();}
 async function loadCatalog(){const version=++catalogReadVersion;currentCatalog=null;scope();try{const response=await fetch('/catalog',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error();const data=await response.json();if(!window.ZikapRequestValidation.validCatalog(data.services))throw Error();if(version!==catalogReadVersion)return;currentCatalog=data.services;}catch{if(version!==catalogReadVersion)return;currentCatalog=null;}for(const id of Object.keys(names)){const item=currentCatalog?.find(s=>s.id===id);$('project-package').querySelector('option[value="'+id+'"]').textContent=item?item.title+' / $'+item.price+' USD':names[id]+' / Price unavailable';}scope();}
 const reloadCatalog=button('Reload current package details');reloadCatalog.addEventListener('click',loadCatalog);$('package-scope').after(reloadCatalog);loadCatalog();
 $('intake-selection-notice').hidden=!intakeHandoff.hasSelection();scope();$('project-package').addEventListener('change',scope);
 ['login','register'].forEach(mode=>$('show-'+mode).addEventListener('click',()=>authMode(mode)));$('show-recover').addEventListener('click',()=>{$('reset-email').value=$('login-email').value;authMode('request-reset');$('reset-email').focus();});$('back-login').addEventListener('click',()=>authMode('login'));
 $('reset-back').addEventListener('click',()=>authMode('login'));
 $('request-another').addEventListener('click',()=>{authMode('request-reset');$('reset-email').focus();});
 $('request-reset-form').addEventListener('submit',async event=>{
  event.preventDefault();
  if(authBusy)return;
  const email=$('reset-email').value.trim(),version=++authRequestVersion;
  authLock(true);$('reset-message').textContent='Requesting a code…';
  try{
   await api('/request-reset','POST',{email});
   if(version!==authRequestVersion)return;
   authLock(false);authMode('recover');
   $('reset-instructions').textContent='If an account uses '+email+', a code will arrive in its inbox. Check spam too. The code expires in 10 minutes.';
   $('recover-code').focus();
  }catch(error){if(version===authRequestVersion)$('reset-message').textContent=errorText(error);}
  finally{if(version===authRequestVersion)authLock(false);}
 });
 $('recover-form').addEventListener('submit',async event=>{
  event.preventDefault();
  if(authBusy)return;
  const email=$('reset-email').value.trim(),version=++authRequestVersion;
  authLock(true);$('recover-message').textContent='Resetting password…';
  try{
   await api('/recover','POST',{email,code:$('recover-code').value.trim(),password:$('recover-password').value});
   if(version!==authRequestVersion)return;
   authLock(false);authMode('login');$('login-email').value=email;
   $('login-message').textContent='Password updated. Sign in with your new password.';$('login-password').focus();
  }catch(error){if(version===authRequestVersion)$('recover-message').textContent=errorText(error);}
  finally{if(version===authRequestVersion)authLock(false);}
 });
 for(const mode of ['login','register']){
  $(mode+'-form').addEventListener('submit',async event=>{
   event.preventDefault();if(authBusy)return;const version=++authRequestVersion,message=$(mode+'-message');
   const body={email:$(mode+'-email').value,password:$(mode+'-password').value};
   if(mode==='register'){body.name=$('register-name').value;body.consent=$('register-consent').checked;}
   authLock(true);message.textContent=mode==='register'?'Creating your account…':'Checking your details…';
   try{const data=await api('/'+mode,'POST',body);if(version!==authRequestVersion)return;message.textContent='';await enter(data);}
   catch(e){if(version===authRequestVersion)message.textContent=errorText(e)+(mode==='register'&&!e.status?' If a request may have reached the server, try signing in before registering again.':'');}
   finally{if(version===authRequestVersion){authLock(false);clearAuthSecrets();}}
  });
 }
 $('logout').addEventListener('click',async()=>{const drafts=[hasRequestDraft()?'project request':null,support.hasDraft()?'support message':null,profileEditor.hasDraft()?'profile name':null,revisionDrafts.has()?'clarification request':null].filter(Boolean);if(drafts.length&&!confirm('Sign out and clear your '+drafts.join(' and ')+' draft? Any project request already received remains in My projects.'))return;const b=$('logout');b.disabled=true;$('workspace-logout').disabled=true;try{await api('/logout','POST',{});clearAccount('Signed out. Your projects remain in your account.');}catch(e){$('app-status').textContent='Could not confirm sign-out. '+errorText(e);}finally{b.disabled=false;$('workspace-logout').disabled=false;}});
 function setAccountTab(value){
  if(!['profile','security','data'].includes(value))return;accountTab=value;
  for(const key of ['profile','security','data']){const selected=key===value;$(key==='profile'?'account-profile-panel':key==='security'?'account-security-panel':'account-data-panel').hidden=!selected;const tab=$('account-tab-'+key);tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;}
  if(value==='security'&&user)accountSessions.ensureLoaded();if(value==='profile'&&user&&!$('my-account').hidden)profileEditor.ensureLoaded();updateWorkspaceRefresh();
 }
 document.querySelectorAll('[data-account-tab]').forEach(tab=>{tab.addEventListener('click',()=>setAccountTab(tab.dataset.accountTab));tab.addEventListener('keydown',event=>{const keys=['profile','security','data'],index=keys.indexOf(tab.dataset.accountTab);let next;if(event.key==='ArrowRight')next=(index+1)%3;else if(event.key==='ArrowLeft')next=(index+2)%3;else if(event.key==='Home')next=0;else if(event.key==='End')next=2;else return;event.preventDefault();setAccountTab(keys[next]);$('account-tab-'+keys[next]).focus();});});
 document.querySelectorAll('[data-account-open],[data-account-target]').forEach(control=>control.addEventListener('click',()=>{if(control.dataset.accountOpen)setAccountTab(control.dataset.accountOpen);const target=$(control.dataset.accountTarget);if(target){target.tabIndex=target.matches('input,button')?target.tabIndex:-1;reveal(target);}else $('account-tab-'+control.dataset.accountOpen).focus();}));
 document.querySelectorAll('[data-support-topic]').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();if(!user)return;setView('support');support.startRequest(link.dataset.supportTopic);}));
 const views={payments:'Payments',support:'Help & support','ai-review':'AI website review',performance:'Search performance',overview:'Overview',projects:'My projects',reports:'Report library','new-project':'New request','free-tools':'SEO tools','link-project':'Link a receipt','my-account':'My account'};
 function setView(preferred){
  if(!user)return;const key=preferred||location.hash.slice(1),view=key==='account-security'?'my-account':Object.hasOwn(views,key)?key:'overview';if(key==='account-security'){setAccountTab('security');history.replaceState(null,'','#my-account');}
  if(view!==activeView)detailVersion++;activeView=view;document.querySelectorAll('.workspace-view').forEach(section=>{section.hidden=section.id!==view;});
  document.querySelectorAll('[data-view]').forEach(link=>{if(link.dataset.view===view)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});
  if(view==='support')support.ensureLoaded();if(view==='payments')billing.ensureLoaded();if(view==='my-account'&&accountTab==='security')accountSessions.ensureLoaded();if(view==='my-account'&&accountTab==='profile')profileEditor.ensureLoaded();
  if(preferred)history.replaceState(null,'','#'+view);$('view-title').textContent=views[view];document.title=views[view]+' | Zikap';document.body.classList.remove('sidebar-open');$('workspace-menu').setAttribute('aria-expanded','false');updateWorkspaceRefresh();
 }
 addEventListener('hashchange',()=>{setView();if(user){const key=location.hash.slice(1);if(Object.hasOwn(views,key))$(key).focus({preventScroll:true});}});
 document.querySelectorAll('[data-view]').forEach(link=>link.addEventListener('click',()=>{if(link.dataset.view==='my-account')setAccountTab('profile');if(location.hash===link.getAttribute('href'))setView(link.dataset.view);}));
 $('workspace-menu').addEventListener('click',()=>{const open=document.body.classList.toggle('sidebar-open');$('workspace-menu').setAttribute('aria-expanded',String(open));});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){document.body.classList.remove('sidebar-open');$('workspace-menu').setAttribute('aria-expanded','false');}});
 $('workspace-logout').addEventListener('click',()=>{if(!$('logout').disabled)$('logout').click();});
 function websiteLabel(order){try{return new URL(order.website).hostname;}catch{return order.website;}}
 function projectRow(order,compact=false){
  const card=node('article','','project-card'+(compact?' compact':'')),identity=node('div','','project-identity'),mark=node('span',(websiteLabel(order)||'W').slice(0,1).toUpperCase(),'website-mark'),text=node('div','');
  text.append(node('h3',websiteLabel(order)),node('p',order.packageTitle||names[order.packageId]||order.packageId));if(order.unreadMessages>0)text.append(node('span',order.unreadMessages+' unread message'+(order.unreadMessages===1?'':'s'),'unread-tag'));identity.append(mark,text);
  const status=node('span',projectStatus(order),'status status-'+order.status),meta=node('div','','project-meta');meta.append(node('strong','$'+order.price+' USD'),node('span',new Date(order.createdAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})));
  const open=button('View project');open.setAttribute('aria-label','View project for '+websiteLabel(order));open.addEventListener('click',()=>openProject(order.id));card.append(identity,status,meta,open);return card;
 }
 function renderNextSteps(){nextSteps.render([...projects.values()],{state:projectsReadState,hasMore:!!cursor});if(!projectsHaveSnapshot){for(const id of ['project-count','active-count','report-count','unread-count','report-percentage'])$(id).textContent='—';$('report-ring').style.setProperty('--report-percent','0%');}}
 function renderOverview(){
  renderNextSteps();
  const all=[...projects.values()],recent=$('recent-projects'),updates=$('recent-updates'),library=$('report-library');$('getting-started').hidden=all.length>0||!!cursor;recent.replaceChildren();updates.replaceChildren();library.replaceChildren();
  all.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,4).forEach(order=>recent.append(projectRow(order,true)));
  const reports=all.filter(o=>o.report);renderReports();
  all.slice().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,3).forEach(order=>{const item=node('article','','update-item'),dot=node('span','','update-dot'),content=node('div','');content.append(node('strong',websiteLabel(order)),node('p',order.note||nextStep(order)),node('small',(projectStatus(order))+' · '+new Date(order.updatedAt).toLocaleDateString()));item.append(dot,content);updates.append(item);});
  const empty=(title,text)=>{const box=node('div','','dashboard-empty');box.append(node('span','','empty-emblem'),node('h3',title),node('p',text));const link=node('a','Start a project','btn');link.href='#new-project';box.append(link);return box;};
  if(!all.length){recent.append(empty('Your first project starts here.','Choose a focused package and tell us what you want to improve.'));updates.append(node('p','Project updates will appear after you submit a request.','empty-copy'));}
  const unreadKnown=all.every(o=>Number.isInteger(o.unreadMessages)),unreadTotal=all.reduce((n,o)=>n+(o.unreadMessages||0),0);$('unread-count').textContent=unreadKnown?String(unreadTotal):'—';$('nav-unread-badge').textContent=String(unreadTotal);$('nav-unread-badge').hidden=!unreadTotal;const percentage=all.length?Math.round(reports.length/all.length*100):0;$('report-percentage').textContent=percentage+'%';$('report-ring').style.setProperty('--report-percent',percentage+'%');
  const breakdown=$('status-breakdown');breakdown.replaceChildren();for(const [key,label]of [['requested','Order preparation'],['active','Accepted / in progress'],['delivered','Delivered'],['declined','Declined']]){const count=all.filter(o=>key==='active'?['accepted','in_progress','revision_requested'].includes(o.status):o.status===key).length,row=node('div','','breakdown-row');row.append(node('span',label),node('strong',String(count)));breakdown.append(row);}
 }
 function closeReport(){window.ZikapReports.close();}
 function readReport(order){if(!user||!order.report)return;window.ZikapReports.open({...order,packageTitle:order.packageTitle||names[order.packageId]||order.packageId},{status:projectStatus(order)});}
 function renderReports(){
  const all=[...projects.values()].filter(o=>o.report),query=$('report-search').value.trim().toLowerCase(),packageId=$('report-package').value,sort=$('report-sort').value;
  const visible=all.filter(o=>(packageId==='all'||o.packageId===packageId)&&[o.website,o.packageTitle,names[o.packageId],o.packageId,o.id,o.topic].join(' ').toLowerCase().includes(query));
  visible.sort((a,b)=>sort==='website'?websiteLabel(a).localeCompare(websiteLabel(b))||a.id.localeCompare(b.id):b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));
  const library=$('report-library');library.replaceChildren();
  for(const order of visible){const card=node('article','','report-card');card.append(node('span','SPECIALIST REPORT','eyebrow'),node('h2',order.packageTitle||names[order.packageId]||order.packageId),node('p',order.website),node('span',projectStatus(order),'status status-'+order.status),node('p','Project updated '+new Date(order.updatedAt).toLocaleDateString(),'tiny'));
   const actions=node('div','','actions'),read=button('Read report','btn'),save=button('Download text'),project=button('View project');read.addEventListener('click',()=>readReport(order));save.addEventListener('click',()=>download('zikap-report-'+order.id+'.txt',order.report));project.addEventListener('click',()=>openProject(order.id));actions.append(read,save,project);card.append(actions);library.append(card);}
  if(!visible.length){const empty=node('div','','dashboard-empty');empty.append(node('h2',all.length?'No matching reports.':'Your reports will live here.'),node('p',all.length?'Try another website, project ID or package.':'A specialist report appears here once it is added to your project.'));library.append(empty);}
  $('report-results').textContent='Showing '+visible.length+' of '+all.length+' reports from '+projects.size+' loaded projects.'+(cursor?' Older projects are available.':'');$('more-reports').hidden=!cursor;
 }
 $('report-search').addEventListener('input',renderReports);$('report-package').addEventListener('change',renderReports);$('report-sort').addEventListener('change',renderReports);
 $('clear-report-filters').addEventListener('click',()=>{$('report-search').value='';$('report-package').value='all';$('report-sort').value='updated';renderReports();$('report-search').focus();});
 $('more-reports').addEventListener('click',()=>loadProjects(true));
 function nextStep(order){
  if(order.status==='requested')return ['paid','partially_refunded'].includes(order.payment?.status)?'Payment confirmed. Follow project updates for the work schedule and any questions about your brief.':order.payment?.status==='refunded'?'Your payment was refunded. Check the latest update before arranging more work.':'Review your saved package and continue directly to Stripe checkout below.';
  if(order.status==='accepted')return order.payment?.available&&!['paid','partially_refunded','refunded'].includes(order.payment.status)?'Continue directly to Stripe checkout in the payment section below.':'Your request is accepted. Check the latest update for agreed timing and the next arrangement.';
  if(order.status==='in_progress')return 'Your specialist review is in progress. Check the latest update for timing and any questions.';
  if(order.status==='revision_requested')return 'Your clarification request is with the specialist. The current report remains available while you wait for an update.';
  if(order.status==='delivered')return order.revisionUsed?'Read the latest report and update. Your included clarification has already been requested.':'Read and download your report. You can request one clarification within the original agreed scope.';
  return 'Read the latest update for the reason this request was declined. A different scope needs a new request.';
 }
 let projectLayout='list';
 function renderProjects(){
  const list=$('project-list');list.replaceChildren();list.classList.toggle('board-view',projectLayout==='board');const matched=[];let active=0,delivered=0,shown=0;const query=$('project-search').value.trim().toLowerCase(),filter=$('project-filter').value;
  for(const order of projects.values()){
   if(['requested','accepted','in_progress','revision_requested'].includes(order.status))active++;if(order.report)delivered++;
   const isActive=['requested','accepted','in_progress','revision_requested'].includes(order.status);
   if(query&&![order.website,order.packageTitle,names[order.packageId],order.packageId,order.topic,order.id].join(' ').toLowerCase().includes(query))continue;
   if(filter!=='all'&&!(filter==='active'?isActive:filter==='reports'?!!order.report:filter==='unread'?order.unreadMessages>0:order.status===filter))continue;
   shown++;
   matched.push(order);
  }
  if(projectLayout==='board'&&matched.length){
   for(const [label,statuses] of [['Order preparation',['requested']],['In progress',['accepted','in_progress','revision_requested']],['Delivered',['delivered']],['Closed',['declined']]]){
    const column=node('section','','board-column'),heading=node('h3',label),orders=matched.filter(order=>statuses.includes(order.status));heading.append(node('span',String(orders.length)));column.append(heading);orders.forEach(order=>column.append(projectRow(order)));if(!orders.length)column.append(node('p','No matching projects','empty'));list.append(column);
   }
  }else matched.forEach(order=>list.append(projectRow(order)));
  if(!projects.size)list.append(node('p','No projects yet. Choose New request to start a project, or link an earlier receipt.','empty'));
  if(projects.size&&!shown)list.append(node('p','No loaded projects match these filters. Clear filters or load older projects.','empty'));
  $('project-results').textContent='Showing '+shown+' of '+projects.size+' loaded projects'+(cursor?'. Older projects are available below.':'.');
  renderOverview();$('project-count').textContent=String(projects.size);$('active-count').textContent=String(active);$('report-count').textContent=String(delivered);$('more-projects').hidden=!cursor;
 }
 async function loadProjects(more=false){
  if(!user)return;const version=++listVersion,currentEpoch=epoch;const loading=window.ZikapLoading?.start($('projects-message'),'grid');$('projects-message').textContent='Loading your projects…';$('refresh-projects').disabled=true;$('more-projects').disabled=true;$('more-reports').disabled=true;projectsReadState='loading';updateWorkspaceRefresh();renderNextSteps();
  try{const data=await api('/orders'+(more&&cursor?'?before='+encodeURIComponent(cursor):''));if(currentEpoch!==epoch||version!==listVersion)return;if(!more)projects.clear();for(const order of data.orders)projects.set(order.id,order);cursor=data.next;projectsHaveSnapshot=true;projectsReadState='ready';renderProjects();updateWorkspaceRefresh();$('projects-message').textContent='Your project list is up to date.';}
  catch(e){if(currentEpoch===epoch&&version===listVersion&&!sessionError(e)){projectsReadState='error';renderNextSteps();$('projects-message').textContent=errorText(e);updateWorkspaceRefresh();}}
  finally{loading?.stop();if(currentEpoch===epoch&&version===listVersion){$('refresh-projects').disabled=false;$('more-projects').disabled=false;$('more-reports').disabled=false;updateWorkspaceRefresh();}}
 }
 function refreshContext(){
  if(activeView==='my-account'){
   if(accountTab==='profile')return {key:'profile',label:'Saved profile details',run:()=>profileEditor.refresh()};
   if(accountTab==='security')return {key:'sessions',label:'Session dates',run:()=>accountSessions.refresh()};
   return null;
  }
  if(activeView==='payments')return {key:'payments',label:'Saved payment records',run:()=>billing.refresh()};
  if(activeView==='support')return {key:'support',label:'Support request list',run:()=>support.load()};
  if(['overview','projects','reports'].includes(activeView))return {key:'projects',label:'Projects',run:()=>loadProjects()};
  return null;
 }
 function updateWorkspaceRefresh(){const context=refreshContext(),refresh=$('workspace-refresh'),status=$('workspace-sync');refresh.hidden=status.hidden=!context;if(!context){refresh.removeAttribute('aria-label');return;}const busy=headerRefreshBusy.has(context.key);refresh.setAttribute('aria-label','Refresh '+context.label.toLowerCase());refresh.title='Refresh '+context.label.toLowerCase();refresh.disabled=busy||(context.key==='projects'&&projectsReadState==='loading');status.textContent=busy?'Refreshing '+context.label.toLowerCase()+'…':context.key==='projects'?(projectsReadState==='loading'?'Updating projects…':projectsReadState==='error'?'Could not refresh projects. Try Refresh.':'Projects up to date'):context.label;}
 $('workspace-refresh').addEventListener('click',async()=>{const context=refreshContext();if(!user||!context||headerRefreshBusy.has(context.key))return;const current=epoch;headerRefreshBusy.add(context.key);updateWorkspaceRefresh();try{await context.run();}finally{if(current===epoch){headerRefreshBusy.delete(context.key);updateWorkspaceRefresh();}}});
 for(const layout of ['list','board'])$('project-'+layout+'-view').addEventListener('click',()=>{projectLayout=layout;for(const item of ['list','board'])$('project-'+item+'-view').setAttribute('aria-pressed',String(item===layout));renderProjects();});
 $('project-search').addEventListener('input',renderProjects);$('project-filter').addEventListener('change',renderProjects);$('clear-project-filters').addEventListener('click',()=>{$('project-search').value='';$('project-filter').value='all';renderProjects();$('project-search').focus();});
 $('refresh-projects').addEventListener('click',()=>loadProjects());$('more-projects').addEventListener('click',()=>loadProjects(true));
 function mountActionPlan(host,order){
  const currentEpoch=epoch,alive=()=>currentEpoch===epoch&&host.isConnected;
  let tasks=[],editing=null,creation=null,busy=false;
  const labels={planned:'Planned',doing:'In progress',done:'Done',archived:'Archived'},priorityLabels={high:'High priority',medium:'Medium priority',low:'Low priority'};
  const heading=node('div','','surface-heading'),headingText=node('div',''),reload=button('Refresh actions');headingText.append(node('h3','Your SEO action plan'),node('p','Turn your report recommendations into work you can track.'));heading.append(headingText,reload);
  const intro=node('p','These are your manually managed tasks. Saving or marking a task done does not change your website, verify a fix or change the specialist’s project status.','tiny');
  const summary=node('div','','action-summary'),count=node('strong','0 of 0 completed'),bar=document.createElement('progress');bar.max=1;bar.value=0;bar.setAttribute('aria-label','Completed actions');summary.append(count,bar);
  const message=node('p','Loading saved actions…');message.setAttribute('role','status');
  const layout=node('div','','action-plan-layout'),listSide=node('div',''),filters=node('div','','action-filters'),filter=document.createElement('select'),search=document.createElement('input'),list=node('div','','action-list');
  search.type='search';search.placeholder='Find an action';search.maxLength=200;search.setAttribute('aria-label','Find an action');filter.setAttribute('aria-label','Action status');for(const [value,label]of [['active','All active actions'],...Object.entries(labels)]){const option=node('option',label);option.value=value;filter.append(option);}filters.append(search,filter);listSide.append(filters,list);
  const form=document.createElement('form');form.className='action-editor';const formTitle=node('h4','Add an action'),inputs={};
  function field(key,label,tag,max){const input=document.createElement(tag),id='action-'+key+'-'+order.id,l=node('label',label);input.id=id;l.htmlFor=id;if(max)input.maxLength=max;inputs[key]=input;form.append(l,input);return input;}
  form.append(formTitle);field('title','Action title','input',200).required=true;field('pageUrl','Page URL (optional)','input',500).type='url';inputs.pageUrl.placeholder=order.website;
  for(const [key,label,choices]of [['priority','Priority',priorityLabels],['status','Status',labels]]){const select=field(key,label,'select');for(const [value,text]of Object.entries(choices)){const option=node('option',text);option.value=value;select.append(option);}}
  field('notes','Your notes (optional)','textarea',2000).rows=3;const controls=node('div','','actions'),save=node('button','Save action','btn'),cancel=button('Cancel edit');save.type='submit';cancel.hidden=true;controls.append(save,cancel);form.append(controls,node('p','Changes are saved only when you choose Save action. Up to 100 tasks per project, including archived tasks.','tiny'));
  layout.append(listSide,form);const exportButton=button('Download action plan'),footer=node('div','','actions');footer.append(exportButton);host.append(heading,intro,summary,message,layout,footer);
  function body(){return Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value.trim()]));}
  function reset(){editing=null;creation=null;form.reset();inputs.priority.value='medium';inputs.status.value='planned';formTitle.textContent='Add an action';save.textContent='Save action';cancel.hidden=true;}
  function lock(value){busy=value;for(const input of Object.values(inputs))input.disabled=value;save.disabled=value;reload.disabled=value;cancel.disabled=value;list.querySelectorAll('button').forEach(b=>b.disabled=value);}
  function failure(error){if(!alive())return;if(!sessionError(error))message.textContent=errorText(error);}
  async function change(task,status){if(busy)return;lock(true);message.textContent='Saving action status…';try{const result=await api('/orders/'+order.id+'/actions/'+task.id,'PATCH',{...task,status});if(!alive())return;tasks=tasks.map(t=>t.id===task.id?result.action:t);render();message.textContent='Action status saved to your account.';}catch(e){failure(e);}finally{if(alive())lock(false);}}
  function render(){
   const active=tasks.filter(t=>t.status!=='archived'),done=active.filter(t=>t.status==='done').length;count.textContent=done+' of '+active.length+' active actions completed';bar.max=active.length||1;bar.value=done;exportButton.disabled=!tasks.length;
   const query=search.value.trim().toLowerCase(),visible=tasks.filter(t=>(filter.value==='active'?t.status!=='archived':t.status===filter.value)&&[t.title,t.pageUrl,t.notes].join(' ').toLowerCase().includes(query)).sort((a,b)=>({high:0,medium:1,low:2}[a.priority]-{high:0,medium:1,low:2}[b.priority])||a.createdAt.localeCompare(b.createdAt));list.replaceChildren();
   for(const task of visible){const card=node('article','','action-card'),tags=node('div','','action-tags');tags.append(node('span',priorityLabels[task.priority],'priority priority-'+task.priority),node('span',labels[task.status],'status'));card.append(tags,node('h4',task.title));if(task.pageUrl)card.append(node('p',task.pageUrl,'action-page'));if(task.notes)card.append(node('p',task.notes,'action-notes'));const buttons=node('div','','actions'),edit=button('Edit'),move=button(task.status==='done'?'Reopen':task.status==='archived'?'Restore':'Mark done'),archive=button('Archive');
    edit.addEventListener('click',()=>{if(busy)return;editing=task;creation=null;for(const key of Object.keys(inputs))inputs[key].value=task[key];formTitle.textContent='Edit action';save.textContent='Save changes';cancel.hidden=false;inputs.title.focus();});move.addEventListener('click',()=>change(task,['done','archived'].includes(task.status)?'planned':'done'));archive.addEventListener('click',()=>change(task,'archived'));buttons.append(edit,move);if(task.status!=='archived')buttons.append(archive);for(const b of buttons.children)b.disabled=busy;card.append(buttons);list.append(card);}
   if(!visible.length)list.append(node('p',tasks.length?'No actions match this view. Change the search or status filter.':'No saved actions yet. Add your first task from your report or your own plan.','empty'));
  }
  async function load(){if(busy)return;lock(true);message.textContent='Loading saved actions…';try{const result=await api('/orders/'+order.id+'/actions');if(!alive())return;tasks=result.actions;render();message.textContent='Action plan is up to date.';}catch(e){failure(e);}finally{if(alive())lock(false);}}
  form.addEventListener('submit',async event=>{event.preventDefault();if(busy)return;lock(true);message.textContent='Saving your action…';const values=body(),fingerprint=JSON.stringify(values);try{let result;if(editing)result=await api('/orders/'+order.id+'/actions/'+editing.id,'PATCH',{...values,version:editing.version});else{if(!creation||creation.fingerprint!==fingerprint)creation={fingerprint,id:makeUUID()};result=await api('/orders/'+order.id+'/actions','POST',{...values,requestId:creation.id});}if(!alive())return;const found=tasks.some(t=>t.id===result.action.id);tasks=found?tasks.map(t=>t.id===result.action.id?result.action:t):[...tasks,result.action];reset();render();message.textContent='Action saved to your account.';}catch(e){failure(e);}finally{if(alive())lock(false);}});
  cancel.addEventListener('click',reset);reload.addEventListener('click',load);search.addEventListener('input',render);filter.addEventListener('change',render);
  exportButton.addEventListener('click',()=>{if(!tasks.length)return;download('zikap-actions-'+order.id+'.txt',['Zikap / Your manual SEO action plan','Project: '+order.id,'Website: '+order.website,'Exported: '+new Date().toISOString(),'These are customer-managed tasks, not verified fixes or a payment receipt.',...tasks.map((task,i)=>[(i+1)+'. '+task.title,'Status: '+labels[task.status],'Priority: '+priorityLabels[task.priority],'Page: '+(task.pageUrl||'Not specified'),'Notes: '+(task.notes||'None'),'Last saved: '+task.updatedAt].join('\n'))].join('\n\n'));});
  reset();render();load();
 }
 function detail(order,{directCheckout=false}={}){
  let beginCheckout=null;
  detailVersion++;setView('projects');const box=$('project-detail');box.replaceChildren(node('span',projectStatus(order),'status'),node('h2',order.packageTitle||names[order.packageId]||order.packageId),node('p','Order '+order.id,'tiny'),node('p','Last updated '+new Date(order.updatedAt).toLocaleString(),'tiny'));
  const controls=node('div','','actions'),refresh=button('Refresh this project'),saveBrief=button('Download request summary'),jumpActions=button('Open action plan'),jumpMessages=button('Open messages'),close=button('Close project');
  const projectEpoch=epoch,projectAlive=()=>epoch===projectEpoch&&controls.isConnected&&!box.hidden&&activeView==='projects',projectAction=()=>{const version=detailVersion;return ()=>projectAlive()&&detailVersion===version;};
  refresh.addEventListener('click',()=>openProject(order.id));close.addEventListener('click',()=>{detailVersion++;box.hidden=true;box.replaceChildren();$('refresh-projects').focus();});
  saveBrief.addEventListener('click',()=>download('zikap-request-'+order.id+'.txt',['Zikap project request','Order ID: '+order.id,'Package: '+(order.packageTitle||names[order.packageId]),'Price: $'+order.price+' USD','Current status: '+(projectStatus(order)),'Updated: '+order.updatedAt,'Website: '+order.website,'Scope: '+scopes[order.packageId],'Pages: '+(order.pages||[]).join('\n'),'Topic: '+(order.topic||'Not supplied'),'Language: '+order.language,'Market: '+order.market,'Your goals: '+order.goals,'Latest update: '+(order.note||'No specialist update yet.'),'Next step: '+nextStep(order),'This is a request summary, not a payment receipt.'].join('\n\n')));
  jumpActions.addEventListener('click',()=>{const target=box.querySelector('.project-action-plan');if(target)reveal(target);});jumpMessages.addEventListener('click',()=>{const target=box.querySelector('.project-thread');if(target)reveal(target);});controls.append(refresh,saveBrief,jumpActions,jumpMessages,close);box.append(controls);
  const fulfillmentHost=node('section','');box.append(fulfillmentHost);window.ZikapFulfillment.mount(fulfillmentHost,order);
  const info=node('dl','');for(const [title,value] of [['Website',order.website],['Package summary',order.packageDescription],['Scope',scopes[order.packageId]||''],['Pages',(order.pages||[]).join('\n')||'No pages supplied'],['Topic',order.topic||'Not supplied'],['Language',order.language],['Market',order.market],['Your goals',order.goals]]){info.append(node('dt',title),node('dd',value||''));}box.append(info);
  box.append(node('h3','Latest project update'),node('p',order.note||'No specialist update yet. '+nextStep(order)));
  const activity=node('details','','project-activity'),activityTitle=node('summary','Recent project activity'),activityList=node('ol','','activity-list'),activityMessage=node('p','','tiny'),activityRefresh=button('Load recent activity');
  activityMessage.setAttribute('role','status');activity.append(activityTitle,node('p','Saved project states, newest first. Up to 20 previous states are retained. A repeated status can mean a report or update was edited. This is not a complete work log.','tiny'),activityRefresh,activityMessage,activityList);box.append(activity);
  const activityEpoch=epoch;let activityBusy=false;
  activityRefresh.addEventListener('click',async()=>{
   if(activityBusy)return;activityBusy=true;activityRefresh.disabled=true;activityMessage.textContent='Loading recent activity…';
   const alive=()=>epoch===activityEpoch&&activity.isConnected;
   try{const data=await api('/orders/'+order.id+'/activity');if(!alive())return;activityList.replaceChildren();
    for(const item of data.activity){const entry=node('li','','activity-entry'),stamp=document.createElement('time');stamp.dateTime=item.savedAt;stamp.textContent=new Date(item.savedAt).toLocaleString();entry.append(node('strong',states[item.status]||item.status),node('span',item.current?'Latest saved state':'Previous saved state','tiny'),stamp);activityList.append(entry);}
    activityMessage.textContent='Saved states loaded. Dates show when each state was saved; they do not confirm when work began.';activityRefresh.textContent='Refresh recent activity';
   }catch(e){if(alive()&&!sessionError(e))activityMessage.textContent=errorText(e);}
   finally{if(alive()){activityBusy=false;activityRefresh.disabled=false;}}
  });
  const payment=order.payment||{available:false,status:'unpaid'},paymentBox=node('section','','payment-panel');paymentBox.append(node('h3','Payment'));const policyNote=node('p','','tiny');policyNote.append('Review the service scope and ',Object.assign(document.createElement('a'),{href:'https://mirkhel1380.github.io/Zikap/refunds.html',target:'_blank',rel:'noopener',textContent:'cancellation and refund policy'}),' before paying. Zikap is operated by Highlink LLC.');paymentBox.append(policyNote);
  const paidLabels={paid:'Payment confirmed',partially_refunded:'Partially refunded',refunded:'Refunded'};
  if(paidLabels[payment.status])paymentBox.append(node('p',paidLabels[payment.status]+(payment.testMode?' (Stripe test mode; no real charge)':'')));
  else if(!payment.available)paymentBox.append(node('p','Online checkout is not enabled yet. Sending a project request does not charge you.'));
  else if(!order.checkoutEligible)paymentBox.append(node('p','Checkout is unavailable for this project status. Read the latest update or contact support.'));
  else{
   paymentBox.append(node('p',(payment.status==='pending'?'An existing checkout is pending. ':'')+'One-time payment: $'+order.price+' USD. Payment details are entered on Stripe’s hosted checkout page.'));
   if(payment.testMode===true||paymentTestMode===true)paymentBox.append(node('p','TEST MODE / No real payment will be collected.','note'));
   const label=node('label','','check'),check=document.createElement('input');check.type='checkbox';check.id='pay-confirm-'+order.id;label.htmlFor=check.id;label.append(check,node('span','I confirm the package scope and the $'+order.price+' USD amount.'));
   const pay=button('Continue to Stripe checkout','btn'),message=node('p','');let checkoutBusy=false;pay.disabled=true;message.setAttribute('role','status');check.addEventListener('change',()=>{pay.disabled=checkoutBusy||!check.checked;});
   pay.addEventListener('click',async()=>{if(checkoutBusy||!check.checked||!projectAlive())return;const alive=projectAction();checkoutBusy=true;const loading=window.ZikapLoading?.start(pay,'ring');pay.disabled=true;check.disabled=true;message.textContent='Preparing your secure checkout…';try{const result=await api('/orders/'+order.id+'/checkout','POST',{acknowledged:true});if(!alive())return;if(result.url){const url=new URL(result.url);if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com')throw new Error('The checkout page could not be verified.');location.assign(url.href);}else await openProject(order.id);}catch(e){if(alive()&&!sessionError(e))message.textContent=errorText(e);}finally{loading?.stop();checkoutBusy=false;check.disabled=false;if(!alive()){check.checked=false;message.textContent='You left this project while checkout was being prepared. Refresh this project to check its current payment status before continuing.';}pay.disabled=!check.checked;}});
   paymentBox.append(label,pay,message);
   beginCheckout=()=>{check.checked=true;pay.disabled=false;pay.click();};
  }
  if(payment.status==='pending'){
   const confirm=button('Check Stripe payment status'),message=node('p','');message.setAttribute('role','status');confirm.addEventListener('click',async()=>{if(confirm.disabled||!projectAlive())return;const alive=projectAction();confirm.disabled=true;message.textContent='Checking Stripe…';try{await api('/orders/'+order.id+'/payment-status','POST',{});if(!alive())return;await loadProjects();if(alive())await openProject(order.id);}catch(e){if(alive()&&!sessionError(e))message.textContent=errorText(e);}finally{confirm.disabled=false;if(!alive())message.textContent='This check finished after you left the project. Refresh this project to see its current payment status.';}});paymentBox.append(confirm,message);
  }
  box.append(paymentBox);
  if(order.report){box.append(node('h3','Your specialist report'),node('pre',order.report,'report'));const save=button('Download report','btn');save.addEventListener('click',()=>download('zikap-report-'+order.id+'.txt',order.report));const read=button('Read / print report');read.addEventListener('click',()=>readReport(order));const actions=node('div','','actions');actions.append(read,save);box.append(actions);}
  const actionHost=node('section','','project-action-plan');actionHost.tabIndex=-1;actionHost.setAttribute('aria-label','Your SEO action plan');box.append(actionHost);mountActionPlan(actionHost,order);
  const messageEpoch=epoch,threadHost=node('section','');box.append(threadHost);window.ZikapProjectThread.mount(threadHost,{api,path:'/orders/'+order.id+'/messages',role:'customer',alive:()=>epoch===messageEpoch&&threadHost.isConnected,onError:sessionError,onUnreadChange:count=>{const current=projects.get(order.id);if(current){current.unreadMessages=count;renderProjects();}},makeUUID});
  if(order.revisionUsed)revisionDrafts.acknowledge(order.id,order.revisionNote);
  if(order.revisionNote)box.append(node('h3','Your clarification / revision request'),node('p',order.revisionNote));
  if(order.status==='delivered'&&!order.revisionUsed){
   const form=document.createElement('form'),label=node('label','Request one clarification / revision'),note=document.createElement('textarea'),submit=node('button','Send revision request','btn ghost'),message=node('p','');label.htmlFor='revision-note';note.id='revision-note';note.required=true;note.maxLength=2000;note.value=revisionDrafts.get(order.id);note.addEventListener('input',()=>revisionDrafts.save(order.id,note.value));note.placeholder='Describe what needs clarification within the original agreed scope.';submit.type='submit';message.setAttribute('role','status');const draftHint=node('p','Your unsent clarification stays in this tab when you refresh, close or reopen this project. Reloading the page, signing out or ending your session clears it.','tiny'),clearDraft=button('Clear clarification draft');clearDraft.addEventListener('click',()=>{if(submit.disabled||!note.value.trim()||!confirm('Clear this unsent clarification draft? Any request already received remains with your project.'))return;revisionDrafts.clear(order.id);note.value='';message.textContent='Unsent clarification draft cleared.';note.focus();});form.append(label,note,draftHint,clearDraft,submit,message);form.addEventListener('submit',async event=>{event.preventDefault();if(submit.disabled||!projectAlive())return;const alive=projectAction();const sentNote=note.value;submit.disabled=true;note.disabled=true;clearDraft.disabled=true;message.textContent='Sending your revision request…';try{await api('/orders/'+order.id+'/revision','POST',{note:sentNote});if(epoch!==projectEpoch)return;revisionDrafts.acknowledge(order.id,sentNote);if(!alive())return;await loadProjects();if(alive())await openProject(order.id);}catch(e){if(alive()&&!sessionError(e))message.textContent=errorText(e);}finally{submit.disabled=false;note.disabled=false;clearDraft.disabled=false;if(!alive())message.textContent='The revision request may have been received. Refresh this project to check its status before trying again.';}});box.append(form);
  }else if(order.revisionUsed){
   box.append(node('p','Your one scoped clarification/revision has been requested. Follow its update here.','tiny'));
   const retained=revisionDrafts.get(order.id);if(retained){const draftBox=node('section','','panel'),discard=button('Clear clarification draft'),save=button('Download clarification draft');draftBox.append(node('h3','Your unsent clarification draft'),node('p','This different text has not been submitted. Your included clarification has already been requested. You can keep a copy or clear this draft.','tiny'),node('pre',retained,'report'));save.addEventListener('click',()=>download('zikap-clarification-draft-'+order.id+'.txt',retained));discard.addEventListener('click',()=>{if(!confirm('Clear this unsent clarification draft?'))return;revisionDrafts.clear(order.id);draftBox.remove();});draftBox.append(save,discard);box.append(draftBox);}
  }
  box.hidden=false;reveal(box);
  if(directCheckout&&beginCheckout)beginCheckout();
 }
 async function openProject(id){const currentEpoch=epoch,version=++detailVersion;$('projects-message').textContent='Opening project…';try{const data=await api('/orders/'+id);if(currentEpoch!==epoch||version!==detailVersion)return;projects.set(id,data.order);renderProjects();detail(data.order);$('projects-message').textContent='Project loaded.';}catch(e){if(currentEpoch===epoch&&version===detailVersion&&!sessionError(e))$('projects-message').textContent=errorText(e);}}
 $('project-form').addEventListener('submit',async event=>{
  event.preventDefault();if(requestSubmitting||requestChecking)return;const validation=requestReadiness();if(Object.keys(validation.errors).length){$('project-form').reportValidity();return;}const quote=currentCatalog?.find(s=>s.id===$('project-package').value);if(!quote){$('project-message').textContent='Load the current package details and price before submitting.';return;}if(!$('project-payment-confirm').checked){$('project-payment-confirm').reportValidity();return;}const currentEpoch=epoch,navigation=detailVersion;requestBusy(true);$('project-message').textContent='Saving your project before secure checkout…';
  const body={packageId:$('project-package').value,website:$('project-website').value,pages:$('project-pages').value,topic:$('project-topic').value,language:$('project-language').value,market:$('project-market').value,goals:$('project-goals').value,consent:$('project-consent').checked,company:''},fingerprint=JSON.stringify(body);
  try{pending=window.ZikapRequestRecovery.attempt(pending,fingerprint,makeUUID);const data=await api('/orders','POST',{...body,quotedPrice:quote.price,catalogVersion:quote.version,requestId:pending.id});if(currentEpoch!==epoch)return;resetSavedBrief(body.packageId);$('project-message').textContent='Project saved. Continue with your one-time payment on Stripe. If checkout cannot open, use My projects to retry this saved project.';await loadProjects();if(currentEpoch===epoch&&navigation===detailVersion)detail(data.order,{directCheckout:data.order.price===quote.price&&data.order.packageId===body.packageId&&data.order.packageDescription===quote.description&&data.order.packageTitle===quote.title});}
  catch(e){if(currentEpoch!==epoch)return;if(pending&&(!e.status||e.status>=500||e.status===409))pending.uncertain=true;if(e.status===409)await loadCatalog();if(currentEpoch===epoch&&!sessionError(e))$('project-message').textContent=errorText(e)+(!e.status||e.status>=500?' Submission is not confirmed. Refresh My projects before trying again. Use Check previous submission. Retrying this form keeps the same reference until the outcome is confirmed or you explicitly clear the form.':'');}
  finally{if(currentEpoch===epoch)requestBusy(false);}
 });
 $('check-request-submission').addEventListener('click',async()=>{
  if(!user||requestSubmitting||requestChecking||!pending?.uncertain)return;const current=epoch,id=pending.id;requestBusy(true,'check');$('project-message').textContent='Checking whether your previous submission was saved…';
  try{const data=await api('/orders/'+id);if(current!==epoch||pending?.id!==id)return;const unchanged=window.ZikapRequestRecovery.sameBrief(requestFields(),data.order);pending=null;if(unchanged)resetSavedBrief(data.order.packageId);else updateRequestDraft();$('project-message').textContent=unchanged?'Your previous request was saved. It is available in My projects. No new request or payment was created by this check.':'Your previous request was found. Your edited form details are kept and have not been submitted as a separate request. Review the saved project before starting another request.';projects.set(data.order.id,data.order);renderProjects();detail(data.order);}
  catch(e){if(current!==epoch||sessionError(e))return;$('project-message').textContent=e.status===404?'No saved request was found for this reference yet. An earlier attempt may still be processing. Retrying this form keeps the same reference; checking again does not submit anything.':errorText(e)+' Your previous submission is still unconfirmed. Your form details are kept.';}
  finally{if(current===epoch)requestBusy(false);}
 });
 $('receipt-file').addEventListener('change',async event=>{const currentEpoch=epoch,version=++receiptReadVersion,file=event.target.files[0];if(!user||!file)return;const alive=()=>currentEpoch===epoch&&version===receiptReadVersion&&!!user;try{if(file.size>12000)throw new Error('Choose a Zikap receipt text file smaller than 12 KB.');const content=await file.text();if(!alive())return;const id=content.match(/^Order ID: ([a-f0-9-]{36})\r?$/m)?.[1],key=content.match(/^Private receipt key: ([a-f0-9-]{72})\r?$/m)?.[1];if(!id||!key)throw new Error('The file needs an Order ID and private receipt key.');$('link-id').value=id;$('link-key').value=key;$('link-message').textContent='Receipt opened. Choose Link project to connect it to this account.';}catch(e){if(alive())$('link-message').textContent=errorText(e);}finally{if(version===receiptReadVersion)event.target.value='';}});
 $('link-form').addEventListener('submit',async event=>{event.preventDefault();const submit=event.currentTarget.querySelector('button[type=submit]'),currentEpoch=epoch;submit.disabled=true;$('link-message').textContent='Checking your original receipt…';try{const data=await api('/orders/attach','POST',{orderId:$('link-id').value.trim(),receiptKey:$('link-key').value.trim()});if(currentEpoch!==epoch)return;$('link-key').value='';$('link-id').value='';$('link-message').textContent='Project linked. It is now available in My projects.';await loadProjects();if(currentEpoch===epoch)detail(data.order);}catch(e){if(currentEpoch===epoch&&!sessionError(e))$('link-message').textContent=errorText(e);}finally{submit.disabled=false;}});
 $('password-form').addEventListener('submit',async event=>{
  event.preventDefault();const currentEpoch=epoch,submit=event.currentTarget.querySelector('button[type=submit]'),message=$('password-message');
  submit.disabled=true;$('logout').disabled=true;message.textContent='Updating password…';
  try{
   await api('/password','POST',{currentPassword:$('current-password').value,newPassword:$('new-password').value});
   if(currentEpoch!==epoch)return;
   accountSessions.clear();accountSessions.ensureLoaded();message.textContent='Password updated.';
  }catch(e){if(currentEpoch===epoch&&!sessionError(e))message.textContent=errorText(e);}
  finally{if(currentEpoch===epoch){$('current-password').value='';$('new-password').value='';submit.disabled=false;$('logout').disabled=false;}}
 });
 async function boot(){
  try{const status=await api('/status');paymentTestMode=status.paymentTestMode;if(!status.ready){$('app-status').textContent='Customer accounts are being prepared. Please return shortly. The free tools remain available.';return;}try{await enter(await api('/session'));}catch(e){if(e.status===401){clearAccount('Sign in or create an account to manage your projects.',{preserveInitialSelection:true});}else throw e;}}
  catch(e){$('app-status').textContent=errorText(e)+' Please return shortly.';}
  finally{document.getElementById('account-boot-screen')?.remove();document.body.classList.remove('account-booting');document.body.removeAttribute('aria-busy');}
 }
 boot();
})();
