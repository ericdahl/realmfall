import * as THREE from 'three';

/**
 * Haze that lies low. Three's fog thickens with distance alone, so a far range fogs out to one
 * flat colour from foot to peak. Out of doors ours also thins with height: valleys fill with it,
 * peaks stand clear of it, and the farthest ground still shows a ghost of its own light and shade.
 *
 * It replaces three's fog shader chunks, so every material that takes fog takes this, the custom
 * shaders included, and `scene.fog` still sets its colour and where it starts and ends.
 * Underground the fog is close and dark and works by distance alone, as before. The shader has
 * no word for "underground", so it goes by how far the fog reaches: a dungeon's ends within 100 m.
 */
export const HAZE = {
  /** fog that ends farther off than this is the open air's */
  open: 500,
  /** below this height the haze is at its thickest */
  floor: 24,
  /** every this many metres higher, it thins by e */
  fall: 75,
  /** how much of the haze is left far above it all */
  high: 0.42,
  /** the most a thing in the open can be lost to it */
  cap: 0.94,
};

/** How much of the haze's colour a point takes: the sum the shader does, for tests and for anything that must match it. */
export function hazeAt(depth: number, height: number, near: number, far: number) {
  const byDistance = THREE.MathUtils.smoothstep(depth, near, far);
  if (far < HAZE.open) return byDistance;
  const low = Math.exp(-Math.max(height - HAZE.floor, 0) / HAZE.fall);
  return Math.min(HAZE.cap, byDistance * (HAZE.high + (1 - HAZE.high) * low));
}

const f = (n: number) => n.toFixed(2);

/** Swap three's fog for the haze. Call before the first frame is drawn. */
export function installHaze() {
  THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
	varying float vFogDepth;
	varying float vFogHeight;
#endif`;
  // how high the point stands in the world, from where it is in the camera's view
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vFogHeight = dot( viewMatrix[ 1 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz );
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying float vFogHeight;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		if ( fogFar > ${f(HAZE.open)} ) {
			float hazeLow = exp( - max( vFogHeight - ${f(HAZE.floor)}, 0.0 ) / ${f(HAZE.fall)} );
			fogFactor = min( ${f(HAZE.cap)}, fogFactor * ( ${f(HAZE.high)} + ${f(1 - HAZE.high)} * hazeLow ) );
		}
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
}
