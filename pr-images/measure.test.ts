import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, BOSSES, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS, spent } from '../src/game/specs';

// Run in both checkouts. Use the same gear and point budget, no incoming attacks or target movement.
// The rotation skips unavailable spells. Natural power recovery, resists and critical hits still apply.
it('compares Light, Void and hybrid rotations on level-matched targets', () => {
  for (const level of [10,20]) for (const seconds of [12,90]) for (const seed of [7,19,41]) {
    const builds = [...BUILDS.mistweaver, [1,.7,0]];
    for (const [i,build] of builds.entries()) {
      const w = new World(seed, {populate:false, headless:true});
      const ch = World.newChar('Violet', 1, 'mistweaver', seed);
      Object.assign(ch, {level,x:-606,z:350,specs:autoSpec('mistweaver',level,build)});
      const p = w.spawnPlayer(ch);
      const boss = BOSSES.den_mother;
      const t = w.add(seconds===12 ? w.makeMob(MOB_BY_ID.troll,level,-590,350) :
        w.makeMob(MOB_BY_ID[boss.mob],level,-590,350,undefined,{boss}));
      t.hp=t.maxHp=100000;
      (w as unknown as {awake(): boolean}).awake=()=>false;
      p.target=t.id;
      const light = p.abilities.includes('radiant_lance') ? 'radiant_lance' : 'light_bolt';
      const rotation = i===0 ? ['radiant_lance','light_bolt'] :
        i===1 ? ['entropy','oblivion','unmaking','void_bolt','unmaking'] :
        ['entropy',light,'void_bolt',light];
      let next=0, up=0, power=0;
      for(let tick=0; tick<seconds*20; tick++) {
        if(!p.cast) {
          for(let j=0; j<rotation.length; j++) {
            const spell = rotation[next++ % rotation.length];
            if(w.useAbility(p,spell)===null) { power+=ABILITIES[spell].cost; break; }
          }
        }
        w.tick(.05);
        if(w.distortion?.(p,t)) up++;
      }
      if(p.cast) power-=ABILITIES[p.cast.ab].cost;
      const damage=t.dmgBy.get(p.id)??0;
      const resists=w.events.filter(e=>e.type==='dmg' && e.result==='resist').length;
      const bursts=w.events.filter(e=>e.type==='projectile' && e.distortion==='collapse').length;
      expect(damage).toBeGreaterThan(0);
      console.log('RESULT',level,seconds,seed,i,spent(ch.specs),damage,power,(5*up/seconds).toFixed(1),resists,bursts);
    }
  }
},90000);
