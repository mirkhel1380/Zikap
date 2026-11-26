import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../account-static/account/loading.js',import.meta.url),'utf8');
function setup(){
 class Element {
  constructor(tag='span'){this.tagName=tag.toUpperCase();this.children=[];this.attributes={};this.properties={};this.classes=new Set();this.classList={add:x=>this.classes.add(x),toggle:(x,on)=>on?this.classes.add(x):this.classes.delete(x)};this.style={setProperty:(key,value)=>this.properties[key]=value};}
  append(...items){for(const item of items){this.children.push(item);item.parent=this;}}
  prepend(item){this.children.unshift(item);item.parent=this;}
  after(item){this.sibling=item;item.adjacent=this;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);if(this.adjacent?.sibling===this)delete this.adjacent.sibling;this.removed=true;}
  getAttribute(name){return this.attributes[name]??null;}
  setAttribute(name,value){this.attributes[name]=String(value);}
  removeAttribute(name){delete this.attributes[name];}
  set innerHTML(value){this.markup=value;if(value.includes('<small>'))this.small=new Element('small');}
  querySelector(){return this.small;}
 }
 const events={},window={},document={createElement:tag=>new Element(tag),addEventListener:(event,fn)=>events[event]=fn};window.addEventListener=(event,fn)=>events[event]=fn;vm.runInNewContext(source,{window,document});return {api:window.ZikapLoading,Element,events};
}
test('all eight indicators mount without replacing live labels, restore aria-busy and remove on completion',()=>{
 const {api,Element}=setup();for(const variant of ['ring','dots','search','grid','cube','download','progress','steps']){
  const host=new Element(variant==='ring'?'button':'p');host.textContent='Existing live message';const task=api.start(host,variant,{steps:['Requested','Report received']});assert.equal(host.getAttribute('aria-busy'),'true');assert.equal(host.textContent,'Existing live message');task.stop();assert.equal(host.getAttribute('aria-busy'),null);assert.equal(host.children.length,0);assert.equal(host.sibling,undefined);
 }
});
test('a superseded request cannot remove the newer spinner or reset its busy state',()=>{
 const {api,Element}=setup(),host=new Element('button');host.setAttribute('aria-busy','false');const first=api.start(host),second=api.start(host,'dots');first.stop();assert.equal(host.getAttribute('aria-busy'),'true');assert.equal(host.children.length,1);second.stop();assert.equal(host.getAttribute('aria-busy'),'false');
});
test('export progress uses completed section counts and steps change only on an explicit update',()=>{
 const {api,Element}=setup(),host=new Element();const progress=api.start(host,'progress');progress.update(2,3);assert.equal(host.sibling.properties['--zk-progress'],2/3);assert.equal(host.sibling.children[0].small.textContent,'2/3');progress.stop();const steps=api.start(host,'steps',{steps:['Checking','Report received']});let items=host.sibling.children[0].children;assert(items[0].classes.has('is-current'));assert(!items[1].classes.has('is-complete'));steps.update(1,2);assert(items[0].classes.has('is-complete'));assert(items[1].classes.has('is-current'));
});
test('session end and page leave clear every active indicator and repeated cleanup is safe',()=>{
 for(const name of ['zikap-session-cleared','pagehide']){const {api,Element,events}=setup(),hosts=[new Element(),new Element('button')];hosts.forEach(h=>api.start(h,'cube'));events[name]();events[name]();for(const host of hosts){assert.equal(host.getAttribute('aria-busy'),null);assert.equal(host.sibling,undefined);assert.equal(host.children.length,0);}}
});
