import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../theme.js',import.meta.url),'utf8');
function setup({saved=null,dark=false,storageFails=false,url='https://zikap.site/'}={}) {
 const events={},docEvents={},mediaEvents={},writes=[],state={dataset:{}},location=new URL(url);
 const media={matches:dark,addEventListener:(name,fn)=>mediaEvents[name]=fn};
 const document={documentElement:state,readyState:'loading',querySelectorAll:()=>[],querySelector:()=>null,addEventListener:(name,fn)=>docEvents[name]=fn};
 const history={state:null,replaceState:(_state,_title,url)=>{history.url=url;}};
 const storage={getItem:()=>{if(storageFails)throw Error('blocked');return saved;},setItem:(key,value)=>{if(storageFails)throw Error('blocked');writes.push({key,value});}};
 vm.runInNewContext(source,{document,location,history,URL,matchMedia:()=>media,localStorage:storage,addEventListener:(name,fn)=>events[name]=fn});
 return {state,media,mediaEvents,events,docEvents,writes,history};
}
test('saved appearance wins over system and survives an OS appearance change',()=>{
 const app=setup({saved:'light',dark:true});assert.equal(app.state.dataset.theme,'light');app.media.matches=false;app.mediaEvents.change();assert.equal(app.state.dataset.theme,'light');
});
test('system appearance follows OS changes and unavailable storage does not break startup',()=>{
 const app=setup({dark:true,storageFails:true});assert.equal(app.state.dataset.theme,'dark');app.media.matches=false;app.mediaEvents.change();assert.equal(app.state.dataset.theme,'light');
});
test('preference handoff preserves package selection and hash, then removes only theme',()=>{
 const app=setup({url:'https://zikap.m-mirkhel20.workers.dev/account/?package=audit&theme=dark#new-project'});assert.equal(app.state.dataset.theme,'dark');assert.equal(app.history.url,'/account/?package=audit#new-project');assert.equal(app.writes[0].value,'dark');
});
test('unknown URL values cannot become theme attributes or override saved preferences',()=>{
 const app=setup({saved:'light',url:'https://zikap.site/?theme=unexpected'});assert.equal(app.state.dataset.theme,'light');assert.equal(app.state.dataset.themeChoice,'light');assert.equal(app.history.url,undefined);
});
test('cross-tab updates follow preferences and clearing them restores system mode',()=>{
 const app=setup({dark:false});app.events.storage({key:'zikap-appearance-v1',newValue:'dark'});assert.equal(app.state.dataset.theme,'dark');app.events.storage({key:'zikap-appearance-v1',newValue:null});assert.equal(app.state.dataset.theme,'light');assert.equal(app.state.dataset.themeChoice,'system');
});
test('appearance preferences are passed only between known Zikap origins',()=>{
 const app=setup({saved:'dark'});app.docEvents.DOMContentLoaded();
 for(const [href,expected] of [['https://zikap.m-mirkhel20.workers.dev/account/?package=bundle#new-project',true],['https://stripe.com/',false],['https://example.com/',false]]) {
  const link={href};app.docEvents.click({target:{closest:()=>link}});assert.equal(new URL(link.href).searchParams.has('theme'),expected);
 }
});
