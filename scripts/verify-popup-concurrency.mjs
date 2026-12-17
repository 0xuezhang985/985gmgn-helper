// Isolated popup fixture only; never reads the installed profile or contacts APIs.
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const pass=n=>console.log(`PASS ${++checks}: ${n}`);
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
 await page.setContent(read('popup.html').replace(/<script[^>]*src="(?:popup|buy-strategies).js"[^>]*><\/script>/g,''));
 await page.addScriptTag({content:`window.stored={enablePumpFeed:true,feedSound:{on:false,kind:'beep',volume:70,remoteOnly:'keep'}};window.listeners=[];window.patches=[];window.failWrite=false;window.delayWrite=false;
 window.chrome={runtime:{getManifest:()=>({version:'0.46.127'}),sendMessage:(_m,cb)=>cb?.({status:'latest',updaterInstalled:true,currentVersion:'0.46.127',latestVersion:'0.46.127'})},storage:{local:{get:(keys,cb)=>{const r=Array.isArray(keys)?Object.fromEntries(keys.map(k=>[k,stored[k]])):typeof keys==='string'?{[keys]:stored[keys]}:Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,stored[k]??v]));cb?.(structuredClone(r));return Promise.resolve(structuredClone(r));},set:async s=>{if(failWrite)throw Error('fixture write failure');if(delayWrite)await new Promise(r=>window.releaseWrite=r);patches.push(structuredClone(s));Object.assign(stored,s);listeners.forEach(f=>f(Object.fromEntries(Object.entries(s).map(([k,v])=>[k,{newValue:v}])),'local'));}},onChanged:{addListener:f=>listeners.push(f)}},tabs:{create:()=>{}}};
 window.externalSave=(key,value)=>{const oldValue=stored[key];stored[key]=value;listeners.forEach(f=>f({[key]:{oldValue,newValue:value}},'local'));};`});
 await page.addScriptTag({content:read('buy-strategies.js')});await page.addScriptTag({content:read('popup.js')});
 const save=page.getByRole('button',{name:'保存全部设置',exact:true});
 await save.click();assert.equal(await page.evaluate(()=>patches.length),0);pass('saving an untouched popup writes nothing');
 await page.evaluate(()=>externalSave('enablePumpFeed',false));assert.equal(await page.locator('#enable-pump-feed').isChecked(),false);
 await page.locator('#highlight-color').fill('#123456');await save.click();await page.waitForFunction(()=>stored.highlightColor==='#123456');
 assert.equal(await page.evaluate(()=>stored.enablePumpFeed),false);assert.deepEqual(await page.evaluate(()=>Object.keys(patches.at(-1))),['highlightColor']);pass('saving a color cannot restore a remotely disabled Pump toggle');
 await page.locator('#enable-pump-feed').check();await page.evaluate(()=>externalSave('enablePumpFeed',false));assert.equal(await page.locator('#enable-pump-feed').isChecked(),true);
 await save.click();await page.waitForFunction(()=>stored.enablePumpFeed===true);pass('a locally edited toggle survives external updates until the user saves it');
 await page.evaluate(()=>{externalSave('feedSound',{on:true,kind:'chime',volume:70,remoteOnly:'keep'});feedSoundVolumeInput.value='100';feedSoundVolumeInput.dispatchEvent(new Event('change',{bubbles:true}));});
 await save.click();await page.waitForFunction(()=>stored.feedSound.volume===100);assert.deepEqual(await page.evaluate(()=>stored.feedSound),{on:true,kind:'chime',volume:100,remoteOnly:'keep'});pass('nested sound edits merge only the edited subfield and preserve other current values');
 await page.locator('#highlight-color').fill('#234567');await page.evaluate(()=>failWrite=true);await save.click();await page.waitForFunction(()=>!saveButton.disabled&&settingEdits.size>0);
 assert.equal(await page.evaluate(()=>stored.highlightColor),'#123456');await page.evaluate(()=>failWrite=false);await save.click();await page.waitForFunction(()=>stored.highlightColor==='#234567');pass('failed saves retain the draft and retry writes it successfully');
 await page.locator('#highlight-color').fill('#345678');await page.evaluate(()=>delayWrite=true);await save.click();await page.waitForFunction(()=>typeof releaseWrite==='function');
 await page.locator('#highlight-color').fill('#456789');await page.evaluate(()=>{delayWrite=false;releaseWrite();});await page.waitForFunction(()=>!saveButton.disabled);
 assert.equal(await page.evaluate(()=>stored.highlightColor),'#345678');assert.equal(await page.evaluate(()=>settingEdits.has('highlightColor')),true);await save.click();await page.waitForFunction(()=>stored.highlightColor==='#456789');pass('edits made while a save is in flight remain dirty for the next save');
 await page.evaluate(() => {
   stored.flapRpc = 'https://old.invalid';
   chrome.permissions = { contains: async () => false, request: async () => false };
 });
 await page.locator('#flap-rpc').fill('https://new.invalid');
 await page.locator('#highlight-color').fill('#56789a');
 await save.click();
 await page.waitForFunction(() => stored.highlightColor === '#56789a' && !saveButton.disabled);
 const denied = await page.evaluate(() => ({ previous: stored.flapRpc, draft: flapRpcInput.value, dirty: settingEdits.has('flapRpc'), status: document.querySelector('#status').textContent }));
 console.log('RPC denied:', JSON.stringify(denied));
 assert.equal(denied.previous, 'https://old.invalid');
 assert.equal(denied.draft, 'https://new.invalid');
 assert.equal(denied.dirty, true); assert.match(denied.status, /权限/);
 await page.evaluate(() => { chrome.permissions.request = async () => true; });
 await save.click(); await page.waitForFunction(() => stored.flapRpc === 'https://new.invalid');
 pass('refused endpoint permission preserves prior config and local draft while other edits save');
 assert.deepEqual(errors,[]);console.log(`Popup concurrency: ${checks} checks passed.`);
}finally{await browser.close();}
