import { it, expect } from 'vitest';
import { World } from '../src/game/world';
import { BOSSES, MOB_BY_ID } from '../src/game/data';
import { autoSpec } from '../src/game/specs';
import type { Entity } from '../src/game/types';

// Controlled comparison, no AI, pathing, reinforcements or healing. Place the party within earshot.
for (const siege of [false, true]) for (const song of ['song_of_iron','song_of_the_hearth']) it(song + (siege ? ' siege' : ' boss'), () => {
  const w = new World(7, { headless:true, populate:siege });
  const ch = World.newChar('Tester', 2,'skald',7);
  Object.assign(ch,{level:20,x:-606,z:350,specs:autoSpec('skald',20,[.8,.5,.75])});
  const p = w.spawnPlayer(ch);
  if (!siege) for (const role of ['tank','archer','healer'] as const) w.hire(role,0);
  const group = [p,...(siege ? w.war.spawnBand(2,'warband',8).members.map(id=>w.get(id)!) : w.companions())];
  const k = w.keeps.find(k=>k.owner===0)!;
  const boss = BOSSES.den_mother;
  const target = siege ? w.get(k.doorId)! : w.add(w.makeMob(MOB_BY_ID[boss.mob],20,p.x+2,p.z,undefined,{boss}));
  const enemy = siege ? w.get(k.guardIds[0])! : target;
  const sim = w as unknown as { rebuildGrid():void; updateEffects(e:Entity):void; sing(e:Entity):void; swing(a:Entity,d:Entity,ranged:boolean):void };
  for (const a of group) {a.x=target.x-2; a.z=target.z}
  sim.rebuildGrid();
  expect(w.useAbility(p,song)).toBeNull();
  let prevented=0;
  for(let tick=1; tick<=4800 && !target.dead; tick++){
    w.t=tick/20;
    for(const a of group) sim.updateEffects(a);
    sim.sing(p);
    // Identical scripted pressure from full health. Four 17% hits then a 10% follow-up.
    if(tick%30===0 && tick<=150) for(const a of (siege ? group : [group[1]])){
      const incoming=Math.round(a.maxHp*(tick===150?.10:.17)), hp=a.hp;
      w.damage(a,enemy,incoming,siege?'arrow':'melee',false,'hit');
      prevented+=incoming-(hp-a.hp);
    }
    for(const a of group) if(a.swingAt<=w.t && !target.dead) {
      a.swingAt=w.t+a.weapon.speed*(a.weapon.ranged?.75:1);
      sim.swing(a,target,false);
    }
  }
  console.log({song,n:group.length,target:target.name,seconds:w.t,prevented,hp:target.hp});
  expect(target.dead).toBe(true);
});
