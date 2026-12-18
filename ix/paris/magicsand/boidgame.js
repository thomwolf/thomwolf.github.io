// Magic-Sand boid game controller and boid drawing, ported from src/Games/BoidGameController.cpp and the draw() methods of
// src/Games/vehicle.cpp. Original: Copyright (c) 2016-2017 Thomas Wolf and Rasmus R. Paulsen (people.compute.dtu.dk/rapa).
// GPL-2.0-or-later, see LICENSE and NOTICE in this folder.
//
// Ported: the animal populations (StartGame's "standard" level: 30 fish, 6 rabbits, 2 sharks; StartSeekMotherGame: a mother fish
// and a mother rabbit with 20 fish and 10 rabbits), addNewFish/Rabbit/Shark, addMotherFish/Rabbit, setRandomVehicleLocation,
// updateBOIDS, drawVehicles, drawMotherFish/Rabbit, and Fish/Rabbit/Shark::draw with their shapes, colours and animations.
// Not ported: the two-player countdown and scores (fonts, splash screen), the GUI sliders.
// Drawing: ofPolyline/ofPath with curveTo (Catmull-Rom) and ofDrawCircle become triangles in one dynamic three.js geometry,
// drawn in projector pixels into the projector picture, like fboVehicles over fboProjWindow.
import { V, Rect, Fish, Rabbit, Shark, DangerousBOID, ofRandom } from './vehicle.js?v=c31b49fe';
import { SHAPES_VERT, SHAPES_FRAG } from './shaders.js?v=c31b49fe';

// --- a tiny painter standing in for openFrameworks' immediate-mode drawing (ofTranslate/ofRotate, ofSetColor, ofFill/ofNoFill,
// ofSetLineWidth, ofPolyline::curveTo + draw, ofPath fill, ofDrawCircle)
const CURVE_RES = 12, CIRCLE_RES = 20;
class Painter {
  constructor(THREE, maxVerts = 60000) {
    this.T = THREE; this.max = maxVerts; this.pos = new Float32Array(maxVerts * 3); this.col = new Float32Array(maxVerts * 4);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.n = 0; this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; this.c = [255, 255, 255, 255]; this.fill = true; this.lw = 1; this.unit = 1;
  }
  begin(unit) { this.n = 0; this.m = [unit, 0, 0, unit, 0, 0]; this.unit = unit; this.stack.length = 0; }
  end() { this.geo.setDrawRange(0, this.n); this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; }
  push() { this.stack.push(this.m.slice()); } pop() { this.m = this.stack.pop(); }
  translate(x, y) { const m = this.m; m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; }
  rotate(deg) { const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), m = this.m; const a = m[0] * c + m[2] * s, b = m[1] * c + m[3] * s, cc = -m[0] * s + m[2] * c, d = -m[1] * s + m[3] * c; m[0] = a; m[1] = b; m[2] = cc; m[3] = d; }
  setColor(r, g = r, b = r, a = 255) { this.c = [r, g, b, a]; }
  vtx(x, y) {
    if (this.n >= this.max) return; const m = this.m, k = this.n * 3, q = this.n * 4;
    this.pos[k] = m[0] * x + m[2] * y + m[4]; this.pos[k + 1] = m[1] * x + m[3] * y + m[5]; this.pos[k + 2] = 0;
    this.col[q] = this.c[0] / 255; this.col[q + 1] = this.c[1] / 255; this.col[q + 2] = this.c[2] / 255; this.col[q + 3] = this.c[3] / 255; this.n++;
  }
  tri(a, b, c) { this.vtx(a[0], a[1]); this.vtx(b[0], b[1]); this.vtx(c[0], c[1]); }
  // ofPolyline::curveTo sequence -> points (Catmull-Rom through each window of four control points)
  static curve(ctrl) {
    const out = [];
    for (let s = 0; s + 3 < ctrl.length; s++) {
      const [p0, p1, p2, p3] = ctrl.slice(s, s + 4);
      for (let i = 0; i < CURVE_RES; i++) {
        const t = i / (CURVE_RES - 1), t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    return out;
  }
  // a stroke of width lw (in projector pixels) along the points (closed: back to the first)
  stroke(pts, closed) {
    const w = this.lw / 2 / Math.hypot(this.m[0], this.m[1]) * this.unit, n = pts.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-6) continue;
      const nx = -dy / l * w, ny = dx / l * w, ex = dx / l * w * 0.5, ey = dy / l * w * 0.5;   // a little overlap hides the joins
      const A = [a[0] - ex + nx, a[1] - ey + ny], B = [a[0] - ex - nx, a[1] - ey - ny], C = [b[0] + ex + nx, b[1] + ey + ny], D = [b[0] + ex - nx, b[1] + ey - ny];
      this.tri(A, B, C); this.tri(B, D, C);
    }
  }
  fillPoly(pts) {
    const T = this.T, v2 = pts.map(p => new T.Vector2(p[0], p[1]));
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(v2, [])) this.tri(pts[a], pts[b], pts[c]);
  }
  circle(x, y, r) {
    const pts = []; for (let i = 0; i < CIRCLE_RES; i++) { const t = i / CIRCLE_RES * Math.PI * 2; pts.push([x + r * Math.cos(t), y + r * Math.sin(t)]); }
    if (this.fill) for (let i = 0; i < CIRCLE_RES; i++) this.tri([x, y], pts[i], pts[(i + 1) % CIRCLE_RES]); else this.stroke(pts, true);
  }
}
// ofColor::setHsb(h, 255, 255) with h in 0..255
const hsb = h => { const H = (h / 255) * 6, i = Math.floor(H) % 6, f = H - Math.floor(H), q = 1 - f, t = f;
  const [r, g, b] = [[1, t, 0], [q, 1, 0], [0, 1, t], [0, q, 1], [t, 0, 1], [1, 0, q]][i]; return [r * 255, g * 255, b * 255]; };

// the fish outline of Fish::draw / Shark::draw / drawMotherFish (curveTo control points, then fish.close())
function fishCtrl(sc, tailangle) {
  const tailSize = 1 * sc, fishLength = 2 * sc, fishHead = tailSize;
  const tp = [-fishLength - tailSize * Math.cos(tailangle + 0.8), tailSize * Math.sin(tailangle + 0.8)], tm = [-fishLength - tailSize * Math.cos(tailangle - 0.8), tailSize * Math.sin(tailangle - 0.8)];
  return [tp, tp, [-fishLength, 0], [0, -fishHead], [fishHead, 0], [0, fishHead], [-fishLength, 0], tm, tm];
}
const RABBIT_BODY = [[-2, 5.5], [-2, 5.5], [-9, 7.5], [-17, 0], [-9, -7.5], [-2, -5.5], [4, 0], [4, 0]];
const RABBIT_HEAD = [[0, 1.5], [0, 1.5], [-3, 1.5], [-9, 3.5], [0, 5.5], [8, 0], [0, -5.5], [-9, -3.5], [-3, -1.5], [0, -1.5], [0, -1.5]];
const scaled = (pts, sc) => pts.map(p => [p[0] * sc, p[1] * sc]);
const BODY1 = Painter.curve(RABBIT_BODY), HEAD1 = Painter.curve(RABBIT_HEAD), BODY2 = Painter.curve(scaled(RABBIT_BODY, 2)), HEAD2 = Painter.curve(scaled(RABBIT_HEAD, 2));
// the "(abs(((int)(t*fact) % 100) - 50))" triangle wave of the drawing code
const tri100 = (t, fact) => Math.abs((Math.trunc(t * fact) % 100) - 50);

export class BoidGameController {
  // k: VirtualKinect (+ kinectCoordToProjCoord); projUnit: projector-picture pixels per original projector pixel
  constructor(THREE, k, projRes) {
    this.T = THREE; this.k = k; this.projRes = projRes;
    this.kinectROI = new Rect(0, 0, k.KW, k.KH);
    this.fish = []; this.rabbits = []; this.sharks = []; this.dangerBOIDS = [];
    this.showMotherFish = false; this.showMotherRabbit = false; this.motherPlatformSize = 30;
    this.motherFish = new V(); this.motherRabbit = new V();
    this.simTime = 0; this.clock = () => Math.trunc(this.simTime);   // GetTimeStamp(): whole seconds
    this.painter = new Painter(THREE);
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SHAPES_VERT, fragmentShader: SHAPES_FRAG, transparent: true, depthTest: false, depthWrite: false });
    this.mesh = new THREE.Mesh(this.painter.geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    // projector pixels: the original draws vehicles in projector pixels with sizes chosen for a projector of about 1024 px
    // across the sand; our projector picture may be smaller, so everything is scaled by projUnit
    this.projUnit = projRes[0] / 1024;
  }
  get active() { return this.fish.length + this.rabbits.length + this.sharks.length > 0 || this.showMotherFish || this.showMotherRabbit; }
  kinectCoordToProjCoord(x, y) { return new V(x / this.k.KW * this.projRes[0], y / this.k.KH * this.projRes[1]); }
  removeAll() { this.fish = []; this.rabbits = []; this.sharks = []; this.showMotherFish = false; this.showMotherRabbit = false; }
  // StartGame(2) population, without the countdown and scores
  startAnimals(level = 2) {
    this.removeAll();
    const [nFish, nRabbit, nShark] = [[5, 1, 0], [15, 3, 1], [30, 6, 2], [50, 10, 2]][level];
    for (let i = 0; i < nFish; i++) this.addNewFish();
    for (let i = 0; i < nRabbit; i++) this.addNewRabbit();
    for (let i = 0; i < nShark; i++) this.addNewShark();
  }
  StartSeekMotherGame() {
    this.removeAll();
    this.addMotherFish(); this.addMotherRabbit();
    for (let i = 0; i < 20; i++) this.addNewFish();
    for (let i = 0; i < 10; i++) this.addNewRabbit();
  }
  spawnROI() { const R = this.kinectROI, W = R.width * 0.60, H = R.height * 0.60; return new Rect(R.getLeft() + 0.20 * W, R.getTop() + 0.20 * H, W, H); }   // as in the original
  kp() { const k = this.k, self = this; return { elevationAtKinectCoord: (x, y) => k.elevationAtKinectCoord(x, y), gradientAtKinectCoord: (x, y) => self.gradientAtKinectCoord(x, y), kinectCoordToProjCoord: (x, y) => self.kinectCoordToProjCoord(x, y) }; }
  gradientAtKinectCoord(x, y) {
    const k = this.k, cx = Math.floor(x / 10), cy = Math.floor(y / 10);
    if (cx < 0 || cy < 0 || cx >= k.gradFieldcols || cy >= k.gradFieldrows) return new V();
    const i = (cy * k.gradFieldcols + cx) * 2; return new V(k.gradField[i], k.gradField[i + 1]);
  }
  addNewFish() { const loc = new V(); this.setRandomVehicleLocation(this.spawnROI(), true, loc); const f = new Fish(this.kp(), this.clock, loc, this.kinectROI, this.motherFish); f.setup(); this.fish.push(f); }
  addNewShark() { const loc = new V(); this.setRandomVehicleLocation(this.spawnROI(), true, loc); const s = new Shark(this.kp(), this.clock, loc, this.kinectROI, this.motherFish); s.setup(); this.sharks.push(s); }
  addNewRabbit() { const loc = new V(); this.setRandomVehicleLocation(this.spawnROI(), false, loc); const r = new Rabbit(this.kp(), this.clock, loc, this.kinectROI, this.motherRabbit); r.setup(); this.rabbits.push(r); }
  motherBorders() { const R = this.kinectROI, d = 40; return R.clone().scaleFromCenter((R.width - d) / R.width, (R.height - d) / R.height); }
  // the mother fish waits on land and the mother rabbit in the water: the player digs a river or builds a bridge (as in the original)
  addMotherFish() { const loc = new V(); if (!this.setRandomVehicleLocation(this.motherBorders(), false, loc)) return false; this.motherFish = loc; for (const f of this.fish) f.setMotherLocation(loc); this.showMotherFish = true; return true; }
  addMotherRabbit() { const loc = new V(); if (!this.setRandomVehicleLocation(this.motherBorders(), true, loc)) return false; this.motherRabbit = loc; for (const r of this.rabbits) r.setMotherLocation(loc); this.showMotherRabbit = true; return true; }
  setRandomVehicleLocation(area, liveInWater, location) {
    for (let count = 0; count < 100; count++) {
      const x = ofRandom(area.getLeft(), area.getRight()), y = ofRandom(area.getTop(), area.getBottom());
      const insideWater = this.k.elevationAtKinectCoord(x, y) < 0;
      if ((insideWater && liveInWater) || (!insideWater && !liveInWater)) { location.x = x; location.y = y; return true; }
    }
    return false;
  }
  // updateBOIDS, one application frame (the caller runs it at 60 Hz)
  step(dt = 1 / 60) {
    this.simTime += dt;
    for (const f of this.fish) { f.applyBehaviours(this.showMotherFish, this.fish, this.dangerBOIDS); f.update(); }
    for (const r of this.rabbits) { r.applyBehaviours(this.showMotherRabbit, this.rabbits); r.update(); }
    this.dangerBOIDS = [];
    for (const s of this.sharks) { s.applyBehaviours(this.fish); s.update(); this.dangerBOIDS.push(new DangerousBOID(s.getLocation(), s.getVelocity(), s.getSize() * 4)); }
  }
  // drawVehicles (t: ofGetElapsedTimef)
  draw(t) {
    const P = this.painter; P.begin(this.projUnit);
    if (this.showMotherFish) this.drawMotherFish();
    if (this.showMotherRabbit) this.drawMotherRabbit();
    for (const f of this.fish) this.drawFish(f, t);
    for (const r of this.rabbits) this.drawRabbit(r, t);
    for (const s of this.sharks) this.drawShark(s, t);
    P.end();
  }
  pc(v) { return new V(v.x / this.k.KW * 1024, v.y / this.k.KH * 1024 * this.projRes[1] / this.projRes[0]); }   // projector coords in original units
  drawFish(f, t) {
    const P = this.painter, p = this.pc(f.location); P.push(); P.translate(p.x, p.y); P.rotate(f.angle);
    let nv = 0.5, fact = 50 + 250 * f.velocity.length() / f.topSpeed;
    const tailangle = nv / 25 * (tri100(t, fact) - 25);
    const h = 255 / 50 * tri100(t, 50), sc = f.size;
    const pts = Painter.curve(fishCtrl(sc, tailangle));
    P.lw = 2.0; let c = [180, 180, 180]; P.setColor(...c);
    if (f.mother) { c = hsb(Math.trunc(h)); P.fill = true; } else P.fill = false;   // ofPolyline::draw ignores the fill: an outline either way
    P.stroke(pts, true);
    if (f.mother) { c = hsb(255 - Math.trunc(h)); P.setColor(...c); }
    if (f.DeathAge - f.getCurrentAge() < 10) { P.setColor(128, 128, 128); P.fill = true; }
    if (f.isOldest) { P.setColor(255, 192, 203); P.fill = true; }
    if (f.isFleeing) { P.setColor(255, 0, 0); P.fill = true; }
    P.circle(0, 0, sc * 0.5); P.fill = false; P.pop();
  }
  drawShark(s, t) {
    const P = this.painter, p = this.pc(s.location); P.push(); P.translate(p.x, p.y); P.rotate(s.angle);
    const fact = 50 + 250 * s.velocity.length() / s.topSpeed, tailangle = 0.5 / 25 * (tri100(t, fact) - 25), sc = s.size;
    P.lw = 2.0; P.setColor(255); P.fill = true; P.stroke(Painter.curve(fishCtrl(sc, tailangle)), true);
    if (s.isHunting) P.setColor(255, 0, 0); else if (s.hunger > s.size) P.setColor(0, 0, 0); else P.setColor(255, 255, 255);
    P.circle(0, 0, sc * 0.5); P.fill = false; P.pop();
  }
  drawRabbit(r, t) {
    const P = this.painter, p = this.pc(r.location); P.push(); P.translate(p.x, p.y); P.rotate(r.angle);
    let c1 = [255, 255, 255], c2 = [0, 0, 0];
    if (r.mother) { const h = 255 / 50 * tri100(t, 50); c1 = hsb(Math.trunc(h)); c2 = hsb(255 - Math.trunc(h)); }
    P.fill = true; P.lw = 1.0;
    P.setColor(...c1); P.fillPoly(BODY1);
    P.setColor(...c2); P.circle(-19, 0, 2);
    P.setColor(...c2); P.fillPoly(HEAD1);
    P.setColor(...c1); P.circle(8.5, 0, 1);
    P.fill = false; P.pop();
  }
  drawMotherFish() {
    const P = this.painter, sc = 10, tailSize = sc, p = this.pc(new V(this.motherFish.x + tailSize, this.motherFish.y));
    P.push(); P.translate(p.x, p.y); P.fill = true; P.setColor(70, 130, 180); P.circle(-0.5 * sc, 0, this.motherPlatformSize);   // ofColor::blueSteel
    P.setColor(255); P.lw = 2.0; P.stroke(Painter.curve(fishCtrl(sc, 0)), true); P.setColor(255); P.circle(0, 0, 5); P.pop();
  }
  drawMotherRabbit() {
    const P = this.painter, sc = 2, p = this.pc(new V(this.motherRabbit.x + 5 * sc, this.motherRabbit.y));
    P.push(); P.translate(p.x, p.y); P.fill = true; P.setColor(0, 128, 0); P.circle(-5 * sc, 0, this.motherPlatformSize);   // ofColor::green
    P.lw = 1.0; P.setColor(0); P.fillPoly(BODY2); P.setColor(255); P.circle(-19 * sc, 0, 2 * sc);
    P.setColor(255); P.fillPoly(HEAD2); P.setColor(0); P.circle(8.5 * sc, 0, 1 * sc); P.pop(); P.setColor(255);
  }
  dispose() { this.painter.geo.dispose(); this.mat.dispose(); }
}
