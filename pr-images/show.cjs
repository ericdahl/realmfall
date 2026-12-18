const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try {
const version=process.argv[2], lowMotion=version==='reduced';
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:lowMotion?'reduce':'no-preference'})
page.on('pageerror',e=>console.error(e))
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('CERT_AUTHORITY'))console.log(m.text().slice(0,900))})
await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f);let s=19;Math.random=()=>((s=Math.imul(s,16807)>>>0)/4294967296)})
await page.goto('http://localhost:'+(version==='before'?5543:5544)+'/?seed=7&autostart&realm=2&class=skald&level=20&sharp=1',{timeout:120000})
await page.waitForFunction(()=>window.game?.world?.player,null,{timeout:130000})
await page.evaluate(async()=>{
const {world:w,renderer:r,hud}=game,p=w.player
w.list=[p];w.events.length=0;w.dayFrac=()=>.36;r.rainOverride=0
Object.assign(p,{x:-610,z:350,y:w.geo.standY(-610,350),facing:-Math.PI/2,endu:56})
window.draw=()=>{r.focus.set(p.x,p.y,p.z);r.camera.position.set(p.x+2,p.y+5,p.z+7);r.camera.lookAt(p.x,p.y+1,p.z-2);r.render(.05,true);hud.update(.15)}
const {autoSpec}=await import('/src/game/specs.ts')
w.char.specs=p.specs=autoSpec('skald',20,[.8,.5,.75]);w.relearn()
w.char.hotbar[7]='song_of_the_hearth'
w.hire('tank',0);w.rebuildGrid();w.run(.3);draw();hud.update(6)
})
await page.waitForTimeout(1500)
const shot=async key=>{await page.screenshot({path:'/tmp/b543/'+version+'-'+key+'.png',timeout:90000});console.log(key)}
await page.evaluate(()=>{draw();game.panels.toggle('abilities');document.querySelector('[data-ab="song_of_the_hearth"]').scrollIntoView({block:'center'})})
await shot('songs')
console.log(await page.evaluate(()=>{game.panels.close('abilities');const {world:w}=game;return w.char.hotbar.indexOf('song_of_the_hearth')}))
await page.evaluate(()=>{const {world:w}=game; const slot=document.querySelectorAll('#hotbar .slot')[w.char.hotbar.indexOf('song_of_the_hearth')];slot.dispatchEvent(new MouseEvent('mouseenter'));})
await shot('tip')
console.log(await page.evaluate(async()=>{
const {world:w,hud,renderer:r}=game,p=w.player;document.querySelectorAll('#hotbar .slot')[w.char.hotbar.indexOf('song_of_the_hearth')].dispatchEvent(new MouseEvent('mouseleave'));
const {MOB_BY_ID}=await import('/src/game/data.ts')
const tank=w.companions()[0], foe=w.add(w.makeMob(MOB_BY_ID.troll,18,p.x-4,p.z))
w.events.length=0;w.rebuildGrid()
const err=w.useAbility(p,'song_of_the_hearth')
p.target=tank.id
for(const a of [p,tank]) {a.hp=Math.floor(a.maxHp*.5);w.damage(a,foe,Math.ceil(.12*a.maxHp),'melee',false,'hit')}
hud.handle(w.events);r.handle(w.events);draw();return [err,w.events.filter(e=>e.type==='buff')]
}))
await shot('ward')
await page.evaluate(()=>{const {world:w}=game; w.t+=2; w.damage(w.player,w.list.at(-1),10,'melee',false,'hit'); draw()})
await shot('partial')
}finally{await browser.close()}
})();
