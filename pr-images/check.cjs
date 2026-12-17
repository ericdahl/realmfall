const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try {
 const page=await browser.newPage();
 await page.route('**/probe',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
 await page.goto('http://localhost:5541/probe');
 const old=await page.evaluate(async()=>{
  const {World}=await import('/src/game/world.ts')
  const hero=World.newChar('Saved',1,'bard',7)
  hero.level=10;hero.specs.songs=5;hero.hotbar[7]='song_of_breath'
  return JSON.stringify(hero)
 });
 await page.goto('http://localhost:5542/probe');
 const out=await page.evaluate(async old=>{
  const {World}=await import('/src/game/world.ts'), {loadChars,saveChar}=await import('/src/ui/save.ts')
  const {playEvents}=await import('/src/ui/sounds.ts'),audio=await import('/src/ui/audio.ts')
  localStorage.setItem('realmfall.chars','['+old+']')
  const ch=loadChars()[0];saveChar(ch)
  const w=new World(7,{populate:false,headless:true}),p=w.spawnPlayer(loadChars()[0])
  Object.assign(p,{x:-606,z:350,endu:55});w.run(.25)
  const error=w.useAbility(p,ch.hotbar[7])
  w.input.mx=1;w.input.sprint=true;w.run(4.1);w.input.mx=0;w.input.sprint=false;w.run(.05)
  const events=w.events.filter(ev=>ev.type==='breath')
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
 if(out.error||out.song!=='song_of_breath'||out.counts.join()!=='3,0,0,3'||out.generated!==out.ended)process.exitCode=1;
 }finally{await browser.close()}
})();
