import * as THREE from 'three';
import { DUNGEON_FLOOR, VENTS, VENT_WARNING, VENT_COOLING } from '../game/dungeon';
import { Rng } from '../game/rng';
import type { World } from '../game/world';

/** Iron plates glow along their joints before the heat breaks through the floor. */
export function furnaceVent() {
  const group = new THREE.Group();
  const rect = VENTS[0];
  const width = rect.x1 - rect.x0, depth = rect.z1 - rect.z0;
  const heat = { value: 0 }, flash = { value: 0 };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.ShaderMaterial({
    uniforms: { heat, flash }, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 tile;
      void main() {
        tile = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 tile;
      uniform float heat, flash;
      void main() {
        vec2 p = tile * vec2(5., 8.);
        p.x += 0.5 * mod(floor(p.y), 2.);
        vec2 joint = min(fract(p), 1. - fract(p));
        float seam = 1. - smoothstep(.012, .065, min(joint.x, joint.y));
        vec2 edge = min(tile, 1. - tile);
        float rim = 1. - smoothstep(.002, .008, min(edge.x, edge.y));
        float glow = max(rim, seam) * (.55 + .45 * heat);
        gl_FragColor = vec4(mix(vec3(.65,.12,.012), vec3(1.,.71,.19), max(glow,flash)),
          clamp(.12 + .12 * heat + .65 * glow + .58 * flash, 0., .94));
      }`,
  }));
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);
  const rng = new Rng(69);
  const positions = new Float32Array(180 * 3);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = rng.range(-width / 2, width / 2);
    positions[i + 1] = rng.next();
    positions[i + 2] = rng.range(-depth / 2, depth / 2);
  }
  const sparks = new THREE.BufferGeometry();
  sparks.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const time = { value: 0 };
  group.add(new THREE.Points(sparks, new THREE.ShaderMaterial({
    uniforms: { time, heat, flash }, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float time, heat, flash;
      varying float age;
      void main() {
        age = fract(position.y + time * .7);
        vec3 p = vec3(position.x, age * (.6 + heat + 2. * flash), position.z);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((28. + flash * 60.) / max(.1, -mv.z), 1., 12.);
      }`,
    fragmentShader: `
      varying float age;
      void main() {
        float dotGlow = max(0., 1. - length(gl_PointCoord - .5) * 2.);
        gl_FragColor = vec4(1., .55, .1, dotGlow * (1. - age));
      }`,
  })));
  group.visible = false;
  function update(vent: World['vent'], now: number) {
    const impactAge = vent ? now - (vent.until - VENT_COOLING) : 0;
    group.visible = !!vent && (vent.stage === 'warning' || impactAge < .6);
    if (!vent || !group.visible) return;
    const area = VENTS[vent.side];
    group.position.set((area.x0 + area.x1) / 2, DUNGEON_FLOOR + .045, (area.z0 + area.z1) / 2);
    time.value = now;
    heat.value = vent.stage === 'warning' ? 1 - (vent.until - now) / VENT_WARNING : 1;
    flash.value = vent.stage === 'cooling' ? 1 - impactAge / .6 : 0;
  }
  return { group, update };
}
