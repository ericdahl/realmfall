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
   for(const fps of [30,120]){
     let max=0,prev=null;
     for(let i=0;i<fps*2;i++){
       const x=-748,z=518;root.position.set(x,w.geo.standY(x,z),z);root.rotation.y=-2.276-i/fps*Math.PI;
       rig.casting=i<fps?'test':null;
       animate(rig,e,1/fps,0,i/fps);
       apply(rig.body,{px:0,pz:0,ry:0,rx:0,rz:i>fps?.08*Math.sin((i-fps)/fps*Math.PI):0},false);
       feet.update(1/fps,g);root.updateMatrixWorld(true);
       const knee=root.getObjectByName('Shin_L').getWorldPosition(v);
       if(prev)max=Math.max(max,knee.distanceTo(prev)*fps);
       prev=knee.clone();
       feet.restore();
     }
     results.push([race,fps,'peak turning knee m/s',+max.toFixed(3)]);
   }
 }
 let pair,patch,origin,dir;
 window.start=async flat=>{
   if(patch)scene.remove(patch);
   if(pair)for(const a of pair)scene.remove(a.rig.root);
   origin=flat?[-790,456]:[-748,518];dir=flat?0:.705;
   const [x,z]=origin;
   const geo=new T.PlaneGeometry(48,48,8,8);geo.rotateX(-Math.PI/2);geo.translate(Math.round(x/6)*6,0,Math.round(z/6)*6);
   const pts=geo.attributes.position,uv=geo.attributes.uv;
   for(let i=0;i<pts.count;i++){const x=pts.getX(i),z=pts.getZ(i);pts.setY(i,w.geo.height(x,z));uv.setXY(i,x,z)}
   geo.computeVertexNormals();
   const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
   const c=canvas.getContext('2d');c.fillStyle=flat?'#988d7e':'#7b895b';c.fillRect(0,0,256,256);
   let seed=7;const rnd=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);
   for(let i=0;i<6000;i++){c.fillStyle=rnd()<.5?'#ffffff12':'#1b180d1c';c.fillRect(rnd()*256,rnd()*256,2+rnd()*6,1+rnd()*3)}
   c.strokeStyle='#312f2355';c.lineWidth=2;c.strokeRect(0,0,256,256);
   const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;
   patch=new T.Mesh(geo,new T.MeshStandardMaterial({map,roughness:.88}));patch.receiveShadow=true;scene.add(patch);
   const asset=await heroAssets.request('huskarl');
   pair=[0,1].map(i=>{
     const e=w.spawnPlayer(World.newChar('Tester',2,'huskarl',7,'hrothi'));
     e.x=x;e.z=z;
     const rig=buildHero(e,asset);scene.add(rig.root);
     return {e,rig,feet:i?plantedFeet(rig.root):undefined};
   });
 };
 window.take=frame=>{
   const phase=Math.floor(frame/36),t=frame%36;
   const f=dir+[Math.PI/2,0,Math.PI,Math.PI/2][phase];
   const shift=phase?(t-18)*.15:0;
   const x=origin[0]+Math.cos(f)*shift,z=origin[1]+Math.sin(f)*shift,y=w.geo.standY(x,z);
   const view=f+(phase===3?-.45:phase?1.22:-.35);
   light.target.position.set(x,y+.8,z);
   light.position.set(x+Math.cos(view+.7)*3,y+5,z+Math.sin(view+.7)*3);
   cam.position.set(x+Math.cos(view)*2.72,y+.95,z+Math.sin(view)*2.72);
   cam.lookAt(x,y+.91,z);
   for(const {rig,e,feet} of pair){
     feet?.restore();
     Object.assign(e,{x,y,z,facing:f});rig.root.position.set(x,y,z);rig.root.rotation.y=-f;
     animate(rig,e,1/24,phase?.15:0,frame/24);
     feet?.update(1/24,g);
   }
   return pair.map(a=>{
     for(const b of pair)b.rig.root.visible=b===a;
     renderer.render(scene,cam);return renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1];
   });
 };
 return results;
 }));
 if(process.argv[2]==='measure')return;
 for(const name of ['slope','flat']){
   await page.evaluate(flat=>start(flat),name==='flat');
   for(let i=0;i<144;i++){
     const frames=await page.evaluate(i=>take(i),i);
     frames.forEach((img,j)=>fs.writeFileSync('/tmp/b487/'+name+j+'-'+String(i).padStart(3,'0')+'.jpg',Buffer.from(img,'base64')));
   }
   console.log(name)
 }
 }finally{await browser.close()}
})();
