const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try {
const version=process.argv[2], lowMotion=version==='reduced';
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:lowMotion?'reduce':'no-preference'})
page.on('pageerror',e=>console.error(e))
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('CERT_AUTHORITY'))console.log(m.text().slice(0,900))})
await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f);let s=19;Math.random=()=>((s=Math.imul(s,16807)>>>0)/4294967296)})
await page.goto('http://localhost:'+(version==='before'?5561:5562)+'/?seed=7&autostart&realm=0&class=warden&level=20&sharp=1',{timeout:240000})
await page.waitForFunction(()=>window.game?.world?.player,null,{timeout:240000})
await page.evaluate(async()=>{
const {world:w,renderer:r,hud}=game,p=w.player
w.list=[p];w.events.length=0;w.dayFrac=()=>.36;r.rainOverride=0
Object.assign(p,{x:-610,z:350,y:w.geo.standY(-610,350),facing:0,endu:56})
window.draw=(inside=false)=>{r.focus.set(p.x,p.y,p.z);r.camera.position.set(p.x+1,p.y+(inside?4:5),p.z+(inside?4.7:6));r.camera.lookAt(p.x,p.y+.35,p.z-.6);r.render(.05,true);hud.update(.15)}
if(!w.char.hotbar.includes('riposte'))w.char.hotbar[9]='riposte'; w.rebuildGrid();w.run(.3);draw();hud.update(6)
})
await page.waitForTimeout(1200)
const shot=async key=>{await page.screenshot({path:'/tmp/b557/'+version+'-'+key+'.png',timeout:180000});console.log(key)}
await page.evaluate(()=>{draw();game.panels.toggle('abilities');for(const b of document.querySelectorAll('.body'))b.scrollTop=b.scrollHeight})
await shot('line')
await page.evaluate(()=>{game.panels.close('abilities');window.slot=document.querySelectorAll('#hotbar .slot')[game.world.char.hotbar.indexOf('riposte')];slot.dispatchEvent(new MouseEvent('mouseenter'))})
await shot('tip')



console.log(await page.evaluate(async()=>{
  const {world:w,renderer:r,hud}=game,p=w.player;
  const {MOB_BY_ID}=await import('/src/game/data.ts');
  slot.dispatchEvent(new MouseEvent('mouseleave'));
  const t=w.add(w.makeMob(MOB_BY_ID.grey_wolf,20,p.x+2.55,p.z));
  Object.assign(t,{facing:Math.PI,attacking:true,target:p.id,swingAt:w.t+.6,y:w.geo.standY(t.x,t.z)});
  p.target=t.id; p.swingAt=w.t+2;
  w.rebuildGrid();
  window.frameGuard=()=>{
    r.camera.position.set(p.x+1.55,p.y+1.73,p.z-4.1);r.camera.lookAt(p.x+1.05,p.y+.9,p.z);
    r.render(.05,true);hud.update(.25);
    return [w.riposteMode?.(p),slot.className,slot.innerText]
  }
  return frameGuard();
}))
await shot('cue')
console.log(await page.evaluate(()=>{const w=game.world;const err=w.useAbility(w.player,'riposte');w.t+=.22;return [err,frameGuard()]}))
await shot('guard')
console.log(await page.evaluate(()=>{const w=game.world,p=w.player,t=w.get(p.target);w.t=t.swingAt;w.defenseRoll=()=> 'block';w.combat(t);w.t+=.17;return frameGuard()}))
await shot('counter')
console.log(await page.evaluate(()=>{const w=game.world;w.useAbility(w.player,'riposte');return frameGuard()}))
await shot('queued')
}finally{await browser.close()}
})();
