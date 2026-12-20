import * as THREE from 'three';
import type { SkyMoment } from './weather';
import { REALM_DEFS } from '../game/geo';

/**
 * The sky: one dome whose shader paints the air, the sun and moon, the stars and the clouds.
 * Nothing in it is a mesh, so clouds have no facets and cost no triangles.
 */
export interface Sky {
  mesh: THREE.Mesh;
  update(o: SkyState): void;
  /** the clouds' colours as last painted, lit side and shaded, as they show on screen */
  clouds: { lit: THREE.Color; shade: THREE.Color };
}

export interface SkyState {
  /** seconds, for drifting clouds and shimmering stars */
  time: number;
  /** unit vectors toward the sun and the moon */
  sun: THREE.Vector3; moon: THREE.Vector3;
  /** 0 at night to 1 by day; `dusk` peaks at sunrise and sunset; `stars` is 1 once the sun is well down */
  day: number; dusk: number; stars: number;
  top: THREE.Color; horizon: THREE.Color;
  /** how strongly the northern lights play, 0 to 1 */
  aurora: number;
  moment?: SkyMoment;
  reducedMotion?: boolean;
  lowDetail?: boolean;
  /** how far the cloud has closed over for rain, 0 to 1 */
  overcast?: number;
  /** how brightly lightning lights the cloud this frame */
  flash?: number;
  /** how bright a rainbow stands opposite the sun */
  rainbow?: number;
}

/**
 * Shooting stars. The sky's clock is cut into slots; about one slot in three holds a meteor, which
 * crosses in the first moments of it. Rare enough to be worth looking up for.
 */
export const METEOR = { slot: 9, share: 0.3, life: 0.7 };
const dice = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** How far along its path a shooting star is at this time on the sky's clock (0 as it appears to 1 as it dies), or -1 while there is none. */
export function meteorAt(time: number): number {
  const slot = Math.floor(time / METEOR.slot), t = time - slot * METEOR.slot;
  return t <= METEOR.life && dice(slot) > 1 - METEOR.share ? t / METEOR.life : -1;
}

/**
 * Where the meteor of this moment's slot crosses: from `from` to `to`, unit vectors. It starts
 * well up the sky, anywhere round the compass, and falls a hand's breadth or two, never straight.
 */
export function meteorPath(time: number, from: THREE.Vector3, to: THREE.Vector3) {
  const slot = Math.floor(time / METEOR.slot);
  const az = dice(slot + 0.31) * Math.PI * 2, alt = THREE.MathUtils.degToRad(25 + 45 * dice(slot + 0.57));
  from.set(Math.cos(alt) * Math.cos(az), Math.sin(alt), Math.cos(alt) * Math.sin(az));
  const arc = THREE.MathUtils.degToRad(10 + 8 * dice(slot + 0.73)), slant = (dice(slot + 0.91) - 0.5) * 2.2;
  // down the sky from there, slanted to one side or the other
  const dx = Math.sin(alt) * Math.cos(az) * Math.cos(slant) - Math.sin(az) * Math.sin(slant);
  const dy = -Math.cos(alt) * Math.cos(slant);
  const dz = Math.sin(alt) * Math.sin(az) * Math.cos(slant) + Math.cos(az) * Math.sin(slant);
  to.set(from.x * Math.cos(arc) + dx * Math.sin(arc), from.y * Math.cos(arc) + dy * Math.sin(arc), from.z * Math.cos(arc) + dz * Math.sin(arc));
}

/** The colour a hex code shows as on screen: the sky writes its colours straight to the display. */
const shown = (hex: string) => new THREE.Color(hex).convertLinearToSRGB();

const CLOUD = {
  lit: { day: shown('#ffffff'), dusk: shown('#ffb27a'), night: shown('#39466a') },
  shade: { day: shown('#aebbd4'), dusk: shown('#86618a'), night: shown('#131a2e') },
};

const RAIN_CLOUD = { lit: shown('#aeb6c0'), shade: shown('#5d6672') };

/**
 * The cloud deck, for any shader that wants to know where the clouds are (the sky paints them, the
 * water mirrors them). Needs a `time` uniform. `heaps(p)` is how much cloud lies at a point of the
 * deck; a direction `d` looks at the point `d.xz / (d.y + 0.18) * 2.6`.
 */
export const CLOUDS_GLSL = `
      // 0 on a fair day; toward 1 the heaps spread and close over
      uniform float overcast;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.0, 31.0); a *= 0.5; }
        return s / 0.96875;
      }
      // how much cloud lies at a point of the cloud deck: heaps with firm edges, drifting on the wind
      float heaps(vec2 p) {
        vec2 q = p + vec2(time * 0.011, time * 0.004);
        float mass = fbm(q * 0.55);
        float puff = fbm(q * 1.9 + 7.0);
        return smoothstep(0.52 - 0.4 * overcast, 0.64 - 0.34 * overcast, mass * 0.72 + puff * 0.34);
      }
`;

export function buildSky(): Sky {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color('#3f7fd6') }, horizon: { value: new THREE.Color('#cfe2f2') },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, -1, 0) },
      sunCol: { value: new THREE.Color('#fff2c0') }, glow: { value: shown('#ff8140') },
      cloudLit: { value: new THREE.Color() }, cloudShade: { value: new THREE.Color() },
      day: { value: 1 }, dusk: { value: 0 }, stars: { value: 0 }, time: { value: 0 },
      overcast: { value: 0 }, flash: { value: 0 }, rainbow: { value: 0 },
      shower: { value: 0 }, eclipse: { value: 0 }, crossing: { value: 0 },
      curtain: { value: 0 }, still: { value: false }, lowDetail: { value: false },
      meteor: { value: -1 }, meteorFrom: { value: new THREE.Vector3(0, 1, 0) }, meteorTo: { value: new THREE.Vector3(0, 1, 0) },
      aurora: { value: 0 }, auroraDir: { value: new THREE.Vector2(Math.cos(REALM_DEFS[2].angle), Math.sin(REALM_DEFS[2].angle)) },
    },
    vertexShader: `varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 moonDir; uniform vec3 sunCol; uniform vec3 glow;
      uniform vec3 cloudLit; uniform vec3 cloudShade; uniform float day; uniform float dusk; uniform float stars; uniform float time;
      uniform float aurora; uniform vec2 auroraDir; uniform float flash; uniform float rainbow;
      uniform float shower, eclipse, crossing, curtain;
      uniform bool still, lowDetail;
      uniform float meteor; uniform vec3 meteorFrom; uniform vec3 meteorTo;
      varying vec3 vDir;
      ${CLOUDS_GLSL}
      float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 sun = normalize(sunDir), moon = normalize(moonDir);
        // the air: haze low down, deepening overhead
        float up = clamp(h, 0.0, 1.0);
        vec3 c = mix(horizon, top, pow(up, 0.42) * (1.0 - 0.6 * exp(-up * 11.0)));
        float toSun = max(dot(d, sun), 0.0);
        // sunrise and sunset: fire along the horizon, strongest toward the sun, and a blush high above it
        float low = exp(-max(h, 0.0) * 6.0);
        c += glow * dusk * (low * (0.18 + 1.1 * pow(toSun, 2.5)) + 0.22 * pow(toSun, 6.0));
        // stars, each cell of the sky holding at most one; they shimmer
        if (stars > 0.01 && h > 0.0) {
          vec3 g = d * 170.0;
          vec3 cell = floor(g);
          float pick = hash3(cell);
          if (pick > 0.9962) {
            vec3 mid = cell + 0.5 + (vec3(hash3(cell + 3.0), hash3(cell + 5.0), hash3(cell + 7.0)) - 0.5) * 0.6;
            float size = 0.16 + 0.42 * hash3(cell + 11.0);
            float spot = smoothstep(size, size * 0.2, length(g - mid));
            float twinkle = 0.65 + 0.35 * sin(time * (1.5 + 3.0 * hash3(cell + 13.0)) + pick * 400.0);
            vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), hash3(cell + 17.0));
            c += tint * spot * twinkle * stars * smoothstep(0.0, 0.14, h) * 1.3;
          }
          // a pale river of far stars across the sky
          float river = exp(-pow(dot(d, normalize(vec3(0.55, 0.3, -0.78))) * 4.2, 2.0));
          c += vec3(0.16, 0.19, 0.3) * river * stars * (0.35 + 0.65 * fbm(d.xz * 5.0 + d.y * 3.0)) * smoothstep(0.0, 0.25, h);
        }
        // a shooting star: a bright head with a short tail behind it, gone in a moment
        if (meteor >= 0.0 && stars > 0.01 && h > 0.0) {
          vec3 head = normalize(mix(meteorFrom, meteorTo, meteor)), tail = normalize(mix(meteorFrom, meteorTo, max(0.0, meteor - 0.38)));
          vec3 run = head - tail;
          float k = clamp(dot(d - tail, run) / max(1e-6, dot(run, run)), 0.0, 1.0);
          float off = length(d - (tail + run * k));
          float streak = exp(-off * off * 2.2e5) * k * k + exp(-dot(d - head, d - head) * 6.0e4) * 0.5;
          float life = smoothstep(0.0, 0.12, meteor) * (1.0 - smoothstep(0.6, 1.0, meteor));
          c += vec3(0.85, 1.0, 0.95) * streak * life * stars * smoothstep(0.0, 0.14, h) * 1.7;
        }
        // Shower paths diverge from a common radiant in each quadrant.
        // Draw before the clouds, with a dark pause between groups of streaks.
        if (shower > 0.0 && h > 0.06 && h < 0.93) {
          float a = atan(d.z, d.x) / 1.5707963 + 2.5;
          vec2 view = vec2((fract(a) - 0.5) * 1.57, h);
          for (int i = 0; i < 4; i++) {
            if (lowDetail && i >= 2) break;
            float n = float(i);
            float beat = time * 0.42 - n * 0.105;
            float age = fract(beat);
            float id = floor(beat) + mod(floor(a), 4.0) * 13.0 + n * 7.0;
            float x = (hash(vec2(id, 3.5)) - 0.5) * 0.68;
            vec2 start = vec2(x, 0.52 + 0.28 * hash(vec2(id, 1.5)));
            vec2 path = vec2(x * 0.65 + 0.11, -0.41);
            vec2 head = start + path * age;
            vec2 run = path * min(age, 0.44);
            float k = clamp(dot(head - view, run) / max(0.00001, dot(run, run)), 0., 1.);
            vec2 delta = view - head + run * k;
            float r = dot(delta, delta);
            float tail = exp(-r * 170000.) + 0.16 * exp(-r * 8500.);
            float life = smoothstep(0., 0.17, age) * (1. - smoothstep(0.42, 0.83, age));
            c += mix(vec3(0.52,0.8,1.),vec3(1.,0.96,0.76),n / 3.) * shower * stars * life * tail * (1. - k) * 2.0;
          }
        }
        // the northern lights: curtains hung over Hroth, green at the hem and violet above, folding slowly
        if (aurora > 0.01 && h > 0.02) {
          vec2 q = d.xz / (h + 0.3);
          float across = q.x * auroraDir.y - q.y * auroraDir.x, along = dot(q, auroraDir);
          float north = smoothstep(-0.25, 0.55, dot(normalize(d.xz + vec2(1e-5)), auroraDir));
          float lights = 0.0;
          float clock = still ? 0.0 : time;
          for (int k = 0; k < 3; k++) {
            float fk = float(k);
            // each curtain is a line across the sky that wanders, bright where it folds toward you
            float line = along - 0.7 - fk * 0.75 + (fbm(vec2(across * 0.55 + fk * 9.0, clock * 0.025 + fk)) - 0.5) * 2.2;
            // a sharp hem below, and rays that rise from it and fade
            float fold = line > 0.0 ? exp(-line * line * 110.0) : exp(line * 4.5);
            float rays = fbm(vec2(across * 16.0 + fk * 3.0, clock * 0.12));
            lights += fold * (0.25 + 1.5 * rays * rays) * (1.0 - fk * 0.22);
          }
          float hem = smoothstep(0.02, 0.12, h) * (1.0 - smoothstep(0.3, 0.85, h));
          vec3 veil = mix(vec3(0.1, 0.95, 0.42), vec3(0.5, 0.22, 0.85), smoothstep(0.12, 0.5, h));
          if (curtain > 0.) {
            float base = 0.21 + 0.07 * sin(across * 2.7 + clock * 0.05) + 0.03 * sin(across * 6.1);
            float height = h - base;
            float strand = noise(vec2(across * 52., clock * 0.15));
            vec3 ribbon = mix(vec3(0.08,0.94,0.65), vec3(0.59,0.18,0.86), smoothstep(0., 0.24, height));
            c += ribbon * north * curtain * smoothstep(-0.04, 0., height) * exp(-max(height, 0.) * 7.) * (0.35 + 0.46 * strand);
          }
          c += veil * lights * hem * north * aurora * 0.75;
        }
        // the sun: a soft disc inside a wide warm halo
        float sunUp = smoothstep(-0.07, 0.01, sun.y);
        c += sunCol * (smoothstep(0.99925, 0.9997, toSun) * 4.5 + pow(toSun, 240.0) * 0.8 + pow(toSun, 16.0) * 0.2) * sunUp;
        // At totality only the corona and a warm bead at the limb remain.
        if (eclipse > 0.0 && toSun > 0.96) {
          vec3 right = normalize(cross(sun, vec3(0., 1., 0.)));
          vec2 p = vec2(dot(d, right), dot(d, cross(right, sun)));
          float dist = length(p);
          float edge = length(p - vec2(crossing * 0.076, 0.002));
          float ray = noise(normalize(p + 0.00001) * 18.);
          float halo = exp(-abs(dist - 0.034) * 40.) * (0.42 + 0.29 * ray);
          vec3 corona = vec3(1., 0.80, 0.55) * halo;
          c = mix(c, vec3(0.022, 0.026, 0.065), eclipse * (1. - smoothstep(0.031, 0.033, edge)));
          c += corona * eclipse * smoothstep(0.031, 0.034, edge);
        }
        // the moon: a pale disc with grey seas, and a ring of light around it
        float toMoon = max(dot(d, moon), 0.0);
        if (stars > 0.01) {
          float disc = smoothstep(0.99935, 0.9996, toMoon);
          vec3 mx = normalize(cross(moon, vec3(0.0, 1.0, 0.0))), my = cross(mx, moon);
          vec2 face = vec2(dot(d, mx), dot(d, my)) * 30.0;
          float seas = smoothstep(0.42, 0.6, fbm(face * 1.7 + 3.0));
          // lit from one side: a gibbous moon
          float limb = smoothstep(-0.9, 0.35, face.x + 0.35 * (1.0 - face.y * face.y));
          vec3 moonCol = vec3(0.95, 0.96, 1.0) * (1.0 - 0.3 * seas) * (0.25 + 0.75 * limb);
          c = mix(c, moonCol * 1.2, disc * stars);
          c += vec3(0.45, 0.55, 0.85) * (pow(toMoon, 700.0) * 0.45 + pow(toMoon, 30.0) * 0.12) * stars * (1.0 - disc);
        }
        // clouds: a deck high overhead, crowding toward the horizon the way real ones do
        if (h > 0.01) {
          vec2 p = d.xz / (h + 0.18) * 2.6;
          float cover = heaps(p);
          float far = smoothstep(0.01, 0.2, h);
          if (cover > 0.002) {
            // the side whose neighbour toward the sun is thinner catches the light
            vec2 sunAt = sun.xz / (max(sun.y, 0.0) + 0.18) * 2.6;
            vec2 toward = normalize(sunAt - p + vec2(1e-4)) * 0.22;
            float behind = heaps(p + toward);
            float lit = clamp(0.62 + (cover - behind) * 0.9 - cover * 0.12 + dusk * pow(toSun, 1.5) * 0.45, 0.0, 1.0);
            vec3 body = mix(cloudShade, cloudLit, lit);
            // a bright rim where the sun stands close behind
            body += sunCol * pow(toSun, 12.0) * (1.0 - cover * 0.6) * 0.35 * sunUp;
            body += glow * dusk * (0.3 * lit + 0.5 * pow(toSun, 3.0));
            // by night the moon silvers the nearest edges
            body += vec3(0.3, 0.36, 0.55) * pow(toMoon, 8.0) * (1.0 - cover * 0.5) * stars;
            // lightning lights the cloud from inside, in patches
            body += vec3(0.3, 0.34, 0.46) * flash * (0.15 + 0.85 * smoothstep(0.4, 0.7, fbm(p * 0.3 + 17.0)));
            // clouds sink into the haze at the horizon
            c = mix(c, mix(horizon, body, 0.3 + 0.7 * far), cover * (0.3 + 0.7 * far) * 0.97);
          }
          // high, thin streaks above them
          float wisp = smoothstep(0.6, 0.95, fbm(vec2(p.x * 0.22 + time * 0.003, p.y * 0.9 + 40.0))) * 0.22 * far;
          c = mix(c, mix(cloudShade, cloudLit, 0.85) + glow * dusk * 0.35, wisp * (1.0 - cover));
        }
        // a rainbow: a ring 42 degrees round the point opposite the sun, red outermost, drawn on the last of the rain
        if (rainbow > 0.005 && h > 0.0) {
          float from = degrees(acos(clamp(dot(d, -sun), -1.0, 1.0)));
          float t = (from - 40.0) / 2.2;
          if (t > -0.6 && t < 1.6) {
            // violet inside to red outside, by way of the colours between
            vec3 hue = clamp(vec3(1.5 - abs(t * 4.0 - 3.2), 1.6 - abs(t * 4.0 - 2.0), 1.5 - abs(t * 4.0 - 0.7)), 0.0, 1.0);
            hue.r += clamp(1.0 - abs(t * 4.0 + 0.3), 0.0, 1.0) * 0.35;
            float band = smoothstep(-0.25, 0.2, t) * (1.0 - smoothstep(0.85, 1.2, t));
            // it stands on the ground and thins toward its top, and the sky inside it is a shade brighter
            c += hue * band * rainbow * 0.17 * smoothstep(0.0, 0.05, h) * (1.0 - 0.45 * smoothstep(0.15, 0.6, h));
          }
          c += vec3(0.035) * rainbow * (1.0 - smoothstep(34.0, 40.0, from)) * smoothstep(0.0, 0.1, h);
        }
        // below the horizon the haze carries on, so nothing shows a hard edge
        if (h < 0.0) c = mix(horizon, horizon * 0.72, clamp(-h * 4.0, 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  const u = material.uniforms;
  return {
    mesh,
    clouds: { lit: u.cloudLit.value, shade: u.cloudShade.value },
    update(o) {
      u.time.value = o.time;
      u.sunDir.value.copy(o.sun);
      u.moonDir.value.copy(o.moon);
      u.day.value = o.day;
      u.dusk.value = o.dusk;
      u.stars.value = o.stars;
      u.aurora.value = o.aurora;
      u.overcast.value = o.overcast ?? 0;
      u.flash.value = o.flash ?? 0;
      u.rainbow.value = o.rainbow ?? 0;
      const m = o.moment;
      u.still.value = !!o.reducedMotion;
      u.lowDetail.value = !!o.lowDetail;
      u.shower.value = m?.kind === 'meteors' && !o.reducedMotion ? m.strength : 0;
      u.eclipse.value = m?.kind === 'eclipse' ? m.strength : 0;
      u.crossing.value = o.reducedMotion ? 0 : m?.phase ?? 0;
      u.curtain.value = m?.kind === 'aurora' ? m.strength : 0;
      u.meteor.value = o.stars > 0.01 && !o.reducedMotion && !m ? meteorAt(o.time) : -1;
      if (u.meteor.value >= 0) meteorPath(o.time, u.meteorFrom.value, u.meteorTo.value);
      u.top.value.copy(o.top);
      u.horizon.value.copy(o.horizon);
      // clouds are white by day, rose and gold from below at dusk, slate under the moon
      // and they hold the afterglow a while once the sun has gone
      const glow = Math.min(1, o.dusk * 1.35);
      u.cloudLit.value.copy(CLOUD.lit.night).lerp(CLOUD.lit.day, o.day).lerp(CLOUD.lit.dusk, glow * 0.9);
      u.cloudShade.value.copy(CLOUD.shade.night).lerp(CLOUD.shade.day, o.day).lerp(CLOUD.shade.dusk, glow * 0.9);
      u.cloudLit.value.multiplyScalar(1 - 0.48 * u.eclipse.value);
      u.cloudShade.value.multiplyScalar(1 - 0.52 * u.eclipse.value);
      // rain cloud is grey right through, and darker underneath
      const wet = (o.overcast ?? 0) * 0.85;
      u.cloudLit.value.lerp(RAIN_CLOUD.lit.clone().multiplyScalar(0.25 + 0.75 * o.day), wet);
      u.cloudShade.value.lerp(RAIN_CLOUD.shade.clone().multiplyScalar(0.25 + 0.75 * o.day), wet);
    },
  };
}
