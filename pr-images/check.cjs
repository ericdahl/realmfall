const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try {
 const page=await browser.newPage();
 await page.route('**/probe',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
 await page.goto('http://localhost:5543/probe');
 const old=await page.evaluate(async()=>{
  const {World}=await import('/src/game/world.ts')
  const hero=World.newChar('Saved',2,'skald',7)
  hero.level=20;hero.specs.battlesongs=10;hero.hotbar[7]='song_of_the_hearth'
  return JSON.stringify(hero)
 });
 await page.goto('http://localhost:5544/probe');
 const out=await page.evaluate(async old=>{
  const {World}=await import('/src/game/world.ts'), {loadChars,saveChar}=await import('/src/ui/save.ts')
  const {playEvents}=await import('/src/ui/sounds.ts'),audio=await import('/src/ui/audio.ts')
  localStorage.setItem('realmfall.chars','['+old+']')
  const ch=loadChars()[0];saveChar(ch)
  const w=new World(7,{populate:false,headless:true}),p=w.spawnPlayer(loadChars()[0])
  Object.assign(p,{x:-606,z:350,endu:55});w.run(.25)
  const error=w.useAbility(p,ch.hotbar[7])
  const {MOB_BY_ID}=await import('/src/game/data.ts')
  const foe=w.add(w.makeMob(MOB_BY_ID.troll,18,p.x+4,p.z))
  w.damage(p,foe,Math.ceil(.62*p.maxHp),'melee',false,'hit')
  const events=w.events.filter(ev=>ev.type==='buff'&&ev.name==='Hearth Ward')
  let generated=0, ended=0, counts=[]
  for(const method of ['createOscillator','createBufferSource']){
    const orig=AudioContext.prototype[method]
    AudioContext.prototype[method]=function(...args){const node=orig.apply(this,args);generated++;node.addEventListener('ended',()=>ended++);return node}
  }
  for(const [mute,hide] of [[false,false],[true,false],[false,true],[false,false]]){
    audio.setMuted(mute);audio.setAudioHidden(hide);
    const before=generated;playEvents(w,events);counts.push(generated-before)
  }
  await new Promise(resolve=>setTimeout(resolve,1100))
  return {slot:ch.hotbar[7],error,song:p.song,events,counts,generated,ended}
 },old);
 console.log(JSON.stringify(out));
 if(out.error||out.song!=='song_of_the_hearth'||out.counts.join()!=='2,0,0,2'||out.generated!==out.ended)process.exitCode=1;
 }finally{await browser.close()}
})();
