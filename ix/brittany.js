// ix/brittany.js: interactions of the Brittany (corner 1) corner. setup(ctx) runs once at start-up, before the click registry is
// built; see the ctx object in main.js for what it provides.
// v1h (owner's phone test, 2026-11-20):
// - calculator: a close-up that fills the screen (portrait too), printed key legends (corner1.py + calc_keys.json), Worms86 playable
//   by tapping the calculator's own keys: the cursor pad aims (left / right) and sets the power (up / down), ENTER or 2nd fires,
//   CLEAR or ON starts a new game; arrow keys + space / Enter on a keyboard.
// v1j: the calculator runs the real Worms86 (Asso and Thot's TI-86 assembly game, 2000) in a TI-86 emulator written for it
//   (ix/brittany/ti86/), keys read by position as a TI-86's; the JS imitation stays behind ?calc=js and as the fallback.
// - computer (v1k): "coding since 11": a late-90s Linux text console behind a CRT shader; demos from afar, a Linux boot and login on
//   the first close-up, then a small bash-like shell usable by typing or by tapping words (stars, ball, plasma, fire in assembly,
//   snake). ix/brittany/crt.js.
// - stove: a close-up that frames the stove and the rucksack beside it (the chair no longer in the way); tap the rucksack: its lid
//   opens, three prints rise out of it and a photo viewer opens (photos from content.json "brittany".photos, web/media/brittany/photos/).
// - piano: a close-up of the keyboard from above and in front (on a portrait phone the two middle octaves), all 88 keys mapped
//   (black and white, A0..C8, slide a finger for a glissando; on a computer keyboard, A S D F... from the C above middle C), a synthesised piano voice, and a small player for the recordings in
//   content.json "brittany".music (web/media/brittany/music/); nothing is shown while that list is empty.
import { setupCRT } from './brittany/crt.js?v=c31b49fe';
export function setup(ctx) {
  const { THREE, scene, camera, node, worldPos, whenNodes, makeCanvas, paintMesh, beep, actx, tickers, instruments, registry, FOCUS_VIEW, CONTENT, STILL } = ctx;
  const B = CONTENT.brittany ?? {};
  const MEDIA = new URL('../media/brittany/', import.meta.url).href;
  const focused = (...names) => names.includes(ctx.focusKey());
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const Y = V3(0, 1, 0);

  // ------------------------------------------------------------------ DOM: phone hint line, music player, photo viewer
  const css = document.createElement('style');
  css.textContent = `
  #bx-hint { position: fixed; z-index: 3; left: 50%; top: max(64px, calc(env(safe-area-inset-top) + 50px)); transform: translateX(-50%); max-width: calc(100vw - 32px);
    font-size: 16px; font-style: italic; color: var(--dim); text-align: center; text-shadow: 0 1px 12px rgba(0,0,0,.9); pointer-events: none;
    opacity: 0; transition: opacity .5s; display: none; }
  #bx-hint.on { opacity: 1; }
  @media (max-width: 640px) { #bx-hint { display: block; } }
  #bx-player { position: fixed; z-index: 3; left: 50%; top: max(22px, env(safe-area-inset-top)); transform: translateX(-50%); display: none; align-items: center; gap: 10px;
    padding: 7px 14px 7px 8px; background: rgba(14,11,9,.74); border: 1px solid rgba(243,230,208,.16); border-radius: 22px; backdrop-filter: blur(6px);
    font-size: 16px; color: var(--ink); max-width: min(440px, calc(100vw - 32px)); }
  #bx-player.on { display: flex; }
  #bx-player button { all: unset; cursor: pointer; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; color: var(--ink); }
  #bx-player button:hover { background: rgba(243,230,208,.1); }
  #bx-player button svg { width: 15px; height: 15px; fill: currentColor; }
  #bx-player .t { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1; }
  #bx-player .bar { position: absolute; left: 18px; right: 18px; bottom: 3px; height: 2px; background: rgba(243,230,208,.15); border-radius: 1px; overflow: hidden; }
  #bx-player .bar i { display: block; height: 100%; width: 0; background: rgba(243,230,208,.7); }
  @media (max-width: 640px) { #bx-player { top: max(96px, calc(env(safe-area-inset-top) + 82px)); } }
  #bx-photos { position: fixed; inset: 0; z-index: 6; display: none; background: rgba(8,6,5,.86); backdrop-filter: blur(4px); touch-action: none;
    font-family: inherit; color: var(--ink); opacity: 0; transition: opacity .45s; }
  #bx-photos.on { display: block; } #bx-photos.vis { opacity: 1; }
  #bx-photos figure { position: absolute; inset: 64px 16px 92px; margin: 0; display: grid; place-items: center; }
  #bx-photos img { box-sizing: border-box; width: auto; height: auto; max-width: calc(100vw - 32px); max-height: calc(100vh - 156px); max-height: calc(100dvh - 156px); object-fit: contain;   /* v1l: viewport units: '100%' of a grid cell let tall photos overflow */
    background: #f4efe6; padding: 10px 10px 34px; box-shadow: 0 18px 50px rgba(0,0,0,.6);
    transform: rotate(var(--r, 0deg)); transition: transform .5s, opacity .3s; }
  #bx-photos figcaption { position: absolute; left: 0; right: 0; bottom: -40px; text-align: center; font-size: 18px; font-style: italic; color: var(--dim); }
  #bx-photos .x, #bx-photos .nav { all: unset; position: absolute; cursor: pointer; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%;
    font-size: 26px; color: var(--ink); background: rgba(14,11,9,.5); border: 1px solid rgba(243,230,208,.18); }
  #bx-photos .x { top: max(16px, env(safe-area-inset-top)); right: 16px; font-size: 22px; }
  #bx-photos .nav { top: 50%; margin-top: -23px; } #bx-photos .prev { left: 14px; } #bx-photos .next { right: 14px; }
  #bx-photos .dots { position: absolute; left: 50%; bottom: max(30px, env(safe-area-inset-bottom)); transform: translateX(-50%); display: flex; gap: 10px; }
  #bx-photos .dots i { width: 7px; height: 7px; border-radius: 50%; background: rgba(243,230,208,.3); } #bx-photos .dots i.on { background: var(--ink); }
  @media (max-width: 640px) { #bx-photos .nav { display: none; } #bx-photos figure { inset: 70px 12px 86px; } #bx-photos img { max-width: calc(100vw - 24px); } }`;
  document.head.append(css);
  const el = (tag, props = {}, kids = []) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const hintEl = el('div', { id: 'bx-hint' }); document.body.append(hintEl);
  let hintTimer = 0;
  const phoneHint = s => { clearTimeout(hintTimer); if (s) { hintEl.textContent = s; hintEl.classList.add('on'); } else hintEl.classList.remove('on'); };

  // ------------------------------------------------------------------ close-up framing helper
  // FOCUS_VIEW only knows "extra yaw / up / offset" relative to main.js's default approach (from the room centre, flattened), so
  // this solves for them: the camera ends up on `normal` (world, from the object toward the camera) at the distance that fits a
  // halfW x halfH (metres, in screen right / up) area in the part of the screen left free by the header and the card, with that
  // area's centre `center` (world) shown in the middle of that free band. reserve: fractions of the screen height kept free.
  const num = ctx.num ?? ((k, d) => d);
  const camHome = () => { const c = node('cam_center'); return c ? worldPos(c) : V3(0, 1.35, 0); };
  function frame(targetName, center, normal, halfW, halfH, reserve = {}) {
    const portrait = camera.aspect < 1;
    const top = reserve.top ?? (portrait ? .13 : .08), bottom = reserve.bottom ?? (portrait ? .27 : .06);
    const tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect;
    const yt = 1 - 2 * top, yb = -1 + 2 * bottom, half = (yt - yb) / 2, cy = (yt + yb) / 2;
    const d = Math.max(halfW / (th * .94), halfH / (tv * half * .96), .12);
    const n = normal.clone().normalize();
    const upS = Y.clone().addScaledVector(n, -n.dot(Y)).normalize();
    const look = center.clone().addScaledVector(upS, -cy * tv * d);   // look below the centre: the area shows up in the free band
    const box = new THREE.Box3().setFromObject(node(targetName)), c0 = box.getCenter(V3());
    const offset = look.clone().sub(c0);
    const d0 = camHome().sub(look); d0.y *= .35; d0.normalize();
    const yaw = Math.atan2(n.x, n.z) - Math.atan2(d0.x, d0.z);
    const h = Math.hypot(d0.x, d0.z), nh = Math.hypot(n.x, n.z);
    const up = nh < 1e-4 ? 50 : h * n.y / nh - d0.y;
    return { dist: d, yaw, up, offset: [offset.x, offset.y, offset.z], fixed: reserve.fixed ?? true };
  }
  const dirOf = (o, x, y, z) => V3(x, y, z).transformDirection(o.matrixWorld);   // a local direction in world space

  // ------------------------------------------------------------------ calculator: the real Worms86 (TI-86 assembly, 2000), emulated
  // v1j: a Z80 + TI-86 machine without TI's ROM (ix/brittany/ti86/, see NOTES.md there) runs the original Worms.86p by Asso and
  // Thot (web/media/brittany/worms86/) on the LCD. The model is a TI-84, so its keys are read by position as the TI-86 keys in
  // the same place (top row F1-F5, MODE = EXIT, DEL = MORE, X,T,θ,n = x-VAR, STAT = DEL ...). The emulator runs only while the
  // calculator is focused (CPU time = real time, 6 MHz); away from it the LCD keeps its last picture. ?calc=js (or a failed load)
  // brings back the older JavaScript imitation below.
  let LAYOUT = null;   // calc_keys.json (written by blender/make_v1h_brittany_textures.py)
  fetch(new URL('./brittany/calc_keys.json', import.meta.url)).then(r => r.json()).then(j => { LAYOUT = j; }).catch(() => { /* keyboard only */ });
  whenNodes(['ix_calc_screen', 'ix_calc'], () => {
    const mesh = node('ix_calc_screen'), calc = node('ix_calc');
    // v1i: the LCD window of the TI-style model is about 1.42:1: the 128 x 64 game field sits under a status band
    const SH = 180, OY = 44, S = makeCanvas(256, SH); paintMesh(mesh, S.c, { nearest: true }); const tex = mesh.material.map;
    const T = new Float32Array(128), G = { w: [{ x: 18, hp: 3 }, { x: 108, hp: 3 }], ang: 55, pow: 34, shot: null, turn: 0, wait: 0, boom: null, msg: 'WORMS86', auto: true, key: '', keyT: 0 };
    const reset = () => { for (let i = 0; i < 128; i++) T[i] = 40 + Math.sin(i * .09) * 7 + Math.sin(i * .23 + 2) * 4 - (i > 50 && i < 78 ? Math.sin((i - 50) / 28 * Math.PI) * 14 : 0); G.w[0].hp = G.w[1].hp = 3; G.shot = null; G.turn = 0; };
    reset();
    const isFocused = () => focused('ix_calc', 'ix_calc_screen');

    // ---------------------------------------------------------------- the emulator
    const LCD_BG = [0x9f, 0xae, 0x8d], LCD_INK = [0x1b, 0x24, 0x18], LY = (SH - 128) >> 1;   // 128 x 64 at 2x, centred
    const E = { mode: ctx.params?.get('calc') === 'js' ? 'js' : 'idle', m: null, mod: null, prog: null, prev: new Uint8Array(1024), sig: -1, last: 0, held: new Map(), exitT: 0 };
    const TIKEY = {   // model key id (calc_keys.json) -> TI-86 key in the same place on a TI-86
      'Y=': 'F1', WINDOW: 'F2', ZOOM: 'F3', TRACE: 'F4', GRAPH: 'F5', '2nd': 'SECOND', MODE: 'EXIT', DEL: 'MORE',
      ALPHA: 'ALPHA', 'X,T,θ,n': 'XVAR', STAT: 'DEL', MATH: 'GRAPH', APPS: 'TABLE', PRGM: 'PRGM', VARS: 'CUSTOM', CLEAR: 'CLEAR',
      'x⁻¹': 'LOG', SIN: 'SIN', COS: 'COS', TAN: 'TAN', '^': 'POW', 'x²': 'LN', ',': 'EE', '(': 'LPAREN', ')': 'RPAREN', '÷': 'DIV',
      LOG: 'SQUARE', '7': 'K7', '8': 'K8', '9': 'K9', '×': 'MUL', LN: 'COMMA', '4': 'K4', '5': 'K5', '6': 'K6', '−': 'MINUS',
      STO: 'STO', '1': 'K1', '2': 'K2', '3': 'K3', '+': 'PLUS', ON: 'ON', '0': 'K0', '.': 'DOT', '(−)': 'NEG', ENTER: 'ENTER',
      UP: 'UP', DOWN: 'DOWN', LEFT: 'LEFT', RIGHT: 'RIGHT' };
    const KBD = { ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Enter: 'ENTER', ' ': 'ALPHA', Shift: 'SECOND',
      Backspace: 'EXIT', m: 'MORE', M: 'MORE', x: 'XVAR', X: 'XVAR', Delete: 'DEL', c: 'CLEAR', C: 'CLEAR', '+': 'PLUS', '-': 'MINUS',
      F1: 'F1', F2: 'F2', F3: 'F3', F4: 'F4', F5: 'F5', ...Object.fromEntries([...'0123456789'].map(d => [d, 'K' + d])) };
    function emuLoad() {
      if (E.mode !== 'idle') return; E.mode = 'loading'; drawMsg('LOADING');
      const W86 = MEDIA + 'worms86/', LEVELS = ['BlackPony', 'Homer', 'Pirate', 'Plane', 'Worms2'];
      const bin = f => fetch(W86 + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.arrayBuffer(); });
      Promise.all([import('./brittany/ti86/ti86.js?v=c31b49fe'), bin('Worms.86p'), ...LEVELS.map(l => bin(l + '.86s'))]).then(([mod, p, ...lv]) => {
        const m = new mod.TI86(); E.mod = mod; E.m = m; E.prog = mod.parse86(p)[0].data;
        for (const b of lv) { const v = mod.parse86(b)[0]; m.addVar(v.name, v.type, v.data); }
        m.boot(E.prog); m.run(0.6 * mod.CPU_HZ);   // up to the level list: the picture shown while nobody plays
        E.mode = 'emu'; E.sig = -1; emuDraw(); E.last = performance.now();
      }).catch(err => { console.warn('Worms86 emulator unavailable, JS imitation instead', err); E.mode = 'js'; });
    }
    function drawMsg(s) { const c = S.g; c.fillStyle = '#9fae8d'; c.fillRect(0, 0, 256, SH); c.fillStyle = '#1b2418'; c.font = 'bold 20px "IBM Plex Mono",monospace'; c.fillText(s, 70, SH / 2 + 6); tex.needsUpdate = true; }
    let img = null;
    function emuDraw() {   // repaint only when the LCD bytes (or contrast / power) changed
      const m = E.m, lcd = m.lcd(), on = m.lcdOn, ct = m.contrastPort & 31, sig = (on ? 64 : 0) | ct;
      let same = sig === E.sig; if (same) for (let i = 0; i < 1024; i++) if (lcd[i] !== E.prev[i]) { same = false; break; }
      if (same) return false;
      E.prev.set(lcd); E.sig = sig;
      const k = on ? Math.max(.15, Math.min(1, (ct + 4) / 18)) : 0;   // contrast (+ / - in the game) fades the ink
      const ink = LCD_INK.map((v, i) => Math.round(LCD_BG[i] + (v - LCD_BG[i]) * k));
      img ??= S.g.createImageData(256, 128); const d = img.data;
      for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
        const px = x >> 1, b = (lcd[(y >> 1) * 16 + (px >> 3)] >> (7 - (px & 7))) & 1, c = b ? ink : LCD_BG, o = (y * 256 + x) * 4;
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
      }
      S.g.fillStyle = '#9fae8d'; S.g.fillRect(0, 0, 256, SH); S.g.putImageData(img, 0, LY); tex.needsUpdate = true; return true;
    }
    const emuKey = (name, down) => { const m = E.m, code = m && E.mod.KEY[name]; if (!code) return; if (down) m.keyDown(code); else m.keyUp(code); };
    function emuStep(ms) {   // emulated time = real time, at most 50 ms per frame (a slow frame slows the game rather than skipping)
      const m = E.m; if (!m) return;
      if (m.exited) { if ((E.exitT += ms) > 900) { E.exitT = 0; m.boot(E.prog); } }   // Quit in the game: start it again
      else m.run(Math.min(ms, 50) / 1000 * E.mod.CPU_HZ);
      emuDraw();
    }
    S.g.fillStyle = '#9fae8d'; S.g.fillRect(0, 0, 256, SH); tex.needsUpdate = true;
    setTimeout(emuLoad, 1500);   // after the first frames; also on the first close-up (enter)

    const fire = (who, ang, pow) => { const dir = who ? -1 : 1, a = ang * Math.PI / 180; G.shot = { x: G.w[who].x + dir * 3, y: T[G.w[who].x] - 6, vx: Math.cos(a) * pow * dir, vy: -Math.sin(a) * pow, who }; };
    const playerFire = () => { if (G.turn === 0 && !G.shot && !G.auto) { fire(0, G.ang, G.pow); beep(520, .12, 'square', .1); return true; } return false; };
    tickers.push(dt => {
      if (E.mode === 'emu') { const now = performance.now(), ms = now - E.last; E.last = now; if (isFocused()) emuStep(ms); return; }
      if (E.mode !== 'js') return;
      if (G.shot) { const s = G.shot; for (let k = 0; k < 4; k++) { s.vy += 30 * dt / 4; s.x += s.vx * dt / 4; s.y += s.vy * dt / 4;
          const xi = Math.round(s.x); if (xi < 0 || xi > 127 || s.y > 70) { G.shot = null; G.turn ^= 1; G.wait = .8; break; }
          if (s.y >= T[xi]) { for (let i = -7; i <= 7; i++) { const j = xi + i; if (j >= 0 && j < 128) T[j] += Math.sqrt(49 - i * i) * .8; }
            for (const w of G.w) if (Math.abs(w.x - xi) < 8) w.hp--; G.boom = { x: xi, y: s.y, t: .3 }; G.shot = null; G.turn ^= 1; G.wait = .9;
            if (isFocused()) beep(90, .25, 'square', .12);
            if (G.w.some(w => w.hp <= 0)) { G.msg = G.w[1].hp <= 0 ? 'YOU WIN' : 'CPU WINS'; setTimeout(() => { reset(); G.msg = G.auto ? 'WORMS86' : 'YOUR TURN'; }, 1800); } break; } } }
      else if ((G.wait -= dt) < 0 && (G.turn === 1 || G.auto)) fire(G.turn, 38 + Math.random() * 30, 30 + Math.random() * 12);
      if (G.boom && (G.boom.t -= dt) < 0) G.boom = null;
      if (G.keyT > 0) G.keyT -= dt;
      const c = S.g, px = (x, y, w = 1, h = 1) => c.fillRect(Math.round(x) * 2, Math.round(y) * 2 + OY, w * 2, h * 2);
      c.fillStyle = '#9fae8d'; c.fillRect(0, 0, 256, SH); c.fillStyle = '#1b2418'; c.fillRect(0, OY - 6, 256, 2);
      for (let i = 0; i < 128; i++) px(i, T[i], 1, 64 - T[i]);
      G.w.forEach((w, i) => { const y = T[w.x]; px(w.x - 2, y - 5, 4, 5); px(w.x + (i ? -3 : 2), y - 6, 2, 2); for (let h = 0; h < w.hp; h++) px(w.x - 3 + h * 3, y - 10, 2, 2); });
      if (!G.auto && G.turn === 0 && !G.shot) { const a = G.ang * Math.PI / 180, n = 3 + Math.round((G.pow - 20) / 5); for (let k = 2; k < n; k++) px(G.w[0].x + Math.cos(a) * k * 2.4, T[G.w[0].x] - 6 - Math.sin(a) * k * 2.4); }
      if (G.shot) px(G.shot.x - 1, G.shot.y - 1, 2, 2);
      if (G.boom) { c.beginPath(); c.arc(G.boom.x * 2, G.boom.y * 2 + OY, (1 - G.boom.t / .3) * 22, 0, 7); c.lineWidth = 3; c.strokeStyle = '#1b2418'; c.stroke(); }
      c.font = 'bold 20px "IBM Plex Mono",monospace'; c.fillText(G.msg, 6, 26);
      if (!G.auto) { c.font = '16px "IBM Plex Mono",monospace'; c.textAlign = 'right'; c.fillText(G.keyT > 0 ? G.key : `A${G.ang} P${G.pow}`, 250, 26); c.textAlign = 'left'; }
      tex.needsUpdate = true;
    });

    // key press feedback: a soft flash over the pressed cap (the keys are one baked mesh)
    const flashMat = new THREE.MeshBasicMaterial({ color: '#fff6dc', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), flashMat); flash.visible = false; flash.raycast = () => {}; calc.add(flash);   // v1k: never pickable (it covered the CRT in the room view)
    let ZTOP = 0.016;   // key tops above the body origin, three local y (v1i: calc_keys.json ztop)
    let flashT = 0, flashHold = false;
    tickers.push(dt => { if (flashT > 0 && !flashHold) { flashT -= dt; flashMat.opacity = Math.max(0, flashT / .18) * .35; if (flashT <= 0) flash.visible = false; } });
    const showPress = (x, y, w, h, hold = false) => { if (LAYOUT?.ztop) ZTOP = LAYOUT.ztop + .0003; flash.position.set(x, ZTOP, -y); flash.scale.set(w, 1, h); flash.visible = true; flashT = .18; flashHold = hold; if (hold) flashMat.opacity = .35; };

    // JS imitation's key handling
    function press(id) {
      if (G.auto) return;
      const busy = G.turn !== 0 || G.shot;
      switch (id) {
        case 'LEFT': G.ang = Math.min(85, G.ang + 3); beep(1400, .03, 'square', .04); break;
        case 'RIGHT': G.ang = Math.max(10, G.ang - 3); beep(1400, .03, 'square', .04); break;
        case 'UP': G.pow = Math.min(48, G.pow + 2); beep(1600, .03, 'square', .04); break;
        case 'DOWN': G.pow = Math.max(20, G.pow - 2); beep(1200, .03, 'square', .04); break;
        case 'ENTER': case '2nd': case 'F1': case 'Y=': if (!busy) playerFire(); break;
        case 'CLEAR': case 'ON': case 'EXIT': case 'MODE': reset(); G.msg = 'YOUR TURN'; beep(880, .06, 'square', .05); break;
        default: G.key = id; G.keyT = .8; beep(1800, .025, 'square', .04);
      }
    }
    // a tap on the calculator: which key (calc_keys.json, the calculator's local frame: Blender x, y = three x, -z)
    function keyAt(point) {
      if (!LAYOUT) return null;
      const l = calc.worldToLocal(point.clone()), x = l.x, y = -l.z, P = LAYOUT.pad;
      const dp = Math.hypot(x - P.x, y - P.y);
      if (dp < P.r + .0015) {
        const a = Math.atan2(y - P.y, x - P.x) / (Math.PI / 2), q = ((Math.round(a) % 4) + 4) % 4;
        const id = ['RIGHT', 'UP', 'LEFT', 'DOWN'][q], th = q * Math.PI / 2;
        const o = P.r * .62, s = P.r * .7; return { id, x: P.x + Math.cos(th) * o, y: P.y + Math.sin(th) * o, w: s, h: s };
      }
      let best = null, bd = 1;
      for (const k of LAYOUT.keys) {
        const dx = Math.max(0, Math.abs(x - k.x) - k.w / 2), dy = Math.max(0, Math.abs(y - k.y) - k.h / 2), d = Math.hypot(dx, dy);
        if (d < .0022 && d < bd) { bd = d; best = k; }
      }
      return best;
    }
    // the keypad sits in the lamp's shadow: while the calculator is close, its printed legends get a little light of their own
    // (the atlas as an emissive map) so they read on a phone; off again when stepping back
    const keysMesh = node('calc_keys'); let keyGlow = 0, keyGlowT = 0;
    if (keysMesh?.material?.map) { const m = keysMesh.material; m.emissive = new THREE.Color('#ffffff'); m.emissiveMap = m.map; m.emissiveIntensity = 0; m.needsUpdate = true;
      tickers.push(dt => { keyGlow += (keyGlowT - keyGlow) * (STILL !== null ? 1 : 1 - Math.exp(-dt * 4)); m.emissiveIntensity = keyGlow; }); }
    const jsHint = 'Tap the arrow pad: left and right aim, up and down set the power. ENTER fires, CLEAR starts again.';
    // from the game's readme, with the TI-86 keys named by where they sit on this TI-84-style keypad
    const emuHint = 'Two players. ENTER picks. Arrows walk and aim, 2nd jumps, hold ALPHA to fire (longer is stronger). STAT: weapon, DEL: map, MODE: pause.';
    const emuDeskHint = 'Two players. ENTER picks; arrows walk and aim; 2nd jumps; hold ALPHA (or Space) to fire. Keys read as a TI-86: STAT = DEL (weapon), DEL = MORE (map), MODE = EXIT (pause), top row F1-F5.';
    const useEmu = () => E.mode === 'emu' || E.mode === 'loading' || E.mode === 'idle';
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    function keyUnder(e) {   // the key under a pointer event (own raycast on the calculator: robust to which node holds the focus)
      ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
      const h = ray.intersectObject(calc, true)[0]; if (!h) return null;
      if (h.object === mesh) return { id: 'ENTER', screen: true };
      return keyAt(h.point);
    }
    const inst = instruments.ix_calc_screen = {
      hint: emuDeskHint,
      enter() {
        keyGlowT = num('kglow', .32);
        if (E.mode === 'js') { G.auto = false; reset(); G.msg = 'YOUR TURN'; phoneHint(jsHint); inst.hint = jsHint + ' On a keyboard: arrows and space.'; }
        else { emuLoad(); phoneHint(emuHint); E.last = performance.now(); }
        // close-up: straight onto the face, the whole calculator filling the free part of the screen
        calc.updateWorldMatrix(true, true);
        const n = dirOf(calc, 0, 1, 0), c = new THREE.Box3().setFromObject(calc).getCenter(V3());
        FOCUS_VIEW.ix_calc = FOCUS_VIEW.ix_calc_screen = frame('ix_calc', c, n, .052, .108, camera.aspect < 1 ? { top: .19, bottom: .25 } : {});
      },
      leave() { G.auto = true; G.msg = 'WORMS86'; phoneHint(''); keyGlowT = 0; E.m?.releaseAll(); E.held.clear(); flashHold = false; },
      key(e) {
        if (E.mode !== 'emu') { const m = { ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN', ' ': 'ENTER', Enter: 'ENTER' }[e.key];
          if (!m || E.mode !== 'js') return !!m; press(m); return true; }
        const k = KBD[e.key]; if (!k) return false;
        if (!e.repeat) emuKey(k, true); return true;
      },
      // touch / mouse on the 3D keys: down presses the TI-86 key, up releases it (ALPHA's hold time is the shot's power)
      pointer(type, hit, e) {
        if (!useEmu() || !isFocused()) return false;
        if (type === 'down') {
          const k = keyUnder(e); if (!k) return false;
          try { actx().resume?.(); } catch { /* no audio */ }
          const name = TIKEY[k.id]; if (!name) return false;
          if (!k.screen) showPress(k.x, k.y, k.w, k.h, true);
          E.held.set(e.pointerId, name); emuKey(name, true); return true;
        }
        if (type === 'up') { const name = E.held.get(e.pointerId); if (name) { E.held.delete(e.pointerId); emuKey(name, false); flashHold = false; } return true; }
        return true;
      },
      click(hit) {
        if (!isFocused()) return;   // the first tap only brings the calculator close
        if (E.mode !== 'js') return;
        try { actx().resume?.(); } catch { /* no audio */ }
        if (hit.object === mesh) { press('ENTER'); return; }
        const k = keyAt(hit.point); if (!k) return;
        showPress(k.x, k.y, k.w, k.h); press(k.id);
      },
    };
    addEventListener('keyup', e => { if (E.mode === 'emu' && KBD[e.key]) emuKey(KBD[e.key], false); });
    addEventListener('blur', () => E.m?.releaseAll());
    instruments.ix_calc = instruments.ix_calc_screen;
    for (const n of ['ix_calc', 'ix_calc_screen']) if (registry[n]) registry[n].inst = instruments.ix_calc_screen;
    window.__brittany = Object.assign(window.__brittany ?? {}, {
      calcPress: id => { if (E.mode === 'emu') { const n = TIKEY[id] ?? id; emuKey(n, true); emuKey(n, false); } else press(id); },
      calcState: () => ({ ang: G.ang, pow: G.pow, auto: G.auto, shot: !!G.shot, turn: G.turn, mode: E.mode,
        pc: E.m?.cpu.getState().pc, exited: E.m?.exited, t: E.m ? E.m.t / 6e6 : 0, lcdOn: E.m?.lcdOn, unknown: E.m ? [...E.m.unknown.keys()] : [] }),
      calcRun: ms => { if (E.mode === 'emu') { for (let t = 0; t < ms; t += 50) emuStep(Math.min(50, ms - t)); } },   // test hook: advance the game
      calcKey: (name, down) => emuKey(name, down),
      calcKeyAt: (x, y) => { const p = calc.localToWorld(V3(x, LAYOUT?.ztop ?? ZTOP, -y)); const k = keyAt(p); return k && k.id; } });
  });

  // ------------------------------------------------------------------ CRT: "coding since 11" (v1k), see ix/brittany/crt.js
  setupCRT(ctx, { frame, phoneHint, focused, V3, camHome });

  // ------------------------------------------------------------------ piano: 88 keys, a synthesised piano, the recordings
  // Voice: per note up to 14 partials with string inharmonicity (f_n = n f0 sqrt(1 + B n^2)), a hammer-position comb, two strings
  // a fraction of a cent apart (beats) on the low partials, a two-stage decay (prompt sound then a long aftersound, faster for
  // high partials and high notes), a short filtered-noise hammer knock, a soundboard (low-mid peak) and a small synthetic room.
  let PIANO = null;
  function pianoOut() {
    if (PIANO) return PIANO;
    const a = actx(), out = a.createGain(); out.gain.value = .9;
    const comp = a.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = .004; comp.release.value = .25;
    const body = a.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 220; body.Q.value = .9; body.gain.value = 3.5;
    const air = a.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 5000; air.gain.value = -6;
    const rev = a.createConvolver(), len = Math.floor(a.sampleRate * 2.2), ir = a.createBuffer(2, len, a.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) { const t = i / a.sampleRate; lp += ((Math.random() * 2 - 1) - lp) * (.5 - .4 * Math.min(1, t / 2)); d[i] = lp * Math.exp(-t * 3.2) * (i < a.sampleRate * .012 ? i / (a.sampleRate * .012) : 1); } }
    rev.buffer = ir; const wet = a.createGain(); wet.gain.value = .22;
    out.connect(body).connect(air); air.connect(comp); air.connect(rev).connect(wet).connect(comp); comp.connect(a.destination);
    const noise = a.createBuffer(1, Math.floor(a.sampleRate * .08), a.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const sIn = a.createGain(); sIn.gain.value = 1; sIn.connect(air);   // v1k: the samples skip the synthetic soundboard EQ
    PIANO = { a, out, sIn, noise, voices: [] };
    return PIANO;
  }
  // v1k (owner: "the sound quality is not very good"): sampled piano. 16 notes of the Salamander Grand Piano (Alexander Holm, CC BY
  // 3.0; every 6 semitones from A0, plus C8), mono MP3 trimmed to 2.2-3.3 s with a fade (media/brittany/piano/, 337 kB), fetched and
  // decoded the first time the piano is focused (nothing at start-up) and pitched to the notes in between with playbackRate (at most
  // 3 semitones). Played through the same output: soundboard EQ skipped, a synthesised room (convolver) and a gentle compressor.
  // Key up lets the note ring out for a moment (a sustain-like tail) then damps it; a repeated note damps its previous strike first.
  // The oscillator voice below stays as the instant fallback while the samples load, or if they fail. ?piano=synth forces it.
  const SAMPLE_NOTES = ['A0', 'Ds1', 'A1', 'Ds2', 'A2', 'Ds3', 'A3', 'Ds4', 'A4', 'Ds5', 'A5', 'Ds6', 'A6', 'Ds7', 'A7', 'C8'];
  const midiOf = n => { const m = /^([A-G])(s?)(\d)$/.exec(n); return 12 * (+m[3] + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] ? 1 : 0); };
  const SAMP = { state: ctx.params?.get('piano') === 'synth' ? 'off' : 'idle', list: [], held: new Map() };
  function loadPianoSamples() {
    if (SAMP.state !== 'idle') return; SAMP.state = 'loading';
    let a; try { a = actx(); } catch { SAMP.state = 'failed'; return; }
    const decode = buf => new Promise((ok, no) => { const r = a.decodeAudioData(buf, ok, no); if (r?.then) r.then(ok, no); });   // old Safari: callbacks only
    Promise.all(SAMPLE_NOTES.map(n => fetch(MEDIA + 'piano/' + n + '.mp3').then(r => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.arrayBuffer(); }).then(decode).then(buffer => {
      const d = buffer.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < .003) i++;   // skip the encoder's leading silence
      return { midi: midiOf(n), buffer, offset: Math.max(0, i - 32) / buffer.sampleRate };
    }))).then(list => { SAMP.list = list.sort((x, y) => x.midi - y.midi); SAMP.state = 'ready'; }).catch(err => { console.warn('piano samples unavailable, synth instead', err); SAMP.state = 'failed'; });
  }
  function sampleNote(midi, vel) {
    let P; try { P = pianoOut(); } catch { return false; }
    const { a } = P, t0 = a.currentTime + .004;
    let s = SAMP.list[0]; for (const x of SAMP.list) if (Math.abs(x.midi - midi) < Math.abs(s.midi - midi)) s = x;
    const prev = SAMP.held.get(midi); if (prev) damp(prev, .02);                      // a repeated note: the previous strike stops first
    const src = a.createBufferSource(); src.buffer = s.buffer; src.playbackRate.value = 2 ** ((midi - s.midi) / 12);
    const g = a.createGain(), A = .55 * vel ** 1.6 * Math.min(2.2, Math.max(.85, 2 ** ((midi - 64) / 24)));   // the top samples are recorded softer
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(A, t0 + .003);    // no click at the start
    src.connect(g).connect(P.sIn); src.start(t0, s.offset);
    const v = { src, g, midi, end: t0 + (s.buffer.duration - s.offset) / src.playbackRate.value };
    src.onended = () => { if (SAMP.held.get(midi) === v) SAMP.held.delete(midi); try { g.disconnect(); } catch { /* gone */ } };
    SAMP.held.set(midi, v); P.voices.push({ g, nodes: [src], end: v.end });
    P.voices = P.voices.filter(x => x.end > a.currentTime);
    while (P.voices.length > 24) { const old = P.voices.shift(); old.g.gain.setTargetAtTime(0, a.currentTime, .05); for (const o of old.nodes) try { o.stop(a.currentTime + .3); } catch { /* stopped */ } }
    return true;
  }
  function damp(v, tau) { const a = v.src.context, t = a.currentTime; try { v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(v.g.gain.value, t); v.g.gain.setTargetAtTime(0, t, tau); v.src.stop(t + tau * 8); } catch { /* ended */ } }
  function pianoRelease(midi) {   // key up: a short ring, then the damper
    const v = SAMP.held.get(midi); if (!v) return; SAMP.held.delete(midi);
    setTimeout(() => damp(v, .3), 250);
  }
  function pianoNote(midi, vel = .8) {
    if (SAMP.state === 'ready' && sampleNote(midi, vel)) return;
    synthNote(midi, vel);
  }
  function synthNote(midi, vel = .8) {
    let P; try { P = pianoOut(); } catch { return; }
    const { a, out } = P, t0 = a.currentTime + .005, f0 = 440 * 2 ** ((midi - 69) / 12);
    const hi = Math.min(1, Math.max(0, (midi - 21) / 87));             // 0 at A0, 1 at C8
    const B = .00008 * 2 ** ((midi - 21) / 17);                          // inharmonicity grows up the keyboard
    const tau1 = .35 - .22 * hi, tau2 = 9 * (1 - hi) ** 1.6 + .9;        // prompt / aftersound time constants (s)
    const dur = Math.min(9, tau2 * 3.2 + .3);
    const g = a.createGain(); g.gain.value = 1; g.connect(out);
    const nodes = [];
    const N = Math.max(3, Math.min(14, Math.floor(9000 / f0)));
    for (let n = 1; n <= N; n++) {
      const fn = n * f0 * Math.sqrt(1 + B * n * n); if (fn > 11000) break;
      let amp = vel ** (1 + .25 * n) / n ** (1.05 - .3 * vel) * Math.abs(Math.sin(Math.PI * n / 7.3)) ** .6;
      amp *= (1 - .55 * hi * Math.min(1, (n - 1) / 3));
      if (n === 1 && f0 < 110) amp *= .55 + f0 / 250;                     // weak fundamental in the bass, like a real upright
      const strings = n <= 3 ? [-.0004, .0004] : [0];
      for (const det of strings) {
        const o = a.createOscillator(); o.frequency.value = fn * (1 + det * (1 + n * .3)); o.type = 'sine';
        const e = a.createGain(), A = amp * .16 / strings.length, k = 1 + (n - 1) * .35, t1 = tau1 / Math.sqrt(k), t2 = tau2 / k;
        e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(A, t0 + .002 + .002 * (1 - hi));
        e.gain.setTargetAtTime(A * (.32 - .1 * hi), t0 + .004, t1);       // prompt sound
        e.gain.setTargetAtTime(0, t0 + t1 * 1.6, t2);                      // aftersound
        o.connect(e).connect(g); o.start(t0); o.stop(t0 + dur); nodes.push(o);
      }
    }
    // hammer knock: a few ms of band-passed noise, brighter for loud and high notes
    const ns = a.createBufferSource(); ns.buffer = P.noise; const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(5000, 900 + f0 * 2.2); bp.Q.value = .8;
    const ng = a.createGain(); ng.gain.setValueAtTime(.05 * vel, t0); ng.gain.exponentialRampToValueAtTime(.0005, t0 + .035);
    ns.connect(bp).connect(ng).connect(g); ns.start(t0); ns.stop(t0 + .06);
    const v = { g, nodes, end: t0 + dur }; P.voices.push(v);
    // keep at most 24 ringing notes: the oldest fades out quickly (a damper)
    P.voices = P.voices.filter(x => x.end > a.currentTime);
    while (P.voices.length > 24) { const old = P.voices.shift(); old.g.gain.setTargetAtTime(0, a.currentTime, .05); for (const o of old.nodes) try { o.stop(a.currentTime + .3); } catch { /* stopped */ } }
  }

  // music player: tracks from content.json "brittany".music ([{ "file": "x.mp3", "title": "..." }]) in web/media/brittany/music/
  const TRACKS = (B.music ?? []).filter(t => t && t.file);
  const ICON = { play: '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9.5-5.5z"/></svg>', pause: '<svg viewBox="0 0 16 16"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>',
    next: '<svg viewBox="0 0 16 16"><path d="M2.5 2.5v11l7.5-5.5zM10.5 2.5h2.5v11h-2.5z"/></svg>' };
  let player = null;
  if (TRACKS.length) {
    const audio = new Audio(); audio.preload = 'none';
    const bPlay = el('button', { innerHTML: ICON.play, ariaLabel: 'Play' }), bNext = el('button', { innerHTML: ICON.next, ariaLabel: 'Next track' });
    const title = el('span', { className: 't' }), bar = el('i'), wrapEl = el('div', { id: 'bx-player' }, [bPlay, title, ...(TRACKS.length > 1 ? [bNext] : []), el('div', { className: 'bar' }, [bar])]);
    document.body.append(wrapEl);
    let idx = 0;
    const load = i => { idx = (i + TRACKS.length) % TRACKS.length; const t = TRACKS[idx]; audio.src = MEDIA + 'music/' + encodeURIComponent(t.file); title.textContent = t.title || t.file.replace(/\.[^.]+$/, ''); bar.style.width = '0'; };
    const sync = () => { bPlay.innerHTML = audio.paused ? ICON.play : ICON.pause; bPlay.ariaLabel = audio.paused ? 'Play' : 'Pause'; };
    bPlay.onclick = () => { if (audio.paused) audio.play().catch(() => {}); else audio.pause(); };
    bNext.onclick = () => { const was = !audio.paused; load(idx + 1); if (was) audio.play().catch(() => {}); };
    audio.onplay = audio.onpause = sync; audio.onended = () => { load(idx + 1); if (idx !== 0) audio.play().catch(() => {}); else sync(); };
    audio.ontimeupdate = () => { if (audio.duration) bar.style.width = (100 * audio.currentTime / audio.duration).toFixed(1) + '%'; };
    load(0);
    player = { show(on) { wrapEl.classList.toggle('on', on); if (!on) audio.pause(); } };
  }

  whenNodes(['ix_piano_keys', 'piano_white_keys', 'piano_black_keys'], () => {
    const white = node('piano_white_keys'), black = node('piano_black_keys'), plane = node('ix_piano_keys'), piano = node('ix_piano');
    // white keys: 52 from A0 (corner1.py build_piano: key i centred at ky0 + 0.01 + (i + 0.5) kw, Blender y = three -z in the
    // keys' local frame); a black key after A, C, D, F, G
    white.geometry.computeBoundingBox(); const wb = white.geometry.boundingBox;
    // v1k (owner: "light between the keys"): bright warm lines ran along the white keys. They are diffuse baked light (they stay with
    // ?pbr=0&em=0): the keys' side faces and the long chamfers of their top edges, a few millimetres wide, get lightmap texels that
    // bleed from the lit tops (in reality the neighbour key 1.5 mm away keeps them dark), and at grazing angles they read as lines.
    // Fix that works on the current scene: a child mesh made of only those faces (normal mostly along the keyboard), drawn just in
    // front of them in a dark, partly transparent colour (sides nearly black, chamfers dimmed). It survives the close-up material
    // swaps (local probes) since it is its own mesh. ?keygap=0 shows the old look.
    // v1k bake: with corner1.py's dark flank objects (piano_key_flanks) the bake does it; this overlay is then off (no black gaps)
    // v1l: the baked black-key flanks still read red (the felt strip bounces on them and shows in their reflections): flat near-black, no probe
    if (ctx.params?.get('keygap') !== '0') node('piano_bkey_flanks')?.traverse(m => { if (m.isMesh) m.material = new THREE.MeshBasicMaterial({ color: 0x030202 }); });
    if (ctx.params?.get('keygap') !== '0' && !node('piano_key_flanks')) for (const [keys, sideCol, bevCol] of [[white, '#050302', '#0b0806'], [black, '#020101', '#040202']]) {   // black keys too (their sides read red)
      const pa = keys.geometry.attributes.position, ix = keys.geometry.index, n = ix ? ix.count : pa.count;
      const A = new THREE.Vector3(), Bv = new THREE.Vector3(), Cv = new THREE.Vector3(), N = new THREE.Vector3(), side = [], bevel = [];
      for (let t = 0; t < n; t += 3) {
        const i0 = ix ? ix.getX(t) : t, i1 = ix ? ix.getX(t + 1) : t + 1, i2 = ix ? ix.getX(t + 2) : t + 2;
        A.fromBufferAttribute(pa, i0); Bv.fromBufferAttribute(pa, i1); Cv.fromBufferAttribute(pa, i2);
        N.subVectors(Cv, Bv).cross(Bv.clone().sub(A)).normalize(); const az = Math.abs(N.z);
        if (az > .8) side.push(...A.toArray(), ...Bv.toArray(), ...Cv.toArray()); else if (az > .1 && N.y > 0) bevel.push(...A.toArray(), ...Bv.toArray(), ...Cv.toArray());
      }
      for (const [pts, col, op] of [[side, sideCol, .92], [bevel, bevCol, .7]]) {
        if (!pts.length) continue;
        const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        const m = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
        m.name = 'piano_key_gaps'; m.raycast = () => {}; m.renderOrder = 2; keys.add(m);
      }
    }
    const yMin = -wb.max.z - .00075, kw = ((-wb.min.z + .00075) - yMin) / 52;
    const WHITE_SEMI = [0, 2, 3, 5, 7, 8, 10];   // A B C D E F G above A
    const whiteMidi = i => 21 + Math.floor(i / 7) * 12 + WHITE_SEMI[i % 7];
    const hasBlack = i => 'ACDFG'.includes('ABCDEFG'[i % 7]) && i < 51;
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    function keyFromEvent(e) {
      ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
      const h = ray.intersectObjects([black, white], false)[0]; if (!h) return null;
      const l = h.object.worldToLocal(h.point.clone()), y = -l.z;
      if (h.object === black) {   // nearest boundary between two white keys that carries a black key
        const b = Math.round((y - yMin) / kw) - 1; if (b >= 0 && hasBlack(b)) return { midi: whiteMidi(b) + 1, black: true, i: b };
      }
      const i = Math.min(51, Math.max(0, Math.floor((y - yMin) / kw)));
      return { midi: whiteMidi(i), black: false, i };
    }
    // a pressed key dips (a darker overlay on it): white keys are one baked mesh, so the press shows as a shade, not a movement
    const shadeMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0, depthWrite: false });
    let shadeA = .28;
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadeMat); shade.visible = false; shade.raycast = () => {}; white.add(shade);
    let shadeT = 0; tickers.push(dt => { if (shadeT > 0) { shadeT -= dt; shadeMat.opacity = shadeA * Math.min(1, shadeT / .12); if (shadeT <= 0) shade.visible = false; } });
    const showKey = k => {
      const xc = (wb.min.x + wb.max.x) / 2;
      if (k.black) { const yc = yMin + (k.i + 1) * kw; shade.position.set(xc - .03, wb.max.y + .0162, -yc); shade.scale.set(.088, 1, kw * .56); }
      else { const yc = yMin + (k.i + .5) * kw; shade.position.set(xc, wb.max.y + .0004, -yc); shade.scale.set(.148, 1, kw - .002); }
      shadeMat.color.set(k.black ? '#fff1d6' : '#000000'); shadeMat.blending = k.black ? THREE.AdditiveBlending : THREE.NormalBlending; shadeA = k.black ? .2 : .28;
      shade.visible = true; shadeT = .25;
    };
    let last = null;
    const play = (k, vel) => { if (!k) return; if (last !== null && last !== k.midi) pianoRelease(last); last = k.midi; pianoNote(k.midi, vel); showKey(k); };
    // the computer keyboard plays too, by key position (e.code, so QWERTY, AZERTY... alike), the usual music-software layout: the
    // middle row from A is C5 to F6 (white keys; owner: an octave above middle C), the row above it the black keys; Z and X move an octave down / up. Chords work.
    const KEYS = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote'];
    const keyOf = midi => { for (let i = 0; i < 52; i++) { if (whiteMidi(i) === midi) return { midi, black: false, i }; if (whiteMidi(i) === midi - 1 && hasBlack(i)) return { midi, black: true, i }; } return null; };
    const held = new Map(); let octave = 0;   // e.code -> midi
    const releaseAll = () => { for (const m of held.values()) pianoRelease(m); held.clear(); };
    addEventListener('keyup', e => { const m = held.get(e.code); if (m !== undefined) { held.delete(e.code); pianoRelease(m); } });
    addEventListener('blur', releaseAll);
    const inst = {
      hint: 'Play with the mouse, or on your keyboard: the middle row and the one above it.',
      key(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return false;
        if (e.code === 'KeyZ' || e.code === 'KeyX') { if (!e.repeat) octave = Math.max(-4, Math.min(1, octave + (e.code === 'KeyZ' ? -1 : 1))); return true; }
        const n = KEYS.indexOf(e.code); if (n < 0) return false; if (e.repeat || held.has(e.code)) return true;
        const k = keyOf(72 + n + 12 * octave); if (!k) return true;
        try { actx().resume?.(); } catch { /* no audio */ }
        held.set(e.code, k.midi); pianoNote(k.midi, .8); showKey(k); return true;
      },
      enter() {
        phoneHint('Tap the keys to play, slide for a glissando.'); player?.show(true); loadPianoSamples();
        try { actx().resume?.(); } catch { /* no audio */ }
        white.updateWorldMatrix(true, false);
        const portrait = camera.aspect < 1;
        // the middle two octaves (C3..C5) on a portrait phone, the whole keyboard otherwise
        const yc = portrait ? yMin + 23.5 * kw : yMin + 26 * kw, halfW = (portrait ? 7.6 : 26.4) * kw;
        const xc = (wb.min.x + wb.max.x) / 2 - .02;
        const c = white.localToWorld(V3(xc, wb.max.y, -yc));
        const front = dirOf(white, 1, 0, 0);   // toward the pianist (Blender +x of the corner frame)
        const n = front.clone().multiplyScalar(.62).add(Y.clone().multiplyScalar(.78));
        const reserve = portrait ? { top: TRACKS.length ? .2 : .12, bottom: .24 } : { top: TRACKS.length ? .12 : .08, bottom: .1 };
        FOCUS_VIEW.ix_piano = FOCUS_VIEW.ix_piano_keys = frame('ix_piano', c, n, halfW, .1, reserve);
      },
      leave() { phoneHint(''); player?.show(false); if (last !== null) pianoRelease(last); last = null; releaseAll(); },
      // v1l: in the close-up a tap on a key is taken by pointer() below, so a click that reaches here is on the case, the lid or the
      // legs: it steps back (the piano fills the screen there, and 'tap elsewhere' had almost nowhere to land)
      click() { try { actx().resume?.(); } catch { /* no audio */ } if (/^ix_piano/.test(ctx.state().focus ?? '')) setTimeout(() => ctx.unfocus?.(), 30); },
      pointer(type, hit, e) {
        if (type === 'down') { const k = keyFromEvent(e); if (!k) return false; try { actx().resume?.(); } catch { /* no audio */ } play(k, .82); return true; }
        if (type === 'move') { const k = keyFromEvent(e); if (k && k.midi !== last) play(k, .62); return true; }
        if (type === 'up') { if (last !== null) pianoRelease(last); last = null; return true; }
        return false;
      },
    };
    instruments.ix_piano_keys = instruments.ix_piano = inst;
    for (const n of ['ix_piano', 'ix_piano_keys']) if (registry[n]) registry[n].inst = inst;
    window.__brittany = Object.assign(window.__brittany ?? {}, { pianoNote, pianoRelease, pianoState: () => SAMP.state + ' ' + SAMP.list.length, pianoKeyAt: (x, y) => keyFromEvent({ clientX: x, clientY: y }), kw, yMin });
  });

  // ------------------------------------------------------------------ stove close-up; the rucksack opens on its photos
  ctx.pickable('backpack_body');
  whenNodes(['ix_stove', 'backpack_body'], () => {
    const stove = node('ix_stove'), pack = node('backpack_body'), lid = node('backpack_lid');
    const packCentre = () => new THREE.Box3().setFromObject(pack).getCenter(V3());
    instruments.ix_stove = {
      hint: 'Tap the rucksack to open it.',
      enter() {
        phoneHint('Tap the rucksack to open it.');
        stove.updateWorldMatrix(true, true);
        const cs = new THREE.Box3().setFromObject(stove).getCenter(V3()), cp = packCentre();
        const front = dirOf(stove, 0, 0, -1).setY(0).normalize();        // out of the stove door (Blender +y of the stove)
        // look a little from the rucksack's side and from above, framing the stove and the rucksack together
        const n = front.clone().applyAxisAngle(Y, -.32); n.y = .5;
        const c = cs.clone().lerp(cp, .42); c.y = .44;
        const right = Y.clone().cross(n).normalize();
        const halfW = Math.abs(cs.clone().sub(cp).dot(right)) / 2 + .42;
        FOCUS_VIEW.ix_stove = frame('ix_stove', c, n, halfW, .5, camera.aspect < 1 ? { bottom: .22 } : {});
      },
      leave() { phoneHint(''); },
    };
    if (registry.ix_stove) registry.ix_stove.inst = instruments.ix_stove;

    // photos: content.json "brittany".photos ([{ "file": "x.jpg", "caption": "..." }]) in web/media/brittany/photos/
    const PHOTOS = (B.photos ?? []).filter(p => p && p.file).map(p => ({ src: MEDIA + 'photos/' + encodeURIComponent(p.file), caption: p.caption ?? '' }));
    // three prints rise out of the open rucksack and fan out (white-bordered, the first photos on them)
    const printTex = (src, i) => {
      const { c, g } = makeCanvas(256, 216); g.fillStyle = '#efe9de'; g.fillRect(0, 0, 256, 216); g.fillStyle = ['#56677a', '#6e604c', '#4b5f59'][i % 3]; g.fillRect(12, 12, 232, 168);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      if (src) { const im = new Image(); im.onload = () => { const s = Math.max(232 / im.width, 168 / im.height), w = im.width * s, h = im.height * s; g.save(); g.beginPath(); g.rect(12, 12, 232, 168); g.clip(); g.drawImage(im, 12 + (232 - w) / 2, 12 + (168 - h) / 2, w, h); g.restore(); t.needsUpdate = true; }; im.src = src; }
      return t;
    };
    const prints = [0, 1, 2].map(i => {
      // unlit, tinted to the warm low light of the corner (the scene's light is baked, these prints are not)
      const m = new THREE.Mesh(new THREE.PlaneGeometry(.12, .101), new THREE.MeshBasicMaterial({ map: printTex(PHOTOS[i]?.src, i), color: '#a8957c', side: THREE.DoubleSide }));
      m.visible = false; scene.add(m); return m;
    });
    ctx.contactShadow?.(prints);   // v1h: dynamic contact shadow of the photo prints
    let open = 0, openT = 0, rise = 0, riseT = 0;
    const LID_OPEN = 1.83;   // radians about the lid's local z (its hinge; Blender -105 degrees about y)
    const lidDir = lid ? 1 : 0;
    tickers.push(dt => {
      const k = STILL !== null ? 1 : 1 - Math.exp(-dt * 4.2);
      open += (openT - open) * k; rise += (riseT - rise) * (STILL !== null ? 1 : 1 - Math.exp(-dt * 2.6));
      if (lid) lid.rotation.z = lidDir * LID_OPEN * (open * open * (3 - 2 * open));
      const show = rise > .01; prints.forEach(p => { p.visible = show; });
      if (!show) return;
      pack.updateWorldMatrix(true, false);
      const top = pack.localToWorld(V3(0, .47, 0)), toCam = camera.position.clone().sub(top); toCam.y = 0; toCam.normalize();
      const right = Y.clone().cross(toCam).normalize();
      prints.forEach((p, i) => {
        const s = Math.min(1, Math.max(0, rise * 1.25 - i * .12)), e = s * s * (3 - 2 * s), f = (i - 1);
        p.position.copy(top).addScaledVector(Y, .02 + e * (.13 + .03 * (1 - Math.abs(f)))).addScaledVector(right, e * f * .13).addScaledVector(toCam, .04 + e * (.06 - .015 * i));
        p.lookAt(p.position.clone().add(toCam)); p.rotateZ(-f * .16 * e); p.rotateX(-.12 * e);
        p.scale.setScalar(.35 + .65 * e);
      });
    });

    // the photo viewer (DOM): one print at a time, swipe / arrows, a close button; tapping the backdrop closes it
    const img = el('img', { alt: '' }), cap = el('figcaption'), dots = el('div', { className: 'dots' });
    const fig = el('figure', {}, [img, cap]);
    const bx = el('button', { className: 'x', textContent: '✕', ariaLabel: 'Close the photos' });
    const bp = el('button', { className: 'nav prev', textContent: '‹', ariaLabel: 'Previous photo' }), bn = el('button', { className: 'nav next', textContent: '›', ariaLabel: 'Next photo' });
    const ov = el('div', { id: 'bx-photos' }, [fig, bx, bp, bn, dots]); document.body.append(ov);
    let cur = 0, sx = null;
    const showPhoto = i => {
      if (!PHOTOS.length) return; cur = (i + PHOTOS.length) % PHOTOS.length; img.src = PHOTOS[cur].src; img.style.setProperty('--r', ((cur % 3) - 1) * 1.2 + 'deg');
      cap.textContent = PHOTOS[cur].caption; dots.replaceChildren(...PHOTOS.map((_, k) => el('i', { className: k === cur ? 'on' : '' })));
      bp.style.visibility = bn.style.visibility = PHOTOS.length > 1 ? '' : 'hidden';
    };
    const openViewer = () => { if (!PHOTOS.length) return; showPhoto(cur); ov.classList.add('on'); requestAnimationFrame(() => ov.classList.add('vis')); };
    const closeViewer = () => { ov.classList.remove('vis'); setTimeout(() => { if (!ov.classList.contains('vis')) ov.classList.remove('on'); }, 450); };
    bx.onclick = e => { e.stopPropagation(); closeViewer(); };
    bp.onclick = e => { e.stopPropagation(); showPhoto(cur - 1); }; bn.onclick = e => { e.stopPropagation(); showPhoto(cur + 1); };
    ov.addEventListener('pointerdown', e => { sx = e.clientX; });
    ov.addEventListener('pointerup', e => {
      if (sx !== null && Math.abs(e.clientX - sx) > 40) showPhoto(cur + (e.clientX < sx ? 1 : -1));
      else if (e.target === ov || e.target === fig) closeViewer();
      sx = null;
    });
    addEventListener('keydown', e => {
      if (!ov.classList.contains('on')) return;
      if (e.key === 'Escape') { closeViewer(); e.stopImmediatePropagation(); } else if (e.key === 'ArrowRight') { showPhoto(cur + 1); e.stopImmediatePropagation(); } else if (e.key === 'ArrowLeft') { showPhoto(cur - 1); e.stopImmediatePropagation(); }
    }, true);
    let viewerTimer = 0;
    instruments.backpack_body = {
      hint: PHOTOS.length ? 'Tap the rucksack again to see the photos.' : 'Esc or tap elsewhere to step back.',
      enter() {
        openT = 1; riseT = 1; phoneHint(PHOTOS.length ? 'Tap the rucksack again to see the photos.' : '');
        pack.updateWorldMatrix(true, true);
        // the rucksack stands between the wall, the stove and the piano: look at it past the stove's corner, from the room and
        // above (the same side as the stove close-up), so its top and the prints rising out of it are in clear view
        const cp = packCentre(), cs = new THREE.Box3().setFromObject(stove).getCenter(V3()), front = dirOf(stove, 0, 0, -1).setY(0).normalize();
        const n = front.applyAxisAngle(Y, num('pky', -0.25)); n.y = num('pku', 0.5);
        const c = cs.lerp(cp, num('pkl', 0.9)); c.y = cp.y + .16;
        FOCUS_VIEW.backpack_body = frame('backpack_body', c, n, num('pkw', .3), .46, camera.aspect < 1 ? { top: .12, bottom: .1 } : { bottom: .08 });
        clearTimeout(viewerTimer); if (STILL === null) viewerTimer = setTimeout(() => { if (focused('backpack_body')) openViewer(); }, 1500);
      },
      leave() { openT = 0; riseT = 0; clearTimeout(viewerTimer); closeViewer(); phoneHint(''); },
      click() { if (focused('backpack_body')) openViewer(); },
    };
    if (registry.backpack_body) registry.backpack_body.inst = instruments.backpack_body;
    window.__brittany = Object.assign(window.__brittany ?? {}, { openViewer, closeViewer, packState: () => ({ open, rise, lid: lid?.rotation.z }) });
  });
}
