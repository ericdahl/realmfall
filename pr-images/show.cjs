const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try {
const version=process.argv[2], lowMotion=version==='reduced';
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:lowMotion?'reduce':'no-preference'})
page.on('pageerror',e=>console.error(e))
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('CERT_AUTHORITY'))console.log(m.text().slice(0,900))})
await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f);let s=19;Math.random=()=>((s=Math.imul(s,16807)>>>0)/4294967296)})
await page.goto('http://localhost:'+(version==='before'?5557:5558)+'/?seed=7&autostart&realm=2&class=huskarl&level=20&sharp=1',{timeout:240000})
await page.waitForFunction(()=>window.game?.world?.player,null,{timeout:240000})
await page.evaluate(async()=>{
const {world:w,renderer:r,hud}=game,p=w.player
w.list=[p];w.events.length=0;w.dayFrac=()=>.36;r.rainOverride=0
Object.assign(p,{x:-610,z:350,y:w.geo.standY(-610,350),facing:0,endu:56})
window.draw=(inside=false)=>{r.focus.set(p.x,p.y,p.z);r.camera.position.set(p.x+1,p.y+(inside?4:5),p.z+(inside?4.7:6));r.camera.lookAt(p.x,p.y+.35,p.z-.6);r.render(.05,true);hud.update(.15)}
w.char.hotbar[4]='berserk'; w.rebuildGrid();w.run(.3);draw();hud.update(6)
})
await page.waitForTimeout(1200)
const shot=async key=>{await page.screenshot({path:'/tmp/b555/'+version+'-'+key+'.png',timeout:180000});console.log(key)}
await page.evaluate(()=>{draw();game.panels.toggle('abilities');for(const b of document.querySelectorAll('.body'))b.scrollTop=b.scrollHeight})
await shot('line')
await page.evaluate(()=>{game.panels.close('abilities');window.slot=document.querySelectorAll('#hotbar .slot')[game.world.char.hotbar.indexOf('berserk')];slot.dispatchEvent(new MouseEvent('mouseenter'))})
await shot('tip')

console.log(await page.evaluate(()=>{slot.dispatchEvent(new MouseEvent('mouseleave'));const {world:w,renderer:r}=game,p=w.player;const err=w.useAbility(p,'berserk');w.run(.35);draw();const v=r.views.get(p.id);v.facing=p.facing=0;
window.poseAt=(fraction,time,reset=false)=>{
  p.hp=Math.round(p.maxHp*fraction);
  if(reset)v.rig.swingT=0;
  r.camera.position.set(p.x+1.35,p.y+1.4,p.z+3.05);r.camera.lookAt(p.x+.18,p.y+.95,p.z);
  r.render(time,true);game.hud.update(.15)
}
poseAt(1,.14);return [err,p.effects.map(e=>e.name),v.rig.contactTime,w.char.hotbar]}))
await shot('full')
await page.evaluate(()=>poseAt(.5,.08))
await shot('half')
await page.evaluate(()=>poseAt(.25,game.renderer.views.get(game.world.player.id).rig.contactTime/2,true))
await shot('wind')
await page.evaluate(()=>poseAt(.25,game.renderer.views.get(game.world.player.id).rig.contactTime/2))
await shot('contact')
await page.evaluate(()=>poseAt(.25,.18))
await shot('finish')
}finally{await browser.close()}
})();
