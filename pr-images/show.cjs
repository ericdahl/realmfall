const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try {
const version=process.argv[2], lowMotion=version==='reduced';
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:lowMotion?'reduce':'no-preference'})
page.on('pageerror',e=>console.error(e))
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('CERT_AUTHORITY'))console.log(m.text().slice(0,900))})
await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f);let s=19;Math.random=()=>((s=Math.imul(s,16807)>>>0)/4294967296)})
await page.goto('http://localhost:'+(version==='before'?5559:5560)+'/?seed=7&autostart&realm=1&class=thornguard&level=20&sharp=1',{timeout:240000})
await page.waitForFunction(()=>window.game?.world?.player,null,{timeout:240000})
await page.evaluate(async()=>{
const {world:w,renderer:r,hud}=game,p=w.player
w.list=[p];w.events.length=0;w.dayFrac=()=>.36;r.rainOverride=0
Object.assign(p,{x:-610,z:350,y:w.geo.standY(-610,350),facing:0,endu:56})
window.draw=(inside=false)=>{r.focus.set(p.x,p.y,p.z);r.camera.position.set(p.x+1,p.y+(inside?4:5),p.z+(inside?4.7:6));r.camera.lookAt(p.x,p.y+.35,p.z-.6);r.render(.05,true);hud.update(.15)}
if(!w.char.hotbar.includes('thorn_skin'))w.char.hotbar[9]='thorn_skin'; w.rebuildGrid();w.run(.3);draw();hud.update(6)
})
await page.waitForTimeout(1200)
const shot=async key=>{await page.screenshot({path:'/tmp/b556/'+version+'-'+key+'.png',timeout:180000});console.log(key)}
await page.evaluate(()=>{draw();game.panels.toggle('abilities');for(const b of document.querySelectorAll('.body'))b.scrollTop=b.scrollHeight})
await shot('line')
await page.evaluate(()=>{game.panels.close('abilities');window.slot=document.querySelectorAll('#hotbar .slot')[game.world.char.hotbar.indexOf('thorn_skin')];slot.dispatchEvent(new MouseEvent('mouseenter'))})
await shot('tip')


console.log(await page.evaluate(async()=>{
  const {world:w,renderer:r,hud}=game,p=w.player;
  const {MOB_BY_ID}=await import('/src/game/data.ts');
  slot.dispatchEvent(new MouseEvent('mouseleave'));
  const err=w.useAbility(p,'thorn_skin');
  w.run(.35);draw();
  const t=w.makeMob(MOB_BY_ID.troll,20,p.x+2,p.z);
  const v=r.views.get(p.id);v.facing=p.facing=0;
  w.defenseRoll=()=> 'block';
  window.block=(wide=false)=>{
    w.swing(t,p,false);w.t+=.26;
    r.camera.position.set(p.x+(wide?1.8:1.05),p.y+(wide?1.7:1.25),p.z-(wide?3.25:1.88));
    r.camera.lookAt(p.x,p.y+1.04,p.z-.14);r.render(.08,true);hud.update(.35);
    const count=w.briars?.(p)?.count; w.t+=.84;return count;
  }
  return [err,p.effects.map(e=>e.name),!!v.rig.root.getObjectByName('Shield'),w.char.hotbar]
}))
console.log(await page.evaluate(()=>block()))
await shot('one')
console.log(await page.evaluate(()=>{block();return block()}))
await shot('three')
console.log(await page.evaluate(()=>block(true)))
await shot('wide')
}finally{await browser.close()}
})();
