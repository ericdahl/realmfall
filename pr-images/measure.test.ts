import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, MOB_BY_ID } from '../src/game/data';
import { autoSpec, spent } from '../src/game/specs';

it('compares paired shield builds under one or three attackers', () => {
  for (const level of [10,20]) for (const seconds of [12,90]) for (const seed of [7,19,41]) for (const pressure of [1,3]) {
    const w = new World(seed, {populate:false,headless:true});
    const ch = World.newChar('Guard',0,'warden',seed);
    Object.assign(ch,{level,x:-606,z:350,specs:autoSpec('warden',level,[0.7,0.7,1])});
    const p = w.spawnPlayer(ch);
    w['awake']=()=>false;
    const targets=Array.from({length:pressure},(_,i)=>{
      const t=w.add(w.makeMob(MOB_BY_ID.troll,level,p.x+2,p.z+[0,-1.3,1.3][i]));
      t.hp=t.maxHp=100000;
      return Object.assign(t,{target:p.id,attacking:true,facing:Math.PI,swingAt:0.6+i*1.2});
    });
    Object.assign(p,{target:targets[0].id,attacking:true,facing:0});
    let cost=0, guards=0, secondsUp=0, counters=0, landed=0, defences=0;
    const foe=targets[0];
    for(let tick=0;tick<seconds*20;tick++){
      p.hp=p.maxHp;
      const mode=w.riposteMode?.(p);
      if(mode==='ready' && w.guardCue(p,foe) && !w.useAbility(p,'riposte'))guards++;
      if(mode==='counter' && !w.useAbility(p,'riposte'))counters++;
      if(w.riposteMode?.(p)==='guard')secondsUp++;
      if(!p.queuedStyle && p.swingAt<=w.t+.05 && !w.styleBlocked(p,foe,ABILITIES.riposte))w.useAbility(p,'riposte');
      const last=p.lastStyle;
      w.tick(.05);
      if(p.lastStyle!==last && p.lastStyle?.id==='riposte'){cost+=ABILITIES.riposte.cost;landed++}
      for(const ev of w.events)if(ev.type==='dmg'&&ev.id===p.id&&['block','parry'].includes(ev.result))defences++;
      w.events.length=0;
    }
    const damage=targets.reduce((s,t)=>s+(t.dmgBy.get(p.id)??0),0);
    expect(damage).toBeGreaterThan(0);
    console.log('RESULT',level,seconds,seed,pressure,spent(ch.specs),damage,cost,landed,defences,guards,secondsUp/20,counters);
  }
},180000);
