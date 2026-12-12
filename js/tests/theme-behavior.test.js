const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../../laravel/public/assets/theme.v1.js'),'utf8');
function browser(preference,osDark){
 const root={dataset:{themePreference:preference}},events={},media={matches:osDark,addEventListener:(type,fn)=>events.media=fn};
 const choices=['light','dark','system'].map(value=>({value,checked:value===preference,addEventListener:(event,fn)=>events[value]=fn}));
 const document={documentElement:root,querySelector:s=>s==='[data-theme-choice]:checked'?choices.find(c=>c.checked):null,querySelectorAll:()=>choices,addEventListener:(event,fn)=>events.ready=fn};
 const context={document,window:{matchMedia:()=>media,dispatchEvent:()=>{}},Event:class{}};vm.runInNewContext(code,context);events.ready();
 return {root,media,events,choose:value=>{choices.forEach(c=>c.checked=c.value===value);events[value]();}};
}
test('Saved dark preference wins over device; system follows subsequent OS changes',()=>{
 const page=browser('dark',false);assert.equal(page.root.dataset.theme,'dark');page.choose('system');assert.equal(page.root.dataset.theme,'light');page.media.matches=true;page.events.media();assert.equal(page.root.dataset.theme,'dark');
 page.choose('light');page.media.matches=false;page.events.media();page.media.matches=true;page.events.media();assert.equal(page.root.dataset.theme,'light');
});
test('Unrecognized appearance safely follows device without accessing browser storage',()=>{
 const page=browser('invalid',true);assert.equal(page.root.dataset.theme,'dark');assert.equal(page.root.dataset.themePreference,'system');
});
