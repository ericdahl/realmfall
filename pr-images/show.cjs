const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try {
const version=process.argv[2], lowMotion=version==='reduced';
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:lowMotion?'reduce':'no-preference'})
page.on('pageerror',e=>console.error(e))
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('CERT_AUTHORITY'))console.log(m.text().slice(0,900))})
await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f);let s=19;Math.random=()=>((s=Math.imul(s,16807)>>>0)/4294967296)})
await page.goto('http://localhost:'+(version==='before'?5553:5554)+'/?seed=7&autostart&realm=1&class=mistweaver&level=20&sharp=1',{timeout:240000})
await page.waitForFunction(()=>window.game?.world?.player,null,{timeout:240000})
await page.evaluate(async()=>{
const {world:w,renderer:r,hud}=game,p=w.player
w.list=[p];w.events.length=0;w.dayFrac=()=>.36;r.rainOverride=0
Object.assign(p,{x:-610,z:350,y:w.geo.standY(-610,350),facing:-Math.PI/2,endu:56})
window.draw=()=>{r.focus.set(p.x,p.y,p.z);r.camera.position.set(p.x+2,p.y+5,p.z+7);r.camera.lookAt(p.x,p.y+1,p.z-2);r.render(.05,true);hud.update(.15)}
const {MOB_BY_ID,ABILITIES}=await import('/src/game/data.ts')
const {autoSpec,BUILDS,knownAbilities}=await import('/src/game/specs.ts')
p.specs=w.char.specs=autoSpec('mistweaver',20,BUILDS.mistweaver[2])
p.abilities=knownAbilities('mistweaver',p.specs)
w.char.hotbar.fill(null)
p.abilities.slice(0,10).forEach((id,i)=>w.char.hotbar[i]=id)
const t=w.add(w.makeMob(MOB_BY_ID.troll,20,p.x,p.z-4))
t.hp=t.maxHp=2800;t.ai.think=Infinity;t.facing=Math.PI/2;p.target=t.id
w.rebuildGrid();w.run(.3);draw();hud.update(6)
w.defenseRoll=()=> 'hit'
w.rng.next=()=>.5 // match damage rolls despite different background activity
window.cast=(id,dt,n)=>{
 w.t+=dt; r.render(dt,false); w.events.length=0; w.resolve(p,ABILITIES[id],t);r.handle(w.events);
 for(let i=0;i<n;i++){w.t+=.05;r.render(.05,false)}
 draw()
 return [id,t.hp,document.querySelector('.buffs .distortion')?.innerText,w.events.find(e=>e.type==='projectile')]
}
})
await page.waitForTimeout(1200)
const shot=async key=>{await page.screenshot({path:'/tmp/b553/'+version+'-'+key+'.png',timeout:180000});console.log(key)}
await page.evaluate(()=>{draw();game.panels.toggle('abilities')})
await shot('light')
await page.evaluate(()=>document.querySelector('[data-ab="entropy"]').scrollIntoView({block:'center'}))
await shot('void')
await page.evaluate(()=>{game.panels.close('abilities');window.slot=document.querySelectorAll('#hotbar .slot')[game.world.char.hotbar.indexOf('light_bolt')];slot.dispatchEvent(new MouseEvent('mouseenter'))})
await shot('tip')
console.log(await page.evaluate(()=>{slot.dispatchEvent(new MouseEvent('mouseleave'));return cast('void_bolt',2.1,6)}))
await shot('mark')
console.log(await page.evaluate(()=>cast('light_bolt',2.5,3)))
await shot('flash')
}finally{await browser.close()}
})();
