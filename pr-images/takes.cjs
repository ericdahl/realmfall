// Start Vite on port 5182. Run in a directory containing Playwright.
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
await page.route('http://localhost:5182/', r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
await page.goto('http://localhost:5182/');
const samples=await page.evaluate(async()=>{
 const {renderTake,sfx,speaker,rms,peak}=await import('/src/ui/audio.ts');
 const results=[];
 const random=Math.random;
 try {
 for(const mode of ['solo','normal','busy','background','overlap']){
  for(const changed of [false,true]){
   let seed=7;
   Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
   const {data,sampleRate}=await renderTake(1.6,(c,route)=>{
    window.take={c,route};
    if(mode!=='solo') for(let i=0;i<10;i++){
     const weapon=['sword','axe','mace'][i%3],material=['plate','leather','chain'][i%3];
     sfx.hit({weapon,material},{delay:.07+i*.098,combat:'background',minor:true,pan:i%2?.45:-.45,wet:.24,vol:.34});
    }
    if(mode!=='background') for(const delay of (mode==='overlap'?[.555,.625]:[.555])){
      const crit=mode!=='normal';
      sfx.contact({weapon:'sword',crit,material:'plate'},{delay,combat:changed&&crit?'critical':undefined});
    }
    delete window.take;
   });
   const hp=speaker(data,sampleRate),ref=changed?results.at(-1).data:data;
   results.push({mode,changed,peak:peak(data,0,data.length),rms:rms(data,0,data.length),tail:rms(data,57330,data.length),speaker:rms(hp,0,data.length),difference:rms(data.map((x,i)=>x-ref[i]),0,data.length),data:Array.from(data)});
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
