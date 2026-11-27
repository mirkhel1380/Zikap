'use strict';
(() => {
  const key = 'zikap-appearance-v1', allowed = ['light','dark','system'];
  const media = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'system';
  try { const value=localStorage.getItem(key); if(allowed.includes(value)) choice=value; } catch {}
  const url = new URL(location.href), incoming=url.searchParams.get('theme');
  if(allowed.includes(incoming)) { choice=incoming; try{localStorage.setItem(key,choice);}catch{} url.searchParams.delete('theme');history.replaceState(history.state,'',url.pathname+url.search+url.hash); }
  const sun='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>';
  const moon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/></svg>';
  function apply() {
    const resolved=choice==='system'?(media.matches?'dark':'light'):choice;
    document.documentElement.dataset.theme=resolved;
    document.documentElement.dataset.themeChoice=choice;
    document.querySelectorAll('[data-theme-toggle]').forEach(button=>{
      button.innerHTML=resolved==='dark'?sun:moon;
      const label='Switch to '+(resolved==='dark'?'light':'dark')+' theme';
      button.setAttribute('aria-label',label);button.title=label;
    });
    document.querySelectorAll('button[data-theme-choice]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.themeChoice===choice)));
    document.querySelectorAll('[data-theme-status]').forEach(el=>el.textContent=choice==='system'?'Following your device appearance.':(choice==='dark'?'Dark':'Light')+' appearance is selected.');
  }
  function set(value) { if(!allowed.includes(value))return;choice=value;try{localStorage.setItem(key,choice);}catch{}apply(); }
  apply();
  media.addEventListener('change',()=>{if(choice==='system')apply();});
  addEventListener('storage',event=>{if(event.key===key){choice=allowed.includes(event.newValue)?event.newValue:'system';apply();}});
  function mount() {
    const targets=[document.querySelector('.site-header .nav-actions'),document.querySelector('.workspace-topbar .topbar-profile'),document.querySelector('.admin-topbar .admin-profile'),document.querySelector('.owner-login-theme')].filter(Boolean);
    targets.forEach(host=>{
      const button=document.createElement('button');button.type='button';button.className='theme-toggle';button.dataset.themeToggle='';
      button.addEventListener('click',()=>set(document.documentElement.dataset.theme==='dark'?'light':'dark'));
      host.prepend(button);
    });
    document.querySelectorAll('button[data-theme-choice]').forEach(button=>button.addEventListener('click',()=>set(button.dataset.themeChoice)));
    // Carry only the appearance preference between Zikap's public and account origins.
    document.addEventListener('click',event=>{
      const link=event.target.closest('a[href]');if(!link)return;
      let target;try{target=new URL(link.href);}catch{return;}
      const origins=['https://zikap.site','https://www.zikap.site','https://zikap.m-mirkhel20.workers.dev','https://zikap-admin.m-mirkhel20.workers.dev'];
      if(target.origin!==location.origin&&origins.includes(target.origin)) {target.searchParams.set('theme',choice);link.href=target.href;}
    });
    apply();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
