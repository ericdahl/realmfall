const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
  try {
    const page=await browser.newPage();
    await page.route('**/probe',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
    await page.goto('http://localhost:5581/probe');
    const old=await page.evaluate(async()=>{
      const {World}=await import('/src/game/world.ts'), {bundle,encodeCode}=await import('/src/ui/transfer.ts');
      const {autoSpec,BUILDS}=await import('/src/game/specs.ts');
      const c=World.newChar('Runa',2,'skald',7);
      c.level=20;c.specs=autoSpec('skald',20,[.7,1,.3]);
      c.hotbar.splice(4,4,'song_of_iron','cleave','gash','skullsplitter');
      return {code:await encodeCode(bundle([c])),bar:c.hotbar};
    });
    await page.goto('http://localhost:5582/probe');
    const result=await page.evaluate(async code=>{
      const {World}=await import('/src/game/world.ts'), {decodeSave,bundle,encodeCode}=await import('/src/ui/transfer.ts');
      const {importSave,loadChars,saveChar}=await import('/src/ui/save.ts');
      const {MOB_BY_ID}=await import('/src/game/data.ts');
      importSave((await decodeSave(code)).chars);
      const w=new World(7,{populate:false,headless:true}),c=loadChars()[0],p=w.spawnPlayer(c);
      const t=w.add(w.makeMob(MOB_BY_ID.troll,20,p.x+2,p.z));
      w.defenseRoll=()=> 'hit';w.awake=()=>false;
      p.target=t.id;
      const err=w.useAbility(p,c.hotbar[4]);for(const a of c.hotbar.slice(5,8)){w.useAbility(p,a);w.swing(p,t,false)}
      saveChar(c);
      const [saved]=(await decodeSave(await encodeCode(bundle(loadChars())))).chars;
      return {bar:saved.hotbar,known:saved.hotbar.slice(4,8).every(a=>p.abilities.includes(a)),err,marked:p.reinforcedSong==='song_of_iron',persisted:'reinforcedSong' in saved};
    },old.code);
    console.log(result);
    assert.deepEqual(result,{bar:old.bar,known:true,err:null,marked:true,persisted:false});
  }finally{await browser.close()}
})();
