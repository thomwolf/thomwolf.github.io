// Magic-Sand boids ("Sandimals"), ported line by line from src/Games/vehicle.cpp / vehicle.h.
// Original: Copyright (c) 2016-2017 Thomas Wolf and Rasmus R. Paulsen (people.compute.dtu.dk/rapa). This file is part of the
// Magic Sand, free software under the GNU General Public License version 2 or later; see LICENSE and NOTICE in this folder.
//
// Units are the original ones: locations and velocities in Kinect depth-image pixels, one update per application frame (the
// caller steps at 60 Hz), ages in whole seconds (GetTimeStamp). The few quirks of the original are kept on purpose (marked
// "as in the original"): wander headings mix degrees and radians, Shark::huntF is not reset after a hunt, Fish::fleeF keeps its
// last value when there are no sharks, a rabbit's top speed (1) is below its minimum velocity (2), which gives its hop-and-stop gait.
// Drawing (Fish::draw, Rabbit::draw, Shark::draw) is in boidgame.js, next to the painter that replaces ofPolyline / ofPath.

// --- ofVec2f / ofPoint (2D is enough: the original never uses z here)
export class V {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  clone() { return new V(this.x, this.y); }
  add(b) { return new V(this.x + b.x, this.y + b.y); }
  sub(b) { return new V(this.x - b.x, this.y - b.y); }
  mul(k) { return new V(this.x * k, this.y * k); }
  div(k) { return new V(this.x / k, this.y / k); }
  length() { return Math.hypot(this.x, this.y); }
  lengthSquared() { return this.x * this.x + this.y * this.y; }
  normalize() { const l = this.length(); return l > 0 ? new V(this.x / l, this.y / l) : new V(0, 0); }
  limit(m) { const l2 = this.lengthSquared(); return l2 > m * m ? this.normalize().mul(m) : this.clone(); }
  scale(l) { return this.normalize().mul(l); }   // ofVec2f::scale: set the length
  // ofVec2f::angle(vec): signed angle in degrees from this to vec
  angleDeg(v) { return Math.atan2(this.x * v.y - this.y * v.x, this.x * v.x + this.y * v.y) * 180 / Math.PI; }
}
export const ofRandom = (a, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const ofMap = (v, i0, i1, o0, o1) => o0 + (v - i0) / (i1 - i0) * (o1 - o0);
const rad2deg = r => r * 180 / Math.PI, deg2rad = d => d * Math.PI / 180;

// ofRectangle with scaleFromCenter / inside
export class Rect {
  constructor(x, y, w, h) { this.x = x; this.y = y; this.width = w; this.height = h; }
  clone() { return new Rect(this.x, this.y, this.width, this.height); }
  getLeft() { return this.x; } getRight() { return this.x + this.width; } getTop() { return this.y; } getBottom() { return this.y + this.height; }
  scaleFromCenter(sx, sy) { const cx = this.x + this.width / 2, cy = this.y + this.height / 2; this.width *= sx; this.height *= sy; this.x = cx - this.width / 2; this.y = cy - this.height / 2; return this; }
  inside(p) { return p.x > this.getLeft() && p.y > this.getTop() && p.x < this.getRight() && p.y < this.getBottom(); }
}

export class DangerousBOID { constructor(loc, vel, sz) { this.location = loc; this.velocity = vel; this.size = sz; } }

// k: the (virtual) KinectProjector: elevationAtKinectCoord, gradientAtKinectCoord, kinectCoordToProjCoord. clock(): GetTimeStamp().
export class Vehicle {
  constructor(k, clock, slocation, sborders, sliveInWater, smotherLocation) {
    this.kinectProjector = k; this.clock = clock;
    this.liveInWater = sliveInWater; this.location = slocation.clone(); this.borders = sborders;
    this.globalVelocityChange = new V(); this.velocity = new V(); this.angle = 0; this.wandertheta = 0;
    this.mother = false; this.motherLocation = smotherLocation.clone(); this.spawnTime = this.GetTimeStamp(); this.isFleeing = false;
    this.separateF = new V(); this.alignF = new V(); this.cohesionF = new V(); this.seekF = new V(); this.bordersF = new V();
    this.slopesF = new V(); this.wanderF = new V(); this.fleeF = new V();
    this.beach = false; this.border = false; this.beachDist = 0; this.beachSlope = new V(); this.projectorCoord = new V();
    this.size = 1;
  }
  GetTimeStamp() { return this.clock(); }
  getLocation() { return this.location; } getSize() { return this.size; } getVelocity() { return this.velocity; }
  getAngle() { return this.angle; } foundMother() { return this.mother; } setMotherLocation(loc) { this.motherLocation = loc.clone(); }
  setSizeAndSpeed(sz) { this.size = sz; }
  updateBeachDetection() {
    let futureLocation = this.location.clone();
    this.beachSlope = new V(); this.beach = false;
    let i = 1;
    while (i < 10 && !this.beach) {
      const overwater = this.kinectProjector.elevationAtKinectCoord(futureLocation.x, futureLocation.y) > 0;
      if ((overwater && this.liveInWater) || (!overwater && !this.liveInWater)) {
        this.beach = true; this.beachDist = i;
        this.beachSlope = this.kinectProjector.gradientAtKinectCoord(futureLocation.x, futureLocation.y);
        if (this.liveInWater) this.beachSlope = this.beachSlope.mul(-1);
      }
      futureLocation = futureLocation.add(this.velocity); // Go to next future location step
      i++;
    }
  }
  bordersEffect() {
    const futureLocation = this.location.add(this.velocity.mul(10));
    const target = this.location.clone(), B = this.borders, I = this.internalBorders;
    if (!I.inside(futureLocation)) { // Go to the opposite direction
      this.border = true;
      if (futureLocation.x < I.getLeft()) target.x = B.getRight();
      if (futureLocation.y < I.getTop()) target.y = B.getBottom();
      if (futureLocation.x > I.getRight()) target.x = B.getLeft();
      if (futureLocation.y > I.getBottom()) target.y = B.getTop();
    } else this.border = false;
    const desired = target.sub(this.location).normalize().mul(this.topSpeed);
    return desired.sub(this.velocity).limit(this.maxVelocityChange);
  }
  wanderEffect() {
    this.wandertheta += ofRandom(-this.change, this.change);     // Randomly change wander theta
    const front = this.velocity.normalize().mul(this.wanderD);
    const circleloc = this.location.add(front);
    const h = front.angleDeg(new V(1, 0)); // We need to know the heading to offset wandertheta (degrees, as in the original)
    const target = circleloc.add(new V(this.wanderR * Math.cos(this.wandertheta + h), this.wanderR * Math.sin(this.wandertheta + h)));
    const desired = target.sub(this.location).normalize().mul(this.topSpeed);
    return desired.sub(this.velocity).limit(this.maxVelocityChange);
  }
  slopesEffect() {
    let desired = this.beachSlope.normalize().mul(this.topSpeed);
    if (this.beach) desired = desired.div(this.beachDist); // The closest the beach is, the more we want to avoid it
    return desired.sub(this.velocity).limit(this.maxVelocityChange);
  }
  seekMotherEffect() {
    let desired = this.motherLocation.sub(this.location);
    const d = desired.length();
    desired = desired.normalize();
    if (d < 10) { desired = desired.mul(ofMap(d, 0, 100, 0, this.topSpeed)); this.mother = true; }
    else desired = desired.mul(this.topSpeed);
    let velocityChange = desired.sub(this.velocity).limit(this.maxVelocityChange);
    if (d > 100) velocityChange = new V();
    return velocityChange;
  }
  arrivalEffect(target) {
    let desired = target.sub(this.location); const d = desired.length(); desired = desired.normalize();
    desired = d < 10 ? desired.mul(ofMap(d, 0, 100, 0, this.topSpeed)) : desired.mul(this.topSpeed);
    return desired.sub(this.velocity).limit(this.maxVelocityChange);
  }
  applyVelocityChange(velocityChange) { this.globalVelocityChange = this.globalVelocityChange.add(velocityChange); }
  update() {
    this.projectorCoord = this.kinectProjector.kinectCoordToProjCoord(this.location.x, this.location.y);
    if (!this.mother || this.velocity.lengthSquared() !== 0) {
      this.velocity = this.velocity.add(this.globalVelocityChange).limit(this.topSpeed);
      this.location = this.location.add(this.velocity);
      this.globalVelocityChange = new V();
      const desiredAngle = rad2deg(Math.atan2(this.velocity.y, this.velocity.x));
      let angleChange = desiredAngle - this.angle;
      angleChange += (angleChange > 180) ? -360 : (angleChange < -180) ? 360 : 0; // the difference between -180 and 180 is 0 and not 360
      angleChange *= this.velocity.length();
      angleChange /= this.topSpeed;
      angleChange = Math.max(Math.min(angleChange, this.maxRotation), -this.maxRotation);
      this.angle += angleChange;
    }
  }
  setupBorders() {
    this.internalBorders = this.borders.clone();
    this.internalBorders.scaleFromCenter((this.borders.width - this.minborderDist) / this.borders.width, (this.borders.height - this.minborderDist) / this.borders.height);
  }
}

export class Fish extends Vehicle {
  constructor(k, clock, slocation, sborders, motherLocation) { super(k, clock, slocation, sborders, true, motherLocation); }
  setup() {
    this.minborderDist = 50; this.setupBorders();
    this.wanderR = 10;         // Radius for our "wander circle"
    this.wanderD = 80;         // Distance for our "wander circle"
    this.change = 0.3; this.desiredseparation = 10; this.maxRotation = 30;
    this.isOldest = false;
    this.maxAge = 120; // Max two minutes lifetime
    this.spawnTime = this.GetTimeStamp() - ofRandom(this.maxAge);
    this.DeathAge = Math.trunc(this.maxAge / 4 + ofRandom(3 * this.maxAge / 4));
    this.UpdateAgeAndSize();
  }
  UpdateAgeAndSize() { this.setSizeAndSpeed(ofMap(this.getCurrentAge(), 0, this.maxAge, 1, 6)); }
  getCurrentAge() { return Math.trunc(this.GetTimeStamp() - this.spawnTime); }
  reSpawn(vehicles) {
    this.spawnTime = this.GetTimeStamp();
    let idx = -1, oldestAge = -1;
    for (let i = 0; i < vehicles.length; i++) {
      vehicles[i].isOldest = false;
      if (vehicles[i].getCurrentAge() > oldestAge) { idx = i; oldestAge = vehicles[i].getCurrentAge(); }
    }
    vehicles[idx].isOldest = true;
    this.location = vehicles[idx].getLocation().clone();
    this.spawnTime = this.GetTimeStamp() - ofRandom(this.maxAge / 10);
    this.DeathAge = Math.trunc(this.maxAge / 4 + ofRandom(3 * this.maxAge / 4));
    this.UpdateAgeAndSize();
  }
  wanderEffect() {
    this.wandertheta += ofRandom(-this.change, this.change);     // Randomly change wander theta
    const front = this.velocity.normalize().mul(this.wanderD);
    const circleloc = this.location.add(front);
    const h = rad2deg(Math.atan2(front.y, front.x)); // Signed angle (degrees, added to radians below, as in the original)
    const target = circleloc.add(new V(this.wanderR * Math.cos(this.wandertheta + h), this.wanderR * Math.sin(this.wandertheta + h)));
    const desired = target.sub(this.location).normalize().mul(this.topSpeed);
    return desired.sub(this.velocity).limit(this.maxVelocityChange);
  }
  fleeEffect(dangers) {
    let sum = new V(); this.isFleeing = false;
    for (const D of dangers) {
      let desired = this.location.sub(D.location); const d = desired.length();
      if (d < D.size) { desired = desired.normalize().mul(this.topSpeed); sum = sum.add(desired.sub(this.velocity)); this.isFleeing = true; }
    }
    return sum.limit(this.maxVelocityChange);
  }
  separateEffect(vehicles) {
    let velocityChange = new V(), count = 0;
    for (const other of vehicles) {
      this.desiredseparation = (this.size + other.size) * 1.5;
      const d = this.location.sub(other.getLocation()).length();
      if (d > 0 && d < this.desiredseparation) { velocityChange = velocityChange.add(this.location.sub(other.getLocation()).normalize().div(d)); count++; }
    }
    if (count > 0) velocityChange = velocityChange.div(count).normalize().mul(this.topSpeed).sub(this.velocity).limit(this.maxVelocityChange);
    return velocityChange;
  }
  alignEffect(vehicles) {
    const neighbordist = 10 + this.size; let velocityChange = new V(), count = 0;
    for (const other of vehicles) { const d = this.location.sub(other.getLocation()).length(); if (d > 0 && d < neighbordist) { velocityChange = velocityChange.add(other.velocity); count++; } }
    if (count > 0) velocityChange = velocityChange.div(count).normalize().mul(this.topSpeed).sub(this.velocity).limit(this.maxVelocityChange);
    return velocityChange;
  }
  cohesionEffect(vehicles) {
    const neighbordist = 10 + this.size; let velocityChange = new V(), desired = new V(), count = 0;
    for (const other of vehicles) { const d = this.location.sub(other.getLocation()).length(); if (d > 0 && d < neighbordist) { desired = desired.add(other.location); count++; } }
    if (count > 0) velocityChange = desired.div(count).sub(this.location).normalize().mul(this.topSpeed).sub(this.velocity).limit(this.maxVelocityChange);
    return velocityChange;
  }
  applyBehaviours(seekMother, vehicles, dangers) {
    if (this.getCurrentAge() > this.DeathAge) this.reSpawn(vehicles);
    this.UpdateAgeAndSize();
    this.updateBeachDetection();
    this.alignF = this.alignEffect(vehicles).mul(0.5);
    this.cohesionF = this.cohesionEffect(vehicles).mul(0.2);
    this.separateF = this.separateEffect(vehicles);
    this.seekF = new V();
    if (seekMother) this.seekF = this.seekMotherEffect();
    this.bordersF = this.bordersEffect();
    this.slopesF = this.slopesEffect();
    this.wanderF = this.wanderEffect();
    if (dangers.length > 0) this.fleeF = this.fleeEffect(dangers);   // otherwise keeps its last value, as in the original
    this.bordersF = this.bordersF.mul(2); this.slopesF = this.slopesF.mul(2); this.wanderF = this.wanderF.mul(0.8);
    if (this.beach) this.applyVelocityChange(this.slopesF);
    if (this.border) this.applyVelocityChange(this.bordersF);
    this.applyVelocityChange(this.separateF); this.applyVelocityChange(this.alignF); this.applyVelocityChange(this.cohesionF); this.applyVelocityChange(this.fleeF);
    this.applyVelocityChange(this.seekF.lengthSquared() === 0 ? this.wanderF : this.seekF);
  }
  setSizeAndSpeed(sz) {
    this.size = sz; this.topSpeed = sz / 4; this.maxVelocityChange = sz / 8;
    if (this.isFleeing) { this.topSpeed *= 1.5; this.maxVelocityChange *= 1.5; }
  }
}

export class Rabbit extends Vehicle {
  constructor(k, clock, slocation, sborders, motherLocation) { super(k, clock, slocation, sborders, false, motherLocation); }
  setup() {
    this.minborderDist = 50; this.setupBorders();
    this.wanderR = 50; this.wanderD = 0; this.change = 1; this.desiredseparation = 24;
    this.maxVelocityChange = 1; this.maxRotation = 360; this.topSpeed = 1;
    this.velocityIncreaseStep = 2; this.maxStraightPath = 20; this.minVelocity = this.velocityIncreaseStep;
    this.minWaitingTime = 2; this.maxWaitingTime = 10; this.setWait = false;
    this.currentStraightPathLength = 0; this.waitCounter = 0; this.waitTime = 0;
  }
  wanderEffect() {
    this.wandertheta = ofRandom(-this.change, this.change);     // Randomly change wander theta
    const currDir = deg2rad(this.angle);
    const front = new V(Math.cos(currDir), Math.sin(currDir)).normalize().mul(this.wanderD);
    const circleloc = this.location.add(front);
    const target = circleloc.add(new V(this.wanderR * Math.cos(this.wandertheta + currDir), this.wanderR * Math.sin(this.wandertheta + currDir)));
    const desired = target.sub(this.location).normalize().mul(this.topSpeed);
    return desired.limit(this.maxVelocityChange);
  }
  applyBehaviours(seekMother) {
    this.updateBeachDetection();
    this.seekF = new V();
    if (seekMother) this.seekF = this.seekMotherEffect();
    this.bordersF = this.bordersEffect();
    this.slopesF = this.slopesEffect();
    this.wanderF = this.wanderEffect();
    this.bordersF = this.bordersF.mul(0.5); this.slopesF = this.slopesF.mul(2);
    const currDir = deg2rad(this.angle);
    let oldDir = new V(Math.cos(currDir), Math.sin(currDir)).scale(this.velocityIncreaseStep);
    if (this.beach) oldDir = oldDir.scale(this.velocityIncreaseStep / this.beachDist);
    if (this.setWait) {
      this.waitCounter++;
      if (this.waitCounter > this.waitTime) {
        this.setWait = false;
        this.wanderF = this.wanderEffect();
        let newDir = this.seekF.lengthSquared() === 0 ? this.wanderF : this.seekF;
        if (this.border) newDir = newDir.add(this.bordersF);
        if (this.beach) newDir = newDir.add(this.slopesF);
        newDir = newDir.scale(this.velocityIncreaseStep);
        this.applyVelocityChange(newDir);
        this.currentStraightPathLength = 0;
        this.angle = rad2deg(Math.atan2(newDir.y, newDir.x));
      }
    } else if (!this.beach && !this.border && !this.mother && this.currentStraightPathLength < this.maxStraightPath) {
      this.applyVelocityChange(oldDir); // Just accelerate
      this.currentStraightPathLength++;
    } else if (this.velocity.lengthSquared() > this.minVelocity * this.minVelocity) { // We are not stopped yet
      this.applyVelocityChange(oldDir.mul(-1)); // Just deccelerate
    } else {
      this.velocity = new V(); this.setWait = true; this.waitCounter = 0;
      this.waitTime = Math.trunc(ofRandom(this.minWaitingTime, this.maxWaitingTime));
      if (this.beach) this.waitTime = 0;
    }
  }
}

export class Shark extends Vehicle {
  constructor(k, clock, slocation, sborders, motherLocation) { super(k, clock, slocation, sborders, true, motherLocation); this.huntF = new V(); }
  setup() {
    this.minborderDist = 50; this.setupBorders();
    this.wanderR = 10; this.wanderD = 80; this.change = 0.3; this.desiredseparation = 10; this.maxRotation = 30;
    this.size = ofRandom(6, 10);
    this.hunger = 0; this.isHunting = false; this.prayID = -1; this.timeAtLastMeal = this.GetTimeStamp(); this.timeAtHuntStart = 0;
    this.setSizeAndSpeed(this.size);
  }
  locatePray(vehicles) {
    const huntRadius = Math.trunc(this.size * 3); this.prayID = -1; let praySize = 3; // Minimum size to hunt
    for (let i = 0; i < vehicles.length; i++) {
      const d = this.location.sub(vehicles[i].getLocation()).length();
      if (d > 0 && d < huntRadius && vehicles[i].getSize() > praySize) { praySize = Math.trunc(vehicles[i].getSize()); this.prayID = i; }
    }
    if (this.prayID !== -1) { this.isHunting = true; this.timeAtHuntStart = this.GetTimeStamp(); }
  }
  huntEffect(vehicles) {
    if (this.prayID >= vehicles.length || this.prayID === -1 || this.GetTimeStamp() - this.timeAtHuntStart > 10) { this.prayID = -1; this.isHunting = false; return new V(); }
    const prey = vehicles[this.prayID], targetLoc = prey.getLocation(), targetVel = prey.getVelocity(), targetSize = prey.getSize();
    const d = this.location.sub(targetLoc).length();
    if (d < (targetSize + this.size) / 2) {
      this.hunger = Math.trunc(this.hunger - targetSize);
      prey.reSpawn(vehicles);
      if (this.hunger < 0) { this.hunger = 0; this.isHunting = false; this.timeAtLastMeal = this.GetTimeStamp(); }
      else this.locatePray(vehicles);
      return new V();
    }
    const T = d / this.topSpeed;
    return this.arrivalEffect(targetLoc.add(targetVel.mul(T)));
  }
  setSizeAndSpeed(sz) {
    this.size = sz; this.topSpeed = sz / 4; this.maxVelocityChange = sz / 8;
    if (!this.isHunting) { this.topSpeed = sz / 12; this.maxVelocityChange = sz / 20; }
  }
  locateDensestFishPopulation(vehicles) {
    const searchRad = 30; let maxDens = -1, maxIdx = -1;
    for (let i = 0; i < vehicles.length; i++) {
      let density = 0;
      for (let j = 0; j < vehicles.length; j++) if (i !== j && vehicles[i].getLocation().sub(vehicles[j].getLocation()).length() < searchRad) density += vehicles[j].getSize();
      if (density > maxDens) { maxDens = density; maxIdx = i; }
    }
    return maxIdx < 0 ? this.location.clone() : vehicles[maxIdx].getLocation().clone();
  }
  reSpawn(vehicles) {
    this.location = this.locateDensestFishPopulation(vehicles);
    this.hunger = 0; this.isHunting = false; this.prayID = -1; this.timeAtLastMeal = this.GetTimeStamp();
    this.size = ofRandom(6, 10); this.setSizeAndSpeed(this.size);
  }
  wanderEffect() { return Fish.prototype.wanderEffect.call(this); }   // Shark::wanderEffect is the same code as Fish::wanderEffect
  applyBehaviours(vehicles) {
    this.updateBeachDetection();
    this.setSizeAndSpeed(this.size);
    if (!this.isHunting) {
      this.hunger = Math.trunc((this.GetTimeStamp() - this.timeAtLastMeal) / 5);
      if (this.hunger > 5 && ofRandom(100) < 10) this.locatePray(vehicles);
    }
    if (this.isHunting) this.huntF = this.huntEffect(vehicles);   // not reset otherwise, as in the original
    if (this.hunger > this.size * 3) this.reSpawn(vehicles);
    this.seekF = new V();
    this.bordersF = this.bordersEffect().mul(2);
    this.slopesF = this.slopesEffect().mul(2);
    this.wanderF = this.wanderEffect().mul(0.8);
    if (this.beach) this.applyVelocityChange(this.slopesF);
    if (this.border) this.applyVelocityChange(this.bordersF);
    this.applyVelocityChange(this.huntF);
    this.applyVelocityChange(this.wanderF);
  }
}
