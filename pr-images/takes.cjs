// Start Vite on port 5684. Run in a directory containing Playwright.
const {chromium}=require('playwright'),fs=require('node:fs');
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
try {
const page=await browser.newPage();
await page.route('**/src/ui/audio.ts*',async route=>{
 const response=await route.fetch();
 const src=(await response.text()).replace('function snd(p = {}) {','function snd(p = {}) { if (window.take) return new Snd(window.take.c,p,window.take.route);');
 await route.fulfill({response,body:src+'\nexport { renderTake, speaker, rms, peak };'});
});
await page.route('http://localhost:5684/', r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
await page.goto('http://localhost:5684/');
const samples=await page.evaluate(async()=>{
 const {renderTake,sfx,speaker,rms,peak}=await import('/src/ui/audio.ts');
 const results=[];
 const random=Math.random;
 try {
 for(const [material,mode] of [['plate'],['chain'],['leather'],['bone'],[null],['plate','crit'],['plate','block'],['plate','busy']]){
  for(const changed of [false,true]){
   let seed=7;
   Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
   const {data,sampleRate}=await renderTake(.9,(c,route)=>{
    window.take={c,route};
    if(mode==='busy') for(let i=0;i<6;i++) sfx.hit({weapon:'axe'},{delay:i*.055,minor:true,pan:i%2?.45:-.45,wet:.25,vol:.28});
    const blow={weapon:'sword',material:changed?material:undefined,crit:mode==='crit'};
    sfx[mode==='block'?'block':'hit'](blow,{delay:mode==='busy'?.14:.02});
    delete window.take;
   });
   const hp=speaker(data,sampleRate),ref=changed?results.at(-1).data:data;
   results.push({material,mode,changed,peak:peak(data,0,data.length),rms:rms(data,0,22050),tail:rms(data,22050,data.length),speaker:rms(hp,0,22050),accent:rms(speaker(data.map((x,i)=>x-ref[i]),sampleRate),0,22050),data:Array.from(data)});
  }
 }
 } finally {Math.random=random}
 return results;
});
const raw=new Float32Array(samples.flatMap(x=>x.data));
fs.writeFileSync('takes.f32',Buffer.from(raw.buffer));
for(const {data,...row} of samples) console.log(Object.values(row).map(x=>typeof x==='number'?x.toFixed(6):x).join(' '));
}finally{await browser.close()}
})();
