const {chromium}=require('playwright'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try {
  const page=await browser.newPage();
  await page.route('**/probe',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
  await page.route('**/src/ui/audio.ts',async r=>{
    const res=await r.fetch();
    const body=(await res.text()).replace('function snd(p = {}) {','function snd(p = {}) { if (window.take) return new Snd(window.take.c,p,window.take.route);')+
      '\nexport const takeHorn = () => renderTake(2, (c,route) => { window.take={c, route};sfx.battleHorn({}); });';
    await r.fulfill({response:res,body});
  });
  await page.goto('http://localhost:5582/probe');
  const samples=await page.evaluate(async()=>{
    const {takeHorn}=await import('/src/ui/audio.ts');
    return [...(await takeHorn()).data];
  });
  const peak=Math.max(...samples.map(Math.abs));
  console.log('peak',peak,'tail',Math.max(...samples.slice(-4410).map(Math.abs)));
  if(!Number.isFinite(peak)||peak>1||peak<0.01)throw Error('invalid output');
  fs.writeFileSync('/tmp/b558/horn.pcm',Buffer.from(Int16Array.from(samples,x=>x*32767).buffer));
 }finally{await browser.close()}
})();
