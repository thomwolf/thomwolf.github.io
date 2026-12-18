// The House: a small 3D room at night. Stand at the centre, look at one of three corners, click the objects.
// Static, no build step. Loads scene/house.glb, falls back to placeholder.js if it is missing or incomplete.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { buildPlaceholder } from './placeholder.js?v=c31b49fe';
// v1k: a non-finite colour (a normalize() of a zero vector somewhere at a grazing angle) would spread through the bloom as flickering
// black blocks: every standard material now ends with a guard that replaces such a pixel by its plain albedo.
THREE.ShaderChunk.opaque_fragment = 'if (!(dot(outgoingLight, vec3(1.0)) < 1.0e5)) outgoingLight = diffuseColor.rgb * 0.25;\noutgoingLight = max(outgoingLight, vec3(0.0));\n' + THREE.ShaderChunk.opaque_fragment;

const $ = id => document.getElementById(id);
const canvas = $('gl');
const params = new URLSearchParams(location.search);
// debug (v1f): ?still=T freezes every animation at time T seconds with a seeded random, so two captures of the same build are
// pixel-identical (used to check that a single-corner rebake leaves the other corners untouched)
const num = (k, d) => Number(params.get(k) ?? d);
// v1m: retry a file that fails to load. One texture got a 503 from the host on the first public load and stayed missing until a
// reload. Same-origin GETs are retried up to 3 times (0.8 s, 1.6 s, 3.2 s) on a network error or a 429 / 5xx answer; images, which
// three.js loads through <img> and not fetch, get the same through ImageLoader. ?flaky=0.3 fails that share of first attempts (test).
{ const FLAKY = num('flaky', 0), wait = n => new Promise(r => setTimeout(r, 800 * 2 ** n)), stats = window.__retry = { retried: 0, gaveUp: 0 };
  const _fetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input?.url ?? String(input), method = (init?.method ?? input?.method ?? 'GET').toUpperCase();
    let same = false; try { same = new URL(url, location.href).origin === location.origin; } catch { /* odd URL: leave it alone */ }
    if (!same || method !== 'GET') return _fetch(input, init);
    for (let n = 0; ; n++) {
      let r = null, err = null;
      try { r = FLAKY && n === 0 && Math.random() < FLAKY ? new Response('', { status: 503 }) : await _fetch(input instanceof Request ? input.clone() : input, init); } catch (e) { err = e; }
      if (r && !(r.status === 429 || r.status >= 500)) return r;
      if (n >= 3) { stats.gaveUp++; if (r) return r; throw err; }
      stats.retried++; await wait(n);
    }
  };
  const _il = THREE.ImageLoader.prototype.load;
  THREE.ImageLoader.prototype.load = function (url, onLoad, onProgress, onError) {
    let n = 0; const go = () => {
      const fail = e => { if (n < 3) { stats.retried++; setTimeout(go, 800 * 2 ** n++); } else { stats.gaveUp++; onError?.(e); } };
      if (FLAKY && n === 0 && Math.random() < FLAKY) { this.manager.itemStart(url); setTimeout(() => { this.manager.itemEnd(url); fail(new Error('flaky test')); }, 0); return undefined; }
      return _il.call(this, url, onLoad, onProgress, fail); };
    return go();
  };
}
const STILL = params.has('still') ? Number(params.get('still')) || 1 : null;
let _seed = 1234567; const reseed = n => { _seed = n; };   // three.js also draws from Math.random (UUIDs): animated bits reseed before they start
if (STILL !== null) Math.random = () => { _seed = (_seed * 16807) % 2147483647; return (_seed - 1) / 2147483646; };

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#07060a');
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 60);
camera.rotation.order = 'YXZ';
scene.add(camera);

// the render target carries a stencil buffer: each window pane stamps its own id and only its own backdrop photo draws there (v1e)
// v1l: no MSAA on phones. A 4x multisampled half-float target at pixel ratio 2 is about 150 MB of GPU memory on an iPhone (colour
// + depth-stencil samples), more than all the textures of a room: it pushed Safari over its limit (the page reloaded in a close-up).
// At 2x on a 3x screen the stair-steps it removed are hardly visible. ?aa=4 restores it.
const PHONE0 = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType, stencilBuffer: true, samples: num('aa', PHONE0 ? 0 : 4) }));   // v1h: 4x MSAA (the composer target had none: every edge was stair-stepped)
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.5, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// finishing (v1d): a barely visible vignette and fine film grain, applied in display space after tone mapping. One cheap full-screen
// pass; ?fin=0 turns it off, ?vig= and ?grain= scale the two effects.
// v1g step 1 (realism): per-corner grade fitted on AI "photo" versions of each default view (shots/ai, fal nano-banana-pro/edit):
// y = gain * x^gamma + lift per channel, in display space; blended with the turning position. Brittany already matched.
// ?grade=0 turns it off; gr<N>=gR,gG,gB,kR,kG,kB,lR,lG,lB overrides a corner. Plus a slight chromatic fringe at the frame edges (?ca=).
// v1i: re-fitted on the owner's new AI references (refs/v1i-handoff, stage/i-rd/tools/fitgrade.py: quantiles 2..98 % of the frame,
// windows masked) after the v1i bake (more fill): Brittany a light lift of the darks (night mood kept: about 60 % of the fit), Paris
// nearly neutral (the v1g grade deepened the blacks: it was fitted on a darker AI image), San Francisco more contrast (the fit asks
// for gamma 1.6; 1.32 with a lower interior exposure in CORNER[3] keeps the whites from going grey)
const GRADE = [[0.94, 0.93, 0.96, 1.08, 1.03, 1.01, -.012, -.010, -.005],   // Brittany
  [0.98, 1.04, 1.12, 1.0, 0.95, 1.06, -.012, .003, .010],    // Paris
  [1.32, 1.32, 1.34, 1.02, 1.0, 0.98, 0, 0, 0]];              // San Francisco
for (const k of [1, 2, 3]) if (params.get('gr' + k)) GRADE[k - 1] = params.get('gr' + k).split(',').map(Number);
const finish = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uVig: { value: Number(params.get('vig') ?? 1) * 0.16 }, uGrain: { value: Number(params.get('grain') ?? 1) * 0.022 },
  uGamma: { value: new THREE.Vector3(1, 1, 1) }, uGainG: { value: new THREE.Vector3(1, 1, 1) }, uLiftG: { value: new THREE.Vector3() }, uCA: { value: num('ca', 1) * 0.0012 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uT, uVig, uGrain; varying vec2 vUv;
float hh(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
uniform vec3 uGamma, uGainG, uLiftG; uniform float uCA;
void main() { vec2 d = vUv - .5; float r2 = dot(d, d);
  vec3 c = vec3(texture2D(tDiffuse, vUv + d * r2 * uCA * 4.).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d * r2 * uCA * 4.).b);
  c = uGainG * pow(max(c, vec3(0.)), uGamma) + uLiftG;
  float v = smoothstep(.35, .95, length(d * vec2(1.0, .85)) * 1.25);
  c *= 1.0 - uVig * v; float g = hh(gl_FragCoord.xy + fract(uT) * 91.7) - .5; c += g * uGrain * (1.0 - .6 * dot(c, vec3(.3333)));
  gl_FragColor = vec4(c, 1.0); }` });
if (params.get('fin') !== '0') composer.addPass(finish);

let baseFov = 60, fovScale = 1, pitchOff = 0, portraitK = 0;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h;
  // v1g: portrait screens get a taller field of view so the horizontal view stays near 50 degrees (it was 37 on a phone), capped at 90
  baseFov = w / h >= 1 ? 60 : Math.min(90, Math.max(60, 2 * Math.atan(Math.tan(25 * Math.PI / 180) / (w / h)) * 180 / Math.PI));
  portraitK = Math.min(1, Math.max(0, (1 - w / h) / 0.5));
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ------------------------------------------------------------------ load the house
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;   // v1g: memory tier
let RIG = null;   // v1g: scene/rig.json
// v1h: phones load half-size copies of the big material textures (listed in bake.json tex_half by tools/ktx_scene.py)
let TEX_HALF = null;
if (PHONE && params.get('tex') !== 'full') { try { const r = await fetch('scene/bake/bake.json'); if (r.ok) TEX_HALF = new Set((await r.json()).tex_half ?? []); } catch { /* full size */ } }
if (TEX_HALF?.size) THREE.DefaultLoadingManager.setURLModifier(u => { const m = u.match(/scene\/(tex\/[^?#]+)\.ktx2$/); return m && TEX_HALF.has(m[1] + '.ktx2') ? u.replace(/\.ktx2$/, '_half.ktx2') : u; });
// v1g: GPU-compressed textures (KTX2 / Basis, see tools/ktx_scene.py): ~4-8x less texture memory than decoded JPEGs
const ktx2 = new KTX2Loader().setTranscoderPath('vendor/three-0.169.0/examples/jsm/libs/basis/').detectSupport(renderer);
if (PHONE) ktx2.setWorkerLimit(1);   // v1h: phones transcode with one worker (memory: iOS Safari silently dropped a worker -> endless loading)
async function loadHouse() {
  const ok = r => r && r.getObjectByName('cam_center') && [1, 2, 3].every(i => r.getObjectByName(`look_corner${i}`));
  if (params.get('placeholder') !== '1') {
    // v1f: the house comes in three chunks, one per corner (scene/house_c1..3.gltf, textures shared in scene/tex/), so one corner
    // can be rebaked and shipped alone; the old single house.glb is still read when the chunks are absent
    // v1g: progressive load. Chunk 1 (it carries cam_center and the look_corner empties) and the starting corner's chunk come first and
    // the room is shown as soon as they are in; the other chunks stream in afterwards (loadRest) and are wired up as they arrive.
    try {
      const head = await fetch('scene/house_c1.gltf', { method: 'HEAD' });
      if (head.ok) {
        const ld = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder), start = [1, 2, 3].includes(Number(params.get('c'))) ? Number(params.get('c')) : 1;
        // v1g: with scene/rig.json (camera centre and corner targets) the starting corner's chunk is enough for the first view
        try { const r = await fetch('scene/rig.json'); if (r.ok) RIG = await r.json(); } catch { /* no rig: chunk 1 carries the empties */ }
        const first = RIG ? [start] : [...new Set([1, start])], later = [1, 2, 3].filter(i => !first.includes(i));
        const parts = await Promise.all(first.map(i => ld.loadAsync(`scene/house_c${i}.gltf`)));
        const root = new THREE.Group(); root.name = 'house';
        for (const g of parts) root.add(g.scene);
        root.updateMatrixWorld(true);
        if (RIG || ok(root)) return { root, placeholder: false, later, loadChunk: i => ld.loadAsync(`scene/house_c${i}.gltf`).then(g => g.scene) };
        console.warn('house chunks are missing cam_center or look_corner1..3, trying house.glb');
      }
    } catch (e) { console.warn('house chunks could not be loaded, trying house.glb', e); }
    try {
      const head = await fetch('scene/house.glb', { method: 'HEAD' });
      if (head.ok) {
        const gltf = await new GLTFLoader().loadAsync('scene/house.glb');
        gltf.scene.updateMatrixWorld(true);
        if (ok(gltf.scene)) return { root: gltf.scene, placeholder: false };
        console.warn('house.glb is missing cam_center or look_corner1..3, using the placeholder');
      }
    } catch (e) { console.warn('house.glb could not be loaded, using the placeholder', e); }
  }
  const root = buildPlaceholder(); root.updateMatrixWorld(true);
  return { root, placeholder: true };
}
THREE.Cache.enabled = true;   // v1g: textures shared by several chunks are fetched once while the chunks stream in (cleared once all are in)
const loadEl = $('load');
let loadPct = 0;
THREE.DefaultLoadingManager.onProgress = (u, n, total) => { loadPct = Math.round(100 * n / Math.max(total, 1)); if (loadEl && !loadEl.classList.contains('done')) loadEl.textContent = `Loading the house… ${loadPct}%`; };
const { root: house, placeholder, later = [], loadChunk } = await loadHouse();
scene.add(house);
house.updateMatrixWorld(true);
const node = name => house.getObjectByName(name);
const worldPos = o => o.getWorldPosition(new THREE.Vector3());
const rigPos = name => node(name) ? worldPos(node(name)) : new THREE.Vector3(...RIG[name]);   // v1g: node if loaded, else rig.json
// v1g: setups that need nodes from a chunk that may not be loaded yet run as soon as all their nodes exist (in the order declared)
const pending = [];
const whenNodes = (names, fn) => pending.push({ names, fn });
function runPending() { for (const p of [...pending]) if (p.names.every(n => node(n))) { pending.splice(pending.indexOf(p), 1); p.fn(); } }
let allLoaded = !later.length;
// v1g: interaction cards and credits (content.json, a draft for review): a card shows when its object is focused
let CONTENT = { cards: {}, credits: [] };
try { const r = await fetch('content.json?v=c31b49fe'); if (r.ok) CONTENT = await r.json(); } catch { /* no cards */ }

// ------------------------------------------------------------------ mood: lights
// Baked lighting: when scene/bake/bake.json exists, meshes tagged userData.bake_group (shell | furn | props) are
// drawn with a small ShaderMaterial: colour = albedo * (irrA + flicker * irrB). irrA = lamps + cold window light,
// irrB = stove fire only. Both are Cycles diffuse irradiance atlases on the second UV set (uv1). Real-time lights are
// then only used for the placeholder room or when no bake is present.
let bakeMeta = null;
if (!placeholder) { try { const r = await fetch('scene/bake/bake.json'); if (r.ok) bakeMeta = await r.json(); } catch { /* no bake */ } }
const bakeUniforms = { uFlick: { value: 1 }, uExp: { value: Number(params.get('exp') ?? 1.0) } };
const bakeTex = {};
const loader = new THREE.TextureLoader();
const lmClones = new WeakMap();   // v1g: lightmap -> clones made (with a UV transform) before its image had loaded
async function preloadIrr(root) {   // v1g: KTX2 lightmaps load asynchronously: fetch a chunk's atlases before its materials are made
  if (!bakeMeta?.ktx2 || bakeMeta.ktx2_lightmaps === false) return;
  const gs = new Set(); root.traverse(o => { const g = o.isMesh && (o.userData.bake_group ?? o.parent?.userData.bake_group); if (g) gs.add(g); });
  await Promise.all([...gs].flatMap(g => ['A', 'B'].map(async m => { if (bakeTex[g + m]) return;
    const t = await ktx2.loadAsync(`scene/bake/${g}_irr${m}.ktx2`); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; bakeTex[g + m] = t; })));
}
function irrTex(g, m) {
  return bakeTex[g + m] ??= (() => {
    // v1g: phones load half-resolution lightmaps (a quarter of the texture memory); ?lm=full or ?lm=half forces either
    const half = bakeMeta?.lm_half && (params.get('lm') === 'half' || (params.get('lm') !== 'full' && PHONE));
    const t = loader.load(`scene/bake/${g}_irr${m}${half ? '_half' : ''}.jpg`, tx => { for (const c of lmClones.get(tx) ?? []) c.needsUpdate = true; }); t.flipY = false; t.colorSpace = THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; return t;
  })();
}
const BAKED_VS = `attribute vec2 uv1; varying vec2 vUv; varying vec2 vUv1; varying vec3 vN; varying vec3 vV;
void main() { vUv = uv; vUv1 = uv1; vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`;
const BAKED_FS = `uniform sampler2D map, irrA, irrB, auxMap; uniform float uAux, uLmLo, uLmHi; uniform bool hasMap; uniform vec3 color; uniform float kA, kB, uFlick, uExp, uGain, uBias, uMetal, uEnv, uKnee; uniform vec3 uTint, uLift;
varying vec2 vUv; varying vec2 vUv1; varying vec3 vN; varying vec3 vV;
vec3 envMap(vec3 d) { float up = d.y * .5 + .5; vec3 base = mix(vec3(.10, .06, .035), vec3(.6, .42, .27), up); float sun = pow(max(dot(d, normalize(vec3(.35, .75, .55))), 0.), 22.) * 3.2; float win = smoothstep(.5, .95, up) * .7; return base + vec3(1., .78, .45) * (sun + win); }
void main() {
  vec3 alb = color; if (hasMap) alb *= texture2D(map, vUv).rgb;
  vec3 a = pow(texture2D(irrA, vUv1, uBias).rgb, vec3(2.2)) * kA;
  vec3 b = pow(texture2D(irrB, vUv1, uBias).rgb, vec3(2.2)) * kB * uFlick;
  vec3 L = (a + b) * uExp * uGain * (uAux > .5 ? exp2(mix(uLmLo, uLmHi, texture2D(auxMap, vUv1).r)) : 1.0); L = uKnee * (1.0 - exp(-L / uKnee));   // soft shoulder: hot spots roll off instead of clipping
  vec3 col = alb * (L * uTint + uLift) * (1.0 - .65 * uMetal);
  if (uMetal > .01) { vec3 R = reflect(-normalize(vV), normalize(vN)); col += alb * 1.5 * envMap(R) * uMetal * uEnv; }
  gl_FragColor = vec4(col, 1.0);
}`;
// Paris (bake groups *2): its own exposure, shoulder, warm grade and warm shadow floor (photoreal pass, stage 1)
const PARIS = { gain: Number(params.get('pg') ?? 0.45), knee: Number(params.get('pk') ?? 6.0),
  tint: new THREE.Color(1.0, 0.93, 0.8), lift: new THREE.Color(0.06, 0.042, 0.028).multiplyScalar(Number(params.get('pl') ?? 2)) };   // v1e: shadow floor 3 -> 2 (black level vs the AI photo)
const bakedMats = new Map();
let bakedCount = 0;

// Paris photoreal path (bake groups *2): the glTF MeshStandardMaterial keeps its tiling texture sets (colour, roughness/metal, normal)
// and gets the baked irradiance as lightMap (uv1) plus a PMREM reflection probe rendered by Cycles in the attic. A shader patch decodes
// the lightmap exactly like the clay path (gamma 2.2 x K, exposure, soft shoulder, warm grade), drops the env map's diffuse term (the
// bake already holds all indirect light) and scales reflections by the local baked brightness (specular occlusion).
async function loadProbe(url) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const W = img.width, H = img.height, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g2 = cv.getContext('2d'); g2.drawImage(img, 0, 0); const px = g2.getImageData(0, 0, W, H).data;
  const data = new Float32Array(W * H * 4), dec = v => { const e = Math.min(0.996, Math.pow(v / 255, 2.2)); return e / (1 - e); };
  let sumY = 0, sumW = 0;   // v1i: mean radiance over the sphere (solid-angle weighted): the specular-occlusion reference
  for (let y = 0; y < H; y++) { const wy = Math.cos(((y + .5) / H - .5) * Math.PI); for (let x = 0; x < W; x++) {
    const sx = (x + W / 4) % W, sy = H - 1 - y, i = (sy * W + sx) * 4, o = (y * W + x) * 4;   // Blender pano centre (+Y) sits at u=0.5; three's at u=0.25
    data[o] = dec(px[i]); data[o + 1] = dec(px[i + 1]); data[o + 2] = dec(px[i + 2]); data[o + 3] = 1;
    sumY += wy * (data[o] + data[o + 1] + data[o + 2]) / 3; sumW += wy;
  } }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType); tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromEquirectangular(tex).texture; pm.dispose(); tex.dispose(); env.userData.meanY = sumY / sumW; return env;
}
// Per-corner photoreal settings (v1d: all three corners use this path). gain/knee/tint/lift grade the baked light, env* the probe
// reflections, sun* the direct glint of the sun on glossy things. Debug URL params override them: e.g. g3=1.2 k3=3 ek1=2 sun3=4.
const col3 = (k, d) => new THREE.Color(...(params.get(k) ? params.get(k).split(',').map(Number) : d));
const CORNER = {
  1: { probe: 'brittany_probe', gain: num('g1', 0.7), knee: num('k1', 2.6), tint: col3('t1', [0.9, 0.95, 1.05]), lift: new THREE.Color(0.006, 0.007, 0.012).multiplyScalar(num('l1', 1)),
       bias: num('lb1', 0.4), envK: num('ek1', 0.8), specOcc: num('so1', 1.5), soFloor: num('sf1', 0.12), sun: 0, sunCol: [1, 1, 1], sunLo: 1.0, sunHi: 2.6, mark: null, fire: true },
  2: { probe: 'paris_probe', gain: PARIS.gain, knee: PARIS.knee, tint: PARIS.tint, lift: PARIS.lift,
       bias: 1.3, envK: num('ek', 3.0), specOcc: num('so', 1.5), soFloor: num('sf2', 0.12), sun: num('sun', 6), sunCol: [1.0, 0.7, 0.42], sunLo: 1.0, sunHi: 2.6, mark: 'paris_sun_sky', fire: false,
       probe2: 'paris_desk_probe', probe2W: [num('p2a', 0.45), num('p2b', 1.1)] },   // v1h: second probe over the desk, within ~1 m of it
  // v1e (capture vs AI photo): the room was washed out (black level 0.15 instead of ~0.04, saturation half the photo's, interior as
  // bright as the view outside): less gain and lift, warmer tint, a higher shoulder so the sun patches stay distinct
  3: { probe: 'sf_probe', gain: num('g3', 0.55), knee: num('k3', 8.0),   // v1i: 0.74 / 5: lower fill exposure, the stronger sun patches keep their range
       tint: col3('t3', [1.0, 0.93, 0.83]), lift: new THREE.Color(0.006, 0.0065, 0.008).multiplyScalar(num('l3', 1)),
       bias: num('lb3', 1.0), envK: num('ek3', 1.6), specOcc: num('so3', 1.5), soFloor: num('sf3', 0.12), sun: num('sun3', 0), sunCol: [1.0, 0.96, 0.88], sunLo: num('sl3', 2.2), sunHi: num('sh3', 4.5), mark: 'sf_sun', fire: false,
       probe2: 'sf_bench_probe', probe2W: [num('p3a', 0.5), num('p3b', 1.2)] },     // v1h: second probe over the workbench
};
if (bakeMeta && params.get('pbr') !== '0') for (const c of Object.values(CORNER)) { try { c.env = await loadProbe(`scene/bake/${c.probe}.jpg`); } catch (e) { console.warn('no probe ' + c.probe, e); }
  if (c.probe2 && bakeMeta.probes?.[c.probe2] && params.get('pr2') !== '0') { try { c.env2 = await loadProbe(`scene/bake/${c.probe2}.jpg`); } catch (e) { console.warn('no probe ' + c.probe2, e); } } }
// v1i: analytic emitters (specular highlights of the light sources the probe blurs away or the specular occlusion hid). Points: node,
// intensity I (bake units: the lightmap holds E / pi with E = I / d^2; I = P / 4pi from the LIGHT dicts of cornerN.py), colour, radius,
// kind (1 = the fire: gated by the fire's own lightmap and flickering). Rectangles (windows, from their panes; a pane mesh with several
// sashes gives one rectangle each): Lg = the radiance the bake gave that opening (P / (pi A) of its area light, or the sky), used to
// tell lit from shadowed; Ls = its radiance seen in a reflection, colour. ?spk1/2/3= scale a corner's highlights, ?emw=0 drops windows.
const EM_PT = 4, EM_RC = 4;   // per corner
const EMIT = {
  1: { pts: [['desk_ol_flame', 20, [1.0, 0.68, 0.38], 0.012, 0], ['piano_ol_flame', 13, [1.0, 0.68, 0.38], 0.012, 0], ['piano2_ol_flame', 6, [1.0, 0.7, 0.42], 0.008, 0],
             ['@fire', 150, [1.0, 0.52, 0.2], 0.1, 1]],
       rects: [['win_bretagne', 11.4, num('ls1', 0.35), [0.55, 0.65, 1.0]], ['win_montagne', 18.4, num('ls1', 0.35), [0.6, 0.7, 1.0]]] },
  2: { pts: [['banker_bulb', 3, [1.0, 0.85, 0.5], 0.02, 0], ['@sun:paris_sun_gable', 10, [1.0, 0.68, 0.38], 1.5, 0]],
       rects: [['win_paris', 2.4, num('ls2', 2.2), [1.0, 0.86, 0.66]], ['win_paris_sky', 0.6, num('ls2s', 3.0), [1.0, 0.9, 0.76]]] },
  3: { pts: [['@sun:sf_sun', 40, [1.0, 0.93, 0.82], 4.0, 0]], rects: [['win_sf', 5.0, num('ls3', 4.0), [0.86, 0.93, 1.0]]] },
};
const EM_SPEC = { 1: num('spk1', 1), 2: num('spk2', 1), 3: num('spk3', 1) };
for (const [k, c] of Object.entries(CORNER)) {
  c.uni = { uSpecOcc: { value: c.specOcc }, uEnvK: { value: c.envK }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color(...c.sunCol).multiplyScalar(c.sun) }, uSunLo: { value: c.sunLo }, uSunHi: { value: c.sunHi },
    uPrbY: { value: c.env?.userData.meanY ?? 1 }, uSoFloor: { value: c.soFloor }, uSpecK: { value: EM_SPEC[k] },
    uPtN: { value: 0 }, uPtP: { value: Array.from({ length: EM_PT }, () => new THREE.Vector4()) }, uPtC: { value: Array.from({ length: EM_PT }, () => new THREE.Vector4()) },
    uRcN: { value: 0 }, uRcC: { value: Array.from({ length: EM_RC }, () => new THREE.Vector4()) }, uRcU: { value: Array.from({ length: EM_RC }, () => new THREE.Vector4()) },
    uRcV: { value: Array.from({ length: EM_RC }, () => new THREE.Vector4()) }, uRcL: { value: Array.from({ length: EM_RC }, () => new THREE.Vector4()) } };
}
function paneRects(o) {   // one rectangle per connected piece of a pane mesh: centre, half axes (world)
  const g = o.geometry, pa = g.attributes.position, idx = g.index ? g.index.array : [...Array(pa.count).keys()], par = [...Array(pa.count).keys()];
  const find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  const key = i => [pa.getX(i), pa.getY(i), pa.getZ(i)].map(v => v.toFixed(4)).join();
  const byPos = new Map(); for (let i = 0; i < pa.count; i++) { const kk = key(i); if (byPos.has(kk)) par[find(i)] = find(byPos.get(kk)); else byPos.set(kk, i); }
  for (let t = 0; t < idx.length; t += 3) { par[find(idx[t + 1])] = find(idx[t]); par[find(idx[t + 2])] = find(idx[t]); }
  const comp = new Map(); for (let i = 0; i < pa.count; i++) { const r = find(i); if (!comp.has(r)) comp.set(r, []); comp.get(r).push(new THREE.Vector3().fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld)); }
  const out = [];
  for (const pts of comp.values()) {
    if (pts.length < 3) continue;
    const c = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length);
    let far = pts[0]; for (const p of pts) if (p.distanceTo(c) > far.distanceTo(c)) far = p;
    let n = new THREE.Vector3(); for (let i = 0; i < pts.length && n.lengthSq() < 1e-8; i++) n = far.clone().sub(c).cross(pts[i].clone().sub(c));
    n.normalize(); const up = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const ex = up.clone().sub(n.clone().multiplyScalar(up.dot(n))).normalize().cross(n).normalize(), ey = n.clone().cross(ex).normalize();
    let hx = 0, hy = 0; for (const p of pts) { const d = p.clone().sub(c); hx = Math.max(hx, Math.abs(d.dot(ex))); hy = Math.max(hy, Math.abs(d.dot(ey))); }
    out.push({ c, u: ex.multiplyScalar(hx * 0.92), v: ey.multiplyScalar(hy * 0.92) });   // a little inside the frame (glazing bars)
  }
  return out;
}
let emOff = params.get('em') === '0';
function updateEmitters() {
  for (const [k, E] of Object.entries(EMIT)) {
    const U = CORNER[k].uni; let n = 0, m = 0;
    if (emOff) { U.uPtN.value = U.uRcN.value = 0; continue; }
    for (const [nm, P, col, r, kind] of E.pts) {
      let p = null;
      if (nm === '@fire') { const door = node('stove_door'), body = node('ix_stove');
        if (door && body) { const dc = new THREE.Box3().setFromObject(door).getCenter(new THREE.Vector3()), bc = new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3());
          p = dc.clone().add(bc.clone().sub(dc).setY(0).normalize().multiplyScalar(0.12)); p.y -= 0.03; } }
      else if (nm.startsWith('@sun:')) {   // a sun (Blender strength P = irradiance, W/m2): a far point light up-sun, I = P * D^2, radius from its angle
        const a = node(nm.slice(5) + '_a'), b = node(nm.slice(5) + '_b'); if (!a || !b || n >= EM_PT) continue;
        const dir = worldPos(b).sub(worldPos(a)).normalize(), D = 60, q = worldPos(a).addScaledVector(dir, -D), I = P * D * D * num('sunk' + k, 1);
        U.uPtP.value[n].set(q.x, q.y, q.z, D * Math.tan(r / 2 * Math.PI / 180)); U.uPtC.value[n].set(col[0] * I, col[1] * I, col[2] * I, kind); n++; continue;
      }
      else if (node(nm)) p = new THREE.Box3().setFromObject(node(nm)).getCenter(new THREE.Vector3());
      if (!p || n >= EM_PT) continue;
      const I = P / (4 * Math.PI); U.uPtP.value[n].set(p.x, p.y, p.z, r); U.uPtC.value[n].set(col[0] * I, col[1] * I, col[2] * I, kind); n++;
    }
    if (params.get('emw') !== '0') for (const [nm, Lg, Ls, col] of E.rects) { const o = node(nm); if (!o) continue;
      for (const R of paneRects(o)) { if (m >= EM_RC) break;
        U.uRcC.value[m].set(R.c.x, R.c.y, R.c.z, 0); U.uRcU.value[m].set(R.u.x, R.u.y, R.u.z, 0); U.uRcV.value[m].set(R.v.x, R.v.y, R.v.z, 0);
        // rgb: radiance in reflections; w: the gating radiance Lg, as a ratio to the rgb mean (the shader uses rgb mean * w... see below)
        U.uRcL.value[m].set(col[0] * Ls, col[1] * Ls, col[2] * Ls, Lg); m++; } }
    U.uPtN.value = n; U.uRcN.value = m;
  }
}
function updateSunDirs() { for (const c of Object.values(CORNER)) { const a = c.mark && node(c.mark + '_a'), b = c.mark && node(c.mark + '_b'); if (a && b) c.uni.uSunDir.value.copy(worldPos(a).sub(worldPos(b)).normalize()); }
  updateEmitters(); }
updateSunDirs();
const parisEnv = CORNER[2].env;
const ENV_SCALE = [[/^pr_ceil_|^pr_oak_beam_c1/, 0.15]];
// v1i: clear-coated materials (strength, coat roughness): the piano's lacquer, the laptop's anodised lid, glazed porcelain
const COAT = [[/^pr_piano_wood/, num('coat1', 1.0), 0.06], [/laptop_alu/, 0.5, 0.12], [/porcelain|^pr_glaze/, 0.35, 0.05], [/leather/, num('coatl', 0.4), 0.3]];
// v1g: optional per-object lightmap gain (debug: ?crown3= for the San Francisco crown moulding). Off by default: a test showed the
// grey band across the top of the SF view is the light near the ceiling, not one object (x1.45 moved it by 3/255)
const OBJ_GAIN = params.has('crown3') ? { crown_sf: num('crown3', 1) } : {};
// v1h (realism steps 2-4): directional, higher-range lightmaps; box-projected probes; contact shadows of the moving parts.
// Step 2. A group baked with enc 'rgbm' (bake.json "enc") has an aux map {g}_aux.jpg at a quarter of its atlas size: R = log2 local
// exposure M (lm_lo..lm_hi), the main map holds (irradiance / (K M))^(1/2.2); G/B = the relative irradiance gradient across the
// surface in a tangent frame built from the geometric normal (T = normalize(H x N), B = N x T, H = bake.json dir_h). The diffuse light
// is then E0 * (1 + g . (n - N)): the material's normal map tilts n toward or away from the light. ?dlm=0 turns the directional part
// off, ?dlm=2 doubles it. Groups without enc (v1g bakes) decode as before.
// Step 3. Reflections: the probe is looked up box-projected (the reflected ray is intersected with a box round each corner's room and
// the probe is sampled toward that hit point, so reflections sit in place instead of sliding with the eye) and, in Paris and San
// Francisco, a second probe (over the desk / the workbench) takes over near it. ?bpc=0 = probes at infinity (v1g), ?pr2=0 = one probe.
// Step 4. Contact shadows: the parts that move (robots, the rucksack lid, the photos) carry a few proxy spheres; the receivers darken
// by the ratio of sphere occlusion now / at rest, so nothing changes at rest (the bake already has that shadow) and the moved part
// gets a soft shadow where it is now. Off with ?cs=0 and at the governor's lowest level.
const auxOf = g => bakeMeta?.enc?.[g] === 'rgbm';
const DLM = num('dlm', 1.3);   // 1 = the first-order model; a little more makes up for the quarter-size, blurred gradient
const auxTex = {};
function auxTexture(g) {
  return auxTex[g] ??= (() => { const t = loader.load(`scene/bake/${g}_aux.jpg`, tx => { for (const c of lmClones.get(tx) ?? []) c.needsUpdate = true; });
    // smooth, quarter-size data that is nearly always magnified: no mipmaps (a quarter less texture memory)
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; return t; })();
}
const lmU = { uLmLo: { value: bakeMeta?.lm_lo ?? -16 }, uLmHi: { value: bakeMeta?.lm_hi ?? 6 }, uGmax: { value: bakeMeta?.dir_gmax ?? 1.5 },
  uDirH: { value: new THREE.Vector3(...(bakeMeta?.dir_h ?? [0.267, 0.802, -0.534])).normalize() }, uDirK: { value: DLM } };
// contact shadows (step 4): shared by every baked material
const CS_MAX = 24;
const csU = { uCsN: { value: 0 }, uCsNow: { value: Array.from({ length: CS_MAX }, () => new THREE.Vector4()) },
  uCsRest: { value: Array.from({ length: CS_MAX }, () => new THREE.Vector4()) }, uCsK: { value: num('csk', 1) } };
// reflection boxes (step 3), per corner, in the corner's local Blender frame (corner{N}_root: origin at the tip, x and y along the two
// walls, z up); yaw turns the box about z (Paris: a box along the bisector, from the gable wall toward the room)
const BOX = { 1: { min: [-0.02, -0.02, 0], max: [4.0, 4.0, 2.3], yaw: 0 }, 2: { min: [1.48, -1.75, 0], max: [5.0, 1.75, 2.3], yaw: 45 },
  3: { min: [-0.02, -0.02, 0], max: [4.0, 4.0, 2.3], yaw: 0 } };
const BPC = num('bpc', 1);
// v1k: the Brittany CRT lights what is in front of it (ix/brittany/crt.js sets the colour from what it draws; 0 = off)
const SCRL = { uScrP: { value: new THREE.Vector3() }, uScrN: { value: new THREE.Vector3(0, 0, 1) }, uScrC: { value: new THREE.Color(0, 0, 0) } };
const SHADER_HEAD = `#ifdef USE_SCRL
uniform vec3 uScrP, uScrN, uScrC;
#endif
uniform float uLmK, uLmExp, uLmGain, uKnee, uLmBias, uSpecOcc, uEnvK, uSunLo, uSunHi; uniform vec3 uTint, uLift, uSunDir, uSunCol;
varying vec3 vHW;
uniform float uPrbY, uSoFloor, uSpecK, uCoat, uCoatR, uFlickS;
uniform int uPtN, uRcN; uniform vec4 uPtP[${EM_PT}], uPtC[${EM_PT}], uRcC[${EM_RC}], uRcU[${EM_RC}], uRcV[${EM_RC}], uRcL[${EM_RC}];
#ifdef USE_IRRB
uniform sampler2D irrB; uniform float uLmKB, uFlick;
#endif
#ifdef USE_AUX
uniform sampler2D auxMap; uniform float uLmLo, uLmHi, uGmax, uDirK; uniform vec3 uDirH;
#endif
#ifdef USE_CS
uniform int uCsN; uniform vec4 uCsNow[${CS_MAX}], uCsRest[${CS_MAX}]; uniform float uCsK;
float sphOcc(vec3 p, vec3 n, vec4 s) {   // occlusion of the hemisphere above (p, n) by a sphere (xyz centre, w radius)
  if (s.w <= 0.0) return 0.0;
  vec3 d = s.xyz - p; float l = length(d);
  if (l < s.w * 1.05) return 0.0;              // a point on the occluder itself
  float o = clamp(dot(n, d / l) * 0.8 + 0.2, 0.0, 1.0) * (s.w * s.w) / (l * l);
  return o * smoothstep(s.w * 5.0, s.w * 2.5, l);
}
float sphShadow(vec3 p, vec3 L, vec4 s) {   // soft shadow of a sphere along L (i. quilez), 1 = lit
  if (s.w <= 0.0) return 1.0;
  vec3 oc = p - s.xyz; float b = dot(oc, L), c = dot(oc, oc) - s.w * s.w, h = b * b - c;
  if (c < s.w * s.w * 0.1) return 1.0;          // on or inside the occluder itself
  float d = sqrt(max(0.0, s.w * s.w - h)) - s.w, t = -b - sqrt(max(h, 0.0));
  if (t < 0.0) return 1.0;
  // a contact shadow: it fades out beyond ~10 radii (a small part far from a wall casts no visible shadow under the soft room light)
  return mix(smoothstep(0.0, 1.0, 2.5 * 3.0 * d / t), 1.0, smoothstep(4.0 * s.w, 10.0 * s.w, t));
}
#endif
`;
const ENV_FN = `#include <envmap_physical_pars_fragment>
float emD(float a, float nh) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
float emV(float a, float nl, float nv) { float a2 = a * a; return 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4); }
// v1i: one emitter's specular (GGX, Smith-correlated, Schlick): L light direction (view space), E irradiance at normal incidence, om
// its solid angle (widens the lobe so a small or large source keeps its energy), f0/f90 the Fresnel ends, a the roughness^2
vec3 emSpec(vec3 L, vec3 V, vec3 N, float a, float om, vec3 f0, float f90) {
  float nl = dot(N, L); if (nl <= 0.0) return vec3(0.0);
  vec3 H = normalize(L + V); float nv = max(dot(N, V), 1e-3), aw = min(1.0, sqrt(a * a + om / (4.0 * PI)));
  return F_Schlick(f0, f90, max(dot(V, H), 0.0)) * emV(aw, nl, nv) * emD(aw, max(dot(N, H), 0.0)) * nl;
}
#ifdef USE_ENVMAP
uniform vec3 uBoxC, uBoxH, uPrb0; uniform mat3 uBoxR; uniform float uBoxK;
#ifdef USE_PROBE2
uniform sampler2D envMap2; uniform vec3 uPrb1; uniform vec2 uPrbW;
#endif
vec3 boxDir(vec3 P, vec3 R, vec3 C) {   // parallax correction: from the probe centre C toward where the ray P + t R leaves the box
  vec3 pl = uBoxR * (P - uBoxC), rl = uBoxR * R;
  rl = mix(rl, vec3(1e-5), vec3(lessThan(abs(rl), vec3(1e-5))));
  vec3 tf = max((uBoxH - pl) / rl, (-uBoxH - pl) / rl);
  return normalize(P + R * max(min(min(tf.x, tf.y), tf.z), 0.0) - C);
}
vec3 iblBox(vec3 viewDir, vec3 n, float rough) {
  vec3 r = reflect(-viewDir, n); r = normalize(mix(r, n, rough * rough));
  vec3 R = inverseTransformDirection(r, viewMatrix);
  // rough lobes average a wide cone of the room, where the probe-at-infinity look holds up (and the v1g grade was tuned on it):
  // the parallax correction fades out from roughness 0.45 to 0.8 (rough old wood, plaster, cloth keep their v1g reflections)
  float bk = uBoxK * (1.0 - smoothstep(0.45, 0.8, rough));
  vec3 c = textureCubeUV(envMap, envMapRotation * normalize(mix(R, boxDir(vHW, R, uPrb0), bk)), rough).rgb;
  #ifdef USE_PROBE2
    float w = 1.0 - smoothstep(uPrbW.x, uPrbW.y, distance(vHW, uPrb1));
    if (w > 0.001) c = mix(c, textureCubeUV(envMap2, envMapRotation * normalize(mix(R, boxDir(vHW, R, uPrb1), bk)), rough).rgb, w);
  #endif
  return c * envMapIntensity;
}
#endif
`;
function boxUniforms(c) {   // world-space box of corner c (needs its corner root node), probe positions; null until the chunk is in
  const C = CORNER[c], rootN = node(`corner${c}_root`), B = BOX[c];
  if (!rootN || !C.env) return null;
  rootN.updateMatrixWorld(true);
  // Blender local (x, y, z) -> glTF node local (x, z, -y) -> world
  const L = (x, y, z) => new THREE.Vector3(x, z, -y).applyMatrix4(rootN.matrixWorld);
  const o = L(0, 0, 0), yaw = B.yaw * Math.PI / 180, ca = Math.cos(yaw), sa = Math.sin(yaw);
  const ex = L(ca, sa, 0).sub(o).normalize(), ey = L(-sa, ca, 0).sub(o).normalize(), ez = L(0, 0, 1).sub(o).normalize();
  const mid = [0, 1, 2].map(i => (B.min[i] + B.max[i]) / 2), half = [0, 1, 2].map(i => (B.max[i] - B.min[i]) / 2);
  const ctr = o.clone().addScaledVector(ex, mid[0]).addScaledVector(ey, mid[1]).addScaledVector(ez, mid[2]);
  const R = new THREE.Matrix3().set(ex.x, ex.y, ex.z, ey.x, ey.y, ey.z, ez.x, ez.y, ez.z);   // rows: world -> box axes
  const P = bakeMeta?.probes ?? {};
  const p0 = P[C.probe]?.pos, p1 = C.probe2 && P[C.probe2]?.pos;
  if (!p0) return null;
  return { uBoxC: ctr, uBoxH: new THREE.Vector3(...half), uBoxR: R, uPrb0: new THREE.Vector3(...p0), uBoxK: BPC,
    uPrb1: p1 ? new THREE.Vector3(...p1) : null, uPrbW: new THREE.Vector2(...(C.probe2W ?? [0, 1])) };
}
const bakedMeshesCS = new Set();   // meshes of the moving parts: they get a material without the contact-shadow term
function pbrMaterial(orig, g, gk = 1, csOff = false, opt = {}) {
  const cn = Number(g.slice(-1)), C = CORNER[cn], m = orig.clone();
  C.box ??= boxUniforms(cn);
  // the dummy occlusion texture only carries TEXCOORD_1 through the exporter. v1g: after gltfpack (quantized UVs) it also carries
  // the TEXCOORD_1 decode transform (KHR_texture_transform): the lightmaps take it over (clones share one GPU upload)
  const ao = orig.aoMap?.channel === 1 ? orig.aoMap : null; m.aoMap = null;
  const withT = t => { if (!ao || (ao.offset.x === 0 && ao.offset.y === 0 && ao.repeat.x === 1 && ao.repeat.y === 1)) return t;
    const c = t.clone(); c.offset.copy(ao.offset); c.repeat.copy(ao.repeat); c.rotation = ao.rotation; c.center.copy(ao.center); c.channel = 1;
    if (!t.image) { c.version = 0; if (!lmClones.has(t)) lmClones.set(t, []); lmClones.get(t).push(c); }   // image still loading: upload the clone when it arrives
    return c; };
  const lm = withT(irrTex(g, 'A')); m.lightMap = lm; lm.channel = 1; m.lightMapIntensity = 1;
  m.envMap = C.env;
  // v1f: rough, dusty old wood (Brittany ceiling boards and beams) barely reflects the room; full probe strength made it glow orange
  m.envMapIntensity = ENV_SCALE.find(([re]) => re.test(orig.name))?.[1] ?? 1;
  // v1g: cast aluminium (the moka pot) is a dull, half-diffuse metal: fully metallic it only mirrored the dark attic and read brown
  if (/cast_alu/.test(orig.name)) { m.metalness = 0.75; m.roughness = Math.max(m.roughness, 0.42); }
  // v1h: the strength multiplies the glTF one and keeps the loader's sign (normalScale.y is negated for derivative tangents): set(k, k)
  // turned the relief upside down along v and ignored the plastic's 0.3, which showed once the normal maps shade the diffuse light
  if (m.normalMap) { const k = /wool|leather|knit|plaid/.test(orig.name) ? 2.2 : /granite|mortar/.test(orig.name) ? 1.6 : 1; m.normalScale.set(k * orig.normalScale.x, k * orig.normalScale.y); }
  if (params.get('mirror') === '1') { m.metalness = 1; m.roughness = 0.04; m.color.set(1, 1, 1); m.map = m.metalnessMap = m.roughnessMap = m.normalMap = null; }   // v1h debug: every surface a mirror (checks the probe parallax)
  const uni = { uLmK: { value: bakeMeta.K[g + '_A'] }, uLmExp: bakeUniforms.uExp, uLmGain: { value: C.gain * gk }, uKnee: { value: C.knee },
    uTint: { value: C.tint }, uLift: { value: C.lift }, uLmBias: { value: C.bias }, uFlickS: bakeUniforms.uFlick, ...C.uni };
  const defs = {};
  const coat = COAT.find(([re]) => re.test(orig.name));   // v1i: lacquer / clear coat
  uni.uCoat = { value: coat ? coat[1] : 0 }; uni.uCoatR = { value: coat ? coat[2] : 0.1 }; if (coat) defs.USE_COAT = '';
  if (opt.env) { m.envMap = opt.env; uni.uPrbY = { value: opt.env.userData.meanY ?? 1 }; }   // v1i: a local close-up probe
  if (/leaves/.test(orig.name)) { defs.USE_LEAF = ''; m.side = THREE.DoubleSide; }   // v1e: scanned plant
  if (C.fire) { const lb = withT(irrTex(g, 'B')); lb.channel = 1; Object.assign(uni, { irrB: { value: lb }, uLmKB: { value: bakeMeta.K[g + '_B'] }, uFlick: bakeUniforms.uFlick }); defs.USE_IRRB = ''; }
  const aux = auxOf(g); if (aux) { const ax = withT(auxTexture(g)); ax.channel = 1; Object.assign(uni, { auxMap: { value: ax } }, lmU); defs.USE_AUX = ''; }
  if (params.get('cs') !== '0' && !csOff) { Object.assign(uni, csU); defs.USE_CS = ''; }
  if (cn === 1 && params.get('crtglow') !== '0') { Object.assign(uni, SCRL); defs.USE_SCRL = ''; }   // v1k: CRT light (Brittany only)
  // the dusty Brittany ceiling (ENV_SCALE) keeps its v1g reflection: box-projected it lost the warm glow of the rug (grade, AI photo)
  const box = ENV_SCALE.some(([re]) => re.test(orig.name)) ? null : C.box; if (box && m.envMap) { for (const k of ['uBoxC', 'uBoxH', 'uBoxR', 'uPrb0', 'uBoxK']) uni[k] = { value: box[k] };
    if (box.uPrb1 && C.env2 && params.get('pr2') !== '0') { uni.envMap2 = { value: C.env2 }; uni.uPrb1 = { value: box.uPrb1 }; uni.uPrbW = { value: box.uPrbW }; defs.USE_PROBE2 = ''; } }
  else defs.NO_BOX = '';
  if (opt.env && !defs.NO_BOX) { uni.uPrb0 = { value: opt.pos }; delete defs.USE_PROBE2; }   // v1i: the local probe, parallax from its own position
  m.defines = { ...(m.defines || {}), ...defs };
  m.userData.house = { orig, g, gk };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = 'varying vec3 vHW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vHW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = SHADER_HEAD + sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>', ENV_FN).replace('#include <lights_fragment_maps>', `
  vec3 lmL = vec3(0.0), lmF = vec3(0.0);   // lmL: all baked light; lmF: the fire's share (v1i: gates the fire's highlights)
  float lmScale = 1.0;
  vec3 Nw = normalize(inverseTransformDirection(nonPerturbedNormal, viewMatrix)), gW = vec3(0.0);
  #ifdef USE_LIGHTMAP
    lmL = pow(texture2D(lightMap, vLightMapUv, uLmBias).rgb, vec3(2.2)) * uLmK;
    #ifdef USE_IRRB
      lmF = pow(texture2D(irrB, vLightMapUv, uLmBias).rgb, vec3(2.2)) * uLmKB * uFlick;   // the stove fire, flickering
      lmL += lmF;
    #endif
    #ifdef USE_AUX
      vec3 lmAux = texture2D(auxMap, vLightMapUv).rgb;
      float lmM = exp2(mix(uLmLo, uLmHi, lmAux.r)); lmL *= lmM; lmF *= lmM;  // v1h: local exposure (RGBM-style, high range)
      {
        vec3 Tw = normalize(cross(uDirH, Nw)), Bw = cross(Nw, Tw); vec2 gg = (lmAux.gb - 0.5) * 2.0 * uGmax;
        gW = gg.x * Tw + gg.y * Bw;                                         // relative irradiance gradient across the surface (world)
      }
      #ifdef USE_NORMALMAP                                                  // v1h: directional lightmap: the normal map shades the diffuse light
        lmL *= max(0.12, 1.0 + uDirK * dot(gW, inverseTransformDirection(normal, viewMatrix) - Nw));
      #endif
    #endif
    #ifdef USE_CS
    if (uCsN > 0) {                                                         // v1h: contact shadows of the moving parts
      // ambient part: sphere occlusion; directed part (fraction from the baked gradient): soft sphere shadow along the dominant light
      // direction normalize(N + g) (exact for one distant light: g = tan(angle) toward it)
      vec3 Ld = normalize(Nw + gW); float wd = clamp(length(gW) * 0.8, 0.0, 0.85), vN = 1.0, vR = 1.0;
      for (int i = 0; i < ${CS_MAX}; i++) { if (i >= uCsN) break;
        vN *= (1.0 - sphOcc(vHW, Nw, uCsNow[i])) * mix(1.0, sphShadow(vHW, Ld, uCsNow[i]), wd);
        vR *= (1.0 - sphOcc(vHW, Nw, uCsRest[i])) * mix(1.0, sphShadow(vHW, Ld, uCsRest[i]), wd); }
      lmL *= mix(1.0, clamp(vN / max(vR, 0.05), 0.0, 1.0), uCsK);
    }
    #endif
  #endif
  vec3 lmRaw = lmL;                                                         // v1i: baked light in bake units (E / pi), before the grade
  #ifdef USE_LIGHTMAP
    lmL *= uLmExp * uLmGain;
    // soft shoulder on luminance only: hot sun patches roll off but keep their hue instead of washing out to white
    float lmY = dot(lmL, vec3(0.2126, 0.7152, 0.0722));
    lmScale = uKnee * (1.0 - exp(-lmY / uKnee)) / max(lmY, 1e-4);
    lmL *= lmScale;
    irradiance += PI * (lmL * uTint + uLift);
    #ifdef USE_SCRL   // v1k: the CRT's light on the desk and keyboard: a small area light in front of the glass, no shadows, ~1 m reach
    { vec3 sd = uScrP - vHW; float s2 = dot(sd, sd), sr = sqrt(s2); vec3 sl = sd / max(sr, 1e-4);
      irradiance += PI * uScrC * max(dot(Nw, sl), 0.0) * max(-dot(sl, uScrN), 0.0) / (s2 + 0.012) * (1.0 - smoothstep(0.55, 1.1, sr)) * uLmExp * uLmGain * uTint; }
    #endif
    #ifdef USE_LEAF
      irradiance += PI * lmL * uTint * vec3(0.30, 0.42, 0.12);   // light coming through thin leaves (translucency stand-in)
    #endif
  #endif
  // v1i: specular occlusion relative to the light at the probe (uPrbY: the probe's mean radiance, same units as lmRaw): a surface lit
  // like the probe's position reflects the probe fully; one in shadow keeps a floor (v1h: absolute 0.04, which turned every glossy
  // thing in the night or the shade matte)
  float prbR = dot(lmRaw, vec3(0.3333)) / max(uPrbY, 1e-4);
  float specOcc = clamp(prbR * uSpecOcc, uSoFloor + 0.3 * metalnessFactor, 1.0);
  #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
    #ifdef NO_BOX
    radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * uLmExp * uLmGain * uEnvK * specOcc * uTint;
    #else
    radiance += iblBox( geometryViewDir, geometryNormal, material.roughness ) * uLmExp * uLmGain * uEnvK * specOcc * uTint;
    #endif
    #ifdef USE_COAT   // v1i: lacquer / clear coat: a sharp dielectric layer over the base (piano case, laptop lid)
    {
      float cnv = saturate(dot(nonPerturbedNormal, geometryViewDir)), cf = 0.04 + 0.96 * pow(1.0 - cnv, 5.0);
      #ifdef NO_BOX
      vec3 cr = getIBLRadiance( geometryViewDir, nonPerturbedNormal, uCoatR );
      #else
      vec3 cr = iblBox( geometryViewDir, nonPerturbedNormal, uCoatR );
      #endif
      reflectedLight.indirectSpecular += cr * cf * uCoat * uLmExp * uLmGain * uEnvK * specOcc * uTint;
    }
    #endif
  #endif
  // the sun's own glint (brass, gold, glaze, leather sheen), only where the bake says the sun reaches
  float sunVis = smoothstep(uSunLo, uSunHi, dot(lmL, vec3(0.3333)));
  vec3 sunL = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
  reflectedLight.directSpecular += sunVis * uSunCol * saturate(dot(geometryNormal, sunL)) * BRDF_GGX(sunL, geometryViewDir, geometryNormal, material);
  // v1i: highlights of the known emitters (lamp flames, the stove fire, the lamp bulb; the windows as rectangles). Each is gated by the
  // baked light: the ratio of what the lightmap holds to what this emitter alone would give there if nothing blocked it (fire: the
  // fire's own map), so a point the bake has in that emitter's shadow gets no highlight. Same grade as the diffuse light.
  {
    vec3 emAcc = vec3(0.0), Vv = geometryViewDir, Nv = geometryNormal; float ar = material.roughness * material.roughness;
    float lmA = dot(lmRaw - lmF, vec3(0.3333)), lmFy = dot(lmF, vec3(0.3333));
    for (int i = 0; i < ${EM_PT}; i++) { if (i >= uPtN) break;
      vec3 d = uPtP[i].xyz - vHW; float d2 = max(dot(d, d), 1e-4), r = uPtP[i].w; vec3 Lw = d * inversesqrt(d2);
      float E = 1.0 / d2, nlg = max(dot(Nw, Lw), 0.0);                   // per unit intensity; uPtC rgb = intensity (bake units)
      float expv = E * nlg * dot(uPtC[i].rgb, vec3(0.3333)) / PI;
      float vis = smoothstep(0.25, 0.7, (uPtC[i].w > 0.5 ? lmFy : lmA) / max(expv, 1e-5)) * step(0.02, nlg);
      vec3 L = normalize((viewMatrix * vec4(Lw, 0.0)).xyz);
      emAcc += vis * uPtC[i].rgb * E * (uPtC[i].w > 0.5 ? uFlickS : 1.0) * emSpec(L, Vv, Nv, ar, PI * r * r / d2, material.specularColor, material.specularF90);
      #ifdef USE_COAT
        emAcc += vis * uPtC[i].rgb * E * (uPtC[i].w > 0.5 ? uFlickS : 1.0) * uCoat * emSpec(L, Vv, normalize(nonPerturbedNormal), uCoatR * uCoatR, PI * r * r / d2, vec3(0.04), 1.0);
      #endif
    }
    vec3 Rw = reflect(-normalize(inverseTransformDirection(Vv, viewMatrix)), normalize(inverseTransformDirection(Nv, viewMatrix)));
    for (int i = 0; i < ${EM_RC}; i++) { if (i >= uRcN) break;
      vec3 C = uRcC[i].xyz, U = uRcU[i].xyz, W = uRcV[i].xyz, Nr = normalize(cross(U, W));
      float side = dot(vHW - C, Nr); if (side < 0.0) { Nr = -Nr; side = -side; }
      // representative point: where the mirror ray meets the window plane, clamped into the rectangle (a rectangular highlight)
      float t = dot(C - vHW, Nr) / min(dot(Rw, Nr), -1e-4); vec3 hp = vHW + Rw * max(t, 0.0) - C;
      vec3 q = C + U * clamp(dot(hp, U) / dot(U, U), -1.0, 1.0) + W * clamp(dot(hp, W) / dot(W, W), -1.0, 1.0);
      if (t <= 0.0) q = C;
      vec3 d = q - vHW; float d2 = max(dot(d, d), 1e-4); vec3 Lw = d * inversesqrt(d2);
      vec3 dc = C - vHW; float dc2 = max(dot(dc, dc), 1e-4);
      float om = min(2.0 * PI, 4.0 * length(U) * length(W) * abs(dot(normalize(dc), Nr)) / dc2);   // solid angle of the window
      float nlg = max(dot(Nw, Lw), 0.0), expv = uRcL[i].w * om * max(dot(Nw, normalize(dc)), 0.0) / PI;
      float vis = smoothstep(0.2, 0.6, lmA / max(expv, 1e-5)) * step(0.02, nlg);
      vec3 L = normalize((viewMatrix * vec4(Lw, 0.0)).xyz);
      emAcc += vis * uRcL[i].rgb * om * emSpec(L, Vv, Nv, ar, om, material.specularColor, material.specularF90);
      #ifdef USE_COAT
        emAcc += vis * uRcL[i].rgb * om * uCoat * emSpec(L, Vv, normalize(nonPerturbedNormal), uCoatR * uCoatR, om, vec3(0.04), 1.0);
      #endif
    }
    reflectedLight.directSpecular += emAcc * uSpecK * uLmExp * uLmGain * uTint;
  }`);
  };
  m.customProgramCacheKey = () => 'house-pbr' + Object.keys(defs).sort().join('-');
  return m;
}
function applyBaked(root) {
if (bakeMeta) root.traverse(o => {
  // multi-material meshes arrive as a group of primitives: the bake group sits on the parent node
  const g = o.isMesh && (o.userData.bake_group ?? o.parent?.userData.bake_group);
  if (!o.isMesh || !g || !o.geometry.attributes.uv1) return;
  const gk = OBJ_GAIN[o.name] ?? OBJ_GAIN[o.parent?.name] ?? 1, orig = o.material, key = orig.uuid + g + gk;
  if (CORNER[Number(g.slice(-1))]?.env && orig.isMeshStandardMaterial && params.get('clay') !== g.slice(-1)) {
    if (!bakedMats.has(key)) bakedMats.set(key, pbrMaterial(orig, g, gk));
    o.material = bakedMats.get(key); bakedCount++; return;
  }
  if (!bakedMats.has(key)) bakedMats.set(key, new THREE.ShaderMaterial({
    vertexShader: BAKED_VS, fragmentShader: BAKED_FS,
    uniforms: { map: { value: orig.map ?? null }, hasMap: { value: !!orig.map }, color: { value: orig.color.clone() },
      irrA: { value: irrTex(g, 'A') }, irrB: { value: irrTex(g, 'B') }, auxMap: { value: auxOf(g) ? auxTexture(g) : null }, uAux: { value: auxOf(g) ? 1 : 0 }, uLmLo: lmU.uLmLo, uLmHi: lmU.uLmHi,
      kA: { value: bakeMeta.K[g + '_A'] }, kB: { value: bakeMeta.K[g + '_B'] }, uFlick: bakeUniforms.uFlick, uExp: bakeUniforms.uExp, uGain: { value: /2$/.test(g) ? PARIS.gain : /3$/.test(g) ? 1.5 : 1 }, uKnee: { value: /2$/.test(g) ? PARIS.knee : 2.2 }, uTint: { value: /2$/.test(g) ? PARIS.tint : new THREE.Color(1, 1, 1) }, uLift: { value: /2$/.test(g) ? PARIS.lift : new THREE.Color(0, 0, 0) }, uBias: { value: /[23]$/.test(g) ? 1.3 : 0 }, uMetal: { value: Math.min(1, orig.metalness ?? 0) }, uEnv: { value: /[23]$/.test(g) ? 1.0 : .3 } },
    side: orig.side,
  }));
  o.material = bakedMats.get(key); bakedCount++;
});
console.info(`baked lighting: ${bakedCount} meshes`);
// unbaked see-through parts (lamp chimneys, glassware) would read as dark shapes without lights: draw them as faint unlit glass
if (bakedCount) root.traverse(o => { if (o.isMesh && o.material?.transparent && !o.material.isShaderMaterial && o.material.opacity < 0.9 && o.material.opacity > 0.1 && !/goggle|lens_ar/.test(o.material.name))
  o.material = new THREE.MeshBasicMaterial({ color: o.material.color.clone().lerp(new THREE.Color('#fff4e0'), .5), transparent: true, opacity: .22, depthWrite: false }); });
}
await preloadIrr(house); applyBaked(house);
const useRealtime = placeholder || !bakedCount;
if (useRealtime) scene.add(new THREE.HemisphereLight(0x4a5f95, 0x2b1a10, placeholder ? 1.1 : 0.55));
const lights = [];
function addLight(color, intensity, pos, dist = 0) { if (!useRealtime) return null; const l = new THREE.PointLight(color, intensity, dist, 2); l.position.copy(pos); scene.add(l); return l; }
const stove = node('ix_stove');
let stoveLight = null, stoveBase = 10;
if (stove && useRealtime) {
  const p = worldPos(stove); p.y += 0.55;
  const dir = new THREE.Vector3(-p.x, 0, -p.z).normalize().multiplyScalar(0.35); p.add(dir); // pull it out toward the room
  stoveLight = addLight('#ff7a2e', stoveBase, p);
}
const lampLights = [];
if (useRealtime) house.traverse(o => { if (/lamp/i.test(o.name) && lampLights.length < 3 && !(o.parent && /lamp/i.test(o.parent.name))) {
  const p = worldPos(o); p.y += 0.45; lampLights.push({ l: addLight('#ffb45f', 0.8, p), seed: Math.random() * 10 }); } });
// cold moon spill inside each window
if (useRealtime) house.traverse(o => { if (/^win_/.test(o.name)) {
  const p = worldPos(o), inward = new THREE.Vector3(-p.x, 0, -p.z).normalize().multiplyScalar(0.5);
  addLight('#6f8fd8', .8, p.add(inward), 6); } });

const stoveDoor = node('stove_door');

// ------------------------------------------------------------------ canvas helpers
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, g: c.getContext('2d') }; }
// Put a canvas on a mesh as an unlit, bloom-friendly screen. glTF textures are unflipped, three's CanvasTexture default is flipped.
function paintMesh(mesh, canvasEl, { nearest = false } = {}) {
  const tex = new THREE.CanvasTexture(canvasEl);
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = !!mesh.userData.placeholder; tex.anisotropy = 4;
  if (nearest) tex.magFilter = THREE.NearestFilter;
  mesh.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  return tex;
}
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const tickers = []; // (dt, t) => void
const lowQualityHide = [];   // v1g: decorative extras the quality governor hides at its lowest level

// ------------------------------------------------------------------ stove fire (v1e): flames behind sooty glass, glowing logs and embers
// The firebox is open behind the door glass (corner1.py): inside sit a firebrick lining, a grate, three logs on a bed of embers.
// None of it is baked: the lining glows with the fire (brightest near the embers), the logs are charcoal with pulsing ember cracks,
// and five flame cards (noise-driven shader: white-yellow core, orange body, red licking tips, rising turbulence) stand on the logs.
// The glass carries soot at its edges. Everything flickers with the same value (fl) that drives the baked fire light (irrB).
const fireU = { uT: { value: 0 }, uFl: { value: 1 } };
const NOISE_GLSL = `float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int k = 0; k < 5; k++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
float vn3(vec3 p) { return mix(vn(p.xy + floor(p.z) * 17.1), vn(p.xy + (floor(p.z) + 1.) * 17.1), smoothstep(0., 1., fract(p.z))); }`;
whenNodes(['stove_door', 'ix_stove'], () => {   // v1g: chunk 1 may arrive after the first view
  const stoveDoor = node('stove_door');
  const body = node('ix_stove');
  // sooty glass: dark smoke at the edges and the top, a clean-ish middle, a few streaks
  // v1k: the canvas takes the glass quad's own aspect (v1i door: 0.372 x 0.306 m; the old 256 x 136 was stretched on it)
  stoveDoor.geometry.computeBoundingBox(); const dbx = stoveDoor.geometry.boundingBox.getSize(new THREE.Vector3());
  const GH = Math.round(256 * Math.min(1.5, Math.max(.3, dbx.y / Math.max(1e-4, dbx.x)))), k = GH / 136;
  const G = makeCanvas(256, GH), g = G.g; g.clearRect(0, 0, 256, GH);
  const rg = g.createRadialGradient(128, GH * .59, 20, 128, GH * .51, 150 * Math.sqrt(k)); rg.addColorStop(0, 'rgba(26,18,12,0.05)'); rg.addColorStop(.55, 'rgba(26,18,12,0.3)'); rg.addColorStop(1, 'rgba(18,12,8,0.92)');
  g.fillStyle = rg; g.fillRect(0, 0, 256, GH); const tg = g.createLinearGradient(0, 0, 0, 50 * k); tg.addColorStop(0, 'rgba(14,10,8,.8)'); tg.addColorStop(1, 'rgba(14,10,8,0)'); g.fillStyle = tg; g.fillRect(0, 0, 256, 50 * k);
  for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(20,14,10,${.08 + Math.random() * .15})`; g.lineWidth = 1 + Math.random() * 3; g.beginPath(); const x = Math.random() * 256; g.moveTo(x, 0); g.quadraticCurveTo(x + rnd0(-20, 20), 30 * k, x + rnd0(-30, 30), rnd0(20, 70) * k); g.stroke(); }
  function rnd0(a, b) { return a + Math.random() * (b - a); }
  const st = new THREE.CanvasTexture(G.c); st.colorSpace = THREE.SRGBColorSpace; st.flipY = false;
  stoveDoor.material = new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, side: THREE.DoubleSide }); stoveDoor.renderOrder = 4;
  // firebrick lining and grate: warm glow from below, flickering
  const brick = node('stove_firebrick');
  if (brick) brick.material = new THREE.ShaderMaterial({ uniforms: fireU, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: NOISE_GLSL + `uniform float uT, uFl; varying vec3 vP;
void main() { float hgt = clamp((vP.y - 0.27) / 0.42, 0., 1.); float n = vn(vP.xz * 40. + vP.y * 30.);
  vec3 brick = vec3(.30, .14, .08) * (.75 + .5 * n); float glow = (1.3 * (1. - hgt) * (1. - hgt) + .15) * uFl * (0.85 + 0.3 * vn(vec2(uT * 3., vP.x * 8.)));
  vec3 soot = mix(vec3(1.), vec3(.25), smoothstep(.45, .95, hgt));
  gl_FragColor = vec4(brick * soot * glow * vec3(1.8, 1.0, .6), 1.); }` });
  // logs and embers: charcoal with glowing cracks; the ember bed glows all over in patches
  const emberFS = (bed) => NOISE_GLSL + `uniform float uT, uFl; varying vec3 vP; varying vec3 vN;
void main() { vec3 q = vP * ${bed ? '55.' : '38.'}; float n = vn3(q + vec3(0., 0., uT * .4)), c = vn3(q * 2.3 - vec3(0., uT * .3, 0.));
  float crack = smoothstep(${bed ? '.35, .8' : '.62, .9'}, n * .6 + c * .5);
  float under = ${bed ? 'clamp(.55 + .6 * vN.y, .3, 1.)' : 'clamp(1.0 - vN.y * 1.4, 0., 1.)'};   // logs glow most on their undersides, over the embers; v1k: the bed's lumps on their tops
  float pulse = .65 + .55 * vn(vec2(uT * 1.7, n * 9.));
  vec3 charcoal = vec3(.035, .028, .024) * (.6 + .8 * c);
  vec3 ember = mix(vec3(1.0, .22, .03), vec3(1.0, .62, .18), crack) * 3.2;
  gl_FragColor = vec4(charcoal + ember * crack * under * pulse * uFl, 1.); }`;
  const emberVS = 'varying vec3 vP; varying vec3 vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
  for (const [nm, bed] of [['stove_logs', false], ['stove_embers', true]]) { const o = node(nm); if (o) o.traverse(m => { if (m.isMesh) m.material = new THREE.ShaderMaterial({ uniforms: fireU, vertexShader: emberVS, fragmentShader: emberFS(bed) }); }); }
  // flame cards inside the firebox (body-local glTF frame: x, up = Blender z, z = -Blender y; the door is at -z)
  const flameFS = NOISE_GLSL + `uniform float uT, uFl, uSeed, uI; varying vec2 vUv;
void main() { float y = vUv.y, x = (vUv.x - .5) * 2.;
  float n = fbm(vec2(x * 1.7 + uSeed, y * 2.6 - uT * 2.2 + uSeed)), m = fbm(vec2(x * 3.1 - uSeed, y * 4.0 - uT * 3.4));
  x += (n - .5) * .9 * y + (m - .5) * .25;                                           // the flame bends and licks as it rises
  float width = .78 * pow(max(1. - y, 0.), .55) + .05;
  float body = 1. - smoothstep(width * .55, width, abs(x));
  float top = 1. - smoothstep(.35, 1.0, y + (n - .5) * .7 + (m - .45) * .35);       // ragged, flickering tips
  float a = body * top * smoothstep(0., .06, y);
  float heat = a * (1.25 - y * .9) * (.8 + .4 * m);
  vec3 col = mix(vec3(.9, .16, .03), vec3(1., .5, .1), smoothstep(.15, .55, heat));
  col = mix(col, vec3(1., .86, .55), smoothstep(.62, .95, heat));
  gl_FragColor = vec4(col * a * uI * (.75 + .35 * uFl), 1.); }`;
  const flameVS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
  if (body) for (const [x, zb, w, h, seed, I] of [[-0.075, 0.0, 0.15, 0.24, 1.3, 2.4], [0.06, 0.02, 0.14, 0.2, 4.1, 2.2], [0.0, -0.05, 0.2, 0.3, 7.7, 1.8], [-0.02, 0.06, 0.12, 0.15, 2.9, 2.6], [0.1, -0.03, 0.1, 0.16, 9.2, 1.9]]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ uniforms: { ...fireU, uSeed: { value: seed }, uI: { value: I } },
      vertexShader: flameVS, fragmentShader: flameFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    pl.position.set(x, 0.31 + h / 2, -zb); pl.renderOrder = 3; body.add(pl); if (I < 2.3) lowQualityHide.push(pl);   // v1g: 3 of the 5 cards go on weak devices
  }
  // a soft glow in front of the glass so the fire reads from across the room (smaller than before: the fire itself now carries it)
  const gc = makeCanvas(128, 128), gg = gc.g.createRadialGradient(64, 64, 2, 64, 64, 64);
  gg.addColorStop(0, 'rgba(255,150,60,.55)'); gg.addColorStop(.4, 'rgba(255,100,30,.18)'); gg.addColorStop(1, 'rgba(255,80,10,0)'); gc.g.fillStyle = gg; gc.g.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc.c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  const dp = stoveDoor.getWorldPosition(new THREE.Vector3()); glow.position.copy(dp).lerp(new THREE.Vector3(0, dp.y, 0), .05); glow.scale.set(.5, .38, 1);
  scene.add(glow); tickers.push((dt, t) => { fireU.uT.value = t; glow.material.opacity = .35 + .4 * (fireU.uFl.value - .8); });
});


// ------------------------------------------------------------------ Paris sun shafts: the window outline swept along the real sun direction
// (paris_sun_*_a/b markers exported from Blender). v1d: each shaft is a closed prism whose fragment shader intersects the view ray with
// the prism analytically and glows with the length of air the eye looks through (1 - exp(-density * thickness)). So the beam is a
// soft golden volume that thins out to nothing at its silhouette, instead of four flat additive quads that disappeared once the
// attic got its bright photoreal materials (they added 0.1 to 0.24 before tone mapping, on a background that was already bright).
whenNodes(['win_paris_sky', 'paris_sun_sky_a', 'paris_sun_sky_b'], () => {
  const SHAFT_VS = `varying vec3 vW; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
  const SHAFT_FS = `uniform vec3 uCol, uA, uDir; uniform vec4 uPl[6]; uniform float uI, uTime, uLen, uSig, uSoft, uFadeIn, uLookDim, uRays; varying vec3 vW;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 ro = cameraPosition, rd = normalize(vW - cameraPosition); float t0 = 0.0, t1 = 1e4;
  for (int k = 0; k < 6; k++) { float dn = dot(uPl[k].xyz, rd), nm = dot(uPl[k].xyz, ro) + uPl[k].w;      // inside where n.p + w >= 0
    if (abs(dn) < 1e-5) { if (nm < 0.0) discard; } else if (dn > 0.0) t0 = max(t0, -nm / dn); else t1 = min(t1, -nm / dn); }
  float th = max(0.0, t1 - t0); if (th <= 0.0) discard;
  vec3 pw = ro + rd * (t0 + t1) * 0.5, pm = pw - uA; float dmin = 1e3;
  for (int k = 0; k < 4; k++) dmin = min(dmin, dot(uPl[k].xyz, pw) + uPl[k].w);         // depth inside the beam's cross-section
  float edge = smoothstep(0.0, uSoft, dmin);                                                // soft-edged beam, no hard bars
  float al = clamp(dot(pm, uDir) / uLen, 0.0, 1.0);
  vec3 pp = pm - uDir * dot(pm, uDir);                                                    // position across the beam: streaks run along it
  vec3 ax = normalize(cross(uDir, vec3(0.0, 1.0, 0.0))), ay = cross(uDir, ax); vec2 q = vec2(dot(pp, ax), dot(pp, ay));
  // v1i (owner: a milky veil on the right): the rays are separated by dark gaps instead of riding on a uniform glow (the old streak
  // term never went below 0.55): the sun's rays stay distinct while the haze between them is gone
  float sn = 0.62 * n2(q * 6.0 + uTime * 0.02) + 0.38 * n2(q * 17.0 - uTime * 0.03);
  float streak = mix(0.55 + 0.6 * sn, 2.6 * pow(smoothstep(0.18, 0.78, sn), 1.25), uRays);
  // v1f: the beam fades in over its first metres below the glass and dims when the eye looks up it toward the window, so the skylight
  // view keeps its contrast (it read washed out behind a sheet of glow); the rays across the desk are unchanged
  float fade = smoothstep(0.0, uFadeIn, al) * mix(1.0, 0.45, al) * (1.0 - uLookDim * smoothstep(0.35, 0.85, dot(rd, -uDir)));
  float glow = (1.0 - exp(-th * uSig)) * streak * fade * edge;
  gl_FragColor = vec4(uCol * uI * glow, 1.0);
}`;
  const shafts = []; let shaftK = 1;
  function shaft(winName, mark, intensity, maxLen, endY) {
    const win = node(winName), a = node(mark + '_a'), b = node(mark + '_b');
    if (!win || !a || !b) return;
    const dir = worldPos(b).sub(worldPos(a)).normalize();
    const pos = win.geometry.attributes.position, pts = [];
    for (let k = 0; k < pos.count; k++) pts.push(new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(win.matrixWorld));
    // keep the 4 extreme corners of the pane (meshes may carry duplicate vertices)
    const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts.length);
    const uniq = []; for (const p of pts) if (!uniq.some(q => q.distanceTo(p) < 1e-3)) uniq.push(p);
    const e1 = uniq[1].clone().sub(uniq[0]).normalize(), nrm = e1.clone().cross(uniq[2].clone().sub(uniq[0])).normalize(), e2 = nrm.clone().cross(e1);
    const ang = p => { const u = p.clone().sub(c); return Math.atan2(u.dot(e2), u.dot(e1)); };
    uniq.sort((p, q) => ang(p) - ang(q));
    const ring = uniq.slice(0, 4).map(p => p.clone().lerp(c, 0.05));       // a little inside the frame
    const L = Math.min(maxLen, (c.y - endY) / Math.max(0.05, -dir.y));
    const far = ring.map(p => p.clone().addScaledVector(dir, L + 0.4));
    const P = [], I = [];
    for (const p of [...ring, ...far]) P.push(p.x, p.y, p.z);
    for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; I.push(k, k2, 4 + k2, k, 4 + k2, 4 + k); }
    I.push(0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    // six planes, inside positive: four sides, the window end, the far end (a horizontal plane at endY: the desk top or the floor)
    const planes = [], plane = (n, p) => { if (n.dot(c.clone().addScaledVector(dir, L * .5).sub(p)) < 0) n.negate(); planes.push(new THREE.Vector4(n.x, n.y, n.z, -n.dot(p))); };
    for (let k = 0; k < 4; k++) plane(ring[(k + 1) % 4].clone().sub(ring[k]).cross(dir).normalize(), ring[k]);
    plane(nrm.clone(), c); plane(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, endY, 0));
    const m = new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      uniforms: { uCol: { value: new THREE.Color(1.0, 0.66, 0.34) }, uI: { value: intensity * Number(params.get('shaft') ?? 1) }, uTime: { value: 0 }, uLen: { value: L }, uSig: { value: Number(params.get('shaftd') ?? 2.0) }, uSoft: { value: Number(params.get('shafts') ?? 0.14) }, uFadeIn: { value: num('shfi', 0.2) }, uLookDim: { value: num('shld', 0.75) }, uRays: { value: num('shr', 1) },
        uA: { value: c.clone() }, uDir: { value: dir.clone() }, uPl: { value: planes } } });
    // both sides are drawn, each at half strength: outside the beam two faces cover every pixel, and from inside one still does
    m.uniforms.uI.value *= 0.5;
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh); shafts.push({ m, a: ring[0], dir, L, c, i0: m.uniforms.uI.value });
  }
  shaft('win_paris_sky', 'paris_sun_sky', 0.36 * num('shs', 1.6), 2.6, 0.78);   // v1i: gapped rays; 4.0 washed the right of the default view white after the quality bake -> 1.6
  shaft('win_paris', 'paris_sun_gable', 0.26 * num('shg', 0.45), 2.4, 0.0);
  if (shafts.length) {
    // dust motes drifting in the skylight beam: tiny, soft, golden, each one twinkling (they used to be 7 mm white dots)
    reseed(4242);
    const s0 = shafts[0], N = 160, posD = new Float32Array(N * 3), colD = new Float32Array(N * 3), seed = Array.from({ length: N }, () => ({ t: Math.random(), u: Math.random() - .5, v: Math.random() - .5, s: .008 + Math.random() * .016, p: Math.random() * 6 }));
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(posD, 3)); pg.setAttribute('color', new THREE.BufferAttribute(colD, 3));
    const dc = makeCanvas(32, 32), dg = dc.g.createRadialGradient(16, 16, 0, 16, 16, 16); dg.addColorStop(0, 'rgba(255,214,160,.9)'); dg.addColorStop(.35, 'rgba(255,214,160,.28)'); dg.addColorStop(1, 'rgba(255,214,160,0)'); dc.g.fillStyle = dg; dc.g.fillRect(0, 0, 32, 32);
    const dust = new THREE.Points(pg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dc.c), size: Number(params.get('mote') ?? .0042), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .5, toneMapped: false }));
    dust.frustumCulled = false; dust.renderOrder = 6; scene.add(dust); lowQualityHide.push(dust);
    const ax = new THREE.Vector3(0, 1, 0).cross(s0.dir).normalize(), ay = s0.dir.clone().cross(ax).normalize();
    tickers.push((dt, t) => {
      // v1i: in a close-up the camera is often inside the skylight beam: the rays thin to 20 % (no milky veil over the desk objects)
      shaftK += ((focusKey ? num('shfk', 0.2) : 1) - shaftK) * (STILL !== null ? 1 : 1 - Math.exp(-dt * 3));
      for (const s of shafts) { s.m.uniforms.uTime.value = t; s.m.uniforms.uI.value = s.i0 * shaftK; }
      for (let i = 0; i < N; i++) { const q = seed[i]; q.t = (q.t + dt * q.s) % 1;
        const c = s0.c.clone().addScaledVector(s0.dir, q.t * s0.L * .92).addScaledVector(ax, q.u * .66 + Math.sin(t * .2 + q.p) * .03).addScaledVector(ay, q.v * .56);
        c.y += Math.sin(t * .4 + q.p) * .02; posD[i * 3] = c.x; posD[i * 3 + 1] = c.y; posD[i * 3 + 2] = c.z;
        const tw = .12 + .5 * Math.pow(.5 + .5 * Math.sin(t * (.6 + q.s * 30) + q.p * 3), 3) ; colD[i * 3] = tw; colD[i * 3 + 1] = tw; colD[i * 3 + 2] = tw; }
      pg.attributes.position.needsUpdate = true; pg.attributes.color.needsUpdate = true;
    });
  }
});

// v1h (owner: the old steam was three thin canvas strokes swirling, "not a soft haze"): soft volumetric-looking steam. One vertical
// plane above the cup, turned about the vertical to face the camera; a shader draws rising, widening, fading wisps from layered
// noise (domain-warped fbm), very low opacity, warm white lit by the morning sun. ?steam=0 hides it, ?steamk= scales its opacity.
whenNodes(['coffee_cup'], () => {
  if (params.get('steam') === '0') return;
  const cup = node('coffee_cup'), b = new THREE.Box3().setFromObject(cup), top = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
  const W = 0.11, Hh = 0.24, U = { uT: { value: 0 }, uK: { value: num('steamk', 2.4) } };
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: NOISE_GLSL + `uniform float uT, uK; varying vec2 vUv;
void main() {
  float y = vUv.y, x = vUv.x - .5;
  vec2 q = vec2(x * 3.2, y * 2.2 - uT * .22);
  vec2 w = vec2(fbm(q * 1.3 + vec2(0., uT * .05)), fbm(q * 1.3 + vec2(5.2, 1.3)));      // domain warp: soft curls, no hard strands
  float n = fbm(q * 2.0 + (w - .5) * 1.4 + vec2(sin(y * 3.1 - uT * .7) * .25, 0.));
  float width = mix(.10, .42, smoothstep(0., 1., y));                                     // narrow over the cup, spreading as it rises
  float core = exp(-pow(x / width, 2.) * 2.2);
  float rise = smoothstep(0., .05, y) * (1. - smoothstep(.40, .95, y));                    // born at the surface, gone by the top
  float a = smoothstep(.42, .78, n) * core * rise * .30 * uK;
  gl_FragColor = vec4(vec3(1., .97, .92), a); }` });
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(W, Hh), m); pl.renderOrder = 6;
  pl.position.copy(top).add(new THREE.Vector3(0, Hh / 2 - .005, 0)); scene.add(pl);
  tickers.push((dt, t) => { U.uT.value = t; const c = camera.position; pl.lookAt(c.x, pl.position.y, c.z); });
});

// ------------------------------------------------------------------ window backdrops (v1e: photographs instead of painted canvases)
// Each window looks out onto a photograph (fal-ai/flux-pro ultra, see assets/generated/README.md) mapped on a surface well
// outside the house, so the view shifts with parallax as the camera moves (close-ups, drag) instead of being glued to the glass:
// San Francisco gets one wide panorama on a cylinder arc 14 m beyond the bay (the three sashes show one continuous street),
// the other windows a plane several metres out. Horizon rows sit at the camera's eye height, so the perspective matches a level
// look from inside. Exposure: daylight views are drawn brighter than the room (unlit, gain > 1, bloom catches the sky).
// Animated bits stay procedural and transparent: rain and drops on the Brittany glass, falling snow on the mountain window,
// the lighthouse beam sweeping across the night sea (an overlay plane just in front of that photo).
const windowSpecs = {};
const BD = {
  win_sf:        { img: 'sf_street',    arc: num('arc3', 1.35), R: 14, horizon: num('hz3', 0.57), gain: num('bg3', 1.1), haze: [0.86, 0.92, 1.0, 0.02], sat: num('sat3', 1.45), deep: num('sky3', 1) },   // v1i: less gain and haze, more colour, a deeper blue sky
  win_paris:     { img: 'paris_roofs',  D: 9, horizon: num('hz2', 0.62), W: num('w2', 13), gain: num('bg2', 0.95), haze: [1.0, 0.9, 0.75, 0.04], tint: [1.0, 0.95, 0.88] },
  win_paris_sky: { img: 'paris_roofs',  D: 9, horizon: 0.6, W: 16, gain: num('bgs2', 1.1), sky: true, vshift: num('vs2', 0.06), tint: [1.0, 0.95, 0.88], contrast: num('cs2', 1.6) },
  win_bretagne:  { img: 'brittany_sea', D: 8, horizon: 0.5, gain: num('bg1', 0.55), beam: [0.6785, 0.357], pane: 'rain', hc: num('hc1', 0.10), W: num('w1', 7) },   // v1f: framed tighter (W 15 -> 7 m): lighthouse, island and sea in the right-hand pane
  win_montagne:  { img: 'mountains',    D: 14, horizon: num('hz1m', 0.8), W: num('w1m', 12), gain: num('bg1m', 0.42), pane: 'snow' },
};
function paneCorners(o) {
  const pos = o.geometry.attributes.position, pts = [];
  for (let k = 0; k < pos.count; k++) { const p = new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld); if (!pts.some(q => q.distanceTo(p) < 1e-3)) pts.push(p); }
  return pts;
}
function backdropMaterial(tex, S) {
  const m = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, fog: false, depthWrite: false, depthTest: false, transparent: true,   // the stencil alone decides (Paris has shell walls behind the gable)
    stencilWrite: true, stencilRef: S.ref, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.KeepStencilOp });
  const t = S.tint ?? [1, 1, 1]; m.color.setRGB(t[0] * S.gain, t[1] * S.gain, t[2] * S.gain);
  // v1f: optional contrast around mid-grey (in display space of the photo) after the haze: the skylight view read pale and washed out
  // v1i (owner: the San Francisco sky read washed out): sat = saturation around the luminance (linear), sky = the bright blue of the
  // photo (blue above red, light) pulled toward a deeper, more saturated blue, the whites of the houses untouched
  if (S.haze || S.contrast || S.sat || S.deep) m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    ${S.sat ? `{ float yl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = max(vec3(0.0), mix(vec3(yl), diffuseColor.rgb, ${S.sat.toFixed(3)})); }` : ''}
    ${S.deep ? `{ vec3 c0 = diffuseColor.rgb; float yl = dot(c0, vec3(0.2126, 0.7152, 0.0722)); float bl = smoothstep(0.03, 0.18, (c0.b - c0.r) / max(c0.b, 1e-3)) * smoothstep(0.15, 0.45, yl);
      diffuseColor.rgb = mix(c0, c0 * vec3(0.62, 0.82, 1.08), bl * ${S.deep.toFixed(3)}); }` : ''}
    ${S.haze ? `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${S.haze[0].toFixed(3)}, ${S.haze[1].toFixed(3)}, ${S.haze[2].toFixed(3)}), ${S.haze[3].toFixed(3)});` : ''}
    ${S.contrast ? `{ vec3 g = pow(max(diffuseColor.rgb, vec3(0.)), vec3(1. / 2.2)); g = clamp((g - .55) * ${S.contrast.toFixed(3)} + .55, 0., 1.); diffuseColor.rgb = pow(g, vec3(2.2)); }` : ''}`); };
  return m;
}
function loadBackdrop(name, S) {
  if (bakeMeta?.ktx2) return ktx2.loadAsync(`scene/backdrop/${S.img}${PHONE ? '_half' : ''}.ktx2`).catch(() => ktx2.loadAsync(`scene/backdrop/${S.img}.ktx2`))   // v1h: half-size on phones.then(t => { t.anisotropy = 8; return t; }, () => null);   // v1g: flipped at encode time
  return new Promise(res => loader.load(`scene/backdrop/${S.img}.jpg`, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, () => res(null)));
}
const eyeY = 1.35;
// the pane itself only stamps the stencil (drawn before its backdrop); the faint glass tint is the backdrop's 'tint'/'haze'
const stampMat = ref => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, stencilWrite: true, stencilRef: ref,
  stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
async function buildBackdrop(o, S) {
  const tex = await loadBackdrop(o.name, S); if (!tex) return null;
  const PAD = [0.5, 1.0, 0.25];   // make_backdrops.py pads: top, bottom (fraction of the photo's height), each side (of its width)
  const asp = tex.image.width / tex.image.height * (1 + PAD[0] + PAD[1]) / (1 + 2 * PAD[2]), pts = paneCorners(o), c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts.length);
  let mesh;
  if (S.arc) {   // cylinder arc around the bay's outward direction
    const d = new THREE.Vector3(c.x, 0, c.z).normalize(), W = S.R * S.arc, Hh = W / asp;
    const arcP = S.arc * (1 + 2 * PAD[2]);
    const g = new THREE.CylinderGeometry(S.R, S.R, Hh * (1 + PAD[0] + PAD[1]), 128, 1, true, 0, arcP);
    // CylinderGeometry: x = r sin(theta), z = r cos(theta); turn it so the middle of the arc points along d
    const mid = arcP / 2, yaw = Math.atan2(d.x, d.z) - mid;
    g.rotateY(yaw);
    mesh = new THREE.Mesh(g, backdropMaterial(tex, S));
    tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = -1; tex.offset.x = 1;    // seen from inside: mirror back
    mesh.position.set(c.x, eyeY + (S.horizon - 0.5) * Hh - (PAD[1] - PAD[0]) / 2 * Hh, c.z);
  } else {
    // plane perpendicular to the line of sight through the window (from the camera stand), D metres beyond the glass
    const ray = c.clone().sub(camHomeBD).normalize(), dist = c.distanceTo(camHomeBD);
    let up = new THREE.Vector3(0, 1, 0); up.addScaledVector(ray, -up.dot(ray)).normalize();
    const right = ray.clone().cross(up).normalize();
    let ext = 0; for (const p of pts) ext = Math.max(ext, Math.abs(p.clone().sub(c).dot(right)), Math.abs(p.clone().sub(c).dot(up)) * asp);
    const k = (dist + S.D) / dist, Wd = S.W ?? Math.max(ext * 2 * k * 2.6, 6), Hd = Wd / asp;
    const ctr = c.clone().addScaledVector(ray, S.D);
    // horizon row at eye height (level look) for wall windows; the skylight just shows the upper part of the photo
    let shift = S.sky ? S.vshift * Hd : (eyeY - ctr.y) / Math.max(0.2, up.y) + (S.horizon - 0.5) * Hd;
    ctr.addScaledVector(right, -(S.hc ?? 0) * Wd);   // hc: slide the photo sideways so its subject sits in the window
    ctr.addScaledVector(up, shift);
    const g = new THREE.PlaneGeometry(Wd * (1 + 2 * PAD[2]), Hd * (1 + PAD[0] + PAD[1])); g.translate(0, -(PAD[1] - PAD[0]) / 2 * Hd, 0); mesh = new THREE.Mesh(g, backdropMaterial(tex, S));
    const m4 = new THREE.Matrix4().makeBasis(right, up, ray.clone().negate()); mesh.quaternion.setFromRotationMatrix(m4); mesh.position.copy(ctr);
    mesh.userData.frame = { right, up, ray, Wd, Hd };
  }
  mesh.name = 'backdrop_' + o.name; mesh.renderOrder = 2; mesh.frustumCulled = false; scene.add(mesh);
  return mesh;
}
const camHomeBD = RIG || node('cam_center') ? rigPos('cam_center') : worldPos(house);
const rnd = (a, b) => a + Math.random() * (b - a);
function setupWindows(root) {
reseed(777 + Object.keys(windowSpecs).length);
for (const o of (() => { const l = []; root.traverse(x => { if (x.isMesh && /^win_/.test(x.name)) l.push(x); }); return l; })()) {
  const S = BD[o.name]; if (!S) continue;
  const spec = windowSpecs[o.name] = { mesh: o, S }; S.ref = Object.keys(windowSpecs).length;
  o.material = stampMat(S.ref); o.renderOrder = 1;
  buildBackdrop(o, S).then(bd => { spec.bd = bd; if (bd && S.beam) addBeam(spec); });
  if (S.pane) {   // transparent animated layer on the glass itself
    const { c, g } = makeCanvas(256, 256), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    const ov = new THREE.Mesh(o.geometry, m); ov.renderOrder = 5; o.add(ov);
    spec.pane = { c, g, tex, acc: 0, state: S.pane === 'rain'
      ? { drops: Array.from({ length: 70 }, () => ({ x: rnd(0, 256), y: rnd(0, 256), r: rnd(.8, 2.4), v: rnd(0, .6) })), streaks: Array.from({ length: 60 }, () => ({ x: rnd(0, 300), y: rnd(0, 256), v: rnd(7, 12), l: rnd(8, 18) })) }
      : { snow: Array.from({ length: 90 }, () => ({ x: rnd(0, 256), y: rnd(0, 256), v: rnd(.25, .9), r: rnd(.5, 1.5), s: rnd(.5, 1.5), p: rnd(0, 6) })) } };
  }
}
}
setupWindows(house);
function addBeam(spec) {   // the lighthouse lantern: a soft glow and a slowly sweeping beam, additive, on a plane 2 cm in front of the photo
  const { bd, S } = spec, F = bd.userData.frame, { c, g } = makeCanvas(512, 288), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(F.Wd, F.Hd), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  pl.material.depthTest = false; pl.material.stencilWrite = true; pl.material.stencilRef = S.ref; pl.material.stencilFunc = THREE.EqualStencilFunc; pl.material.stencilZPass = THREE.KeepStencilOp;
  pl.quaternion.copy(bd.quaternion); pl.position.copy(bd.position).addScaledVector(F.ray, -0.02); pl.renderOrder = 3; pl.frustumCulled = false; scene.add(pl);
  const lx = S.beam[0] * 512, ly = S.beam[1] * 288;
  tickers.push((dt, t) => {
    g.clearRect(0, 0, 512, 288); const a = t * 0.9, cs = Math.cos(a), toward = Math.max(0, Math.sin(a));
    // v1f: a small lantern point and a modest halo (the old 26-56 px glow washed the whole window out once the photo was framed tighter)
    const glow = g.createRadialGradient(lx, ly, 0, lx, ly, 2.5 + 3 * toward); glow.addColorStop(0, `rgba(255,236,190,${.6 + .4 * toward})`); glow.addColorStop(1, 'rgba(255,228,170,0)');
    g.fillStyle = glow; g.fillRect(0, 0, 512, 288);
    const halo = g.createRadialGradient(lx, ly, 0, lx, ly, 9 + 8 * toward); halo.addColorStop(0, `rgba(255,220,160,${.08 + .22 * toward})`); halo.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = halo; g.fillRect(0, 0, 512, 288);
    const len = Math.abs(cs) * 520, dir = cs > 0 ? 1 : -1;
    if (len > 8) { const gr = g.createLinearGradient(lx, 0, lx + dir * len, 0); gr.addColorStop(0, `rgba(255,236,200,${.22 + .2 * (1 - Math.abs(cs))})`); gr.addColorStop(1, 'rgba(255,236,200,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(lx, ly - .8); g.lineTo(lx + dir * len, ly - 3 - len * .02); g.lineTo(lx + dir * len, ly + 3 + len * .03); g.lineTo(lx, ly + .8); g.fill(); }
    tex.needsUpdate = true;
  });
}
function paintRain(g, t, S, dt) {
  g.clearRect(0, 0, 256, 256); g.strokeStyle = 'rgba(150,170,200,.16)'; g.lineWidth = 1;
  for (const d of S.streaks) { d.y += d.v; d.x -= d.v * .18; if (d.y > 270) { d.y = -20; d.x = rnd(0, 300); } g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x + d.l * .18, d.y - d.l); g.stroke(); }
  for (const d of S.drops) {   // drops on the glass: a dim body and a tiny highlight, some running down
    d.y += d.v * (Math.random() < .02 ? 6 : 1) * dt * 20; if (d.y > 260) { d.y = -4; d.x = rnd(0, 256); }
    g.fillStyle = 'rgba(120,140,170,.14)'; g.beginPath(); g.arc(d.x, d.y, d.r, 0, 7); g.fill(); g.fillStyle = 'rgba(200,215,235,.22)'; g.fillRect(d.x - d.r * .4, d.y - d.r * .5, 1, 1);
  }
}
function paintSnow(g, t, S) {
  g.clearRect(0, 0, 256, 256); g.fillStyle = 'rgba(210,222,245,.55)';
  for (const f of S.snow) { f.y += f.v; f.x += Math.sin(t * f.s + f.p) * .35 + .08; if (f.y > 260) { f.y = -4; f.x = rnd(0, 256); } g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill(); }
}
tickers.push((dt, t) => { for (const s of Object.values(windowSpecs)) { const P = s.pane; if (!P) continue; P.acc += dt; if (P.acc < 1 / 30) continue; P.acc = 0;
  (s.S.pane === 'rain' ? paintRain : paintSnow)(P.g, t, P.state, 1 / 30); P.tex.needsUpdate = true; } });
export function setWindowImage(name, url) {   // swap the photo of one window (kept for compatibility)
  const s = windowSpecs[name]; if (!s?.bd) return; loader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; s.bd.material.map = t; s.bd.material.needsUpdate = true; });
}
window.setWindowImage = setWindowImage;


// ------------------------------------------------------------------ instruments
let focusKey = null; // registry key currently focused
let audio; const actx = () => audio ??= makeAudio();
// v1k (owner's iPhone test: no piano sound): Web Audio on iOS (1) starts suspended unless created / resumed inside a gesture, and
// iOS only counts touchend / click / keydown (pointerup) as gestures, not pointerdown, where the piano plays; (2) is muted by the
// ringer switch unless the page's audio session is "playback": navigator.audioSession (iOS 17+), else a looping silent <audio>
// element started in a gesture; (3) can be 'interrupted' (a call, Siri, the app in the background) and must be resumed by a later
// gesture. So: every gesture resumes the context once it exists (and plays one silent sample the first time), the session is set
// to playback when the first sound is made (not before: it would stop the visitor's own music for nothing), and coming back to
// the page tries to resume.
function makeAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not supported */ }
  const a = new (window.AudioContext || window.webkitAudioContext)();
  a.onstatechange = () => { if (a.state !== 'running') audioReady = false; };
  return a;
}
let audioReady = false, silentEl = null;
const IOS_OLD = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function unlockAudio() {
  if (!audio) return;   // no sound asked for yet: nothing to unlock
  try { if (audio.state !== 'running') audio.resume?.(); } catch { /* still blocked */ }
  if (!audioReady) { try { const b = audio.createBuffer(1, 1, 22050), src = audio.createBufferSource(); src.buffer = b; src.connect(audio.destination); src.start(0); } catch { /* fine */ }
    audioReady = audio.state === 'running'; }
  if (!silentEl && IOS_OLD && !navigator.audioSession) {   // older iOS: a playing <audio> element moves the page to the playback session
    try { const n = 4410, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
      silentEl = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))); silentEl.loop = true; silentEl.setAttribute('playsinline', ''); silentEl.volume = 0.01;
      silentEl.play().catch(() => { silentEl = null; }); } catch { silentEl = null; } }
}
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, unlockAudio, { capture: true, passive: true });
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && audio && audio.state !== 'running') { try { audio.resume(); } catch { /* next gesture */ } } });
function beep(f, dur = .5, type = 'triangle', vol = .2) { try { const a = actx(); if (a.state !== 'running') a.resume?.(); const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + dur); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur); } catch { /* audio blocked */ } }

const instruments = {}; // by node name







// ------------------------------------------------------------------ interaction registry
// Keyed by node name. Every node called ix_* is registered; "target" is the node the camera flies to.
const focusAliases = { ix_calc_screen: 'ix_calc', ix_piano_keys: 'ix_piano', ix_scope_screen: 'ix_scope' };
const cardAliases = {};   // v1k: node -> another node whose card it opens (own close-up framing kept), filled by the ix modules (ctx.cardAlias)
const registry = {};
const pickMeshes = [], ownerOf = new Map();
// thin or small interactive parts get a bigger click area: the whole optics setup picks the laser
const pickAlso = { ix_laser: ['optics', 'breadboard', 'laser_led'] };
const EXTRA_PICK = new Set();   // v1g: non-ix_ node names made clickable by the interaction modules (ctx.pickable)
function buildRegistry() {   // v1g: rebuilt each time a chunk arrives
  house.traverse(o => { if ((/^ix_/.test(o.name) || EXTRA_PICK.has(o.name)) && !registry[o.name]) registry[o.name] = { node: o, target: node(focusAliases[o.name]) ?? o, inst: null }; });
  for (const [n, r] of Object.entries(registry)) r.inst = instruments[n] ?? (focusAliases[n] && instruments[focusAliases[n]]) ?? r.inst;   // modules may register later
  if (registry.ix_calc) registry.ix_calc.inst = instruments.ix_calc_screen;
  if (registry.ix_calc_screen) registry.ix_calc_screen.inst = instruments.ix_calc_screen;
  for (const [name, c] of Object.entries(CONTENT.cards ?? {})) if (c.pick && !registry[name] && node(name)) registry[name] = { node: node(name), target: node(name), inst: null };
  pickMeshes.length = 0; ownerOf.clear();
  for (const [name, r] of Object.entries(registry)) if (r.node !== house) r.node.traverse(m => { if (m.isMesh) { const n = nearestIx(m); if ((n === name || (!n && !/^ix_/.test(name))) && !ownerOf.has(m)) { ownerOf.set(m, name); pickMeshes.push(m); } } });
  for (const [name, extra] of Object.entries(pickAlso)) if (registry[name]) for (const e of extra) node(e)?.traverse(m => { if (m.isMesh && !ownerOf.has(m)) { ownerOf.set(m, name); pickMeshes.push(m); } });
}
// v1g: interaction modules, one file per corner (web/ix/*.js, each exports setup(ctx)), so each corner's interactions can change
// without touching this file. ctx gives the scene and the interaction plumbing:
//   instruments[name] = { enter(), leave(), click(hit), key(e) -> bool, pointer(type, hit, e) -> bool, hint: '...' }
//     pointer: while that object is focused, 'down' / 'move' / 'up' with the raycast hit on its own meshes (null when off it);
//     return true to consume the event (no step back on 'up'); hint: replaces the bottom-right hint while focused
//   FOCUS_VIEW[name] = { dist, yaw, up, offset: [x, y, z], fixed } close-up framing: distance (m), extra turn round the object
//     (radians), extra height of the approach direction, target offset (world, m), fixed: skip the automatic clear-view search
//   pickable(nodeName) makes a non-ix_ node clickable; state() -> { stop: 0 Brittany | 1 Paris | 2 SF, pos, focus }
// ------------------------------------------------------------------ v1h contact shadows (realism step 4)
// Parts that move (registered by name or object: main.js below, or ctx.contactShadow from an interaction module) get a few proxy
// spheres along their longest axis, sized on their own meshes (meshes under another registered part belong to that one). Each frame
// the spheres of the parts that left their rest pose (or appeared) go to the shared uniforms csU: receivers multiply their baked light
// by occlusion(now) / occlusion(rest), clamped to <= 1 (see pbrMaterial). The moving parts' own meshes get a material without the
// term. Cost: nothing while everything rests; a loop over <= 24 spheres per pixel otherwise. Off at the governor's lowest level.
const csParts = [], csReg = new Set();
let csOff = params.get('cs') === '0';
const visibleChain = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
function csRegister(list) {
  const objs = (Array.isArray(list) ? list : [list]).map(x => typeof x === 'string' ? node(x) : x).filter(o => o && !csReg.has(o));
  objs.forEach(o => csReg.add(o));
  for (const o of objs) {
    o.updateWorldMatrix(true, true);
    const inv = o.matrixWorld.clone().invert(), box = new THREE.Box3(), v = new THREE.Vector3(), M = new THREE.Matrix4();
    const own = m => { for (let p = m; p && p !== o; p = p.parent) if (csReg.has(p)) return false; return true; };
    o.traverse(m => {
      if (!m.isMesh || !own(m)) return;
      const pa = m.geometry.attributes.position, step = Math.max(1, Math.floor(pa.count / 3000)); M.multiplyMatrices(inv, m.matrixWorld);
      for (let i = 0; i < pa.count; i += step) box.expandByPoint(v.fromBufferAttribute(pa, i).applyMatrix4(M));
      // its own meshes must not shade themselves: same material without the contact-shadow term
      const h = m.material?.userData?.house; if (h) { const key = h.orig.uuid + h.g + h.gk + '-cs0'; if (!bakedMats.has(key)) bakedMats.set(key, pbrMaterial(h.orig, h.g, h.gk, true)); m.material = bakedMats.get(key); }
    });
    if (box.isEmpty()) continue;
    const e = box.getSize(new THREE.Vector3()).toArray(), lo = box.min.toArray(), hi = box.max.toArray(), ax = [0, 1, 2].sort((a, b) => e[b] - e[a]);
    const r = Math.max(0.006, 0.5 * Math.sqrt(e[ax[1]] * Math.max(e[ax[2]], e[ax[1]] * 0.35)));
    const n = Math.max(1, Math.min(4, Math.round(e[ax[0]] / (2 * r)))), ctr = box.getCenter(new THREE.Vector3()), sph = [];
    for (let k = 0; k < n; k++) { const c = ctr.clone(), a0 = lo[ax[0]] + r, a1 = hi[ax[0]] - r; c.setComponent(ax[0], n === 1 ? ctr.getComponent(ax[0]) : a0 + (a1 - a0) * k / (n - 1)); sph.push(c); }
    const P = { o, sph, r, m0: o.matrixWorld.clone(), vis0: visibleChain(o), rest: [] };
    const s0 = new THREE.Vector3().setFromMatrixScale(o.matrixWorld).x;
    for (const c of sph) { const w = c.clone().applyMatrix4(o.matrixWorld); P.rest.push(new THREE.Vector4(w.x, w.y, w.z, P.vis0 ? r * s0 : 0)); }
    csParts.push(P);
  }
}
const _csv = new THREE.Vector3(), _css = new THREE.Vector3();
function csUpdate() {
  let n = 0;
  if (!csOff) for (const P of csParts) {
    P.o.updateWorldMatrix(true, false); const vis = visibleChain(P.o);
    if (vis === P.vis0 && P.o.matrixWorld.equals(P.m0)) continue;
    const s = _css.setFromMatrixScale(P.o.matrixWorld).x;
    for (let k = 0; k < P.sph.length && n < CS_MAX; k++, n++) {
      _csv.copy(P.sph[k]).applyMatrix4(P.o.matrixWorld); csU.uCsNow.value[n].set(_csv.x, _csv.y, _csv.z, vis ? P.r * s : 0); csU.uCsRest.value[n].copy(P.rest[k]);
    }
  }
  csU.uCsN.value = n;
}
// the moving parts of the three corners (v1h geometry: one node per joint, see web/ix/sf.js and brittany.js)
whenNodes(['backpack_lid'], () => csRegister(['backpack_lid']));
whenNodes(['reachy_head'], () => csRegister(['reachy_antenna_l', 'reachy_antenna_r', 'reachy_head']));
whenNodes(['duck_trunk'], () => csRegister(['duck_head', 'duck_neck', 'duck_shin_l', 'duck_shin_r', 'duck_thigh_l', 'duck_thigh_r', 'duck_trunk']));
whenNodes(['so100_shoulder'], () => csRegister(['so100_jaw', 'so100_gripper', 'so100_wrist', 'so100_lower_arm', 'so100_upper_arm', 'so100_shoulder']));

// ------------------------------------------------------------------ v1i close-up reflections
// Local probes: bake.json "probes" entries with local: true (build_house.py PROBES_LOCAL: 1024 x 512 Cycles panoramas at the piano,
// the desk computer, the stove, the armchair, the moka pot, the oscilloscope, the laptop and the window seat, the object itself hidden
// from the probe camera). When an object is focused, the probes that list it (or lie within 0.9 m of it; at most two) are loaded and
// their meshes switch to a material variant that reflects the local probe, box-projected from its own position. They stay on after
// stepping back (no pop while the camera flies home) until another close-up needs other probes; then they are released, so at
// most two extra PMREMs (~6 MB each) are in GPU memory. ?lp=0 turns them off.
const LOCAL_PROBES = Object.entries(bakeMeta?.probes ?? {}).filter(([, p]) => p.local).map(([name, p]) => ({ name, corner: p.corner, pos: new THREE.Vector3(...p.pos), nodes: p.nodes ?? [], env: null, loading: null, swaps: [] }));
const nodeMatch = (pat, nm) => pat.endsWith('*') ? nm.startsWith(pat.slice(0, -1)) : nm === pat;
const lpOwns = (P, o) => { for (let q = o; q && q !== house; q = q.parent) if (P.nodes.some(pt => nodeMatch(pt, q.name))) return true; return false; };
let activeLP = [];
function releaseLP(P) {
  for (const [o, cur, m] of P.swaps) { if (o.material === m) o.material = cur; }
  for (const m of new Set(P.swaps.map(x => x[2]))) m.dispose();
  P.swaps = []; P.env?.dispose(); P.env = null; P.loading = null; activeLP = activeLP.filter(x => x !== P);
  for (const G of glassList) if (G.lp === P) setGlassEnv(G, null);
}
async function localProbesFor(name) {
  const r = registry[name]; if (!r || !LOCAL_PROBES.length || (params.get('lp') ?? (PHONE0 ? '0' : '1')) === '0') return;   // v1l: not on phones: building a reflection probe at the moment of a close-up is a memory and compile spike (?lp=1 forces it)
  const c = new THREE.Box3().setFromObject(r.target).getCenter(new THREE.Vector3());
  let own = new Set(); r.target.traverse(o => { for (const P of LOCAL_PROBES) if (lpOwns(P, o)) own.add(P); });
  const want = LOCAL_PROBES.map(P => ({ P, own: own.has(P), d: P.pos.distanceTo(c) })).filter(x => x.own || x.d < 0.9)
    .sort((a, b) => (b.own - a.own) || (a.d - b.d)).slice(0, 2).map(x => x.P);
  for (const P of [...activeLP]) if (!want.includes(P)) releaseLP(P);
  for (const P of want) {
    if (activeLP.includes(P)) continue;
    activeLP.push(P);
    P.loading ??= loadProbe(`scene/bake/${P.name}.jpg`).catch(e => { console.warn('no local probe ' + P.name, e); return null; });
    const env = await P.loading; if (!env || !activeLP.includes(P)) { if (env && !activeLP.includes(P)) env.dispose(); continue; }
    P.env = env; const made = new Map();
    house.traverse(o => { const cur = o.isMesh && o.material; const h = cur?.userData?.house; if (!h || h.local || !lpOwns(P, o)) return;
      let m = made.get(cur);
      if (!m) { m = pbrMaterial(h.orig, h.g, h.gk, !('USE_CS' in (cur.defines ?? {})), { env, pos: P.pos });
        for (const k of ['metalness', 'roughness', 'envMapIntensity']) m[k] = cur[k]; m.color.copy(cur.color); m.userData.house = { ...h, local: P.name }; made.set(cur, m); }
      P.swaps.push([o, cur, m]); o.material = m; });
    for (const G of glassList) if (lpOwns(P, G.mesh)) { G.lp = P; setGlassEnv(G, P); }
  }
}
// Glass: the CRT and oscilloscope screens are canvases (unlit) drawn by the interaction modules; a child mesh on the same geometry
// adds what the glass reflects: the probe (the local one when loaded) with dielectric Fresnel (F0 0.04, rising toward grazing
// angles), plus the highlights of the corner's emitters (lamp flames, windows). Additive, so the screen's own picture shows through.
const glassList = [];
const GLASS = [['ix_crt_screen', 0.04, num('glk', 1)], ['ix_scope_screen', 0.06, num('glk', 1)]];
function setGlassEnv(G, P) { G.mat.envMap = P?.env ?? G.C.env; G.mat.needsUpdate = true; }
for (const [nm, rough, k] of GLASS) whenNodes([nm], () => {
  const scr = node(nm); if (!scr?.isMesh || !bakeMeta) return;
  let cn = 1, best = 1e9; const wp = worldPos(scr); for (const i of [1, 2, 3]) { const d = rigPos(`look_corner${i}`).distanceTo(wp); if (d < best) { best = d; cn = i; } }
  const C = CORNER[cn]; if (!C.env) return;
  const mat = new THREE.MeshStandardMaterial({ color: 0x000000, metalness: 0, roughness: rough, envMap: C.env, envMapIntensity: C.gain * C.envK * 0.5 * k,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const uni = { ...C.uni, uLmExp: bakeUniforms.uExp, uLmGain: { value: C.gain }, uTint: { value: C.tint }, uFlickS: bakeUniforms.uFlick, uGlK: { value: k } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = 'varying vec3 vHW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vHW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `uniform float uLmExp, uLmGain, uSpecK, uFlickS, uGlK; uniform vec3 uTint; varying vec3 vHW;
uniform int uPtN, uRcN; uniform vec4 uPtP[${EM_PT}], uPtC[${EM_PT}], uRcC[${EM_RC}], uRcU[${EM_RC}], uRcV[${EM_RC}], uRcL[${EM_RC}];
` + sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>', ENV_FN.replace(/#ifdef USE_ENVMAP[\s\S]*$/, '')).replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  { vec3 emAcc = vec3(0.0), Vv = geometryViewDir, Nv = geometryNormal; float ar = material.roughness * material.roughness;
    for (int i = 0; i < ${EM_PT}; i++) { if (i >= uPtN) break;
      vec3 d = uPtP[i].xyz - vHW; float d2 = max(dot(d, d), 1e-4), r = uPtP[i].w; vec3 L = normalize((viewMatrix * vec4(d * inversesqrt(d2), 0.0)).xyz);
      emAcc += uPtC[i].rgb / d2 * (uPtC[i].w > 0.5 ? uFlickS : 1.0) * emSpec(L, Vv, Nv, ar, PI * r * r / d2, vec3(0.04), 1.0); }
    vec3 Rw = reflect(-normalize(inverseTransformDirection(Vv, viewMatrix)), normalize(inverseTransformDirection(Nv, viewMatrix)));
    for (int i = 0; i < ${EM_RC}; i++) { if (i >= uRcN) break;
      vec3 C = uRcC[i].xyz, U = uRcU[i].xyz, W = uRcV[i].xyz, Nr = normalize(cross(U, W)); if (dot(vHW - C, Nr) < 0.0) Nr = -Nr;
      float t = dot(C - vHW, Nr) / min(dot(Rw, Nr), -1e-4); vec3 hp = vHW + Rw * max(t, 0.0) - C;
      vec3 q = t > 0.0 ? C + U * clamp(dot(hp, U) / dot(U, U), -1.0, 1.0) + W * clamp(dot(hp, W) / dot(W, W), -1.0, 1.0) : C;
      vec3 d = q - vHW; float d2 = max(dot(d, d), 1e-4); vec3 dc = C - vHW; float dc2 = max(dot(dc, dc), 1e-4);
      float om = min(2.0 * PI, 4.0 * length(U) * length(W) * abs(dot(normalize(dc), Nr)) / dc2);
      emAcc += uRcL[i].rgb * om * emSpec(normalize((viewMatrix * vec4(d * inversesqrt(d2), 0.0)).xyz), Vv, Nv, ar, om, vec3(0.04), 1.0); }
    reflectedLight.directSpecular += emAcc * uSpecK * uGlK * uLmExp * uLmGain * uTint; }`);
  };
  const ov = new THREE.Mesh(scr.geometry, mat); ov.name = nm + '_glass'; ov.renderOrder = 6; ov.raycast = () => {}; scr.add(ov);
  const G = { mesh: scr, mat, C, lp: null }; glassList.push(G);
  for (const P of activeLP) if (P.env && lpOwns(P, scr)) { G.lp = P; setGlassEnv(G, P); }
});

const FOCUS_VIEW = {};
let focusGain = 1;   // v1k: eased toward FOCUS_VIEW[focused].gain (close-ups of objects in dark corners)
const IXCTX = { THREE, scene, camera, renderer, node, worldPos, whenNodes, runPending, makeCanvas, paintMesh, beep, actx, tickers, instruments, registry,
  focusKey: () => focusKey, focusOn: n => focusOn(n), unfocus: () => unfocus(), hint: s => hint(s), showCard: n => showCard(n), CONTENT, params, num, STILL, PHONE,
  FOCUS_VIEW, screenLight: SCRL, pickable: n => EXTRA_PICK.add(n), cardAlias: cardAliases, contactShadow: objs => csRegister(objs), state: () => ({ stop: mod3(Math.round(pos)), pos, focus: focusKey }) };
for (const m of ['brittany', 'paris', 'sf']) { try { (await import(`./ix/${m}.js?v=c31b49fe`)).setup(IXCTX); } catch (e) { console.warn('interaction module ' + m, e); } }
runPending(); buildRegistry();
function nearestIx(o) { for (let p = o; p; p = p.parent) if (/^ix_/.test(p.name)) return p.name; return null; }

const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(0, 0);
function pick() { ray.setFromCamera(pointer, camera); const h = ray.intersectObjects(pickMeshes, false)[0]; return h ? { name: ownerOf.get(h.object), hit: h } : null; }

// ------------------------------------------------------------------ camera: stops, drag, focus
const camHome = rigPos('cam_center');
const lookDirs = [1, 2, 3].map(i => { const d = rigPos(`look_corner${i}`).sub(camHome); return Math.atan2(-d.x, -d.z); });
const yawOf = p => lookDirs[0] - p * (Math.PI * 2 / 3); // p counts stops, going clockwise seen from above (turning right): 0 Brittany, 1 Paris, 2 San Francisco
const PITCH = -0.03;
const PITCH_OFF = [0, -0.22, -0.1];   // per stop: Paris looks down (desk under the slope), San Francisco a little (window seat, floor)
// v1g: on a portrait phone the view is too narrow for a whole corner: turn toward each corner's main subject (Brittany: computer,
// calculator and stove; Paris: the desk instruments; San Francisco: Reachy, the laser bench and the arm). Scaled by portraitK (0 on landscape).
const PORTRAIT_YAW = [14, -18, -8].map(d => d * Math.PI / 180);
const portraitYaw = p => { const a = Math.floor(p), f = p - a; return portraitK * (PORTRAIT_YAW[mod3(a)] * (1 - f) + PORTRAIT_YAW[mod3(a + 1)] * f); };
let pos = 0, posT = 0;              // stop coordinate (float), eased
let drag = null, wheelLock = 0, mouse = { x: 0, y: 0 };
const camP = camHome.clone(), camQ = new THREE.Quaternion(), tmpE = new THREE.Euler(0, 0, 0, 'YXZ');
const focusPos = new THREE.Vector3(), focusQ = new THREE.Quaternion(), look = new THREE.Matrix4();
camera.position.copy(camHome);

const CAPTIONS = [
  ['Brittany and the mountains', 'I grew up between the Brittany Coast in France and the mountains of the Alps. Coding at home, rock climbing and playing music.'],
  ['Paris: law, patents and superconductors', 'Moving to Paris for my studies, I studied engineering and then physics. After a PhD on high-temperature superconductors, I moved to law and became a patent attorney.'],
  ['San Francisco: lasers, open source and robots', 'In 2017 I joined my co-founders to create the Hugging Face we know today. I first worked on our open-source libraries, creating Transformers, Datasets and multiple other libraries, before moving to open science and recently starting our robotics activity.'],
];
const cap = $('cap'), dots = [...document.querySelectorAll('#dots i')];
dots.forEach((d, k) => d.addEventListener('click', () => { unfocus(); posT = Math.round(posT) + mod3(k - Math.round(posT)); hideHint(); }));   // v1g: the dots are tap targets
let capIdx = -1, capTimer = 0, capRest = 0;
// v1l: in San Francisco the caption sits over the neon sign on the floor: there it steps aside a few seconds after arriving (?caprest=0 keeps it)
function capRestArm(i) { clearTimeout(capRest); cap.classList.remove('rest'); if (i === 2 && STILL === null && params.get('caprest') !== '0') capRest = setTimeout(() => cap.classList.add('rest'), 11000); }
function setCaption(i) {
  if (i === capIdx) return; capIdx = i; cap.classList.add('out'); clearTimeout(capTimer);
  capTimer = setTimeout(() => { cap.querySelector('h2').textContent = CAPTIONS[i][0]; cap.querySelector('p').textContent = CAPTIONS[i][1]; cap.classList.remove('out'); capRestArm(i); }, capIdx < 0 ? 0 : 280);
  dots.forEach((d, k) => d.classList.toggle('on', k === i));
  document.body.classList.toggle('bright', i === 2);   // v1g: stronger text scrims in sunny San Francisco
}
const mod3 = n => ((n % 3) + 3) % 3;
function captionNow(i) { clearTimeout(capTimer); capIdx = i; cap.querySelector('h2').textContent = CAPTIONS[i][0]; cap.querySelector('p').textContent = CAPTIONS[i][1]; cap.classList.remove('out'); capRestArm(i); dots.forEach((d, k) => d.classList.toggle('on', k === i)); document.body.classList.toggle('bright', i === 2); }
const stepTo = k => { unfocus(); posT = Math.round(posT) + k; hideHint(); };
let hintHidden = false; function hideHint() { if (!hintHidden) { hintHidden = true; $('hint').style.opacity = 0; } }

// v1f: the sandbox stands behind the end of the Paris desk as seen from the centre: its close-up comes in from the San Francisco side
const FOCUS_YAW = { ix_sandbox: num('fys', 0.75) };
const shotRay = new THREE.Raycaster();
function blocked(from, c, own) {   // something opaque between a camera position and a point, seen from either end
  const ray1 = (a, b) => { const v = b.clone().sub(a), L = v.length(); shotRay.set(a, v.divideScalar(L)); shotRay.near = 0; shotRay.far = L * .97; shotRay.camera = camera;
    return shotRay.intersectObject(house, true).some(h => h.object.visible && h.object.isMesh && !own.has(h.object) && !h.object.material?.transparent); };
  return ray1(from, c) || ray1(c, from);
}
function focusOn(name) {
  const r = registry[name]; if (!r) return;
  if (focusKey && focusKey !== name) registry[focusKey].inst?.leave?.();
  focusKey = name; r.inst?.enter?.();
  localProbesFor(name);   // v1i: close-up probes
  const box = new THREE.Box3().setFromObject(r.target), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const V = FOCUS_VIEW[name] ?? FOCUS_VIEW[r.target.name] ?? {};   // v1g: per-object framing from the interaction modules
  if (V.offset) c.add(new THREE.Vector3(...V.offset));
  const d = V.dist ?? Math.min(1.7, Math.max(.45, Math.max(s.x, s.y, s.z) * 1.25));
  const dir = camHome.clone().sub(c); dir.y *= .35; dir.normalize();
  if (FOCUS_YAW[name]) dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), FOCUS_YAW[name]);   // v1f: approach round an obstacle
  if (V.yaw) dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), V.yaw);
  if (V.up) { dir.y += V.up; dir.normalize(); }
  const flat = s.y < .03; if (flat) { dir.y = 1.6; dir.normalize(); }
  focusPos.copy(c).addScaledVector(dir, flat ? (V.dist ?? .75) : d);
  // v1g: keep the close-up clear: if furniture sits between the camera and the object, or the camera would be inside something, swing
  // the approach round the object (up to 60 degrees each way) and up, and take the first clear viewpoint (else keep the plain one)
  const own = new Set(); r.node.traverse(m => own.add(m)); r.target.traverse(m => own.add(m));
  if (!V.fixed && blocked(focusPos, c, own)) {
    const Y = new THREE.Vector3(0, 1, 0);
    search: for (const lift of [0, .3, .6]) for (const yaw of [15, -15, 30, -30, 45, -45, 60, -60, 0]) for (const k of [1, .8]) {
      const d2 = dir.clone().applyAxisAngle(Y, yaw * Math.PI / 180); d2.y += lift; d2.normalize();
      const p = c.clone().addScaledVector(d2, (flat ? .75 : d) * k);
      if (!blocked(p, c, own)) { focusPos.copy(p); break search; }
    }
  }
  look.lookAt(focusPos, c, new THREE.Vector3(0, 1, 0)); focusQ.setFromRotationMatrix(look);
  hint(r.inst?.hint ?? (r.inst?.key ? 'Arrow keys aim, space fires. Esc to step back.' : r.inst?.click ? 'Click it to try it. Esc to step back.' : 'Esc or click elsewhere to step back'));
  cap.style.opacity = 0;
  showCard(name);
}
function unfocus() { if (!focusKey) return; registry[focusKey].inst?.leave?.(); focusKey = null; cap.style.opacity = ''; hint(''); showCard(null); }
const cardEl = $('card');
function showCard(name) {
  const key = name && (CONTENT.cards?.[name] ? name : cardAliases[name] ?? focusAliases[name] ?? registry[name]?.target?.name);
  const c = key && CONTENT.cards?.[key];
  if (!cardEl) return;
  if (!c) { cardEl.classList.remove('on'); return; }
  cardEl.querySelector('h3').textContent = c.title; cardEl.querySelector('p').textContent = c.text;
  const a = cardEl.querySelector('a'); a.style.display = c.link ? '' : 'none'; if (c.link) { a.href = c.link.url; a.textContent = c.link.label; }
  cardEl.classList.add('on');
}
{ const cr = $('credits'), panel = $('creditsPanel');
  if (cr && panel && CONTENT.credits?.length) {
    panel.querySelector('ul').replaceChildren(...CONTENT.credits.map(t => Object.assign(document.createElement('li'), { textContent: t })));
    cr.addEventListener('click', e => { e.preventDefault(); panel.classList.toggle('on'); });
    panel.addEventListener('click', () => panel.classList.remove('on'));
  } else if (cr) cr.style.display = 'none'; }
// background music for the whole house (owner, 2026-12-18): a lofi loop (media/music/, AAC, 1.7 MB, streamed: nothing is fetched
// before the first click), never started by the page itself; the button in the corner turns it on and off. It pauses while the
// page is hidden and comes back with it.
{ const b = $('music'); let el = null, on = false;
  const set = v => { on = v; b.setAttribute('aria-pressed', String(v)); b.textContent = v ? '♪ Music on' : '♪ Music';
    if (v) { el ??= Object.assign(new Audio('media/music/rainy-afternoon.m4a'), { loop: true, volume: .45, preload: 'auto' }); el.setAttribute('playsinline', ''); el.play().catch(() => set(false)); }
    else el?.pause(); };
  b?.addEventListener('click', e => { e.stopPropagation(); set(!on); b.blur(); });
  addEventListener('visibilitychange', () => { if (!el || !on) return; if (document.hidden) el.pause(); else el.play().catch(() => {}); }); }
function hint(s) { const h = $('hint'); h.textContent = s || 'Drag or use the arrow keys to look around'; h.style.opacity = s ? 1 : (hintHidden ? 0 : 1); }

// input
// v1g: while an object with instruments[name].pointer is focused, its own meshes get 'down' / 'move' / 'up' (e.g. digging the sand)
function focusedHit(e) {
  const r = focusKey && registry[focusKey]; if (!r?.inst?.pointer) return undefined;
  pointer.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(pointer, camera);
  const own = []; r.node.traverse(m => { if (m.isMesh) own.push(m); }); return ray.intersectObjects(own, false)[0] ?? null;
}
let ixDrag = false;
canvas.addEventListener('pointerdown', e => {
  const h = focusedHit(e); if (h !== undefined && registry[focusKey].inst.pointer('down', h, e)) { ixDrag = true; canvas.setPointerCapture(e.pointerId); return; }
  drag = { x: e.clientX, y: e.clientY, lx: e.clientX, moved: false, p0: posT, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (ixDrag) { const h = focusedHit(e); if (h !== undefined) registry[focusKey].inst.pointer('move', h, e); return; }
  mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; pointer.set(mouse.x, -mouse.y);
  if (drag) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) { drag.moved = true; canvas.classList.add('dragging'); if (!focusKey) hideHint(); }
    if (drag.moved && !focusKey) { posT -= (e.clientX - drag.lx) / innerWidth * 1.15; }
    drag.lx = e.clientX; return;
  }
  const hv = !!pick(); canvas.classList.toggle('hot', hv); cap.classList.toggle('hov', hv);
});
function endDrag(e) {
  if (ixDrag) { ixDrag = false; const h = focusedHit(e); if (h !== undefined) registry[focusKey].inst.pointer('up', h, e); return; }
  if (!drag) return; const d = drag; drag = null; canvas.classList.remove('dragging');
  if (d.moved) { if (!focusKey) { const v = posT - d.p0; posT = Math.round(posT + Math.max(-.4, Math.min(.4, v * .5))); } return; }
  pointer.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  const p = pick();
  if (!p) { unfocus(); return; }
  const r = registry[p.name];
  r.inst?.click?.(p.hit);
  if (focusKey !== p.name && !(focusKey && registry[focusKey].target === r.target)) focusOn(p.name);
}
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', () => { drag = null; canvas.classList.remove('dragging'); });
canvas.addEventListener('wheel', e => { e.preventDefault(); const now = performance.now(); if (now < wheelLock || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 4) return; wheelLock = now + 650; stepTo(Math.sign(e.deltaY || e.deltaX)); }, { passive: false });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { unfocus(); return; }
  if (focusKey && registry[focusKey].inst?.key?.(e)) { e.preventDefault(); return; }
  if (e.key === 'ArrowRight') { stepTo(1); e.preventDefault(); } else if (e.key === 'ArrowLeft') { stepTo(-1); e.preventDefault(); }
  else if (e.key >= '1' && e.key <= '3') { unfocus(); posT = Math.round(posT) + mod3(Number(e.key) - 1 - Math.round(posT)); hideHint(); }
});

// ------------------------------------------------------------------ frame loop
// v1g: quality governor for weak devices. Once everything is loaded it watches real frame times; while the median of the last 90
// frames is above 24 ms (under ~42 fps) it steps down one level, at most every 2.5 s: 1) pixel ratio 1, 2) bloom off,
// 3) vignette/grain pass off, 3 of the 5 flame cards and the dust motes hidden, contact shadows off (v1h). It never steps back up.
// ?q=low starts at level 3, ?q=high (and ?still) turns it off. window.__house.quality() reports the level and the last median.
const Q = { level: 0, times: [], last: 0, until: 0, med: 0, off: STILL !== null || params.get('q') === 'high' };
function setQuality(l) {
  Q.level = l;
  { const pr = l < 1 ? null : PHONE0 ? (l >= 3 ? 1.25 : 1.5) : 1;   // v1l: phones never drop to 1x (a 3x screen at 1x looked broken)
    if (pr && renderer.getPixelRatio() > pr) { renderer.setPixelRatio(pr); composer.setPixelRatio(pr); resize(); } }
  bloom.enabled = l < 2;
  finish.enabled = l < 3; for (const o of lowQualityHide) o.visible = l < 3;
  if (l >= 3) csOff = true;   // v1h: contact shadows off on the weakest devices
  if (l >= 2) { emOff = true; updateEmitters(); }   // v1i: no analytic highlights from level 2 (two short loops per pixel)
  console.info('quality level', l, Q.med ? `(median frame ${Q.med.toFixed(1)} ms)` : '');
}
if (params.get('q') === 'low') setQuality(3);
function governor() {
  if (Q.off || !allLoaded || Q.level >= 3 || document.hidden) { Q.last = 0; return; }
  const now = performance.now(); if (Q.last) Q.times.push(now - Q.last); Q.last = now;
  if (now < Q.until) { Q.times.length = 0; return; }
  if (Q.times.length >= 90) { const s = [...Q.times].sort((a, b) => a - b); Q.med = s[45]; Q.times.length = 0;
    if (Q.med > 24) { setQuality(Q.level + 1); Q.until = now + 2500; } }
}
addEventListener('visibilitychange', () => { Q.last = 0; Q.times.length = 0; });
const clock = new THREE.Clock();
const holdPos = params.has('pos') ? Number(params.get('pos')) : null;
const startPos = [1, 2, 3].includes(Number(params.get('c'))) ? Number(params.get('c')) - 1 : 0;
function frame() {
  let dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime;
  if (STILL !== null) { dt = 0; t = STILL; }
  if (!allLoaded) { const lo = startPos - .3, hi = startPos + .3; if (posT < lo || posT > hi) { posT = Math.min(hi, Math.max(lo, posT)); if (!focusKey) hint(`Still loading the other rooms\u2026 ${loadPct}%`); } }   // v1g (v1h: with progress)
  if (holdPos !== null) { pos = posT = holdPos; }   // debug: ?pos=0.5 freezes the view between two stops (transition screenshots)
  // ease toward the nearest stop when not dragging
  if (!drag?.moved && !focusKey) posT += (Math.round(posT) - posT) * (1 - Math.exp(-dt * 3)) * (drag ? 0 : 1);
  pos += (posT - pos) * (1 - Math.exp(-dt * (drag?.moved ? 22 : 7)));
  if (focusKey) {
    const k = 1 - Math.exp(-dt * 4.5);
    camP.lerp(focusPos, k); camQ.slerp(focusQ, k);
  } else {
    const yaw = yawOf(pos) + portraitYaw(pos) - mouse.x * .05, pitch = PITCH + pitchOff - mouse.y * .035;
    tmpE.set(pitch, yaw, 0, 'YXZ'); const q = new THREE.Quaternion().setFromEuler(tmpE);
    const k = 1 - Math.exp(-dt * 5); camP.lerp(camHome, k); camQ.slerp(q, (drag?.moved || holdPos !== null) ? 1 : k);
  }
  pitchOff += ((PITCH_OFF[mod3(Math.round(pos))]) - pitchOff) * (1 - Math.exp(-dt * 3));
  // Paris (stop 1) is framed a little wider
  const wantScale = (!focusKey && mod3(Math.round(pos)) === 1) ? 1.1 : 1; fovScale += (wantScale - fovScale) * (1 - Math.exp(-dt * 3)); camera.fov = baseFov * fovScale; camera.updateProjectionMatrix();
  camera.position.copy(camP); camera.quaternion.copy(camQ);
  setCaption(mod3(Math.round(pos)));

  if (stoveLight) stoveLight.intensity = stoveBase * (.78 + .22 * (Math.sin(t * 11) * .5 + Math.sin(t * 17.3 + 1) * .3 + Math.sin(t * 5.1) * .2) + (Math.random() - .5) * .12);
  const fl = .8 + .2 * (Math.sin(t * 11) * .5 + Math.sin(t * 17.3 + 1) * .3 + Math.sin(t * 5.1) * .2) + (STILL !== null ? 0 : (Math.random() - .5) * .1);
  bakeUniforms.uFlick.value = fl;
  fireU.uFl.value = fl;
  for (const { l, seed } of lampLights) l.intensity = 0.8 * (.96 + .04 * Math.sin(t * 3 + seed));
  for (const f of tickers) f(dt, t);
  csUpdate();   // v1h: after the tickers moved things
  finish.uniforms.uT.value = t;
  { const a = Math.floor(pos), f = pos - a, A = GRADE[mod3(a)], B = GRADE[mod3(a + 1)], on = params.get('grade') !== '0';   // v1g: per-corner grade
    const g = i => on ? A[i] + (B[i] - A[i]) * f : [1, 1, 1, 1, 1, 1, 0, 0, 0][i];
    const fg = (focusKey && FOCUS_VIEW[focusKey]?.gain) || 1; focusGain = STILL !== null ? fg : focusGain + (fg - focusGain) * Math.min(1, dt * 3);   // v1k: close-up exposure lift (FOCUS_VIEW[name].gain)
    finish.uniforms.uGamma.value.set(g(0), g(1), g(2)); finish.uniforms.uGainG.value.set(g(3) * focusGain, g(4) * focusGain, g(5) * focusGain); finish.uniforms.uLiftG.value.set(g(6), g(7), g(8)); }
  governor();
  composer.render();
  requestAnimationFrame(frame);
}
resize(); frame();

// debug / test hooks: ?c=N starts at corner N in visiting order (1 Brittany, 2 Paris, 3 San Francisco), ?focus=ix_calc starts focused
captionNow(Math.max(0, Math.min(2, (Number(params.get('c')) || 1) - 1)));
const startC = Number(params.get('c')); if (startC >= 1 && startC <= 3) { pos = posT = startC - 1; pitchOff = PITCH_OFF[startC - 1]; fovScale = startC === 2 ? 1.1 : 1; camQ.setFromEuler(new THREE.Euler(PITCH + pitchOff, yawOf(pos) + portraitYaw(pos), 0, 'YXZ')); }
// debug: ?focus= also accepts any node name (e.g. rope_coil) for close-up checks; ?cam=x,y,z,tx,ty,tz places a free camera (world, Y up)
function applyFocusParam() {
  const f = params.get('focus'); if (!f || focusKey === f) return;
  if (!registry[f] && node(f)) { const n = node(f); registry[n.name] = { node: n, target: n, inst: null }; }
  if (registry[f]) { focusOn(f); if (STILL !== null) { camP.copy(focusPos); camQ.copy(focusQ); } }   // v1g: ?still snaps to the close-up
}
applyFocusParam();
if (params.get('cam')) { const v = params.get('cam').split(',').map(Number); focusKey = '__cam'; registry.__cam = { node: house, target: house, inst: null };
  focusPos.set(v[0], v[1], v[2]); look.lookAt(focusPos, new THREE.Vector3(v[3], v[4], v[5]), new THREE.Vector3(0, 1, 0)); focusQ.setFromRotationMatrix(look); camP.copy(focusPos); camQ.copy(focusQ); cap.style.display = 'none'; $('hint').style.display = 'none'; }
// v1g: the other chunks stream in after the first frame; each is wired up as it lands (materials, windows, instruments, picking)
if (loadEl) loadEl.classList.add('done');
const chunkErr = [];
addEventListener('error', e => chunkErr.push(String(e.message).slice(0, 120)));
async function loadRest() {
  // v1h: phones load the remaining rooms one after the other; every room has a 90 s timeout (turning is unlocked anyway, the error shows)
  const one = i => Promise.race([loadChunk(i), new Promise((_, rej) => setTimeout(() => rej(new Error('timed out after 90 s')), 90000))]).then(async part => {
    await preloadIrr(part); house.add(part); house.updateMatrixWorld(true);
    applyBaked(part); setupWindows(part); updateSunDirs(); runPending(); buildRegistry();
  }).catch(e => { console.warn(`house chunk ${i} could not be loaded`, e); chunkErr.push(`room ${i}: ${e?.message ?? e}`); });
  if (PHONE) { for (const i of later) await one(i); } else await Promise.all(later.map(one));
  if (chunkErr.length) { const el = $('load'); if (el) { el.classList.remove('done'); el.style.fontSize = '14px'; el.textContent = 'Could not load: ' + chunkErr.join(' · '); } }   // v1h: visible on phones
  THREE.Cache.clear(); THREE.Cache.enabled = false;
  allLoaded = true; window.__house.allLoaded = true; Q.until = performance.now() + 1500; if (!focusKey) hint(''); applyFocusParam();
}
if (later.length) setTimeout(loadRest, 50); else { THREE.Cache.clear(); THREE.Cache.enabled = false; }
window.__THREE = THREE; window.__scene = scene; window.__house = { nan: (w = 688, h = 384) => { const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType }), buf = new Float32Array(w * h * 4), tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf); renderer.setRenderTarget(null); renderer.toneMapping = tm; rt.dispose(); let bad = 0, neg = 0, big = 0; const at = []; for (let i = 0; i < w * h; i++) { const r = buf[i * 4], g = buf[i * 4 + 1], b = buf[i * 4 + 2]; if (!Number.isFinite(r + g + b)) { bad++; if (at.length < 8) at.push([i % w, h - 1 - (i / w | 0)]); } else if (r < 0 || g < 0 || b < 0) neg++; else if (r + g + b > 300) big++; } return { bad, neg, big, at: at.map(([x, y]) => [x, y, window.__house.hitAt(x * innerWidth / w, y * innerHeight / h)[0]]) }; },   // v1k debug: non-finite pixels in the HDR frame (they become flickering black blocks through the bloom)
hitAt: (x, y) => { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), camera); return rc.intersectObjects(scene.children, true).filter(h => h.object.visible).slice(0, 3).map(h => h.object.name + ' ' + h.distance.toFixed(2)); }, pickAt: (x, y) => { pointer.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); return pick()?.name ?? null; }, focused: () => focusKey, project: name => { const o = registry[name]?.node ?? node(name); const b = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).project(camera); return { x: (b.x + 1) / 2 * innerWidth, y: (1 - b.y) / 2 * innerHeight }; }, registry, focusOn, unfocus, go: k => { unfocus(); posT = k; }, placeholder, snapFocus: n => { if (!registry[n] && node(n)) registry[n] = { node: node(n), target: node(n), inst: null }; if (!registry[n]) return false; focusOn(n); camP.copy(focusPos); camQ.copy(focusQ); return true; }, allLoaded, em: () => Object.fromEntries(Object.entries(CORNER).map(([k, c]) => [k, { n: c.uni.uPtN.value, m: c.uni.uRcN.value, P: c.uni.uPtP.value.map(v => v.toArray().map(x => +x.toFixed(3))), C: c.uni.uPtC.value.map(v => v.toArray().map(x => +x.toFixed(3))), R: c.uni.uRcC.value.map(v => v.toArray().map(x => +x.toFixed(3))), U: c.uni.uRcU.value.map(v => v.toArray().map(x => +x.toFixed(3))), V: c.uni.uRcV.value.map(v => v.toArray().map(x => +x.toFixed(3))), prbY: c.uni.uPrbY.value }])), quality: () => ({ level: Q.level, med: Q.med }), setQuality, cs: () => ({ n: csU.uCsN.value, parts: csParts.map(P => ({ name: P.o.name || P.o.type, r: +P.r.toFixed(3), n: P.sph.length })) }), renderer, camera, camHome, 
  hitAt: (x, y) => { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), camera); return r.intersectObject(house, true).slice(0, 3).map(h => h.object.name + '/' + h.object.parent?.name); } };
