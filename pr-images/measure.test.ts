import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, BOSSES, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';

// Run once in each checkout. Same gear, Fire/Storm allocation and repeated spell sequence.
// Keep real costs, resists, regeneration, crits and cast times. No AI or incoming damage.
it('compares a six-target pull and a sustained boss rotation', () => {
  for (const level of [10, 20]) for (const seconds of [12, 90]) for (const seed of [7, 19, 41]) {
    const w = new World(seed, {populate:false, headless:true});
    const ch = World.newChar('Tester', 0, 'wizard', seed);
    Object.assign(ch, {level, x:606, z:350, specs:autoSpec('wizard',level,BUILDS.wizard[0])});
    const p = w.spawnPlayer(ch);
    const boss = BOSSES.den_mother;
    const pack = Array.from({ length: seconds===12 ? 6 : 1 }, (_,i) => {
      const mob = seconds===12 ? w.makeMob(MOB_BY_ID.troll, level, 611, 348+i) :
        w.makeMob(MOB_BY_ID[boss.mob], level, 611, 350, undefined, {boss});
      mob.hp = mob.maxHp = 100000;
      return w.add(mob);
    });
    (w as unknown as { awake(): boolean }).awake = () => false;
    p.target = pack[0].id;
    const rotation = ['immolate', 'fire_bolt', 'fire_bolt', ...(level===20?['meteor']:[]), 'flame_ring'];
    let next=0, up=0, power=0;
    for(let tick=0; tick<seconds*20; tick++) {
      if(!p.cast) {
        for(let i=0; i<rotation.length; i++) {
          const spell = rotation[next++ % rotation.length];
          if(w.useAbility(p,spell)===null) { power+=ABILITIES[spell].cost; break; }
        }
      }
      w.tick(.05);
      if(w.embers?.(p,pack[0])) up++;
    }
    if(p.cast) power-=ABILITIES[p.cast.ab].cost;
    const damage=pack.reduce((sum,v)=>sum+(v.dmgBy.get(p.id)??0),0);
    const resists=w.events.filter(e=>e.type==='dmg' && e.result==='resist').length;
    expect(damage).toBeGreaterThan(0);
    console.log('RESULT',level,seconds,seed,damage,power,(5*up/seconds).toFixed(1),resists);
  }
},60000);
