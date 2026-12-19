const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
  try {
    const page=await browser.newPage();
    await page.route('**/probe',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
    await page.goto('http://localhost:5559/probe');
    const old=await page.evaluate(async()=>{
      const {World}=await import('/src/game/world.ts'), {bundle,encodeCode}=await import('/src/ui/transfer.ts');
      const {autoSpec,BUILDS}=await import('/src/game/specs.ts');
      const c=World.newChar('Briar',1,'thornguard',7);
      c.level=20;c.specs=autoSpec('thornguard',20,BUILDS.thornguard[0]);
      c.hotbar.splice(4,4,'shield_bash','thorn_skin','shield_slam','slash');
      return {code:await encodeCode(bundle([c])),bar:c.hotbar};
    });
    await page.goto('http://localhost:5560/probe');
    const result=await page.evaluate(async code=>{
      const {World}=await import('/src/game/world.ts'), {decodeSave,bundle,encodeCode}=await import('/src/ui/transfer.ts');
      const {importSave,loadChars,saveChar}=await import('/src/ui/save.ts');
      const {MOB_BY_ID}=await import('/src/game/data.ts');
      importSave((await decodeSave(code)).chars);
      const w=new World(7,{populate:false,headless:true}),c=loadChars()[0],p=w.spawnPlayer(c);
      const t=w.add(w.makeMob(MOB_BY_ID.troll,20,p.x+5,p.z));
      w.defenseRoll=()=> 'block';w.awake=()=>false;
      p.target=t.id;
      const err=w.useAbility(p,c.hotbar[5]);w.swing(t,p,false);
      saveChar(c);
      const [saved]=(await decodeSave(await encodeCode(bundle(loadChars())))).chars;
      return {bar:saved.hotbar,known:saved.hotbar.slice(4,8).every(a=>p.abilities.includes(a)),err,marked:w.briars(p)?.count===1,persisted:'effects' in saved};
    },old.code);
    console.log(result);
    assert.deepEqual(result,{bar:old.bar,known:true,err:null,marked:true,persisted:false});
  }finally{await browser.close()}
})();
