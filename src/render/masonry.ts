import * as THREE from 'three';

/**
 * Castle stone. Nothing here is an image: the shader lays coursed blocks by where each face stands
 * in the world, so a 44 m curtain never repeats, and weathers them by how high up the wall they are.
 *
 * Every piece of masonry carries a `lay` attribute, set by `lay` or `layRound` once the piece is
 * where it will stand: how far along its face a point is and how far up (metres), how high it is
 * above the foot of the wall, and how far below the top.
 */

const P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();

function laid(g: THREE.BufferGeometry, foot: number, top: number, along: (p: THREE.Vector3, n: THREE.Vector3, vertex: number) => number): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  const pos = n.attributes.position, out = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i += 3) {
    A.fromBufferAttribute(pos, i); B.fromBufferAttribute(pos, i + 1); C.fromBufferAttribute(pos, i + 2);
    N.subVectors(B, A).cross(P.subVectors(C, A)).normalize();
    const flat = Math.abs(N.y) > 0.75;
    for (let k = 0; k < 3; k++) {
      P.fromBufferAttribute(pos, i + k);
      // a face that lies flat is flagged: laid by north and east, not along and up
      out.set([flat ? P.x : along(P, N, i + k), flat ? P.z : P.y, P.y - foot, top - P.y], (i + k) * 4);
    }
  }
  n.setAttribute('lay', new THREE.BufferAttribute(out, 4));
  return n;
}

/** Lay courses on a piece with flat faces: along each face, level, however the piece is turned. */
export function lay(g: THREE.BufferGeometry, foot: number, top: number) {
  return laid(g, foot, top, (p, n) => {
    const h = Math.hypot(n.x, n.z) || 1;
    return (p.x * -n.z + p.z * n.x) / h;
  });
}

/** Lay courses round a drum that stands on (`cx`, `cz`), so the blocks run round it unbroken. */
export function layRound(g: THREE.BufferGeometry, cx: number, cz: number, foot: number, top: number) {
  // measured at one girth all the way up, so a tapered tower's joints stay upright
  g.computeBoundingBox();
  const b = g.boundingBox!, girth = Math.max(b.max.x - cx, cx - b.min.x, b.max.z - cz, cz - b.min.z);
  const n = g.index ? g.toNonIndexed() : g;
  const pos = n.attributes.position, mid = new Float32Array(pos.count);
  // a triangle that crosses the seam must not run its blocks backwards round the tower
  for (let i = 0; i < pos.count; i += 3) {
    const a = [0, 1, 2].map((k) => Math.atan2(pos.getZ(i + k) - cz, pos.getX(i + k) - cx));
    const wraps = Math.max(...a) - Math.min(...a) > Math.PI;
    for (let k = 0; k < 3; k++) mid[i + k] = wraps && a[k] < 0 ? a[k] + Math.PI * 2 : a[k];
  }
  return laid(n, foot, top, (_p, _n, vertex) => mid[vertex] * girth);
}

export const ASHLAR = { course: 0.46, block: 0.95 };

/** The material every piece of laid masonry shares. */
export function ashlarMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 lay; varying vec4 vLay; varying vec3 vWallP; varying vec3 vWallN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLay = lay;
        vWallP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWallN = mat3(modelMatrix) * objectNormal;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vLay; varying vec3 vWallP; varying vec3 vWallN;
        float wallHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float wallHash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float wallNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(wallHash3(i), wallHash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(wallHash3(i + vec3(0.0, 1.0, 0.0)), wallHash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
            mix(mix(wallHash3(i + vec3(0.0, 0.0, 1.0)), wallHash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(wallHash3(i + vec3(0.0, 1.0, 1.0)), wallHash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
        }
        // where the joint to the left of block i stands in its course: blocks are cut to no one length
        float wallJoint(float i, float row) { return i + (wallHash(vec2(i, row)) - 0.5) * 0.56; }
        float wallRelief;`)
      .replace('#include <map_fragment>', `
        float wallSeen = length(vViewPosition);
        float wallNear = 1.0 - smoothstep(45.0, 130.0, wallSeen);
        float row = floor(vLay.y / ${ASHLAR.course.toFixed(2)}), upCourse = fract(vLay.y / ${ASHLAR.course.toFixed(2)});
        float alongCourse = vLay.x / ${ASHLAR.block.toFixed(2)} + wallHash(vec2(row, 7.0)) * 9.0;
        float cell = floor(alongCourse), left = wallJoint(cell, row);
        float block = alongCourse < left ? cell - 1.0 : cell;
        float lo = alongCourse < left ? wallJoint(cell - 1.0, row) : left, hi = alongCourse < left ? left : wallJoint(cell + 1.0, row);
        // metres to the nearest joint
        float toJoint = min(min(alongCourse - lo, hi - alongCourse) * ${ASHLAR.block.toFixed(2)}, min(upCourse, 1.0 - upCourse) * ${ASHLAR.course.toFixed(2)});
        float px = length(fwidth(vLay.xy));
        float mortar = (1.0 - smoothstep(0.008, 0.026 + px, toJoint)) / (1.0 + px * 22.0);
        float tone = wallHash(vec2(block, row + 31.0)), odd = wallHash(vec2(block + 5.0, row + 77.0));
        vec3 stoneCol = vec3(0.43, 0.405, 0.345) * mix(1.0, 0.86 + 0.24 * tone, 0.35 + 0.65 * wallNear);
        // a block from another bed of the quarry: rusty, or cold and dark
        stoneCol = mix(stoneCol, stoneCol * vec3(1.08, 0.97, 0.84), step(0.9, odd) * wallNear);
        stoneCol = mix(stoneCol, stoneCol * vec3(0.86, 0.88, 0.92), step(odd, 0.1) * wallNear);
        stoneCol *= 0.88 + 0.22 * wallNoise(vWallP * 0.33 + 3.0);
        stoneCol *= mix(1.0, 0.9 + 0.2 * wallNoise(vWallP * 11.0), wallNear);
        stoneCol = mix(stoneCol, vec3(0.2, 0.19, 0.165), mortar * 0.75);
        vec3 wallFacing = normalize(vWallN);
        float standing = 1.0 - smoothstep(0.6, 0.85, abs(wallFacing.y));
        // rain runs down from the wall-head and from under every ledge, and leaves the stone dark
        float under = exp(-max(vLay.w, 0.0) / 3.2) * standing;
        float run = smoothstep(0.42, 0.78, wallNoise(vec3(vLay.x * 1.7, vLay.y * 0.11, 3.0)));
        stoneCol *= 1.0 - 0.42 * run * under;
        stoneCol += vec3(0.11, 0.105, 0.09) * smoothstep(0.7, 0.9, wallNoise(vec3(vLay.x * 2.6 + 9.0, vLay.y * 0.09, 8.0))) * under;
        // damp climbs from the ground, and moss follows it on the side the sun never sees
        float foot = 1.0 - smoothstep(0.2, 2.8, vLay.z + (wallNoise(vec3(vLay.x * 0.45, vLay.y * 0.4, 7.0)) - 0.5) * 2.6);
        stoneCol *= 1.0 - 0.3 * foot;
        float shade = mix(0.5 - 0.5 * wallFacing.z, 1.0, 1.0 - standing);
        float moss = smoothstep(0.42, 0.62, wallNoise(vWallP * vec3(1.4, 0.9, 1.4) + 4.0) * (0.35 + 0.65 * foot) + 0.3 * mortar * foot) * (0.25 + 0.75 * shade) * max(foot, (1.0 - standing) * 0.7);
        stoneCol = mix(stoneCol, vec3(0.115, 0.17, 0.06) * (0.8 + 0.4 * wallNoise(vWallP * 6.0)), moss * 0.85);
        // lichen where the sun does reach
        float lichen = smoothstep(0.7, 0.78, wallNoise(vWallP * 1.9 + 13.0)) * (1.0 - shade * 0.7) * (1.0 - foot) * wallNear;
        stoneCol = mix(stoneCol, vec3(0.5, 0.5, 0.33), lichen * 0.4);
        diffuseColor.rgb *= stoneCol;
        // the face of each block stands proud of its joints, each by its own amount, and is pitted
        wallRelief = (smoothstep(0.0, 0.04, toJoint) * (0.014 + 0.012 * tone) + 0.004 * wallNoise(vWallP * 14.0)) * wallNear * (1.0 - 0.6 * moss);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(wallRelief) * r1 + dFdy(wallRelief) * r2));
        }`);
  };
  m.customProgramCacheKey = () => 'ashlar';
  return m;
}
