// ix/sf.js: interactions of the San Francisco (corner 3) corner (v1g: moved out of main.js so each corner's interactions live in one file).
// setup(ctx) runs once at start-up, before the click registry is built; see the ctx object in main.js for what it provides.
export function setup(ctx) {
  const { THREE, scene, camera, node, worldPos, whenNodes, makeCanvas, paintMesh, beep, tickers, instruments, registry } = ctx;
  // --- Laser: the beam glows; a click pulses it
  whenNodes(['ix_laser'], () => {
    const beam = node('ix_laser');
    if (beam) {
      const m = new THREE.MeshBasicMaterial({ color: '#4dff6a', toneMapped: false, transparent: true, opacity: .95 }); beam.material = m; let pulse = 0;
      // soft glow sleeve: the beam tube pushed out along its normals, additive, bright where the eye looks through it edge-on to the axis
      const gg = beam.geometry.clone(), gp = gg.attributes.position, gn = gg.attributes.normal;
      for (let i = 0; i < gp.count; i++) gp.setXYZ(i, gp.getX(i) + gn.getX(i) * .007, gp.getY(i) + gn.getY(i) * .007, gp.getZ(i) + gn.getZ(i) * .007);
      const gm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
        uniforms: { uI: { value: .55 } },
        vertexShader: 'varying vec3 vN, vV; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
        fragmentShader: 'uniform float uI; varying vec3 vN, vV; void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 3.0); gl_FragColor = vec4(vec3(.2, 1., .35) * f * uI, 1.0); }' });
      const glow = new THREE.Mesh(gg, gm); glow.renderOrder = 6; beam.add(glow);
      tickers.push((dt, t) => { pulse = Math.max(0, pulse - dt * 1.5); m.color.setRGB(.35 + pulse, 1, .45 + pulse * .5); m.opacity = .85 + .15 * Math.sin(t * 30) * (pulse > 0); gm.uniforms.uI.value = .55 + pulse * .8 + .05 * Math.sin(t * 7); });
      instruments.ix_laser = { click() { pulse = 1; beep(880, .15, 'sine', .05); } };
    }
  });

  // --- v1f: laser-plasma bench (San Francisco): the plasma spark at the gas-jet focus flickers like a 10 Hz pulsed shot (layered
  // noise plus short bright pulses) with a soft additive glow sprite; the phosphor screen's electron streak follows each pulse a beat
  // later; the scatter spots on the optics breathe with the beam. The sandbox's projection cone is drawn as faint additive light.
  whenNodes(['plasma_spark'], () => {
    const spark = node('plasma_spark'), scr = node('optics_screen_glow'), scat = node('optics_scatter'), after = node('optics_beam_after');
    if (spark) {
      const sm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.45, 1.0), toneMapped: false }); spark.traverse(m => { if (m.isMesh) m.material = sm; });
      const gc = makeCanvas(64, 64), gg = gc.g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gg.addColorStop(0, 'rgba(255,170,255,.9)'); gg.addColorStop(.25, 'rgba(220,110,255,.35)'); gg.addColorStop(1, 'rgba(160,60,255,0)'); gc.g.fillStyle = gg; gc.g.fillRect(0, 0, 64, 64);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc.c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      glow.position.copy(worldPos(spark)); glow.scale.set(.05, .05, 1); glow.renderOrder = 7; scene.add(glow);
      const scrM = scr && new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.0, 0.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      if (scr) scr.traverse(m => { if (m.isMesh) m.material = scrM; });
      const dimM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.0, 0.4), transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      for (const o of [scat, after]) if (o) o.traverse(m => { if (m.isMesh) m.material = dimM; });
      let last = 0;
      tickers.push((dt, t) => {
        const n = .75 + .25 * Math.sin(t * 23.1) * Math.sin(t * 7.3 + 1) + .1 * Math.sin(t * 61);
        const ph = (t * 10) % 1, shot = Math.exp(-ph * 9);                         // 10 shots a second, each a quick decay
        const k = Math.max(.25, n * (.55 + .9 * shot));
        sm.color.setRGB(1.0 * k * 1.6, .45 * k * 1.6, 1.0 * k * 1.6); glow.material.opacity = Math.min(1, .55 * k + .2); glow.scale.setScalar(.035 + .03 * k);
        if (scrM) { const d = Math.exp(-((t * 10 + .85) % 1) * 7); scrM.opacity = .25 + .6 * d; }
        dimM.opacity = .35 + .15 * Math.sin(t * 3.1);
      });
    }
  });

  whenNodes(['sandbox_cone'], () => {
    const cone = node('sandbox_cone');
    if (cone) cone.traverse(m => { if (m.isMesh) { m.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.96, 0.86), transparent: true, opacity: .028, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); m.renderOrder = 6; } });
  });

  // ------------------------------------------------------------------ v1h: the robots come alive when approached
  // The robot models (blender/v1h_sf_robot_parts.py) carry one node per moving part, origin on its joint, rest rotation identity, and
  // glTF extras: axis (joint axis in the robot frame, Blender Z-up: three (x, z, -y)) and lim (joint range relative to the rest pose).
  // Poses are offsets from rest, so every robot returns exactly to its baked pose (weight 0). Robot forward is +x, up +y (three).
  // ctx.STILL (frozen captures): unfocused robots stay at rest; a focused one jumps straight to its pose at a fixed time.
  // ?ixt=S (with ?still) sets the time used for a focused robot's frozen pose (default: a pose chosen for captures)
  const STILL = ctx.STILL != null, IXT = d => ctx.num('ixt', d), sm = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Vector3();
  function J(name) {
    const o = node(name); if (!o) return null;
    const a = o.userData?.axis, q0 = o.quaternion.clone();
    const ax = a ? new THREE.Vector3(a[0], a[2], -a[1]).normalize().applyQuaternion(q0.clone().invert()) : null;   // in the node's own frame
    const lim = o.userData?.lim ? [Math.min(0, o.userData.lim[0]), Math.max(0, o.userData.lim[1])] : [-Math.PI, Math.PI];   // rest always allowed
    return { o, ax, q0, p0: o.position.clone(), lim };
  }
  const setJ = (j, a) => { if (j?.ax) j.o.quaternion.copy(j.q0).multiply(_q.setFromAxisAngle(j.ax, clamp(a, j.lim[0], j.lim[1]))); };
  const ease = (w, target, dt, k = 2.5) => { if (STILL) return target; const v = w + (target - w) * (1 - Math.exp(-dt * k)); return target === 0 && v < 1e-3 ? 0 : v; };   // snaps to 0: back exactly at rest
  // signed angle (about axis n, world) from a to b, both projected on the plane normal to n
  function sang(a, b, n) { const pa = a.clone().addScaledVector(n, -a.dot(n)), pb = b.clone().addScaledVector(n, -b.dot(n)); return Math.atan2(n.dot(_w.crossVectors(pa, pb)), pa.dot(pb)); }
  const SF_IX = ['ix_reachy', 'ix_duck', 'ix_arm', 'ix_laser'];
  const inSF = () => { const s = ctx.state(); return s.stop === 2 && (!s.focus || SF_IX.includes(s.focus)); };   // San Francisco in view
  const hint = 'Tap it again to say hello. Esc or tap elsewhere to step back.';
  ctx.FOCUS_VIEW.ix_arm = { dist: .95, offset: [0, .1, 0] };   // room for the wave and the reach (framed on the arm at rest)
  ctx.FOCUS_VIEW.paper_stack = { dist: .46, up: 1.4, yaw: 3.14 };   // v1k: from the bench user's side, so the top page reads upright

  // --- Reachy Mini: looks at you (head on its Stewart platform plus a little body yaw), tilts its head, wiggles its antennas.
  // Ambient (San Francisco in view): a slow look around and a soft antenna sway. The six rods follow the head.
  whenNodes(['ix_reachy', 'reachy_head', 'reachy_body'], () => {
    const head = J('reachy_head'), body = J('reachy_body'), al = J('reachy_antenna_l'), ar = J('reachy_antenna_r');
    if (!head || !body) return;
    const rods = [];
    ctx.scene.updateMatrixWorld(true);
    for (let i = 1; i <= 6; i++) {
      const r = node('reachy_rod_' + i), e = node('reachy_rod_' + i + '_end'); if (!r || !e) continue;
      const end0 = body.o.worldToLocal(e.getWorldPosition(new THREE.Vector3()));
      rods.push({ r, e, q0: r.quaternion.clone(), d0: end0.sub(r.position).normalize() });
    }
    let w = 0, amb = 0, focus = false, t0 = 0, burst = -9, T = 0;
    // catchlights: a soft additive dot on the upper part of each glossy lens dome (reachy_lens), so the eyes read as glass even
    // where the room reflected in them is dark
    head.o.traverse(m => {
      if (!m.isMesh || !/reachy_lens/.test(m.material?.name ?? '') || m.userData.cl) return; m.userData.cl = 1;
      const pa = m.geometry.attributes.position, sides = [[], []];
      for (let i = 0; i < pa.count; i++) sides[pa.getZ(i) > 0 ? 0 : 1].push(new THREE.Vector3().fromBufferAttribute(pa, i));
      const cc = makeCanvas(32, 32), gr = cc.g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(.45, 'rgba(255,255,255,.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cc.g.fillStyle = gr; cc.g.fillRect(0, 0, 32, 32);
      const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cc.c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: .55 });
      for (const pts of sides) {
        if (!pts.length) continue; const b = new THREE.Box3().setFromPoints(pts), c = b.getCenter(new THREE.Vector3()), R = (b.max.y - b.min.y) / 2;
        const dot = new THREE.Mesh(new THREE.PlaneGeometry(R * .42, R * .3), mat); dot.rotation.y = Math.PI / 2;
        const py = c.y + R * .4, pz = c.z + R * .3;   // same side on both eyes: one light; sits just on the dome surface there
        const sx = Math.max(...pts.filter(p => Math.hypot(p.y - py, p.z - pz) < R * .18).map(p => p.x), b.max.x - .002);
        dot.position.set(sx + .0003, py, pz); dot.renderOrder = 6; m.add(dot);
      }
    });
    const base = body.o.parent, hp0 = head.p0.clone().applyQuaternion(body.q0).add(body.p0);   // head pivot in the robot frame
    const qh = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YZX');
    tickers.push((dt, t) => {
      const on = inSF(); w = ease(w, focus ? 1 : 0, dt); amb = ease(amb, on && !focus && !STILL ? 1 : 0, dt, 1.2); T = STILL ? IXT(3.2) : t;
      if (w === 0 && amb === 0 && head.o.position.equals(head.p0)) return;
      // where the camera is, in the robot frame, from the head's pivot
      base.updateMatrixWorld(); const d = base.worldToLocal(_c.copy(camera.position)).sub(hp0);
      const lookY = clamp(Math.atan2(-d.z, d.x), -1.0, 1.0), lookP = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -.3, .35);
      const yaw = w * lookY + amb * .35 * Math.sin(T * .37) * Math.sin(T * .11 + 1);
      const pitch = w * (lookP + .06 * Math.sin(T * 1.3)) + amb * .06 * Math.sin(T * .23);
      const tb = T - burst, b = tb > 0 && tb < 1.4 ? Math.sin(tb / 1.4 * Math.PI) : 0;   // a tap: a quick happy shake
      const roll = w * (.2 * Math.sin(T * .9) + .12 * b * Math.sin(T * 9)) + amb * .05 * Math.sin(T * .31);
      const byaw = clamp(yaw * .4, -.45, .45); setJ(body, byaw);
      eul.set(roll, yaw - byaw, pitch); head.o.quaternion.copy(head.q0).multiply(qh.setFromEuler(eul));
      head.o.position.copy(head.p0); head.o.position.y += (w * .0025 * Math.sin(T * 2.1) + w * .004 * b) ;
      // antennas: a lively flick every few seconds when focused (plus on a tap), a soft sway otherwise; mirrored left / right
      const ph = (T - t0) % 3.4, fl = w * (ph < 1 ? Math.sin(ph * Math.PI) : 0), wig = (.45 * fl + .6 * b) * Math.sin(T * 17) + (w * .15 + amb * .12) * Math.sin(T * 1.7);
      setJ(al, wig + w * .15); setJ(ar, -wig - w * .15);
      // rods: re-aim each one from its lower ball to its upper ball on the moved head
      head.o.updateMatrixWorld(true);
      for (const R of rods) { const cur = body.o.worldToLocal(R.e.getWorldPosition(_v)).sub(R.r.position).normalize(); R.r.quaternion.setFromUnitVectors(R.d0, cur).multiply(R.q0); }
    });
    instruments.ix_reachy = { hint, enter() { focus = true; t0 = T; if (STILL) w = 1; },
      leave() { focus = false; }, click() { if (ctx.focusKey() === 'ix_reachy') { burst = T; beep(660, .12, 'sine', .05); setTimeout(() => beep(880, .14, 'sine', .05), 120); } } };
  });

  // --- MicroDuck: when approached it looks at you, bobs on its knees, steps in place (left, right) and nods; the feet stay planted
  // (two-joint leg IK in the sagittal plane: hip pitch, knee, and the ankle keeps the foot flat). Never leaves its spot.
  whenNodes(['ix_duck', 'duck_trunk', 'duck_thigh_l'], () => {
    const trunk = J('duck_trunk'), hy = J('duck_head_yaw'), np_ = J('duck_neck'), hp = J('duck_neck_pitch'), hr = J('duck_head');
    const legs = ['l', 'r'].map(s => ({ hip: J('duck_thigh_' + s), knee: J('duck_shin_' + s), ank: J('duck_foot_' + s) })).filter(L => L.hip && L.knee && L.ank);
    if (!trunk) return;
    ctx.scene.updateMatrixWorld(true);
    const P = o => trunk.o.worldToLocal(o.getWorldPosition(new THREE.Vector3()));   // trunk frame (rest)
    for (const L of legs) {   // rest geometry of each leg in the trunk frame; n = the (parallel) pitch axis
      L.n = L.hip.ax.clone().applyQuaternion(L.hip.o.quaternion).normalize(); L.H = P(L.hip.o); L.K = P(L.knee.o); L.A = P(L.ank.o);
      L.ok = Math.abs(L.knee.ax.dot(L.n)) > .95 && Math.abs(L.ank.ax.dot(L.n)) > .95;
      const pr = v => v.clone().addScaledVector(L.n, -v.dot(L.n));
      L.u = pr(L.A.clone().sub(L.H)); L.t = pr(L.K.clone().sub(L.H)); L.s = pr(L.A.clone().sub(L.K)); L.l1 = L.t.length(); L.l2 = L.s.length();
      L.phi0 = sang(L.u, L.t, L.n); L.sk = [L.hip, L.knee, L.ank].map(j => Math.sign(j.ax.dot(L.n)) || 1);
    }
    const up = new THREE.Vector3(0, 1, 0);
    function leg(L, lift) {   // ankle moved by lift (trunk frame, along up) relative to the hip; returns joint offsets about n
      if (!L.ok) return;
      const u1 = L.u.clone().addScaledVector(up, lift), D = clamp(u1.length(), Math.abs(L.l1 - L.l2) + 1e-4, L.l1 + L.l2 - 1e-4);
      const phi = Math.sign(L.phi0) * Math.acos(clamp((L.l1 * L.l1 + D * D - L.l2 * L.l2) / (2 * L.l1 * D), -1, 1));
      const tN = u1.clone().normalize().applyAxisAngle(L.n, phi).multiplyScalar(L.l1);       // new thigh vector
      const a = sang(L.t, tN, L.n), sN = L.s.clone().applyAxisAngle(L.n, a), b = sang(sN, u1.clone().sub(tN), L.n);
      setJ(L.hip, a * L.sk[0]); setJ(L.knee, b * L.sk[1]); setJ(L.ank, -(a + b) * L.sk[2]);
    }
    let w = 0, focus = false, td = 0, hop = -9;
    const camL = new THREE.Vector3(), fw = new THREE.Vector3(), ax = new THREE.Vector3(), pv = new THREE.Vector3(), pq = new THREE.Quaternion();
    tickers.push((dt, t) => {
      w = ease(w, focus ? 1 : 0, dt, 3); if (w === 0 && trunk.o.position.equals(trunk.p0)) return;
      td += dt; const T = STILL ? IXT(2.6) : td, c = T % 8.5;
      const env = (a, b, x) => sm((x - a) / .35) * (1 - sm((x - b) / .35));   // soft on/off window
      const bobs = .5 - .5 * Math.cos(Math.PI * 2 * clamp(c / .9, 0, 2)) + (.5 - .5 * Math.cos(Math.PI * 2 * clamp((c - 7.2) / .9, 0, 1)));
      const hk = T - hop, hopB = hk > 0 && hk < .9 ? Math.sin(hk / .9 * Math.PI) : 0;
      const drop = w * (.011 * bobs + .016 * hopB);                                            // trunk lowers, knees bend
      const stepL = w * .022 * Math.sin(Math.PI * clamp((c - 2.2) / .8, 0, 1)), stepR = w * .022 * Math.sin(Math.PI * clamp((c - 3.3) / .8, 0, 1));
      trunk.o.position.copy(trunk.p0); trunk.o.position.y -= drop;
      legs.forEach((L, i) => leg(L, drop + (i === 0 ? stepL : stepR)));
      // head: look at the camera with the yaw joint, nod with the head pitch, a curious roll
      if (hy) {
        const par = hy.o.parent; par.updateMatrixWorld(true); par.getWorldQuaternion(pq); hy.o.getWorldPosition(pv);
        ax.copy(hy.ax).applyQuaternion(hy.q0).applyQuaternion(pq).normalize(); fw.set(1, 0, 0).applyQuaternion(pq);
        const look = clamp(sang(fw, camL.copy(camera.position).sub(pv), ax), -.9, .9);
        setJ(hy, w * (look * env(.2, 6.8, c) + .1 * Math.sin(T * 1.1)));
      }
      const nod = env(4.4, 5.6, c) * .22 * Math.sin((c - 4.4) * Math.PI * 2 / .6);
      setJ(hp, w * (nod - .06 * bobs)); setJ(np_, w * .05 * Math.sin(T * .8));
      setJ(hr, w * (.22 * env(5.6, 7.0, c) * Math.sin((c - 5.6) * 2.2) + .15 * hopB * Math.sin(T * 14)));
    });
    instruments.ix_duck = { hint, enter() { focus = true; td = 0; if (STILL) w = 1; }, leave() { focus = false; },
      click() { if (ctx.focusKey() === 'ix_duck') { hop = STILL ? IXT(2.6) : td; beep(520, .08, 'square', .03); setTimeout(() => beep(780, .1, 'square', .03), 90); } } };
  });

  // --- SO-100 arm: a wave toward you, then a pick-and-place on the free strip of bench beside the optics breadboard (left of the
  // arm, away from the optics, the mug and the tools), then back to its rest pose. Joint-space keyframes, smoothstep in between,
  // inside the URDF limits (lim extras); checked offline with the URDF forward kinematics: the gripper stays above 0.16 m (model
  // units, 0.19 m in the room) whenever it is over the breadboard, 0.13 m near the mug, and comes down to 2 cm above the bench only on
  // the free strip (offline check: every 50 ms of the loop, camera pan -1.2 and 0.9, no joint past its URDF limit).
  whenNodes(['ix_arm', 'so100_shoulder'], () => {
    const names = ['shoulder', 'upper_arm', 'lower_arm', 'wrist', 'gripper', 'jaw'], js = names.map(n => J('so100_' + n));
    if (js.some(j => !j)) return;
    // [time s, pan, lift, elbow, wrist flex, wrist roll, gripper] offsets from rest; 'C' = turn toward the camera
    const R = [0, 0, 0, 0, 0, 0], UP = ['C', .6, -.3, -1.4, 0, 0], CARRY = [.4, -.2, -.6, 0], PICK = [.8, .5, -.7, 0];
    const PA = -1.50, PB = -1.17;   // pan offsets of the pick and the place spots (gripper 70 and 52 degrees right of +x, clear of the mug and the board)
    const K = [[0, ...R], [1.3, ...UP], [1.6, ...UP], [3.6, ...UP], [4.8, PA, ...CARRY, .3], [5.9, PA, ...PICK, .3], [6.5, PA, ...PICK, -.55],
      [7.5, PA, ...CARRY, -.55], [8.5, PB, ...CARRY, -.55], [9.5, PB, ...PICK, -.55], [10.1, PB, ...PICK, .3], [11.0, PB, ...CARRY, .3], [12.6, ...R], [15, ...R]];
    let w = 0, focus = false, ta = 0, camPan = 0;
    const pq = new THREE.Quaternion(), pv = new THREE.Vector3(), ax = new THREE.Vector3(), fw = new THREE.Vector3();
    tickers.push((dt, t) => {
      w = ease(w, focus ? 1 : 0, dt, 3); if (w === 0 && js.every(j => j.o.quaternion.equals(j.q0))) return;
      ta += dt; const c = (STILL ? IXT(6.0) : ta) % 15;
      if (c < 1.3 || STILL) {   // pan toward the camera for the wave (any pan is clear at that height)
        const s = js[0], par = s.o.parent; par.updateMatrixWorld(true); par.getWorldQuaternion(pq); s.o.getWorldPosition(pv);
        ax.copy(s.ax).applyQuaternion(s.q0).applyQuaternion(pq).normalize(); fw.set(1, 0, 0).applyQuaternion(pq);
        camPan = clamp(sang(fw, _v.copy(camera.position).sub(pv), ax) - .26 - .5, -1.2, .9);   // rest gripper points 15 degrees left of +x; 30 degrees off the camera so the wave reads in profile
      }
      let i = 0; while (i < K.length - 2 && K[i + 1][0] <= c) i++;
      const A = K[i], B = K[i + 1], f = sm((c - A[0]) / (B[0] - A[0]));
      const val = (k) => { const a = A[k] === 'C' ? camPan : A[k], b = B[k] === 'C' ? camPan : B[k]; return a + (b - a) * f; };
      const wave = c > 1.6 && c < 3.6 ? Math.sin((c - 1.6) / 2 * Math.PI) : 0;
      const q = [val(1), val(2), val(3), val(4) + .32 * wave * Math.sin((c - 1.6) * 7), val(5) + .3 * wave * Math.sin((c - 1.6) * 3.5), val(6) + .35 * wave * (.5 + .5 * Math.sin((c - 1.6) * 6))];
      js.forEach((j, k) => setJ(j, w * q[k]));
    });
    instruments.ix_arm = { hint, enter() { focus = true; ta = 0; if (STILL) w = 1; }, leave() { focus = false; },
      click() { if (ctx.focusKey() === 'ix_arm' && ta % 15 > 12.6) { ta = 0; beep(990, .06, 'square', .025); } } };   // tap again once it is back at rest
  });

  // ------------------------------------------------------------------ v1k follow-up: the allen keys (sf_allen_keys) back on the bench
  // Scenes baked before the fix in corner3.py left them hanging over the bench's front edge (half above the floor). If any corner of
  // their footprint misses the bench top below it, they are moved (viewer side only) to the spot the fixed build uses: lengthwise
  // along the bench at (0.475, 2.48) in the bench's own frame (the pre-move corner-3 frame: bench_sf's node frame), on the top
  // (0.86 m). A no-op once the geometry is fixed (all four corners then land on the bench).
  whenNodes(['sf_allen_keys', 'bench_sf'], () => {
    const keys = node('sf_allen_keys'), bench = node('bench_sf'); if (!keys || !bench) return;
    scene.updateMatrixWorld(true);
    const benchMeshes = []; bench.traverse(m => { if (m.isMesh) benchMeshes.push(m); });
    const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    const onTop = () => {
      const b = new THREE.Box3().setFromObject(keys), i = .003;
      return [[b.min.x + i, b.min.z + i], [b.max.x - i, b.min.z + i], [b.min.x + i, b.max.z - i], [b.max.x - i, b.max.z - i]].every(([x, z]) => {
        rc.set(new THREE.Vector3(x, b.max.y + .05, z), down); const h = rc.intersectObjects(benchMeshes, false)[0];
        return h && Math.abs(h.point.y - b.min.y) < .006; });
    };
    if (onTop()) return;
    const target = bench.localToWorld(new THREE.Vector3(0.475, 0.86, -2.48));
    const q = bench.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2));
    const Mw = new THREE.Matrix4().compose(target, q, keys.getWorldScale(new THREE.Vector3()));
    keys.matrix.copy(keys.parent.matrixWorld.clone().invert().multiply(Mw)); keys.matrix.decompose(keys.position, keys.quaternion, keys.scale);
    keys.updateMatrixWorld(true);
    // lift it so its lowest point rests on the top
    const b = new THREE.Box3().setFromObject(keys); rc.set(new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y + .05, (b.min.z + b.max.z) / 2), down);
    const h = rc.intersectObjects(benchMeshes, false)[0]; if (h) { keys.position.y += h.point.y - b.min.y + .0005; keys.updateMatrixWorld(true); }
    window.__sf = Object.assign(window.__sf ?? {}, { allenMoved: true });
  });

  // ------------------------------------------------------------------ v1k: the Hugging Face neon sign (ix_hf_neon)
  // Colour note: the composer's OutputPass applies ACES to everything (toneMapped:false does not exempt a material there) and ACES
  // turns bright yellow to cream-white; then the San Francisco grade (gamma 1.32) follows. The values below were solved through that
  // chain (ACES fit + sRGB + grade) for the HF yellow family on screen: body (1.8, 0.7, 0) shows as about (0.98, 0.80, 0.27).
  // Each tube: a shader that is the saturated colour across the tube with only a thin hot core where the eye looks straight at it,
  // a back-face halo sleeve (normal-blended, stays coloured over the sunny seat) and the viewer-side glow: blurred logo lines on the
  // acrylic, a broad soft patch on the seat front behind the sign and a pool on the floor in front (additive, they switch off with
  // the sign; the baked spill stays). Tap the focused sign: off / on (an 80 ms fade).
  whenNodes(['ix_hf_neon', 'hf_neon_tube_y'], async () => {
    const root = node('ix_hf_neon'); if (!root) return;
    const V3 = (...a) => new THREE.Vector3(...a);
    const BODY = { y: V3(1.8, 0.7, 0.0), w: V3(0.05, 0.85, 3.6), r: V3(2.2, 0.02, 0.22) };
    const CORE = { y: V3(5.0, 2.6, 0.5), w: V3(2.2, 3.0, 5.0), r: V3(5.0, 1.0, 1.4) };
    const OFF = { y: V3(0.42, 0.40, 0.31), w: V3(0.40, 0.41, 0.42), r: V3(0.42, 0.36, 0.36) };
    const VS = 'varying vec3 vN, vV; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }';
    const parts = [], tubeMeshes = [];   // collected first: the sleeves added below are children of the tubes and must not be visited
    for (const k of ['y', 'w', 'r']) node('hf_neon_tube_' + k)?.traverse(m => { if (m.isMesh) tubeMeshes.push([k, m]); });
    for (const [k, m] of tubeMeshes) {
      const u = { uB: { value: BODY[k] }, uC: { value: CORE[k] }, uO: { value: OFF[k] }, uL: { value: 1 } };
      m.material = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS,
        fragmentShader: 'uniform vec3 uB, uC, uO; uniform float uL; varying vec3 vN, vV; void main() { float d = abs(dot(normalize(vN), normalize(vV))); vec3 lit = mix(uB * (.75 + .25 * d), uC, smoothstep(.86, .99, d)); vec3 off = uO * (.55 + .45 * d); gl_FragColor = vec4(mix(off, lit, uL), 1.0); }' });
      const g = m.geometry.clone(), gp = g.attributes.position, gn = g.attributes.normal, dr = .011;
      for (let i = 0; i < gp.count; i++) gp.setXYZ(i, gp.getX(i) + gn.getX(i) * dr, gp.getY(i) + gn.getY(i) * dr, gp.getZ(i) + gn.getZ(i) * dr);
      const hu = { uC: { value: BODY[k] }, uL: { value: 1 } };
      const halo = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: hu, vertexShader: VS, transparent: true, depthWrite: false, side: THREE.BackSide,
        fragmentShader: 'uniform vec3 uC; uniform float uL; varying vec3 vN, vV; void main() { float d = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uC, .62 * pow(d, 1.6) * uL); }' }));
      halo.renderOrder = 6; halo.raycast = () => {}; m.add(halo);
      parts.push({ u, hu });
    }
    for (const [n, c, o] of [['hf_neon_clips', '#e6ecee', .16], ['hf_neon_caps', '#d9d4c2', 1]]) node(n)?.traverse(m => { if (m.isMesh) m.material = new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o >= 1 }); });
    const acr = [];
    node('hf_neon_backing')?.traverse(m => { if (!m.isMesh) return;
      const edge = /edge/.test(m.material?.name ?? '');
      const mat = new THREE.MeshBasicMaterial({ color: edge ? '#dfe6e8' : '#eef4f6', transparent: true, opacity: edge ? .5 : .05, depthWrite: false });
      m.material = mat; m.renderOrder = 5; acr.push([mat, edge]); });
    // viewer-side glow: canvas planes in the panel frame (extras neon_panel), on the seat front behind and on the floor in front
    const glows = [];
    try {
      const P = JSON.parse(root.userData?.neon_panel ?? 'null'), D = await (await fetch(new URL('./sf/hf_neon_paths.json', import.meta.url))).json();
      if (P) {
        const ex = V3(...P.ex), ey = V3(...P.ey), ez = V3(...P.ez), n = V3(...(P.n ?? P.ez)), up = V3(0, 1, 0), O = V3(...P.o);
        const xs = D.strokes.flatMap(s => s.p.map(q => q[0])), ys = D.strokes.flatMap(s => s.p.map(q => q[1]));
        const col = { y: '255,150,0', w: '80,150,255', r: '255,20,70' };
        const lines = (g, X, Y, passes) => { g.lineCap = 'round'; g.lineJoin = 'round';
          for (const [lw, a, blur] of passes) for (const s of D.strokes) { g.strokeStyle = `rgba(${col[s.k]},${a})`; g.lineWidth = lw; g.filter = `blur(${blur}px)`; g.beginPath();
            s.p.forEach((q, i) => i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1]))); if (s.c) g.closePath(); g.stroke(); }
          g.filter = 'none'; };
        const plane = (C, w, h, c, bx, by, bz, mode, op) => {
          const tex = new THREE.CanvasTexture(C.c); tex.colorSpace = THREE.SRGBColorSpace;
          const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: mode, opacity: op });
          const me = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); me.raycast = () => {}; me.renderOrder = 5;
          me.matrix.makeBasis(bx, by, bz).setPosition(c); me.matrixAutoUpdate = false; scene.add(me); glows.push([m, op]); return me;
        };
        // 1) on the acrylic: the lines blurred (normal blending: a coloured haze in the clear sheet)
        { const mg = .08, x0 = Math.min(...xs) - mg, x1 = Math.max(...xs) + mg, y0 = Math.min(...ys) - mg, y1 = Math.max(...ys) + mg;
          const Wc = 512, Hc = Math.round(512 * (y1 - y0) / (x1 - x0)), C = makeCanvas(Wc, Hc);
          lines(C.g, x => (x - x0) / (x1 - x0) * Wc, y => (y1 - y) / (y1 - y0) * Hc, [[30, .22, 22], [12, .4, 7]]);
          const c = O.clone().addScaledVector(ex, (x0 + x1) / 2 * P.k).addScaledVector(ey, (y0 + y1) / 2 * P.k + P.yb).addScaledVector(ez, .002);
          plane(C, (x1 - x0) * P.k, (y1 - y0) * P.k, c, ex, ey, ez, THREE.NormalBlending, .9); }
        // 2) on the seat front behind (a vertical plane `gap` behind the base, up to the board): broad warm light of the drawing
        { const mg = .35, x0 = Math.min(...xs) - mg, x1 = Math.max(...xs) + mg, y0 = Math.min(...ys) - .05, y1 = Math.max(...ys) + .2;
          const Wc = 256, Hc = Math.round(256 * (y1 - y0) / (x1 - x0)), C = makeCanvas(Wc, Hc), X = x => (x - x0) / (x1 - x0) * Wc, Y = y => (y1 - y) / (y1 - y0) * Hc;
          lines(C.g, X, Y, [[26, .16, 26], [10, .22, 10]]);
          const gr = C.g.createRadialGradient(X(0), Y(-.05), 0, X(0), Y(-.05), Wc * .5); gr.addColorStop(0, 'rgba(255,150,0,.62)'); gr.addColorStop(1, 'rgba(255,130,0,0)');
          C.g.fillStyle = gr; C.g.fillRect(0, 0, Wc, Hc);
          const h = Math.min((y1 - y0) * P.k, (P.seat_h ?? .44) - .06), w = (x1 - x0) * P.k, nx = n.clone().normalize(), bx = ex.clone().addScaledVector(nx, -ex.dot(nx)).normalize();
          const c = O.clone().addScaledVector(nx, -(P.gap ?? .12) + .006).addScaledVector(ex, (x0 + x1) / 2 * P.k); c.y = .06 + h / 2;
          // the canvas maps y0..y1 of the drawing; squeeze it into the visible board height (the light is soft, the exact fit does not matter)
          plane(C, w, h, c, bx, up, nx, THREE.AdditiveBlending, 1.0); }
        // 3) a pool of light on the floor in front of the sign
        { const C = makeCanvas(256, 128), g = C.g, gr = g.createRadialGradient(128, 34, 0, 128, 34, 128);
          gr.addColorStop(0, 'rgba(255,150,0,.7)'); gr.addColorStop(.45, 'rgba(255,135,0,.26)'); gr.addColorStop(1, 'rgba(255,110,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
          const nx = n.clone().normalize(), bx = ex.clone().addScaledVector(nx, -ex.dot(nx)).normalize(), w = (Math.max(...xs) - Math.min(...xs)) * P.k * 1.7, d = .55;
          const c = O.clone().addScaledVector(nx, d / 2 - .06); c.y = .0025;
          plane(C, w, d, c, bx, nx.clone().negate(), up, THREE.AdditiveBlending, .8); }
      }
    } catch (e) { console.warn('neon glow', e); }
    let on = true, L = 1;
    function apply(l) {
      for (const p of parts) { p.u.uL.value = l; p.hu.uL.value = l; }
      for (const [m, edge] of acr) if (edge) m.color.setRGB(.87 + .5 * l, .9 + .2 * l, .91 - .3 * l);
      for (const [m, op] of glows) m.opacity = op * l;
    }
    tickers.push((dt, t) => {
      const target = on ? 1 : 0;   // v1k follow-up (owner): a clean switch, an 80 ms fade, no flicker
      L = STILL ? target : L + Math.sign(target - L) * Math.min(Math.abs(target - L), dt / .08);
      apply(L);
    });
    const toggle = () => { on = !on; };
    ctx.FOCUS_VIEW.ix_hf_neon = { dist: 1.1, up: .3, yaw: -.32 };   // from the MicroDuck side: the bench leg is on the other
    instruments.ix_hf_neon = { hint: 'Tap the sign to switch it off and on. Esc or tap elsewhere to step back.',
      click() { if (ctx.focusKey() === 'ix_hf_neon') toggle(); } };
    window.__sf = Object.assign(window.__sf ?? {}, { neon: v => { on = !!v; L = on ? 1 : 0; apply(L); return on; } });
  });

  // ------------------------------------------------------------------ v1k: the laptop (ix_laptop_sf): a small macOS-style desktop
  // laptop_sf_screen (0..1 UVs) gets a canvas drawn like a Mac desktop: menu bar, wallpaper, dock, windows with traffic lights,
  // title bars and a z-order. Four apps, their lists in web/content.json "sf" (the owner edits them there):
  //   Terminal  : the pip-install session of our libraries (types on its own, also in the room view)
  //   Libraries : a card grid of the libraries; a tap selects one (the card's link follows it) and opens its GitHub page
  //   Hub       : a browser window with a huggingface.co page (Models / Datasets / Spaces tabs, real public repos); a tap opens it
  //   Videos    : public talks with thumbnails (web/media/sf/videos/); a tap opens the video
  // Away from it the desktop shows the terminal typing in front of the Hub. In the close-up (the screen fills the frame) everything
  // is tappable: dock icons open / bring apps forward, traffic lights close / minimise / zoom, title bars drag the windows (mouse or
  // finger). Links open with window.open inside the tap (pointer up), so popup blockers let them through.
  // Test hooks: window.__sf.lapOpen(app), lapSelect(i), lapTab(kind), lapMode(), lapTap(x, y) (canvas pixels).
  whenNodes(['ix_laptop_sf', 'laptop_sf_screen'], () => {
    const mesh = node('laptop_sf_screen'); if (!mesh) return;
    // Layout units: a 1536 x 984 desktop. The canvas itself is sized for what it covers on the device (v1k follow-up, owner: "a bit
    // blurry"; measured at devicePixelRatio 2: the screen covered 1.34 device px per canvas px in the close-up, so the texture was
    // magnified, and trilinear mipmapping softened it further). Room view: 1024 px wide, mipmapped (it is small there). Close-up: as
    // wide as the screen's device pixels (768..2560), drawn directly at that scale (text rasterised at its final size), LinearFilter,
    // no mipmaps, maximum anisotropy.
    const W = 1536, H = 984, S = makeCanvas(1024, 656), g = S.g; paintMesh(mesh, S.c); const tex = mesh.material.map;
    const maxAniso = ctx.renderer?.capabilities?.getMaxAnisotropy?.() ?? 8; tex.anisotropy = maxAniso;
    let KX = S.c.width / W;   // canvas px per layout unit
    function setRes(cw, mips) {
      cw = Math.round(Math.min(2560, Math.max(768, cw))); const ch = Math.round(cw * H / W);
      if (cw === S.c.width && mips === tex.generateMipmaps) return;
      S.c.width = cw; S.c.height = ch; KX = cw / W;
      tex.dispose(); tex.generateMipmaps = mips; tex.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true; dirty = true;
    }
    mesh.material.color.setScalar(.9);   // the display's whites stay just under the bloom threshold (a white page bloomed into a haze)
    const SF = ctx.CONTENT.sf ?? {};
    const LIBS = SF.libraries ?? [];
    const HUB = SF.hub ?? [];
    const VIDS = SF.videos ?? [];
    const FONT = '-apple-system,"SF Pro Text","Helvetica Neue",Helvetica,Arial,sans-serif', MONO = '"SF Mono","IBM Plex Mono",Menlo,Consolas,monospace';
    const media = f => new URL('../media/sf/' + f, import.meta.url).href;
    const img = src => { const i = new Image(); i.onload = () => { dirty = true; }; i.src = src; return i; };
    const LOGO = img(media('hf-logo.png'));
    const THUMBS = VIDS.map(v => img(media('videos/' + v.thumb)));
    const open = url => { try { window.open(url, '_blank', 'noopener'); } catch (e) { } };
    const cardLink = L => { const a = document.querySelector('#card a'); if (!a) return; L = L ?? ctx.CONTENT.cards?.ix_laptop_sf?.link; if (L) { a.href = L.url; a.textContent = L.label; a.style.display = ''; } };
    let dirty = true, focused = false, acc = 0, T = 0;
    // ---------------- drawing helpers
    const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
    const txt = (s, x, y, size, col, { w = 400, f = FONT, al = 'left', bl = 'alphabetic' } = {}) => { g.font = `${w} ${size}px ${f}`; g.fillStyle = col; g.textAlign = al; g.textBaseline = bl; g.fillText(s, x, y); };
    const wrapT = (s, maxW, size, w = 400, f = FONT) => { g.font = `${w} ${size}px ${f}`; const out = []; let line = ''; for (const wd of s.split(' ')) { const t = line ? line + ' ' + wd : wd; if (g.measureText(t).width > maxW && line) { out.push(line); line = wd; } else line = t; } if (line) out.push(line); return out; };
    const clip = (s, maxW, size, w = 400, f = FONT) => { g.font = `${w} ${size}px ${f}`; if (g.measureText(s).width <= maxW) return s; while (s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s + '…'; };
    const hues = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
    // wallpaper: cached (a soft Sonoma-like gradient with two glows and the hugging face faintly in the corner)
    const WP = makeCanvas(W, H); { const w = WP.g, gr = w.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, '#1d2b64'); gr.addColorStop(.45, '#5a3f8f'); gr.addColorStop(.75, '#c7608a'); gr.addColorStop(1, '#f6a55a'); w.fillStyle = gr; w.fillRect(0, 0, W, H);
      for (const [x, y, r, c] of [[.25, .35, .5, 'rgba(120,180,255,.35)'], [.8, .75, .45, 'rgba(255,210,30,.28)'], [.6, .15, .35, 'rgba(255,120,180,.22)']]) {
        const rg = w.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * W); rg.addColorStop(0, c); rg.addColorStop(1, 'rgba(0,0,0,0)'); w.fillStyle = rg; w.fillRect(0, 0, W, H); } }
    const WP2 = makeCanvas(W, H); { const w = WP2.g, gr = w.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#05070f'); gr.addColorStop(1, '#1b2448'); w.fillStyle = gr; w.fillRect(0, 0, W, H);
      let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 260; i++) { w.fillStyle = `rgba(255,255,255,${.25 + .6 * rnd()})`; w.fillRect(rnd() * W, rnd() * H * .8, 1.5 + rnd() * 1.5, 1.5 + rnd() * 1.5); } }
    const WP3 = makeCanvas(W, H); { const w = WP3.g, gr = w.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#ffd21e'); gr.addColorStop(1, '#ff9d00'); w.fillStyle = gr; w.fillRect(0, 0, W, H); }
    const WALLS = [WP, WP2, WP3]; let wpIdx = 0, darkBar = false;
    // ---------------- windows
    const MB = 36, DOCK = 104, AREA = { x: 0, y: MB, w: W, h: H - MB - DOCK };
    // phone mode (focused on a portrait screen): the desktop is drawn at 1.9x (a virtual 808 x 518 desktop), one app at a time,
    // maximised, so text stays readable at a phone's width; taps are converted back. Desktop / room view: 1x, free windows.
    let SC = 1, VW = W, VH = H;
    const phoneMode = () => focused && camera.aspect < 1;
    const rectOf = id => SC > 1 ? { x: 6, y: MB + 6, w: VW - 12, h: VH - MB - DOCK - 12 } : WIN[id];
    const APPS = { terminal: 'Terminal', libraries: 'Libraries', hub: 'Hugging Face – Hub', videos: 'Talks', about: 'About This Mac', trash: 'Trash' };
    const WIN = {
      terminal: { x: 54, y: 66, w: 800, h: 500, open: true },
      libraries: { x: 250, y: 96, w: 980, h: 640, open: false },
      hub: { x: 470, y: 58, w: 1020, h: 790, open: true },
      videos: { x: 160, y: 80, w: 1000, h: 760, open: false },
      about: { x: 478, y: 170, w: 580, h: 420, open: false },
      trash: { x: 560, y: 260, w: 520, h: 300, open: false },
    };
    const SCROLL = {}, MAXS = {};
    // easter eggs (owner: "a couple of easter eggs, like more menus when clicking on things"): menu-bar drop-downs, a desktop context
    // menu (right click or long press), About This Mac, a Trash, notifications, sleep, extra terminal commands, bouncing dock icons
    let menu = null, toast = null, asleep = false, desk = [], downTS = 0, ctxDone = false; const bounce = {};
    const say = (title, text) => { toast = { title, text, t: T }; dirty = true; };
    const FORTUNES = ['Open source is how the field moves forward together.', 'Small models, big ideas.', 'If it is not on the Hub, did it really happen?',
      'Give away the recipes, not just the models.', 'The best dataset is the one you actually looked at.', 'Release early, release often, write the playbook after.'];
    let fi = 0; const fortune = () => FORTUNES[fi++ % FORTUNES.length];
    let Z = ['hub', 'terminal'], hubTab = 'models', libSel = -1, vidSel = -1;
    const front = () => Z.at(-1);
    function raise(id) { if (!WIN[id].open) bounce[id] = T; WIN[id].open = true; Z = Z.filter(k => k !== id).concat(id); dirty = true; }
    function closeWin(id) { WIN[id].open = false; Z = Z.filter(k => k !== id); dirty = true; }
    function zoomWin(id) { if (SC > 1) return; const w = WIN[id]; if (w.prev) { Object.assign(w, w.prev); w.prev = null; } else { w.prev = { x: w.x, y: w.y, w: w.w, h: w.h }; Object.assign(w, { x: 8, y: MB + 8, w: W - 16, h: AREA.h - 16 }); } dirty = true; }
    // ---------------- terminal session
    const PROMPT = '~ % ', SIZES = [11.6, 0.6, 1.9, 0.4, 0.3, 0.2, 0.9];
    const script = [];
    LIBS.forEach((L, i) => { const l = L.pip; script.push([PROMPT + 'pip install ' + l, 'cmd']); script.push(['Collecting ' + l, 'out']);
      script.push([`  Downloading ${l} (${(SIZES[i] ?? 1).toFixed(1)} MB)`, 'out']); script.push([SIZES[i] ?? 1, 'bar']); script.push(['Successfully installed ' + l, 'ok']); });
    script.push([PROMPT + `python -c "from transformers import pipeline; print(pipeline('sentiment-analysis')('We love open source!'))"`, 'cmd']);
    script.push([`[{'label': 'POSITIVE', 'score': 0.9998}]`, 'ok']);
    const cost = ([tx, k]) => k === 'cmd' ? tx.length - PROMPT.length + 6 : k === 'bar' ? 14 : 3;
    let total = script.reduce((n, x) => n + cost(x), 0);
    const EXTRA = [['whoami', () => 'thom: physicist, then patent attorney, now building open-source AI'], ['fortune', fortune],
      ['ls ~/projects', () => 'transformers  datasets  lerobot  reachy-mini  bigscience  secret-robot-idea.md'],
      ['cat secret-robot-idea.md', () => 'It is open source. Not much of a secret.'], ['uptime', () => 'up since 2017, load average: open, source, everything'],
      ['sudo make me a sandwich', () => 'Okay. LeRobot is on it, give it a few more demonstrations.'], ['python -c "import this"', () => 'Beautiful is better than ugly. Open is better than closed.'],
      ['fortune', fortune]];
    let xi = 0;
    function termExtra() { const [c, f] = EXTRA[xi++ % EXTRA.length]; script.push([PROMPT + c, 'cmd'], [f(), 'out']); total = script.reduce((n, x) => n + cost(x), 0); hold = 0; dirty = true; }
    let chars = STILL ? total : 0, hold = 0;
    function drawTerminal(x, y, w, h, R) {
      R?.push({ x, y, w, h, tap: () => { if (chars < total) chars = total; else termExtra(); } });
      g.fillStyle = '#1b1d22'; g.fillRect(x, y, w, h);
      let left = chars; const shown = [];
      for (const it of script) { if (left <= 0) break; const c = cost(it); shown.push([it, Math.min(1, left / c)]); left -= c; }
      const lh = 31, n = Math.floor((h - 24) / lh), rows = shown.slice(Math.max(0, shown.length - n)); let yy = y + 34;
      for (const [[tx, k], f] of rows) {
        if (k === 'cmd') { const s = tx.slice(PROMPT.length, PROMPT.length + Math.floor((tx.length - PROMPT.length) * Math.min(1, f * 1.1)));
          txt(PROMPT, x + 18, yy, 21, '#ffd21e', { f: MONO, w: 600 }); g.font = `600 21px ${MONO}`; const pw = g.measureText(PROMPT).width; txt(clip(s, w - 40 - pw, 21, 400, MONO), x + 18 + pw, yy, 21, '#e8eaed', { f: MONO }); }
        else if (k === 'bar') { g.font = `400 21px ${MONO}`; const nb = 28, kk = Math.round(nb * f), a = '━'.repeat(kk), b = '━'.repeat(nb - kk);
          txt(a, x + 40, yy, 21, '#ff9d00', { f: MONO }); txt(b, x + 40 + g.measureText(a).width, yy, 21, '#3c4048', { f: MONO }); txt(` ${(tx * f).toFixed(1)}/${tx.toFixed(1)} MB`, x + 40 + g.measureText(a + b).width, yy, 21, '#8bd06a', { f: MONO }); }
        else txt(clip(tx, w - 36, 21, 400, MONO), x + 18, yy, 21, k === 'ok' ? '#8bd06a' : '#aab0ba', { f: MONO });
        yy += lh;
      }
      if (Math.floor(T * 2) % 2 === 0) { g.fillStyle = '#e8eaed'; g.fillRect(x + 18, Math.min(yy - 22, y + h - 30), 12, 24); }
    }
    // ---------------- libraries
    function drawLibraries(x, y, w, h, R) {
      g.fillStyle = '#f5f5f7'; g.fillRect(x, y, w, h);
      // sidebar
      const side = w > 900 ? 190 : 0;
      if (side) { g.fillStyle = '#e9e8ee'; g.fillRect(x, y, 190, h); }
      if (side) txt('Favourites', x + 18, y + 34, 15, '#8a8a92', { w: 600 });
      if (side) ['Hugging Face', 'Libraries', 'Datasets', 'Robots'].forEach((s, i) => { if (i === 1) { g.fillStyle = 'rgba(0,0,0,.08)'; rr(x + 8, y + 50 + i * 36, 174, 32, 7); g.fill(); } txt(s, x + 22, y + 72 + i * 36, 18, '#2a2a30'); });
      const gx = x + side + 20, gw = w - side - 38, cols = w > 700 ? 3 : 2, cw = (gw - (cols - 1) * 16) / cols, ch = w > 900 ? 150 : 128;
      txt('Our open-source libraries', gx, y + 40, 24, '#1d1d1f', { w: 700 });
      txt('Tap one to open it on GitHub', gx, y + 66, 16, '#86868b');
      LIBS.forEach((L, i) => {
        const cx = gx + (i % cols) * (cw + 16), cy = y + 86 + Math.floor(i / cols) * (ch + 14);
        g.save(); g.shadowColor = 'rgba(0,0,0,.12)'; g.shadowBlur = 10; g.shadowOffsetY = 2; rr(cx, cy, cw, ch, 14); g.fillStyle = i === libSel ? '#fff6d6' : '#fff'; g.fill(); g.restore();
        if (i === libSel) { rr(cx, cy, cw, ch, 14); g.strokeStyle = '#ffb000'; g.lineWidth = 3; g.stroke(); }
        const hh = hues(L.name); const ig = g.createLinearGradient(cx + 16, cy + 16, cx + 72, cy + 72); ig.addColorStop(0, `hsl(${hh},70%,62%)`); ig.addColorStop(1, `hsl(${(hh + 40) % 360},70%,45%)`);
        rr(cx + 16, cy + 16, 56, 56, 13); g.fillStyle = ig; g.fill();
        if (i === 0 && LOGO.complete && LOGO.naturalWidth) g.drawImage(LOGO, cx + 20, cy + 20, 48, 48); else txt(L.name[0], cx + 44, cy + 56, 32, '#fff', { w: 700, al: 'center' });
        txt(L.name, cx + 86, cy + 42, 23, '#1d1d1f', { w: 700 });
        txt(clip('pip install ' + L.pip, cw - 100, 15, 400, MONO), cx + 86, cy + 66, 15, '#6e6e73', { f: MONO });
        wrapT(L.text, cw - 32, 16).slice(0, 3).forEach((s, j) => txt(s, cx + 16, cy + 98 + j * 20, 16, '#3a3a3f'));
        R.push({ x: cx, y: cy, w: cw, h: ch, tap: () => { libSel = i; cardLink({ label: L.url.replace('https://', ''), url: L.url }); open(L.url); beep(2200, .015, 'square', .03); dirty = true; } });
      });
      return y + 86 + Math.ceil(LIBS.length / cols) * (ch + 14);
    }
    // ---------------- hub (browser window with a huggingface.co page)
    function drawHub(x, y, w, h, R) {
      // browser toolbar
      g.fillStyle = '#ececf0'; g.fillRect(x, y, w, 50);
      txt('‹   ›', x + 20, y + 33, 24, '#9a9aa2');
      const url = 'huggingface.co/' + hubTab; rr(x + 110, y + 9, w - 220, 32, 9); g.fillStyle = '#fff'; g.fill(); txt(url, x + w / 2, y + 31, 17, '#3a3a3f', { al: 'center' });
      R.push({ x: x + 110, y: y + 9, w: w - 220, h: 32, tap: () => open('https://huggingface.co/' + hubTab) });
      // page
      const py = y + 50; g.fillStyle = '#fff'; g.fillRect(x, py, w, h - 50);
      g.fillStyle = '#fff'; g.fillRect(x, py, w, 62); g.fillStyle = '#eceef2'; g.fillRect(x, py + 61, w, 1);
      if (LOGO.complete && LOGO.naturalWidth) g.drawImage(LOGO, x + 22, py + 13, 36, 36);
      txt('Hugging Face', x + 66, py + 39, 21, '#0b0f19', { w: 700 });
      const wide = w > 900;
      if (wide) { rr(x + 230, py + 14, 250, 34, 8); g.fillStyle = '#f3f4f6'; g.fill(); txt('Search models, datasets, users…', x + 244, py + 37, 15, '#9ca3af'); }
      const nav = wide ? [['Models', 'models'], ['Datasets', 'datasets'], ['Spaces', 'spaces'], ['Docs', null], ['Pricing', null]] : [['Models', 'models'], ['Datasets', 'datasets'], ['Spaces', 'spaces']]; let nx = x + (wide ? 510 : 240);
      for (const [lab, k] of nav) { g.font = `500 17px ${FONT}`; const tw = g.measureText(lab).width; txt(lab, nx, py + 38, 17, k === hubTab ? '#0b0f19' : '#4b5563', { w: k === hubTab ? 700 : 500 });
        if (k) R.push({ x: nx - 8, y: py + 10, w: tw + 16, h: 40, tap: () => { hubTab = k; SCROLL.hub = 0; dirty = true; } }); nx += tw + 30; }
      // title + tabs
      const ty = py + 62; const label = { models: 'Models', datasets: 'Datasets', spaces: 'Spaces' }[hubTab];
      txt(label, x + 26, ty + 48, 28, '#0b0f19', { w: 700 });
      if (wide) txt({ models: 'Pretrained models, open to all', datasets: 'Open datasets for machine learning', spaces: 'Apps and demos built by the community' }[hubTab], x + 26, ty + 74, 16, '#6b7280');
      let tx = x + w - 360;
      for (const k of ['models', 'datasets', 'spaces']) { const on = k === hubTab; rr(tx, ty + 24, 104, 36, 18); g.fillStyle = on ? '#0b0f19' : '#f3f4f6'; g.fill();
        txt(k[0].toUpperCase() + k.slice(1), tx + 52, ty + 48, 16, on ? '#fff' : '#374151', { w: 600, al: 'center' }); R.push({ x: tx, y: ty + 24, w: 104, h: 36, tap: () => { hubTab = k; SCROLL.hub = 0; dirty = true; } }); tx += 114; }
      // repo cards, two columns
      const list = HUB.filter(r => r.kind === hubTab), cols = wide ? 2 : 1, cw = (w - 52 - 18 * (cols - 1)) / cols, ch = wide ? 96 : 62, gy = ty + (wide ? 96 : 76);
      list.forEach((r, i) => {
        const cx = x + 26 + (i % cols) * (cw + 18), cy = gy + Math.floor(i / cols) * (ch + 14);
        rr(cx, cy, cw, ch, 12); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#e5e7eb'; g.lineWidth = 1.5; g.stroke();
        const org = r.id.split('/')[0], hh = hues(org);
        if (hubTab === 'spaces') { const sg = g.createLinearGradient(cx, cy, cx + cw, cy + ch); sg.addColorStop(0, `hsla(${hh},80%,60%,.18)`); sg.addColorStop(1, `hsla(${(hh + 60) % 360},80%,60%,.10)`); rr(cx, cy, cw, ch, 12); g.fillStyle = sg; g.fill(); }
        g.beginPath(); g.arc(cx + 30, cy + 30, 14, 0, 7); g.fillStyle = `hsl(${hh},60%,55%)`; g.fill(); txt(org[0].toUpperCase(), cx + 30, cy + 36, 16, '#fff', { w: 700, al: 'center' });
        txt(clip(r.id, cw - (wide ? 70 : 300), 19, 600, MONO), cx + 54, cy + 36, 19, '#0b0f19', { w: 600, f: MONO });
        const tagT = (hubTab === 'spaces' ? '● Running · ' : hubTab === 'datasets' ? '▤ ' : '◆ ') + (r.tag ?? '');
        if (wide) txt(clip(tagT, cw - 40, 16, 400), cx + 54, cy + 64, 16, '#6b7280'); else txt(clip(tagT, 220, 15, 400), cx + cw - 16, cy + 36, 15, '#6b7280', { al: 'right' });
        R.push({ x: cx, y: cy, w: cw, h: ch, tap: () => { open('https://huggingface.co/' + (hubTab === 'models' ? '' : hubTab + '/') + r.id); beep(2200, .015, 'square', .03); } });
      });
      return gy + Math.ceil(list.length / cols) * (ch + 14);
    }
    // ---------------- videos
    function drawVideos(x, y, w, h, R) {
      g.fillStyle = '#0f0f12'; g.fillRect(x, y, w, h);
      txt('Talks', x + 28, y + 48, 30, '#fff', { w: 700 }); txt('Some of my public talks · tap one to watch it', x + 28, y + 76, 16, '#a1a1aa');
      const cols = w > 900 ? 3 : 2, gap = 18, cw = (w - 56 - (cols - 1) * gap) / cols, th = cw * 9 / 16 * (w > 900 ? 1 : .62), ch = th + 78;
      VIDS.forEach((v, i) => {
        const cx = x + 28 + (i % cols) * (cw + gap), cy = y + 100 + Math.floor(i / cols) * (ch + 16);
        g.save(); rr(cx, cy, cw, th, 12); g.clip(); const im = THUMBS[i];
        if (im?.complete && im.naturalWidth) { const ih = im.naturalWidth * th / cw; g.drawImage(im, 0, (im.naturalHeight - ih) / 2, im.naturalWidth, ih, cx, cy, cw, th); } else { g.fillStyle = '#27272a'; g.fillRect(cx, cy, cw, th); } g.restore();
        if (i === vidSel) { rr(cx, cy, cw, th, 12); g.strokeStyle = '#ffd21e'; g.lineWidth = 4; g.stroke(); }
        g.beginPath(); g.arc(cx + cw / 2, cy + th / 2, 30, 0, 7); g.fillStyle = 'rgba(0,0,0,.55)'; g.fill();
        g.beginPath(); g.moveTo(cx + cw / 2 - 9, cy + th / 2 - 14); g.lineTo(cx + cw / 2 + 15, cy + th / 2); g.lineTo(cx + cw / 2 - 9, cy + th / 2 + 14); g.closePath(); g.fillStyle = '#fff'; g.fill();
        wrapT(v.title, cw - 4, 18, 600).slice(0, 2).forEach((s, j) => txt(s, cx + 2, cy + th + 26 + j * 22, 18, '#f4f4f5', { w: 600 }));
        txt(`${v.venue} · ${v.year}`, cx + 2, cy + th + 72, 15, '#a1a1aa');
        R.push({ x: cx, y: cy, w: cw, h: ch, tap: () => { vidSel = i; open(v.url); beep(1800, .02, 'sine', .03); dirty = true; } });
      });
      return y + 100 + Math.ceil(VIDS.length / cols) * (ch + 16);
    }
    const DRAW = { terminal: drawTerminal, libraries: drawLibraries, hub: drawHub, videos: drawVideos, about: drawAbout, trash: drawTrash };
    // ---------------- dock icons
    function icon(id, x, y, s) {
      g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
      const gr = g.createLinearGradient(x, y, x, y + s);
      const C = { terminal: ['#3a3d45', '#15161a'], libraries: ['#6fb7ff', '#2f7fe0'], hub: ['#fff3c2', '#ffd21e'], videos: ['#ff6b6b', '#d72d3c'], trash: ['#eef0f3', '#c8ccd2'] }[id];
      gr.addColorStop(0, C[0]); gr.addColorStop(1, C[1]); rr(x, y, s, s, s * .23); g.fillStyle = gr; g.fill(); g.restore();
      if (id === 'terminal') { txt('>_', x + s * .18, y + s * .62, s * .38, '#8bd06a', { f: MONO, w: 700 }); }
      else if (id === 'libraries') { rr(x + s * .16, y + s * .3, s * .68, s * .46, s * .06); g.fillStyle = '#e8f3ff'; g.fill(); rr(x + s * .16, y + s * .24, s * .3, s * .12, s * .04); g.fill(); txt('{ }', x + s / 2, y + s * .66, s * .26, '#2f7fe0', { f: MONO, w: 700, al: 'center' }); }
      else if (id === 'hub') { if (LOGO.complete && LOGO.naturalWidth) g.drawImage(LOGO, x + s * .1, y + s * .1, s * .8, s * .8); }
      else if (id === 'trash') { g.strokeStyle = '#6b7280'; g.lineWidth = s * .04; rr(x + s * .3, y + s * .3, s * .4, s * .46, s * .05); g.stroke(); g.beginPath(); g.moveTo(x + s * .24, y + s * .28); g.lineTo(x + s * .76, y + s * .28); g.stroke();
        for (const k of [.42, .5, .58]) { g.beginPath(); g.moveTo(x + s * k, y + s * .38); g.lineTo(x + s * k, y + s * .68); g.stroke(); } }
      else { g.beginPath(); g.moveTo(x + s * .38, y + s * .28); g.lineTo(x + s * .72, y + s * .5); g.lineTo(x + s * .38, y + s * .72); g.closePath(); g.fillStyle = '#fff'; g.fill(); }
    }
    function drawAbout(x, y, w, h) {
      g.fillStyle = '#f5f5f7'; g.fillRect(x, y, w, h);
      if (LOGO.complete && LOGO.naturalWidth) g.drawImage(LOGO, x + w / 2 - 60, y + 22, 120, 120);
      txt('MacBook Pro', x + w / 2, y + 178, 28, '#1d1d1f', { w: 700, al: 'center' }); txt('Hugging Face Edition', x + w / 2, y + 204, 16, '#6e6e73', { al: 'center' });
      [['Chip', 'Huggy M∞, open weights'], ['Memory', 'enough for the whole Hub, almost'], ['Startup disk', 'transformers'], ['Serial number', '1910.01108'], ['macOS', 'Huggy 16']].forEach(([k, v], i) => {
        txt(k, x + w / 2 - 12, y + 244 + i * 28, 16, '#1d1d1f', { w: 600, al: 'right' }); txt(v, x + w / 2 + 2, y + 244 + i * 28, 16, '#3a3a3f'); });
      return y + 244 + 5 * 28;
    }
    function drawTrash(x, y, w, h, R) {
      g.fillStyle = '#fff'; g.fillRect(x, y, w, h); txt('Trash', x + 22, y + 36, 20, '#1d1d1f', { w: 700 });
      const items = [['closed_weights.bin', '0 bytes'], ['benchmark_we_trained_on.csv', 'oops']];
      items.forEach(([n, sz], i) => { const yy = y + 60 + i * 44; g.fillStyle = i % 2 ? '#f5f5f7' : '#fff'; g.fillRect(x, yy, w, 44); rr(x + 24, yy + 12, 16, 20, 3); g.strokeStyle = '#9aa0aa'; g.lineWidth = 1.5; g.stroke(); txt(n, x + 48, yy + 29, 17, '#1d1d1f'); txt(sz, x + w - 20, yy + 29, 15, '#86868b', { al: 'right' });
        R.push({ x, y: yy, w, h: 44, tap: () => say('Trash', i ? 'Good call. Keep the test set out of training.' : 'Empty, as it should be. Weights belong on the Hub.') }); });
      txt('Tap a file. Nothing here is coming back.', x + 22, y + h - 24, 15, '#86868b');
    }
    // ---------------- frame
    let REG = [];
    function draw() {
      SC = phoneMode() ? 1.9 : 1; VW = W / SC; VH = H / SC; g.setTransform(SC * KX, 0, 0, SC * KX, 0, 0); g.clearRect(0, 0, VW, VH);
      const R = []; g.drawImage(WALLS[wpIdx].c, 0, 0, VW, VH);
      if (wpIdx === 2 && LOGO.complete && LOGO.naturalWidth) { g.globalAlpha = .16; g.drawImage(LOGO, VW / 2 - 170, VH / 2 - 210, 340, 340); g.globalAlpha = 1; }
      R.push({ x: 0, y: 0, w: VW, h: VH, tap: () => {} });
      for (const id of (SC > 1 ? Z.slice(-1) : Z)) {
        const w = rectOf(id); if (!WIN[id].open) continue;
        g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 40; g.shadowOffsetY = 14; rr(w.x, w.y, w.w, w.h, 14); g.fillStyle = '#ececf0'; g.fill(); g.restore();
        g.save(); rr(w.x, w.y, w.w, w.h, 14); g.clip();
        const dark = id === 'terminal' || id === 'videos', active = id === front() && !menu;
        g.fillStyle = dark ? '#2b2d33' : '#ececf0'; g.fillRect(w.x, w.y, w.w, 44); g.fillStyle = dark ? '#111' : '#d6d6dc'; g.fillRect(w.x, w.y + 43, w.w, 1);
        txt(APPS[id], w.x + w.w / 2, w.y + 29, 17, dark ? '#c8cad0' : '#3a3a3f', { w: 600, al: 'center' });
        R.push({ x: w.x, y: w.y, w: w.w, h: w.h, tap: () => raise(id), win: id });
        R.push({ x: w.x, y: w.y, w: w.w, h: 44, tap: () => raise(id), drag: id });
        [['#ff5f57', () => closeWin(id)], ['#febc2e', () => closeWin(id)], ['#28c840', () => { raise(id); zoomWin(id); }]].forEach(([c, fn], k) => {
          const cx = w.x + 24 + k * 26, cy = w.y + 22; g.beginPath(); g.arc(cx, cy, 8.5, 0, 7); g.fillStyle = active ? c : '#c9c9cf'; g.fill();
          R.push({ x: cx - 13, y: cy - 13, w: 26, h: 26, tap: fn }); });
        // content, scrolled (a swipe or drag on it scrolls when it is taller than the window)
        const sc = Math.min(SCROLL[id] ?? 0, MAXS[id] ?? 0), cr = [], cy0 = w.y + 44, ch0 = w.h - 44;
        g.save(); g.beginPath(); g.rect(w.x, cy0, w.w, ch0); g.clip(); g.translate(0, -sc);
        const bottom = DRAW[id](w.x, cy0, w.w, ch0 + sc, cr) ?? 0; g.restore();
        MAXS[id] = Math.max(0, bottom - (w.y + w.h) + 18);
        for (const r of cr) { r.y -= sc; const y0 = Math.max(r.y, cy0), y1 = Math.min(r.y + r.h, cy0 + ch0); if (y1 > y0) { r.y = y0; r.h = y1 - y0; r.scroll = id; } else r.hidden = true; }
        if (MAXS[id] > 0) { const bh = ch0 * ch0 / (ch0 + MAXS[id]), by = cy0 + (ch0 - bh) * sc / MAXS[id]; rr(w.x + w.w - 9, by + 4, 5, bh - 8, 3); g.fillStyle = 'rgba(128,128,128,.55)'; g.fill(); }
        g.restore();
        const crv = cr.filter(r => !r.hidden);
        R.push({ x: w.x, y: cy0, w: w.w, h: ch0, tap: () => raise(id), scroll: id });
        if (id === front()) R.push(...crv); else R.push(...crv.map(r => ({ ...r, tap: () => raise(id) })));   // a tap into a back window first brings it forward
      }
      // menu bar
      const ink = darkBar ? '#f5f5f7' : '#1d1d1f';
      g.fillStyle = darkBar ? 'rgba(28,28,32,.85)' : 'rgba(246,246,250,.82)'; g.fillRect(0, 0, VW, MB);
      if (LOGO.complete && LOGO.naturalWidth) g.drawImage(LOGO, 14, 6, 24, 24);
      R.push({ x: 4, y: 0, w: 42, h: MB, tap: () => openMenu('logo', 8) });
      let mx = 52; const app = { terminal: 'Terminal', libraries: 'Finder', hub: 'Safari', videos: 'Talks' }[front()] ?? 'Finder';
      for (const [s, wt] of (SC > 1 ? [[app, 700]] : [[app, 700], ['File', 400], ['Edit', 400], ['View', 400], ['Window', 400], ['Help', 400]])) { txt(s, mx, 24, 17, ink, { w: wt }); g.font = `${wt} 17px ${FONT}`; const tw = g.measureText(s).width, x0 = mx; R.push({ x: x0 - 10, y: 0, w: tw + 20, h: MB, tap: () => openMenu(wt === 700 ? 'app' : s, x0 - 8) }); mx += tw + 26; }
      const d = new Date(), clock = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + '  ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      const ck = SC > 1 ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : clock; txt(ck, VW - 18, 24, 17, ink, { w: 500, al: 'right' });
      g.font = `500 17px ${FONT}`; { const cw = g.measureText(ck).width; R.push({ x: VW - 28 - cw, y: 0, w: cw + 28, h: MB, tap: () => openMenu('clock', VW - 40 - cw) }); }
      // dock
      const ids = ['terminal', 'libraries', 'hub', 'videos', 'trash'], s = 72, gap = 16, dw = ids.length * (s + gap) + gap, dx = (VW - dw) / 2, dy = VH - DOCK + 10;
      rr(dx, dy, dw, s + 22, 22); g.fillStyle = 'rgba(255,255,255,.28)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5; g.stroke();
      ids.forEach((id, k) => { const ix = dx + gap + k * (s + gap), bt = T - (bounce[id] ?? -9), iy = dy + 8 - (bt < .9 ? 26 * Math.abs(Math.sin(bt / .9 * Math.PI * 2)) * (1 - bt / .9) : 0); icon(id, ix, iy, s);
        if (k === ids.length - 1) { g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(ix - gap / 2 - 1, dy + 12, 2, s); }
        if (WIN[id].open) { g.beginPath(); g.arc(ix + s / 2, dy + s + 16, 3.5, 0, 7); g.fillStyle = 'rgba(255,255,255,.9)'; g.fill(); }
        R.push({ x: ix, y: iy, w: s, h: s, tap: () => { raise(id); beep(1200, .02, 'sine', .02); } }); });
      if (!focused) { txt('Tap the laptop', VW - 22, VH - 22, 15, 'rgba(255,255,255,.55)', { al: 'right' }); }
      drawOverlays(R);
      g.setTransform(1, 0, 0, 1, 0, 0); REG = R; tex.needsUpdate = true;
    }
    function menuItems(name) {
      const f = front(), an = { terminal: 'Terminal', libraries: 'Finder', hub: 'Safari', videos: 'Talks', about: 'Finder', trash: 'Finder' }[f] ?? 'Finder';
      const wp = () => { wpIdx = (wpIdx + 1) % WALLS.length; dirty = true; };
      if (name === 'logo') return [['About This Mac', () => raise('about')], null, ['Sleep', () => { asleep = true; dirty = true; }],
        ['Restart\u2026', () => { chars = 0; hold = 0; say('Restarted', 'pip install, take two.'); raise('terminal'); }], ['Shut Down\u2026', () => say('Shut Down', 'Not today. There is still a model to train.')]];
      if (name === 'app') return [['About ' + an, () => say(an, { Terminal: 'Where every library starts: pip install.', Safari: 'Browsing the Hub since 2017.', Talks: 'Some of my public talks.', Finder: 'Seven libraries, all open source.' }[an])],
        null, ['Hide ' + an, () => closeWin(f)], ['Quit ' + an, () => closeWin(f)]];
      if (name === 'File') return [['New Terminal Command', () => { raise('terminal'); if (chars < total) chars = total; termExtra(); }], ['Open the Hub', () => raise('hub')], ['Open Talks', () => raise('videos')], null, ['Close Window', () => closeWin(f)]];
      if (name === 'Edit') return [['Undo', () => say('Undo', 'Nothing to undo. Ship it and iterate.')], ['Copy', () => say('Copied', 'Remember to cite.')], ['Paste', () => say('Pasted', 'pip install transformers')], ['Select All', () => say('Select All', 'All 7 libraries selected. Good taste.')]];
      if (name === 'View') return [['Next Wallpaper', wp], [(darkBar ? '\u2713 ' : '') + 'Dark Menu Bar', () => { darkBar = !darkBar; dirty = true; }], ['Enter Full Screen', () => zoomWin(f)]];
      if (name === 'Window') return [['Minimise', () => closeWin(f)], null, ...['terminal', 'libraries', 'hub', 'videos'].map(k => [(f === k ? '\u2713 ' : '') + APPS[k], () => raise(k)])];
      if (name === 'Help') return [['Tip of the Day', () => say('Tip', fortune())], ['Hugging Face Docs', () => open('https://huggingface.co/docs')], ['Keyboard Shortcuts', () => say('Shortcuts', 'Tap things. That is the whole manual.')]];
      if (name === 'clock') return [[new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), null], null, ['Focus: shipping', () => say('Focus', 'Notifications off, commits on.')]];
      if (name === 'context') return [['New Folder', () => { desk.push('untitled folder' + (desk.length ? ' ' + (desk.length + 1) : '')); dirty = true; }], ['Change Wallpaper', wp], null,
        ['Get Info', () => say('Get Info', 'Hugging Face desktop 1.0, 100 % open source.')], ['Open Terminal Here', () => { raise('terminal'); if (chars < total) chars = total; termExtra(); }]];
      return [];
    }
    function openMenu(name, x, y = MB) { menu = { name, x, y, items: menuItems(name) }; dirty = true; }
    function drawOverlays(R) {
      // desktop items (New Folder)
      desk.forEach((n, i) => { const x = VW - 130, y = MB + 30 + i * 110; rr(x + 25, y + 12, 70, 54, 8); g.fillStyle = '#6fb7ff'; g.fill(); rr(x + 25, y + 4, 30, 14, 5); g.fill();
        txt(clip(n, 120, 14), x + 60, y + 88, 14, '#fff', { al: 'center', w: 600 }); R.splice(1, 0, { x, y, w: 120, h: 100, tap: () => say(n, 'Empty for now. Like all good starts.') }); });
      if (toast) {   // notification banner, top right
        const w = Math.min(420, VW - 24), x = VW - w - 12, y = MB + 10; g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 20; rr(x, y, w, 76, 16); g.fillStyle = 'rgba(246,246,250,.96)'; g.fill(); g.restore();
        if (LOGO.complete && LOGO.naturalWidth) g.drawImage(LOGO, x + 14, y + 16, 44, 44);
        txt(clip(toast.title, w - 90, 17, 700), x + 70, y + 32, 17, '#1d1d1f', { w: 700 }); txt(clip(toast.text, w - 90, 15), x + 70, y + 56, 15, '#3a3a3f');
        R.push({ x, y, w, h: 76, tap: () => { toast = null; dirty = true; } });
      }
      if (menu) {
        R.push({ x: 0, y: 0, w: VW, h: VH, tap: () => { menu = null; dirty = true; } });
        const its = menu.items, lh = 32; let mw = 160; g.font = `400 17px ${FONT}`; for (const it of its) if (it) mw = Math.max(mw, g.measureText(it[0]).width + 44);
        const mh = its.reduce((a, it) => a + (it ? lh : 11), 12), x = Math.min(menu.x, VW - mw - 6), y = Math.min(menu.y, VH - mh - 6);
        g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 24; g.shadowOffsetY = 8; rr(x, y, mw, mh, 10); g.fillStyle = 'rgba(244,244,247,.97)'; g.fill(); g.restore();
        let yy = y + 6;
        for (const it of its) {
          if (!it) { g.fillStyle = '#d4d4da'; g.fillRect(x + 12, yy + 5, mw - 24, 1); yy += 11; continue; }
          txt(it[0], x + 18, yy + 22, 17, it[1] ? '#1d1d1f' : '#8a8a92');
          if (it[1]) R.push({ x, y: yy, w: mw, h: lh, tap: () => { menu = null; it[1](); dirty = true; } });
          yy += lh;
        }
      }
      if (asleep) { g.fillStyle = '#000'; g.fillRect(0, 0, VW, VH); txt('Tap to wake', VW / 2, VH / 2, 18, 'rgba(255,255,255,.35)', { al: 'center' });
        R.push({ x: 0, y: 0, w: VW, h: VH, tap: () => { asleep = false; say('Good morning', 'Still open source.'); } }); }
    }
    const regionAt = (x, y) => { for (let i = REG.length - 1; i >= 0; i--) { const r = REG[i]; if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r; } return null; };
    let downR = null, downP = null, drag = null, scr = null, moved = 0;
    const uvXY = hit => hit && hit.object === mesh && hit.uv ? [hit.uv.x * W / SC, (mesh.userData.placeholder ? 1 - hit.uv.y : hit.uv.y) * H / SC] : null;
    function tapAt(x, y) { const r = regionAt(x, y); if (r) { r.tap(); dirty = true; } return r; }
    tickers.push((dt, t) => {
      T = t;
      if (!STILL) { if (hold > 0) { hold -= dt; if (hold <= 0 && !focused) chars = 0; } else { chars += dt * (focused ? 14 : 11); if (chars > total) { chars = total; hold = focused ? 1e9 : 5; } } }
      if (!focused && hold > 1e8) hold = 5;
      if (toast && T - toast.t > 3.4) { toast = null; dirty = true; }
      if (toast || Object.values(bounce).some(b => T - b < .9)) dirty = true;
      acc += dt; const rate = focused ? 1 / 15 : 1 / 6;
      if (acc < rate && !dirty && !STILL) return; if (!dirty && !(WIN.terminal.open) && !focused) return;
      acc = 0; dirty = false; draw();
    });
    // close-up: the screen fills the frame (whole width on a portrait phone), seen square-on
    const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Yv = V3(0, 1, 0);
    const camHome = () => { const c = node('cam_center'); return c ? worldPos(c) : V3(0, 1.35, 0); };
    function frameScreen() {
      // the screen plane from its UV corners (its normals are mixed: the panel has a rim), centre, axes and half sizes
      mesh.updateWorldMatrix(true, false);
      const pa = mesh.geometry.attributes.position, ua = mesh.geometry.attributes.uv;
      const corner = (u, v) => { let best = 0, bd = 9; for (let i = 0; i < ua.count; i++) { const d = (ua.getX(i) - u) ** 2 + (ua.getY(i) - v) ** 2; if (d < bd) { bd = d; best = i; } } return V3().fromBufferAttribute(pa, best).applyMatrix4(mesh.matrixWorld); };
      const vt = mesh.userData.placeholder ? 1 : 0, A = corner(0, vt), B = corner(1, vt), Cc = corner(0, 1 - vt), Dd = corner(1, 1 - vt);   // A top-left, B top-right, Cc bottom-left
      const rtv = B.clone().sub(A), dnv = Cc.clone().sub(A), c = A.clone().add(B).add(Cc).add(Dd).multiplyScalar(.25);
      const n = rtv.clone().cross(dnv.clone().negate()).normalize();
      if (n.dot(camHome().sub(c)) < 0) n.negate();
      const upS = Yv.clone().addScaledVector(n, -n.dot(Yv)).normalize();
      const hw = rtv.length() / 2, hh = dnv.length() / 2;
      const portrait = camera.aspect < 1, tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect;
      const top = portrait ? .14 : .05, bottom = portrait ? .30 : .05, yt = 1 - 2 * top, yb = -1 + 2 * bottom, half = (yt - yb) / 2, cy = (yt + yb) / 2;
      const d = Math.max(hw / (th * (portrait ? .985 : .84)), hh / (tv * half * .97), .1);   // desktop: 84 % of the width (the card sits bottom left)
      const look = c.clone().addScaledVector(upS, -cy * tv * d);
      const box = new THREE.Box3().setFromObject(node('ix_laptop_sf')), c0 = box.getCenter(V3()), offset = look.clone().sub(c0);
      const d0 = camHome().sub(look); d0.y *= .35; d0.normalize();
      const yaw = Math.atan2(n.x, n.z) - Math.atan2(d0.x, d0.z), h = Math.hypot(d0.x, d0.z), nh = Math.hypot(n.x, n.z);
      const frac = Math.min(1, hw / (d * th));   // fraction of the view width the screen takes
      return { dist: d, yaw, up: nh < 1e-4 ? 50 : h * n.y / nh - d0.y, offset: [offset.x, offset.y, offset.z], fixed: true, frac };
    }
    instruments.ix_laptop_sf = {
      hint: 'Tap the dock to open an app. Esc or tap off the laptop to step back.',
      enter() { focused = true; dirty = true; const F = frameScreen(); ctx.FOCUS_VIEW.ix_laptop_sf = F;
        // device pixels the screen will cover in the close-up: its width fills F.frac of the view width
        const pr = ctx.renderer?.getPixelRatio?.() ?? devicePixelRatio; setRes(innerWidth * F.frac * pr, false); },
      leave() { focused = false; dirty = true; drag = null; menu = null; asleep = false; cardLink(null); setRes(1024, true); },
      // the screen takes the pointer while focused: down / move / up with the raycast hit (null off the laptop)
      pointer(type, hit, e) {
        const p = uvXY(hit);
        if (type === 'down') { if (!p) return false; if (e?.button === 2) { openMenu('context', p[0], p[1]); downP = null; return true; } downP = p; moved = 0; ctxDone = false;
          downTS = e?.timeStamp ?? performance.now(); downR = regionAt(...p); drag = downR?.drag && SC === 1 ? { id: downR.drag, ox: p[0] - WIN[downR.drag].x, oy: p[1] - WIN[downR.drag].y } : null; if (drag) raise(drag.id); scr = !drag && downR?.scroll && (MAXS[downR.scroll] ?? 0) > 0 ? { id: downR.scroll, y0: p[1], s0: SCROLL[downR.scroll] ?? 0 } : null; return true; }
        if (type === 'move') { if (!downP || !p) return !!downP; moved = Math.max(moved, Math.hypot(p[0] - downP[0], p[1] - downP[1]));
          if (scr && moved > 6) { SCROLL[scr.id] = Math.min(MAXS[scr.id], Math.max(0, scr.s0 - (p[1] - scr.y0))); dirty = true; return true; }
          if (drag && moved > 6) { const w = WIN[drag.id]; w.x = Math.min(VW - 120, Math.max(-w.w + 160, p[0] - drag.ox)); w.y = Math.min(VH - DOCK - 44, Math.max(MB, p[1] - drag.oy)); w.prev = null; dirty = true; } return true; }
        if (type === 'up') { const had = !!downP;
          // long press (held 0.7 s, measured on the events' own time stamps): the desktop context menu instead of a tap
          if (had && moved < 8 && !drag && !window.__sf?.noLongPress && (e?.timeStamp ?? performance.now()) - downTS > 700) {   // (noLongPress: tests on a slow software-GL box, where input events arrive a second late)
            openMenu('context', downP[0], downP[1]); downP = null; downR = null; scr = null; return true; } if (had && moved < 12 && downR) { downR.tap(); dirty = true; } downP = null; downR = null; drag = null; scr = null; return had; }
        return false;
      },
      click(hit) { /* taps are handled in pointer('up') while focused (main.js routes the pointer to the focused object) */ },
    };
    ctx.renderer?.domElement?.addEventListener('contextmenu', ev => { if (focused) ev.preventDefault(); });
    window.__sf = Object.assign(window.__sf ?? {}, {
      lapMenu: (name, x, y) => { openMenu(name, x ?? 60, y ?? MB); draw(); return menu.items.map(i => i && i[0]); }, lapExtra: () => { chars = total; termExtra(); chars = total; draw(); return script.at(-1)[0]; },
      lapOpen: id => { raise(id); draw(); return Z.slice(); }, lapSelect: i => { raise('libraries'); libSel = i; dirty = true; draw(); return LIBS[i]?.name; },
      lapTab: k => { raise('hub'); hubTab = k; SCROLL.hub = 0; draw(); return k; }, lapScroll: (id, y) => { SCROLL[id] = y; draw(); return MAXS[id]; }, lapMode: () => ({ focused, front: front(), Z: Z.slice(), hubTab, libSel, lines: script.length, last: script.at(-1)[0], scroll: { ...SCROLL }, max: { ...MAXS } }),
      lapTap: (x, y) => { const r = tapAt(x / SC, y / SC); draw(); return !!r; }, lapFrame: () => frameScreen(), lapCanvas: () => S.c.toDataURL('image/png'), lapTex: () => ({ w: S.c.width, h: S.c.height, min: tex.minFilter, mip: tex.generateMipmaps, aniso: tex.anisotropy, maxAniso, dpr: devicePixelRatio, pr: ctx.renderer?.getPixelRatio?.() }),
      lapScreenXYv: (x, y) => window.__sf.lapScreenXY(x * SC, y * SC),   // virtual (drawing) pixel -> page pixel
      lapScreenXY: (x, y) => {   // canvas pixel -> page pixel (tests: real taps)
        mesh.updateWorldMatrix(true, false); const pa = mesh.geometry.attributes.position, ua = mesh.geometry.attributes.uv, u = x / W, v = mesh.userData.placeholder ? 1 - y / H : y / H;
        const cs = [[0, 0], [1, 0], [0, 1]].map(([cu, cv]) => { let b = 0, bd = 9; for (let i = 0; i < ua.count; i++) { const d = (ua.getX(i) - cu) ** 2 + (ua.getY(i) - cv) ** 2; if (d < bd) { bd = d; b = i; } } return V3().fromBufferAttribute(pa, b).applyMatrix4(mesh.matrixWorld); });
        const p = cs[0].clone().addScaledVector(cs[1].clone().sub(cs[0]), u).addScaledVector(cs[2].clone().sub(cs[0]), v).project(camera);
        return [Math.round((p.x + 1) / 2 * innerWidth), Math.round((1 - p.y) / 2 * innerHeight)]; }, lapVideo: i => { raise('videos'); vidSel = i; draw(); return VIDS[i]?.title; },
    });
  });
}
