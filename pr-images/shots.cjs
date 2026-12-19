const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try{
const version=process.argv[2],base='http://localhost:'+(version==='before'?4871:4872);
const page=await browser.newPage({viewport:{width:1280,height:800}});
page.on('pageerror',e=>console.error(e));page.setDefaultTimeout(190000);
await page.addInitScript(()=>{let s=193;Math.random=()=>((s=Math.imul(s,16807)>>>0)/4294967296)})
const shot=async k=>{await page.screenshot({path:'/tmp/b487/'+version+'-'+k+'.png'});console.log(k)}
await page.goto(base+'/lineup.html?seed=7&hero=huskarl.hrothi,ranger.thistlekin,huskarl.troll&view=side&pose=idle');
await page.waitForFunction(()=>window.ready);await shot('lineup');
await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f)})
await page.goto(base+'/?seed=7&autostart&realm=2&class=huskarl&sharp=1');
await page.waitForFunction(()=>window.game?.world?.player);
console.log('loaded');
console.log(await page.evaluate(async()=>{
 const {world:w,renderer:r,hud}=game;
 const {heroAssets}=await import('/src/render/hero.ts');
 const {groundY}=await import('/src/render/terrain.ts');
 await Promise.all(['huskarl','ranger'].map(n=>heroAssets.request(n)));
 const p=w.player;
 r.grass.group.removeFromParent();w.dayFrac=()=>.34;r.rainOverride=0;w.events.length=0;
 // Measure the CPU cost of updating the same group of nearby actors, without rasterization.
 const allies=Array.from({length:44},(_,i)=>w.add(w.makeCombatant('soldier','huskarl',2,20,p.x+2+i%8,p.z+Math.floor(i/8),'Warrior')));
 w.list=[p,...allies];w.rebuildGrid();
 r.camera.position.set(p.x+3,p.y+2,p.z-6);r.focus.set(p.x,p.y,p.z);
 r.render(.016,false);
 const updates=()=>{const samples=[];for(let i=0;i<80;i++){const t=performance.now();r.render(1/60,false);samples.push(performance.now()-t)}return samples.sort((a,b)=>a-b)[40]};
 const warm=updates();let count=0;const g=r.footGround;
 if(g)r.footGround=(x,z)=>{count++;return g(x,z)};
 const median=updates(),probes=count/80;
 const vis=r.views.size;
 w.list=[p];w.rebuildGrid();
 window.placeHero=(x,z,dir,kind,angle=0)=>{
   r.drop(p.id);
   const c=w.constructor.newChar('Tester',kind==='thistlekin'?1:2,kind==='thistlekin'?'ranger':'huskarl',7,kind);
   Object.assign(w.char,c,{x,z});Object.assign(p,{cls:c.cls,realm:c.realm,race:kind,x,z,y:w.geo.standY(x,z),facing:dir});
   w.applyDerived(p);p.hp=p.maxHp;p.power=p.maxPower;w.rebuildGrid();
   const size={hrothi:1,thistlekin:.64,troll:1.36}[kind];
   r.focus.set(x,p.y,z);
   const a=dir+angle;
   r.camera.position.set(x+Math.cos(a)*2.5*size,p.y+.75*size,z+Math.sin(a)*2.5*size);
   r.camera.lookAt(x,p.y+.65*size,z);
   r.render(1/60,false);
   for(let i=0;i<11;i++)r.render(1/60,false);
   r.render(1/60,true);hud.update(.15);
   const v=r.views.get(p.id);
   return [r.renderer.domElement.toDataURL(),p.y,groundY(w.geo,x,z),v.rig.height,!!v.feet];
 };
 return {warm,median,vis,probes};
}));
for(const [k,...args] of [['hill',-748,518,2.276,'hrothi',-.38],['small',-748,518,2.276,'thistlekin',-.38],['tall',-748,518,2.276,'troll',-.38],['side',-748,518,.705,'hrothi',1.57],['bank',-562,314,-.143,'hrothi',.24],['paving',-790,456,2.276,'hrothi',-.38]]){
 const [img,...rest]=await page.evaluate(args=>placeHero(...args),args);console.log(k,rest);require('node:fs').writeFileSync('/tmp/b487/'+version+'-'+k+'.png',Buffer.from(img.split(',')[1],'base64'))
}
if(version==='after')console.log(await page.evaluate(async()=>{
 const {world:w,renderer:r}=game,p=w.player, {startOf,DUNGEONS}=await import('/src/game/dungeon.ts');
 const {jolt}=await import('/src/render/react.ts');
 const v=r.views.get(p.id),samples=r.footGround;
 let probes=0;r.footGround=(x,z)=>{probes++;return samples(x,z)};
 const results={};
 const check=(name,x,z,skip=true)=>{
   probes=0;Object.assign(p,{x,z,y:w.geo.standY(x,z)});
   v.pos.set(x,p.y,z);
   const camera=r.camera.position.clone();
   r.render(1/60,false);
   const valid=!!v.feet&&v.rig.root.position.equals(v.pos)&&camera.equals(r.camera.position)&&v.rig.body.getObjectByName('Shin_L').quaternion.toArray().every(Number.isFinite);
   results[name]=[probes,valid,skip?probes===0:probes===10];
 };
 const door=w.entrances[0],dg=startOf(DUNGEONS[0]);
 check('door',door.x,door.z);check('dungeon',dg.x,dg.z);
 check('shore',-562,314,false);
 check('wading',-562,321);
 p.vy=4;check('jump',-748,518);p.vy=0;
 v.rig.casting='test';check('cast',-748,518,false);v.rig.casting=null;
 jolt(v.hits,'flinch',w.t-.06,-750,518,-748,518,1);check('hit',-748,518,false);
 p.dead=true;check('death',-748,518);p.dead=false;check('revive',-748,518,false);
 return results;
}));
}finally{await browser.close()}
})();
