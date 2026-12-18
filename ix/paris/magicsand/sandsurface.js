// Magic-Sand SandSurfaceRenderer + ColorMap, ported from src/SandSurfaceRenderer/{SandSurfaceRenderer,ColorMap}.cpp to three.js.
// Original: Copyright (c) 2016 Thomas Wolf; ColorMap adapted from Oliver Kreylos' SARndbox (c) 1999-2012. GPL-2.0-or-later,
// see LICENSE and NOTICE in this folder.
//
// Same pipeline as the original: a mesh with one vertex per depth-image texel; pass 1 (prepareContourLinesFbo) draws the elevation
// into an RGBA8 frame buffer one pixel larger than the projector picture; pass 2 (drawSandbox) draws the colour-mapped elevation
// with the contour lines found from the pass-1 values at the four pixel corners. Settings and colour map come from the shipped
// sandSurfaceRendererSettings.xml and HeightColorMap.xml. The projector picture (fboProjWindow) is a render target whose texture
// the viewer puts on the sand, as a projector would.
import { ELEVATION_VERT, ELEVATION_FRAG, HEIGHTMAP_VERT, HEIGHTMAP_FRAG } from './shaders.js?v=c31b49fe';

// --- ColorMap
export class ColorMap {
  constructor() { this.numEntries = 512; this.heightMapKeys = []; }
  // ColorMap::loadFile (ofxXmlSettings -> DOMParser)
  loadXML(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    this.heightMapKeys = [...doc.querySelectorAll('keys > key')].map(k => {
      const v = n => Number(k.querySelector(n)?.textContent ?? 0);
      return { height: v('height'), color: [v('color-r'), v('color-g'), v('color-b')] };
    }).sort((a, b) => a.height - b.height);
    this.min = this.heightMapKeys[0].height; this.max = this.heightMapKeys[this.heightMapKeys.length - 1].height;
    return this.updateColormap();
  }
  getScalarRangeMin() { return this.min; } getScalarRangeMax() { return this.max; } getNumEntries() { return this.numEntries; }
  // ColorMap::updateColormap: 512 entries, piecewise linear between the keys (binary search), ofColor arithmetic (truncation)
  updateColormap() {
    const K = this.heightMapKeys, N = this.numEntries, out = new Uint8Array(N * 4);
    for (let i = 0; i < N; ++i) {
      const val = i * (K[K.length - 1].height - K[0].height) / (N - 1) + K[0].height;
      let l = 0, r = K.length - 1;
      while (r - l > 1) { const m = (l + r) >> 1; if (K[m].height <= val) l = m; else r = m; }
      const w = (val - K[l].height) / (K[r].height - K[l].height);
      for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.min(255, Math.trunc(K[l].color[c] * (1 - w)) + Math.trunc(K[r].color[c] * w));
      out[i * 4 + 3] = 255;
    }
    this.entries = out; return true;
  }
}

// sandSurfaceRendererSettings.xml
export function parseSettings(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml'), g = n => doc.querySelector(n)?.textContent;
  return { colorMapFile: g('colorMapFile') ?? 'HeightColorMap.xml', drawContourLines: (g('drawContourLines') ?? '1') !== '0', contourLineDistance: Number(g('contourLineDistance') ?? 10) };
}

export class SandSurfaceRenderer {
  // kinect: VirtualKinect; projRes: [W, H] of the projector picture (in pixels of the render target)
  constructor(THREE, renderer, kinect, projRes, colorMap, settings) {
    this.THREE = THREE; this.renderer = renderer; this.kinect = kinect; this.heightMap = colorMap;
    this.drawContourLines = settings.drawContourLines; this.contourLineDistance = settings.contourLineDistance;
    [this.projResX, this.projResY] = projRes;
    const T = THREE;
    // fbos (contourLineFramebufferObject is projRes + 1, GL_RGBA: 8 bits, as in the original)
    this.contourLineFramebufferObject = new T.WebGLRenderTarget(this.projResX + 1, this.projResY + 1, { type: T.UnsignedByteType, format: T.RGBAFormat,
      minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: false, generateMipmaps: false });
    this.fboProjWindow = new T.WebGLRenderTarget(this.projResX, this.projResY, { type: T.UnsignedByteType, format: T.RGBAFormat, colorSpace: T.SRGBColorSpace,
      minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: true, anisotropy: 8 });
    // the colour map texture (heightMap.getTexture())
    this.colorTex = new T.DataTexture(colorMap.entries, colorMap.getNumEntries(), 1, T.RGBAFormat, T.UnsignedByteType);
    Object.assign(this.colorTex, { colorSpace: T.SRGBColorSpace, minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping, generateMipmaps: false, needsUpdate: true });
    // the filtered depth image (tex0), normalised 0..1
    const NX = kinect.NU + 1, NY = kinect.NV + 1;
    this.depthData = new Float32Array(NX * NY);
    this.depthTex = new T.DataTexture(this.depthData, NX, NY, T.RedFormat, T.FloatType);
    Object.assign(this.depthTex, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false, needsUpdate: true });
    // Set elevation Min and Max; height map and contour line fbo scaling and offset coefficients (SandSurfaceRenderer::setup)
    this.elevationMin = -colorMap.getScalarRangeMin(); this.elevationMax = -colorMap.getScalarRangeMax();
    this.heightMapScale = (colorMap.getNumEntries() - 1) / (this.elevationMax - this.elevationMin);
    this.heightMapOffset = 0.5 / colorMap.getNumEntries() - this.heightMapScale * this.elevationMin;
    this.contourLineFboScale = this.elevationMin - this.elevationMax; this.contourLineFboOffset = this.elevationMax;
    this.contourLineFactor = this.contourLineFboScale / this.contourLineDistance;
    this.setupMesh();
    // kinectProjMatrix: ideal calibration, depth-image pixel -> projector pixel (then divided by z = 1)
    const sx = this.projResX / kinect.KW, sy = this.projResY / kinect.KH;
    const kinectProjMatrix = new T.Matrix4().set(sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1);
    const common = { tex0: { value: this.depthTex }, kinectProjMatrix: { value: kinectProjMatrix }, depthTransformation: { value: new T.Vector2() }, basePlaneEq: { value: new T.Vector4() } };
    this.elevationShader = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: ELEVATION_VERT, fragmentShader: ELEVATION_FRAG, depthTest: false, depthWrite: false,
      uniforms: { ...common, contourLineFboTransformation: { value: new T.Vector2(this.contourLineFboScale, this.contourLineFboOffset) } } });
    this.heightMapShader = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: HEIGHTMAP_VERT, fragmentShader: HEIGHTMAP_FRAG, depthTest: false, depthWrite: false,
      uniforms: { ...common, heightColorMapTransformation: { value: new T.Vector2(this.heightMapScale, this.heightMapOffset) }, heightColorMapSampler: { value: this.colorTex },
        heightColorMapSize: { value: colorMap.getNumEntries() }, pixelCornerElevationSampler: { value: this.contourLineFramebufferObject.texture },
        contourLineFactor: { value: this.contourLineFactor }, drawContourLines: { value: this.drawContourLines ? 1 : 0 } } });
    this.scene = new T.Scene(); this.meshObj = new T.Mesh(this.mesh, this.heightMapShader); this.meshObj.frustumCulled = false; this.scene.add(this.meshObj);
    // openFrameworks sets up a pixel-exact orthographic view for each FBO
    this.camElev = new T.OrthographicCamera(0, this.projResX + 1, this.projResY + 1, 0, -1, 1);
    this.camProj = new T.OrthographicCamera(0, this.projResX, this.projResY, 0, -1, 1);
    this.updateRangesAndBasePlane();
  }
  // SandSurfaceRenderer::setupMesh: one vertex per depth-image texel of the ROI, two triangles per cell
  setupMesh() {
    const T = this.THREE, k = this.kinect, NX = k.NU + 1, NY = k.NV + 1, pos = new Float32Array(NX * NY * 3), tx = new Float32Array(NX * NY * 2), idx = [];
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const n = y * NX + x; pos[n * 3] = x / k.NU * k.KW; pos[n * 3 + 1] = y / k.NV * k.KH; tx[n * 2] = x; tx[n * 2 + 1] = y;
    }
    for (let y = 0; y < NY - 1; y++) for (let x = 0; x < NX - 1; x++) idx.push(x + y * NX, (x + 1) + y * NX, x + (y + 1) * NX, (x + 1) + y * NX, (x + 1) + (y + 1) * NX, x + (y + 1) * NX);
    this.mesh = new T.BufferGeometry(); this.mesh.setAttribute('position', new T.BufferAttribute(pos, 3)); this.mesh.setAttribute('texel', new T.BufferAttribute(tx, 2)); this.mesh.setIndex(idx);
  }
  // SandSurfaceRenderer::updateRangesAndBasePlane
  updateRangesAndBasePlane() {
    const offz = this.kinect.basePlaneOffsetZ;
    this.FilteredDepthScale = this.elevationMin - this.elevationMax; this.FilteredDepthOffset = offz + this.elevationMax;
    for (const m of [this.elevationShader, this.heightMapShader]) {
      m.uniforms.depthTransformation.value.set(this.FilteredDepthScale, this.FilteredDepthOffset); m.uniforms.basePlaneEq.value.fromArray(this.kinect.basePlaneEq);
    }
  }
  setContourLineDistance(d) { this.contourLineDistance = d; this.contourLineFactor = this.contourLineFboScale / d; this.heightMapShader.uniforms.contourLineFactor.value = this.contourLineFactor; }
  // a new depth frame: upload the normalised filtered depth image
  uploadDepth() { this.kinect.writeNormalisedDepth(this.depthData, this.FilteredDepthScale, this.FilteredDepthOffset); this.depthTex.needsUpdate = true; }
  // SandSurfaceRenderer::update: prepareContourLinesFbo() then drawSandbox()
  update() {
    this.updateRangesAndBasePlane(); this.uploadDepth();
    const R = this.renderer, prevClear = R.getClearColor(new this.THREE.Color()), prevAlpha = R.getClearAlpha();
    if (this.drawContourLines) {
      this.meshObj.material = this.elevationShader; R.setRenderTarget(this.contourLineFramebufferObject);
      R.setClearColor(0xffffff, 0); R.clear(true, false, false); R.render(this.scene, this.camElev);   // ofClear(255,255,255,0)
    }
    this.meshObj.material = this.heightMapShader; R.setRenderTarget(this.fboProjWindow);
    R.setClearColor(0x000000, 1); R.clear(true, false, false); R.render(this.scene, this.camProj);       // ofBackground(0)
    R.setClearColor(prevClear, prevAlpha);
  }
  dispose() { for (const o of [this.contourLineFramebufferObject, this.fboProjWindow, this.colorTex, this.depthTex, this.mesh, this.elevationShader, this.heightMapShader]) o.dispose(); }
}
