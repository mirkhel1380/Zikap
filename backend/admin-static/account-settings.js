'use strict';
(()=>{
 const keys=['account','security','appearance'];
 function select(key,focus=false){if(!keys.includes(key))return;for(const value of keys){const tab=document.getElementById('owner-tab-'+value);tab.setAttribute('aria-selected',String(key===value));tab.tabIndex=key===value?0:-1;document.getElementById('owner-panel-'+value).hidden=key!==value;}if(focus)document.getElementById('owner-tab-'+key).focus();}
 document.querySelectorAll('[data-owner-tab]').forEach(tab=>{tab.addEventListener('click',()=>select(tab.dataset.ownerTab));tab.addEventListener('keydown',event=>{const index=keys.indexOf(tab.dataset.ownerTab);let next;if(event.key==='ArrowRight')next=(index+1)%keys.length;else if(event.key==='ArrowLeft')next=(index+keys.length-1)%keys.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=keys.length-1;else return;event.preventDefault();select(keys[next],true);});});
 document.querySelectorAll('[data-owner-open]').forEach(button=>button.addEventListener('click',()=>select(button.dataset.ownerOpen,true)));
 document.addEventListener('zikap-owner-cleared',()=>select('account'));
})();
