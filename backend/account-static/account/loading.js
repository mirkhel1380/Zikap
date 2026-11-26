'use strict';
(() => {
 const active = new Set(), mounted = new WeakMap();
 const variants = new Set(['ring','dots','search','grid','cube','download','progress','steps']);
 function start(host, variant = 'ring', {label = '', steps = []} = {}) {
  if (!host) return null;
  mounted.get(host)?.stop();
  if (!variants.has(variant)) variant = 'ring';
  const box = document.createElement('span');
  box.className = 'zk-loading zk-loading-' + variant;
  const visual = document.createElement('span');
  visual.className = 'zk-loading-visual';
  visual.setAttribute('aria-hidden', 'true');
  const oldBusy = host.getAttribute('aria-busy');
  let live = true;
  if (variant === 'steps') {
   box.classList.add('zk-loading-block');
   for (const title of steps) {
    const item = document.createElement('span');
    item.className = 'zk-loading-step';
    item.textContent = title;
    visual.append(item);
   }
  } else if (variant === 'progress') {
   visual.innerHTML = '<svg viewBox="0 0 40 40"><circle class="zk-track" cx="20" cy="20" r="16"/><circle class="zk-value" cx="20" cy="20" r="16"/></svg><small>0/3</small>';
  } else {
   const count = variant === 'grid' ? 9 : variant === 'dots' ? 3 : variant === 'cube' ? 3 : 1;
   for (let n=0;n<count;n++) { const part=document.createElement('i');part.style.setProperty('--n',n);visual.append(part); }
  }
  box.append(visual);
  const text = document.createElement('span');
  text.className = 'zk-loading-label';text.textContent = label;
  if (label) box.append(text);
  const button = host.tagName === 'BUTTON';
  if (button) {box.classList.add('zk-loading-button');host.prepend(box);} else host.after(box);
  host.setAttribute('aria-busy', 'true');
  const handle = {
   update(completed, total = 3) {
    if (!live || !Number.isFinite(completed) || !Number.isFinite(total) || total <= 0) return;
    completed = Math.max(0, Math.min(completed, total));
    if (variant === 'progress') {
     box.setAttribute('role', 'img');
     box.style.setProperty('--zk-progress', completed / total);
     visual.querySelector('small').textContent = completed + '/' + total;
     box.setAttribute('aria-label', completed + ' of ' + total + ' sections collected');
    }
    if (variant === 'steps') Array.from(visual.children).forEach((item,index)=>{
     item.classList.toggle('is-complete', index < completed);
     item.classList.toggle('is-current', index === completed);
    });
   },
   stop() {
    if (!live) return;live=false;box.remove();
    if (oldBusy === null) host.removeAttribute('aria-busy');else host.setAttribute('aria-busy',oldBusy);
    if (mounted.get(host) === handle) mounted.delete(host);
    active.delete(handle);
   }
  };
  mounted.set(host,handle);active.add(handle);handle.update(0);
  return handle;
 }
 function clear() {for(const item of Array.from(active))item.stop();}
 document.addEventListener('zikap-session-cleared',clear);
 window.addEventListener('pagehide',clear);
 window.ZikapLoading = {start,clear};
})();
