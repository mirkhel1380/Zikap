'use strict';
(()=>{
 const message=document.getElementById('social-message'),status=new URLSearchParams(location.search).get('social');
 const messages={authorization_denied:'The provider did not authorize this sign-in (access_denied). Check the app audience and your account’s third-party sign-in permissions. (S08)',authorization_request:'The provider rejected the sign-in request settings. Contact support. (S09)',provider_unavailable:'The sign-in provider is temporarily unavailable. Please try again later. (S10)',authorization_failed:'The provider returned an authorization error. Contact support. (S11)',client_config:'The provider rejected the site connection settings. Ask support to check the Client ID and Client secret. (S01)',grant_expired:'The provider sign-in code expired or did not match. Start a new sign-in from this page. (S02)',redirect_config:'The provider return address does not match the site settings. (S03)',exchange_failed:'The site could not exchange the provider sign-in code. Please try again. (S04)',identity_failed:'The site could not verify the provider identity. Please contact support. (S05)',account_failed:'The provider identity was verified, but the account could not be saved. Please contact support. (S06)',session_failed:'The account was verified, but its sign-in session could not be started. Please try again. (S07)',failed:'Sign-in could not finish. Please try again or use email.',expired:'Your sign-in request expired. Please try again.',cancelled:'Sign-in was cancelled. You can try again.',unavailable:'This sign-in option is not connected yet. Please use email.',connect_microsoft:'To connect your personal Microsoft account, sign in or create a Zikap account with Google or email first. Then open My account → Security and choose Connect Microsoft.',existing:'An email account already exists. Sign in with your password, then connect Google in My account → Security.',conflict:'That provider account is already connected to another account.',linked:'Your sign-in method is connected.',success:'Signed in successfully.'};
 if(status){message.textContent=messages[status]||messages.failed;try{const saved=sessionStorage.getItem('zikap-social-return');sessionStorage.removeItem('zikap-social-return');if(saved){const params=new URLSearchParams(saved);params.set('social',status);history.replaceState(null,'',location.pathname+'?'+params+location.hash);}}catch{}}
 document.addEventListener('zikap-session-ready',()=>{if(status==='linked'){document.getElementById('account-tab-security').click();document.getElementById('social-link-message').textContent=messages.linked;}});
 const origins={google:'https://accounts.google.com',microsoft:'https://login.microsoftonline.com'};
 let available={google:false,microsoft:false};
 const controls=[...document.querySelectorAll('[data-social-provider]')];
 async function refresh(){try{const r=await fetch('/account-api/oauth/providers',{cache:'no-store',credentials:'same-origin'});if(r.ok)available=await r.json();}catch{}for(const b of controls){if(b.dataset.socialProvider==='microsoft')b.hidden=available.microsoft!==true;b.dataset.ready=String(available[b.dataset.socialProvider]===true);b.title=available[b.dataset.socialProvider]?'Continue securely with '+b.dataset.socialProvider:'Not connected yet';}}
 controls.forEach(b=>b.addEventListener('click',async()=>{
  const provider=b.dataset.socialProvider,link=b.dataset.socialLink==='true',out=link?document.getElementById('social-link-message'):message;
  if(!available[provider]){out.textContent='This sign-in option is not connected yet. Please use email for now.';return;}
  const consent=document.getElementById('social-consent');if(!link&&!consent.checked){out.textContent='Please agree to store your account details before continuing.';consent.focus();return;}
  controls.forEach(control=>control.disabled=true);out.textContent='Connecting securely…';
  try{
   const r=await fetch('/account-api/oauth/'+provider+'/start',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,link,reauthorize:['cancelled','authorization_denied','authorization_failed'].includes(status)}),signal:AbortSignal.timeout(15000)}),data=await r.json();if(!r.ok)throw Error(data.error||'Sign-in is unavailable.');
   const target=new URL(data.url);if(target.origin!==origins[provider])throw Error('Unexpected sign-in address.');
   try{sessionStorage.setItem('zikap-social-return',location.search);}catch{}
   location.assign(target.href);
  }catch(error){out.textContent=error.message;controls.forEach(control=>control.disabled=false);}
 }));
 refresh();
})();
