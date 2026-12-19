const {chromium}=require('playwright'),fs=require('fs');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 page.on('pageerror',e=>console.error(e));
 await page.route('**/probe',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
 await page.goto('http://localhost:4872/probe');
 console.log(await page.evaluate(async()=>{
 const hero='/src/render/hero.ts',code=await(await fetch(hero)).text();
 const T=await import(code.match(/import \* as THREE from "([^"]+)"/)[1]);
 const {World}=await import('/src/game/world.ts'),{groundY}=await import('/src/render/terrain.ts'),{buildHero,heroAssets}=await import(hero);
 const {plantedFeet}=await import('/src/render/feet.ts'),{animate}=await import('/src/render/models.ts');
 const {apply}=await import('/src/render/react.ts');
 const w=new World(7,{populate:false,headless:true});
 const g=(x,z)=>groundY(w.geo,x,z);
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(46,640/720,.05,40);
 const renderer=new T.WebGLRenderer({antialias:true});renderer.setSize(640,720);
 renderer.shadowMap.enabled=true;
 scene.background=new T.Color('#beced9');scene.fog=new T.Fog('#beced9',5,17);
 const light=new T.DirectionalLight(0xffebd5,2.35);
 light.castShadow=true;light.shadow.mapSize.set(512,512);light.shadow.normalBias=.006;
 Object.assign(light.shadow.camera,{top:2,bottom:-2,left:-2,right:2,near:0.2,far:12});light.shadow.camera.updateProjectionMatrix();
 scene.add(new T.HemisphereLight(0xe7f1ff,0xab9368,1.7),light,light.target);
 const v=new T.Vector3(),q=new T.Quaternion(),axis=new T.Vector3(0,1,0);
 const results=[];
 for(const race of ['hrothi','thistlekin','troll']){
   const cls=race==='thistlekin'?'ranger':'huskarl',ch=World.newChar('Tester',cls==='ranger'?1:2,cls,7,race);
   const e=w.spawnPlayer(ch),asset=await heroAssets.request(cls);
   const rig=buildHero(e,asset),root=rig.root,feet=plantedFeet(root);
   const meshes=[];
   root.updateMatrixWorld(true);
   root.traverse(m=>{if(m.isSkinnedMesh&&m.visible){
     const points=[];
     for(let i=0;i<m.geometry.attributes.position.count;i++){
       m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld);
       if(v.y<.014&&Math.abs(v.z)>.013) points.push([i,v.z<0?0:1]);
     }
     if(points.length)meshes.push([m,points]);
   }});
   function clearance(){
     root.updateMatrixWorld(true);
     const low=[999,999];
     for(const [m,ps] of meshes)for(const [i,j] of ps){
       m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld);
       low[j]=Math.min(low[j],v.y-g(v.x,v.z));
     }
     return low.map(x=>+(x*1000).toFixed(1));
   }
   for(const [x,z,f] of [[-748,518,2.276],[-562,314,-.143],[-790,456,2.276]]){
     root.position.set(x,w.geo.standY(x,z),z);root.rotation.y=-f;
     const old=clearance();feet.update(.016,g);const now=clearance();feet.restore();
     results.push([race,x,...old,...now]);
   }

   for(const f of [.705,.705+Math.PI,2.276]){
     const fps=60;let errs=[],diffs=[],peaks=[];
     for(let i=0;i<120;i++){
       const x=-748+Math.cos(f)*(i-60)*.06,z=518+Math.sin(f)*(i-60)*.06;
       root.position.set(x,w.geo.standY(x,z),z);root.rotation.y=-f;
       Object.assign(e,{x,z,facing:f});
       animate(rig,e,1/fps,.06,i/fps);
       const raw=clearance();
       const ref=[0,1].map(id=>Math.min(...meshes.flatMap(([m,ps])=>ps.filter(([i,j])=>id===j).map(([i])=>m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld).y-root.position.y))));
       feet.update(1/fps,g);
       const fin=clearance();
       for(let l=0;l<2;l++)if(ref[l]<.02&&i>9){errs.push(Math.abs(raw[l]));diffs.push(Math.abs(fin[l]));peaks.push([i,l,raw[l],fin[l],ref[l]])}
       feet.restore();
     }
     const stats=arr=>[Math.round(arr.reduce((a,b)=>a+b,0)/arr.length),Math.max(...arr)];
     results.push([race,f,...stats(errs),...stats(diffs),peaks.sort((a,b)=>Math.abs(b[3])-Math.abs(a[3]))[0]]);
   }
 }
 return results;
 }));
 }finally{await browser.close()}
})();
