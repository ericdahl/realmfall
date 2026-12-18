const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try {
const version=process.argv[2], lowMotion=version==='reduced';
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:lowMotion?'reduce':'no-preference'})
page.on('pageerror',e=>console.error(e))
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('CERT_AUTHORITY'))console.log(m.text().slice(0,900))})
await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f);let s=19;Math.random=()=>((s=Math.imul(s,16807)>>>0)/4294967296)})
await page.goto('http://localhost:'+(version==='before'?5555:5556)+'/?seed=7&autostart&realm=2&class=runecarver&level=20&sharp=1',{timeout:240000})
await page.waitForFunction(()=>window.game?.world?.player,null,{timeout:240000})
await page.evaluate(async()=>{
const {world:w,renderer:r,hud}=game,p=w.player
w.list=[p];w.events.length=0;w.dayFrac=()=>.36;r.rainOverride=0
Object.assign(p,{x:-610,z:350,y:w.geo.standY(-610,350),facing:-Math.PI/2,endu:56})
window.draw=(inside=false)=>{r.focus.set(p.x,p.y,p.z);r.camera.position.set(p.x+1,p.y+(inside?4:5),p.z+(inside?4.7:6));r.camera.lookAt(p.x,p.y+.35,p.z-.6);r.render(.05,true);hud.update(.15)}
w.rebuildGrid();w.run(.3);draw();hud.update(6)
})
await page.waitForTimeout(1200)
const shot=async key=>{await page.screenshot({path:'/tmp/b554/'+version+'-'+key+'.png',timeout:180000});console.log(key)}
await page.evaluate(()=>{draw();game.panels.toggle('abilities')})
await shot('line')
await page.evaluate(()=>{game.panels.close('abilities');window.slot=document.querySelectorAll('#hotbar .slot')[game.world.char.hotbar.indexOf('focus')];slot.dispatchEvent(new MouseEvent('mouseenter'))})
await shot('tip')
console.log(await page.evaluate(()=>{slot.dispatchEvent(new MouseEvent('mouseleave'));const w=game.world,p=w.player;const err=w.useAbility(p,'focus');w.run(.5);draw();return [err,p.focusRune]}))
await shot('active')
await page.evaluate(()=>{const w=game.world;w.player.x+=3.45;w.run(.8);draw()})
await shot('out')
console.log(await page.evaluate(async()=>{const w=game.world,p=w.player;const {HOME_DUNGEONS}=await import('/src/game/dungeon.ts');const d=HOME_DUNGEONS[2];w.teleport(d.ox,d.oz,d.name);p.cds={};w.run(.3);const err=w.useAbility(p,'focus');w.run(.5);draw(true);return [err,d.name,p.focusRune]}))
await shot('hall')
}finally{await browser.close()}
})();
