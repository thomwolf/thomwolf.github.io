// A virtual Kinect for the Magic-Sand port: it stands in for src/KinectProjector (KinectGrabber + KinectProjector), fed by the
// live heightfield of the sand mesh instead of a depth camera.
// Ported pieces: KinectGrabber::applySpaceFilter (two passes of a 1-2-1 low-pass along columns then rows), KinectGrabber::
// updateGradientField (10 x 10 pixel cells), KinectProjector::elevationAtKinectCoord / gradientAtKinectCoord, the base plane
// (default offset 870 mm, KinectProjector.cpp) and the "Vertical offset" slider (-100..100 mm) that raises or lowers it.
// Original: Copyright (c) 2016 Thomas Wolf, adapted from the SARndbox by Oliver Kreylos (c) 2012-2015. GPL-2.0-or-later, see LICENSE.
//
// Not ported: the Kinect driver and its temporal filter (15 averaging slots, "follow big changes"): the heightfield has no sensor
// noise, so averaging would only add lag; ROI detection and Kinect/projector calibration (an ideal aligned projector instead).
//
// Geometry. The depth image is KW x KH pixels and covers exactly the sand (the ROI): KW = 377 like the ROI of the default
// kinectProjectorSettings.xml, KH from the box's aspect ratio. Depth-image x runs along the box's u, y along (1 - v). The model box
// (0.51 m) is half the size of a real Magic-Sand box (about 1 m), so heights are scaled by `scale` (2 by default) into the real
// millimetres the colour map and the games expect. The base plane (sea level, elevation 0) is put at `hsea` in model metres
// (by default the mean height of the sculpted sand: the plane Magic-Sand fits to flattened sand at calibration) and sits 870 mm
// from the Kinect, as in the original default.

export const BASE_PLANE_OFFSET = 870;   // KinectProjector.cpp: basePlaneOffsetBack = ofVec3f(0,0,870)
export const GRAD_FIELD_RESOLUTION = 10; // KinectProjector.cpp: gradFieldResolution = 10

export class VirtualKinect {
  constructor({ NU, NV, H, XI, YI, scale = 2, hsea, KW = 377 }) {
    this.NU = NU; this.NV = NV; this.NY = NV + 1; this.H = H; this.scale = scale;
    this.KW = KW; this.KH = Math.round(KW * YI / XI);
    this.F = new Float32Array(H.length);         // the filtered "depth image", in model metres of height
    this.hsea = hsea;
    this.verticalOffset = 0;                    // the GUI's "Vertical offset" slider, mm
    this.KDIST = BASE_PLANE_OFFSET + hsea * 1000 * scale;   // Kinect -> heightfield zero, mm
    this.spatialFiltering = true;
    this.gradFieldcols = Math.floor(this.KW / GRAD_FIELD_RESOLUTION); this.gradFieldrows = Math.floor(this.KH / GRAD_FIELD_RESOLUTION);
    this.gradField = new Float32Array(this.gradFieldcols * this.gradFieldrows * 2);
    this.update();
  }
  // basePlaneOffset.z = basePlaneOffsetBack.z + verticalOffset; basePlaneEq = getPlaneEquation(offset, normal (0,0,1))
  get basePlaneOffsetZ() { return BASE_PLANE_OFFSET + this.verticalOffset; }
  get basePlaneEq() { return [0, 0, 1, -this.basePlaneOffsetZ]; }
  setVerticalOffset(mm) { this.verticalOffset = Math.max(-100, Math.min(100, mm)); }
  // a new "depth frame": copy the heightfield, filter it, refresh the gradient field
  update() {
    this.F.set(this.H);
    if (this.spatialFiltering) this.applySpaceFilter();
    this.updateGradientField();
  }
  applySpaceFilter() {
    const F = this.F, NX = this.NU + 1, NY = this.NY;
    for (let filterPass = 0; filterPass < 2; ++filterPass) {
      // first along the columns (the original's "horisontal pass" walks down each column)
      for (let i = 0; i < NX; i++) {
        const o = i * NY; let lastVal = F[o];
        F[o] = (F[o] * 2 + F[o + 1]) / 3;
        for (let j = 1; j < NY - 1; j++) { const next = F[o + j]; F[o + j] = (lastVal + F[o + j] * 2 + F[o + j + 1]) * 0.25; lastVal = next; }
        F[o + NY - 1] = (lastVal + F[o + NY - 1] * 2) / 3;
      }
      // then along the rows
      for (let j = 0; j < NY; j++) {
        let lastVal = F[j];
        F[j] = (F[j] * 2 + F[NY + j]) / 3;
        for (let i = 1; i < NX - 1; i++) { const c = i * NY + j, next = F[c]; F[c] = (lastVal + F[c] * 2 + F[c + NY]) * 0.25; lastVal = next; }
        const c = (NX - 1) * NY + j; F[c] = (lastVal + F[c] * 2) / 3;
      }
    }
  }
  // filtered height (model metres) at depth-image pixel (x, y), bilinear like the depth image's mesh
  heightAt(x, y) {
    const fu = Math.min(Math.max(x / this.KW, 0), 1) * this.NU, fv = Math.min(Math.max(1 - y / this.KH, 0), 1) * this.NV;
    const i = Math.min(this.NU - 1, fu | 0), j = Math.min(this.NV - 1, fv | 0), wx = fu - i, wy = fv - j, NY = this.NY, F = this.F, c = i * NY + j;
    return (F[c] * (1 - wx) + F[c + NY] * wx) * (1 - wy) + (F[c + 1] * (1 - wx) + F[c + NY + 1] * wx) * wy;
  }
  // the Kinect depth (mm) the virtual sensor reads at (x, y)
  depthAt(x, y) { return this.KDIST - this.heightAt(x, y) * 1000 * this.scale; }
  // KinectProjector::elevationAtKinectCoord: -basePlaneEq . worldCoord (positive above the base plane)
  elevationAtKinectCoord(x, y) { return -(this.depthAt(x, y) - this.basePlaneOffsetZ); }
  // normalised depth image for the shaders, as KinectProjector::updateNativeScale(offset + elevationMax, offset + elevationMin)
  // maps the filtered depth image to 0..1 before it is bound as tex0
  writeNormalisedDepth(out, depthScale, depthOffset) {
    const NX = this.NU + 1, NY = this.NY, k = 1000 * this.scale;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
      const depth = this.KDIST - this.F[i * NY + j] * k;
      out[(this.NV - j) * NX + i] = (depth - depthOffset) / depthScale;   // texture row = depth-image row y (y grows as v falls)
    }
  }
  updateGradientField() {
    const R = GRAD_FIELD_RESOLUTION, G = this.gradField;
    for (let y = 0; y < this.gradFieldrows; ++y) for (let x = 0; x < this.gradFieldcols; ++x) {
      const k = (y * this.gradFieldcols + x) * 2;
      if ((x + 1) * R < this.KW && (y + 1) * R < this.KH) {   // isInsideROI of both cell corners
        let gx = 0, gy = 0, gvx = 0, gvy = 0;
        for (let i = 0; i < R; i++) {
          gvx += 1; gx += this.depthAt(x * R, y * R + i) - this.depthAt(x * R + R - 1, y * R + i);
          gvy += 1; gy += this.depthAt(x * R + i, y * R) - this.depthAt(x * R + i, y * R + R - 1);
        }
        G[k] = gx / R / gvx; G[k + 1] = gy / R / gvy;   // maxgradfield = 1000: never reached
      } else { G[k] = 0; G[k + 1] = 0; }
    }
  }
}
