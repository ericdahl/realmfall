import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, MOB_BY_ID } from '../src/game/data';
import { autoSpec, BUILDS, spent } from '../src/game/specs';

it('compares Focus from a fixed position and after displacement', () => {
  for (const level of [10,20]) for (const seconds of [12,90]) for (const seed of [7,19,41]) for (const leave of [false,true]) {
    const w = new World(seed, {populate:false,headless:true});
    const ch = World.newChar('Stone',2,'runecarver',seed);
    Object.assign(ch,{level,x:-606,z:350,specs:autoSpec('runecarver',level,BUILDS.runecarver[0])});
    const p = w.spawnPlayer(ch);
    const t = w.add(w.makeMob(MOB_BY_ID.troll,level,-590,350));
    t.hp=t.maxHp=100000;
    (w as unknown as {awake():boolean}).awake=()=>false;
    p.target=t.id;
    let up=0,power=0,casts=0;
    for(let tick=0;tick<seconds*20;tick++){
      if(!p.cast){
        if(w.useAbility(p,'focus')===null) {
          power+=ABILITIES.focus.cost;
          if(leave) p.z = p.z===350 ? 354 : 350;
        }
        for(const id of ['great_rune','rune_bolt']) if(w.useAbility(p,id)===null){
          power+=ABILITIES[id].cost; casts++; break;
        }
      }
      if(w.inFocusRune?.(p)) up++;
      w.tick(.05);
    }
    if(p.cast){power-=ABILITIES[p.cast.ab].cost;casts--}
    const damage=t.dmgBy.get(p.id)??0;
    expect(damage).toBeGreaterThan(0);
    console.log('RESULT',level,seconds,seed,leave?'away':'stay',spent(ch.specs),damage,power,(5*up/seconds).toFixed(1),casts);
  }
},90000);
