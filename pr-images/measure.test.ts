import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS, spent } from '../src/game/specs';

it('measures fixed-health output and separate survival under counterattacks', () => {
  for (const level of [10,20]) for (const seconds of [12,90]) for (const seed of [7,19,41]) for (const hp of [100,50,25]) {
    function trial(duel: boolean) {
      const w = new World(seed, {populate:false,headless:true});
      const ch = World.newChar('Stone',2,'huskarl',seed);
      Object.assign(ch,{level,x:-606,z:350,specs:autoSpec('huskarl',level,BUILDS.huskarl[1])});
      const p = w.spawnPlayer(ch);
      const t = w.add(w.makeMob(MOB_BY_ID.troll,level,-604,350));
      t.hp=t.maxHp=100000;
      (w as unknown as {awake():boolean}).awake=()=>false;
      Object.assign(p,{hp:p.maxHp*hp/100,target:t.id,attacking:true,facing:0});
      Object.assign(t,{target:p.id,attacking:duel,facing:Math.PI});
      let up=0,cost=0;
      for(let tick=0;tick<seconds*20 && !p.dead;tick++){
        if(!duel) p.hp=p.maxHp*hp/100;
        if(!w.useAbility(p,'berserk'))cost+=ABILITIES.berserk.cost;
        if(p.effects.some(f=>f.name==='Berserk' && f.until>w.t)) up++;
        w.tick(.05);
      }
      return {damage:t.dmgBy.get(p.id)??0,cost,up,points:spent(ch.specs),alive:+!p.dead,time:w.t.toFixed(2),hp:Math.round(p.hp)};
    }
    const d=trial(false), s=trial(true);
    expect(d.damage).toBeGreaterThan(0);
    console.log('RESULT',level,seconds,seed,hp,d.points,d.damage,d.cost,d.up/20,s.time,s.alive,s.hp);
  }
},240000);
