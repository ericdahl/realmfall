import { expect, it } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, MOB_BY_ID } from '../src/game/data';
import { autoSpec, spent } from '../src/game/specs';

it('compares axe chains with both battlesongs', () => {
  for (const level of [10,20]) for (const seconds of [12,90]) for (const seed of [7,19,41]) for (const song of ['song_of_iron','song_of_the_hearth']) {
    const w = new World(seed, {populate:false,headless:true});
    const ch = World.newChar('Runa',2,'skald',seed);
    Object.assign(ch,{level,x:-606,z:350,specs:autoSpec('skald',level,[0.7,1,0.3])});
    const p = w.spawnPlayer(ch);
    w['awake']=()=>false;
    const t=w.add(w.makeMob(MOB_BY_ID.troll,level,p.x+2,p.z));
    t.hp=t.maxHp=100000;
    t.facing=Math.PI;
    Object.assign(p,{target:t.id,attacking:true,facing:0});
    const power=p.power;
    expect(w.useAbility(p,song)).toBeNull();
    const paid=power-p.power;
    let cost=0, up=0, pulses=0, wards=0;
    const chain=p.abilities.includes('skullsplitter');
    for(let tick=0;tick<seconds*20;tick++){
      if(!p.queuedStyle && p.swingAt<=w.t+.05){
        const last=p.lastStyle?.id;
        const style=last==='cleave'?'gash':chain && last==='gash'?'skullsplitter':'cleave';
        expect(w.useAbility(p,style)).toBeNull();
      }
      const last=p.lastStyle;
      w.tick(.05);
      if(p.lastStyle && p.lastStyle!==last) cost+=ABILITIES[p.lastStyle.id].cost;
      if(w.buffSum(p,song==='song_of_iron'?'dmg':'hearth')>(song==='song_of_iron'?.08:.06))up++;
      for(const ev of w.events)if(ev.type==='song'&&'reinforced' in ev&&ev.reinforced)pulses++;
      if(tick%540===200){
        p.hp=p.maxHp;
        w.damage(p,t,Math.ceil(.61*p.maxHp),'melee',false,'hit');
        wards+=p.effects.find(f=>f.type==='absorb')?.value??0;
      }
      w.events.length=0;
    }
    const damage=t.dmgBy.get(p.id)??0;
    expect(damage).toBeGreaterThan(0);
    console.log('RESULT',level,seconds,seed,song,spent(ch.specs),damage,cost,paid,up/20,pulses,wards);
  }
},180000);
