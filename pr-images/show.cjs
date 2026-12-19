const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try {
const version=process.argv[2], lowMotion=version==='reduced';
const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:lowMotion?'reduce':'no-preference'})
page.on('pageerror',e=>console.error(e))
page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('CERT_AUTHORITY'))console.log(m.text().slice(0,900))})
await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f);let s=19;Math.random=()=>((s=Math.imul(s,16807)>>>0)/4294967296)})
await page.goto('http://localhost:'+(version==='before'?5581:5582)+'/?seed=7&autostart&realm=2&class=skald&level=20&sharp=1',{timeout:240000})
await page.waitForFunction(()=>window.game?.world?.player,null,{timeout:240000})
await page.evaluate(async()=>{
const {world:w,renderer:r,hud}=game,p=w.player
w.list=[p];w.events.length=0;w.dayFrac=()=>.36;r.rainOverride=0
Object.assign(p,{x:-610,z:350,y:w.geo.standY(-610,350),facing:0,endu:56})
window.draw=(inside=false)=>{r.focus.set(p.x,p.y,p.z);r.camera.position.set(p.x+1,p.y+(inside?4:5),p.z+(inside?4.7:6));r.camera.lookAt(p.x,p.y+.35,p.z-.6);r.render(.05,true);hud.update(.15)}

const {autoSpec,knownAbilities}=await import('/src/game/specs.ts');
w.char.specs=p.specs=autoSpec('skald',20,[.7,1,.3]);p.abilities=knownAbilities('skald',p.specs);w.applyDerived(p);
w.char.hotbar.splice(0,10,'cleave','gash','skullsplitter','song_of_iron','song_of_the_hearth','bellow','march_of_the_north','hamstring','onset',null);
w.rebuildGrid(); w.run(.3);draw();hud.update(6);
console.log(p.abilities)
})
await page.waitForTimeout(1200)
const shot=async key=>{await page.screenshot({path:'/tmp/b558/'+version+'-'+key+'.png',timeout:180000});console.log(key)}
await page.evaluate(()=>{draw();game.panels.toggle('abilities');document.querySelector('[data-ab="gash"]').scrollIntoView({block:'center'})})
await shot('axes')
await page.evaluate(()=>{document.querySelector('[data-ab="song_of_iron"]').scrollIntoView({block:'center'})})
await shot('songs')
await page.evaluate(()=>{game.panels.close('abilities');window.slot=i=>document.querySelectorAll('#hotbar .slot')[i]})
for (const [i,name] of [[1,'gash'],[2,'skull'],[3,'iron'],[4,'hearth']]) {
await page.evaluate(i=>slot(i).dispatchEvent(new MouseEvent('mouseenter')),i)
await shot(name)
await page.evaluate(i=>slot(i).dispatchEvent(new MouseEvent('mouseleave')),i)
}
console.log(await page.evaluate(async()=>{
  const {world:w,renderer:r,hud}=game,p=w.player;
  const {MOB_BY_ID}=await import('/src/game/data.ts');
  const t=w.add(w.makeMob(MOB_BY_ID.grey_wolf,20,p.x+2.55,p.z));
  Object.assign(t,{facing:Math.PI,attacking:true,target:p.id,swingAt:w.t+4,y:w.geo.standY(t.x,t.z),hp:5000,maxHp:5000});
  p.target=t.id; p.swingAt=w.t+2;
  w.rebuildGrid();w.defenseRoll=()=> 'hit';
  window.frameSong=()=>{
    r.camera.position.set(p.x+1.3,p.y+1.85,p.z-4.65);r.camera.lookAt(p.x+1.05,p.y+.9,p.z);
    r.render(.05,true);hud.update(.25);
    return [p.reinforcedSong,p.abilities,w.buffSum(p,'dmg'),w.buffSum(p,'hearth')]
  }
  window.combo=id=>{
    p.endu=100;
    for(const key of [id,'cleave','gash','skullsplitter']){
      const error=w.useAbility(p,key);if(error)throw Error(error);
      if(key!==id)w.swing(p,t,false)
    }
    return frameSong()
  };
  window.pulse=()=>{w.t=p.songAt;w.sing(p);w.t+=.3;w.updateEffects(p);return frameSong()};
  return combo('song_of_iron');
}))
await shot('earned')
console.log(await page.evaluate(()=>pulse()))
await shot('damage')
console.log(await page.evaluate(()=>{game.world.t+=3;game.world.updateEffects(game.world.player);combo('song_of_the_hearth');return pulse()}))
await shot('ward')
}finally{await browser.close()}
})();
