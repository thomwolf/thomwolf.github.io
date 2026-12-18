// Magic-Sand for the sandbox of the house: entry point used by web/ix/paris.js (the only hook outside this folder).
// GPL-2.0-or-later, derived from Magic-Sand (github.com/thomwolf/Magic-Sand): see LICENSE and NOTICE in this folder.
//
// createMagicSand(opts) -> Promise<ms>
//   opts: { THREE, renderer, NU, NV, H (live heightfield, i * (NV + 1) + j, model metres above the box floor), XI, YI (inner half
//           sizes), hsea (sea level, model metres), scale (model -> real, default 2), projW (projector picture width, px), onTexture }
//   ms.texture          the projector picture to put on the sand (map / emissiveMap)
//   ms.markDirty()      the heightfield changed: a new "depth frame" for the next tick
//   ms.tick(dt, t, run) renders when needed; run = the animals may move (the sandbox is in view)
//   ms.setAnimals(mode) 'off' | 'animals' (30 fish, 6 rabbits, 2 sharks) | 'mothers' (the mothers game)
//   ms.seaLevel(mm)     raises the water by mm (the original's "Vertical offset" slider, -100..100 mm, with the opposite sign)
//   ms.step(n)          advances the animals n frames (captures and tests)
import { VirtualKinect } from './kinect.js?v=c31b49fe';
import { ColorMap, parseSettings, SandSurfaceRenderer } from './sandsurface.js?v=c31b49fe';
import { BoidGameController } from './boidgame.js?v=c31b49fe';
import { BLIT_VERT, BLIT_FRAG } from './shaders.js?v=c31b49fe';

const BASE = new URL('./', import.meta.url);

export async function createMagicSand({ THREE, renderer, NU, NV, H, XI, YI, hsea, scale = 2, projW = 768, onTexture = () => {} }) {
  const get = f => fetch(new URL(f, BASE)).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.text(); });
  const settings = parseSettings(await get('sandSurfaceRendererSettings.xml'));
  const colorMap = new ColorMap(); colorMap.loadXML(await get(settings.colorMapFile));
  const kinect = new VirtualKinect({ NU, NV, H, XI, YI, scale, hsea });
  const projRes = [projW, Math.round(projW * kinect.KH / kinect.KW)];
  const surface = new SandSurfaceRenderer(THREE, renderer, kinect, projRes, colorMap, settings);
  const game = new BoidGameController(THREE, kinect, projRes);
  // projector window = sand surface picture + the boids layer drawn over it (ofApp::drawProjWindow)
  const comp = new THREE.WebGLRenderTarget(projRes[0], projRes[1], { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: true, anisotropy: 8 });
  const compScene = new THREE.Scene(), compCam = new THREE.OrthographicCamera(0, projRes[0], projRes[1], 0, -1, 1);
  const quadGeo = new THREE.BufferGeometry(); quadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const blit = new THREE.Mesh(quadGeo, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BLIT_VERT, fragmentShader: BLIT_FRAG, depthTest: false, depthWrite: false,
    uniforms: { src: { value: surface.fboProjWindow.texture } } }));
  blit.frustumCulled = false; blit.renderOrder = 1; compScene.add(blit, game.mesh);

  let dirty = true, acc = 0, shown = null, t0 = 0;
  // render into our targets without disturbing the house's frame (render target, clear state, the one-shot shadow update)
  function withRenderer(fn) {
    const prevRT = renderer.getRenderTarget(), prevAuto = renderer.autoClear, sm = renderer.shadowMap.needsUpdate, smAuto = renderer.shadowMap.autoUpdate;
    renderer.autoClear = false; renderer.shadowMap.needsUpdate = false; renderer.shadowMap.autoUpdate = false;
    try { fn(); } finally { renderer.setRenderTarget(prevRT); renderer.autoClear = prevAuto; renderer.shadowMap.needsUpdate = sm; renderer.shadowMap.autoUpdate = smAuto; }
  }
  function setShown(tex) { if (tex !== shown) { shown = tex; onTexture(tex); } }
  const ms = {
    kinect, surface, game, settings, projRes, comp,
    get texture() { return game.active ? comp.texture : surface.fboProjWindow.texture; },
    markDirty() { dirty = true; },
    // sea level: the original's "Vertical offset" moves the base plane away from the Kinect (+) or towards it (-); raising the
    // water by mm is a vertical offset of -mm
    seaLevel(mm) { kinect.setVerticalOffset(kinect.verticalOffset - mm); dirty = true; return -kinect.verticalOffset; },
    setAnimals(mode) {
      if (dirty) { kinect.update(); }   // spawn on the current sand
      if (mode === 'animals') game.startAnimals(2); else if (mode === 'mothers') game.StartSeekMotherGame(); else game.removeAll();
      ms.mode = game.active ? mode : 'off'; acc = 0; ms.tick(0, t0, true); return ms.mode;
    },
    mode: 'off',
    tick(dt, t, run) {
      t0 = t;
      const anim = game.active && run;
      if (!dirty && !anim && shown === ms.texture) return false;
      withRenderer(() => {
        if (dirty) { kinect.update(); surface.update(); dirty = false; }
        if (game.active) {
          if (anim) { acc = Math.min(acc + dt, 4 / 60); while (acc >= 1 / 60) { game.step(1 / 60); acc -= 1 / 60; } }
          game.draw(t);
          renderer.setRenderTarget(comp); renderer.render(compScene, compCam);
        }
      });
      setShown(ms.texture);
      return true;
    },
    step(n) { withRenderer(() => { if (dirty) { kinect.update(); surface.update(); dirty = false; } for (let i = 0; i < n; i++) game.step(1 / 60); game.draw(t0); renderer.setRenderTarget(comp); renderer.render(compScene, compCam); }); setShown(ms.texture); },
    dispose() { surface.dispose(); game.dispose(); comp.dispose(); quadGeo.dispose(); blit.material.dispose(); },
  };
  ms.tick(0, 0, false);
  return ms;
}
