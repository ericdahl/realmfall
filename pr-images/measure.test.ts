import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, MOB_BY_ID } from '../src/game/data';
import { autoSpec, spent } from '../src/game/specs';

it('compares paired shield builds under one or three attackers', () => {
  for (const level of [10,20]) for (const seconds of [12,90]) for (const seed of [7,19,41]) for (const pressure of [1,3]) {
    const w = new World(seed, {populate:false,headless:true});
    const ch = World.newChar('Briar',1,'thornguard',seed);
    Object.assign(ch,{level,x:-606,z:350,specs:autoSpec('thornguard',level,[0.7,1,0.7])});
    const p = w.spawnPlayer(ch);
    w['awake']=()=>false;
    const targets=Array.from({length:pressure},(_,i)=>{
      const t=w.add(w.makeMob(MOB_BY_ID.troll,level,p.x+2,p.z+[0,-1.3,1.3][i]));
      t.hp=t.maxHp=100000;
      return Object.assign(t,{target:p.id,attacking:true,facing:Math.PI,swingAt:i*1.2});
    });
    Object.assign(p,{target:targets[0].id,attacking:true,facing:0});
    let cost=0, skin=0, up=0, blocks=0;
    const count=()=>w.briars?.(p)?.count??0;
    const observe=()=>{
      for(const ev of w.events)if(ev.type==='dmg'&&ev.id===p.id&&ev.result==='block')blocks++;
      w.events.length=0;
    };
    for(let tick=0;tick<seconds*20;tick++){
      p.hp=p.maxHp;
      if(w.useAbility(p,'thorn_skin')===null)cost+=ABILITIES.thorn_skin.cost;
      const blocked=p.lastDefense?.kind==='block' && w.t-p.lastDefense.t<4;
      if(blocked && w.useAbility(p,'shield_bash')===null)cost+=ABILITIES.shield_bash.cost;
      if(blocked && p.swingAt<=w.t+.05 && !p.queuedStyle)w.useAbility(p,'shield_slam');
      if(w.has(p,'thorns'))skin++;
      if(count())up++;
      const last=p.lastStyle;
      w.tick(.05);observe();
      if(p.lastStyle!==last && p.lastStyle?.id==='shield_slam')cost+=ABILITIES.shield_slam.cost;
    }
    const damage=targets.reduce((s,t)=>s+(t.dmgBy.get(p.id)??0),0);
    expect(damage).toBeGreaterThan(0);
    console.log('RESULT',level,seconds,seed,pressure,spent(ch.specs),damage,cost,skin/20,up/20,blocks);
  }
},180000);
