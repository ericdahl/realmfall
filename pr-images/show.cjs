const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try {
const version=process.argv[2], lowMotion=version==='reduced';
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:lowMotion?'reduce':'no-preference'})
page.on('pageerror',e=>console.error(e))
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('CERT_AUTHORITY'))console.log(m.text().slice(0,900))})
await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f);let s=19;Math.random=()=>((s=Math.imul(s,16807)>>>0)/4294967296)})
await page.goto('http://localhost:'+(version==='before'?5551:5552)+'/?seed=7&autostart&realm=0&class=wizard&level=20&sharp=1',{timeout:240000})
await page.waitForFunction(()=>window.game?.world?.player,null,{timeout:240000})
await page.evaluate(async()=>{
const {world:w,renderer:r,hud}=game,p=w.player
w.list=[p];w.events.length=0;w.dayFrac=()=>.36;r.rainOverride=0
Object.assign(p,{x:-610,z:350,y:w.geo.standY(-610,350),facing:-Math.PI/2,endu:56})
window.draw=()=>{r.focus.set(p.x,p.y,p.z);r.camera.position.set(p.x+2,p.y+5,p.z+7);r.camera.lookAt(p.x,p.y+1,p.z-2);r.render(.05,true);hud.update(.15)}
const {MOB_BY_ID,ABILITIES}=await import('/src/game/data.ts')
const t=w.add(w.makeMob(MOB_BY_ID.troll,20,p.x,p.z-4))
t.hp=t.maxHp=2800;t.ai.think=Infinity;t.facing=Math.PI/2;p.target=t.id
w.rebuildGrid();w.run(.3);draw();hud.update(6)
w.defenseRoll=()=> 'hit'
window.cast=(id,dt)=>{w.t+=dt;w.resolve(p,ABILITIES[id],t);draw();return [id,t.hp,document.querySelector('.buffs .embers')?.innerText]}
})
await page.waitForTimeout(1200)
const shot=async key=>{await page.screenshot({path:'/tmp/b552/'+version+'-'+key+'.png',timeout:180000});console.log(key)}
await page.evaluate(()=>{draw();game.panels.toggle('abilities')})
await shot('fire')
await page.evaluate(()=>{game.panels.close('abilities');window.slot=document.querySelectorAll('#hotbar .slot')[game.world.char.hotbar.indexOf('meteor')];slot.dispatchEvent(new MouseEvent('mouseenter'))})
await shot('tip')
console.log(await page.evaluate(()=>{slot.dispatchEvent(new MouseEvent('mouseleave'));return cast('fire_bolt',2.5)}))
await shot('one')
console.log(await page.evaluate(()=>{cast('fire_bolt',2.5);return cast('fire_bolt',2.5)}))
await shot('three')
console.log(await page.evaluate(()=>cast('flame_ring',.15)))
await shot('spent')
}finally{await browser.close()}
})();
