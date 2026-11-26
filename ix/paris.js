// ix/paris.js: interactions of the Paris (corner 2) corner (v1g: moved out of main.js so each corner's interactions live in one file).
// setup(ctx) runs once at start-up, before the click registry is built; see the ctx object in main.js for what it provides.
export function setup(ctx) {
  const { THREE, scene, node, worldPos, whenNodes, makeCanvas, paintMesh, beep, tickers, instruments, registry } = ctx;
  // --- Oscilloscope: a live sine trace on the green CRT
  whenNodes(['ix_scope_screen'], () => {
    const mesh = node('ix_scope_screen');
    if (mesh) {
      const S = makeCanvas(256, 192); paintMesh(mesh, S.c); const tex = mesh.material.map; let amp = 1, ph = 0;
      tickers.push((dt, t) => {
        const g = S.g; g.fillStyle = '#04140a'; g.fillRect(0, 0, 256, 192); g.strokeStyle = 'rgba(80,255,140,.18)'; g.lineWidth = 1;
        // v1g: a real 10 x 8 division graticule with minor ticks on the centre lines (matches the rebuilt scope's screen)
        for (let i = 0; i <= 10; i++) { const x = i * 25.6; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 192); g.stroke(); } for (let j = 0; j <= 8; j++) { const y = j * 24; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
        for (let k = 0; k <= 50; k++) { const x = k * 5.12; g.beginPath(); g.moveTo(x, 93); g.lineTo(x, 99); g.stroke(); } for (let k = 0; k <= 40; k++) { const y = k * 4.8; g.beginPath(); g.moveTo(125, y); g.lineTo(131, y); g.stroke(); }
        ph += dt * 3.2; amp += (1 - amp) * dt * 2;
        g.strokeStyle = '#6dffa0'; g.shadowColor = '#3dff77'; g.shadowBlur = 8; g.lineWidth = 2.2; g.beginPath();
        for (let x = 0; x <= 256; x += 2) { const y = 96 + Math.sin(x * .05 - ph) * 52 * amp * (.8 + .2 * Math.sin(t * .7)) + Math.sin(x * .21 + ph * 2) * 4; x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke(); g.shadowBlur = 0; tex.needsUpdate = true;
      });
      instruments.ix_scope_screen = { click() { amp = 2.2; beep(220, .3, 'sine', .08); } };
    }
  });

  const { camera, FOCUS_VIEW, hint: setHint, focusKey } = ctx;
  // v1h: the white sheets ('newspaper', exported in the San Francisco chunk) became a closed laptop in the Paris chunk; a San
  // Francisco chunk built from an older corner2.py would still carry them, on top of the laptop: hide them if they turn up
  whenNodes(['newspaper'], () => { const o = node('newspaper'); if (o) o.visible = false; });
  // v1h: the laptop's bead-blasted aluminium: fully metallic it mirrored the warm attic as a bronze slab (the Blender material says
  // the same since v1h; this keeps scenes exported before that change right)
  // v1i follow-up: the laptop is now the Sketchfab MacBook (one node `laptop`, materials laptop_alu_sk / laptop_logo_sk / laptop_rubber_sk,
  // already right in Blender): only the old scripted aluminium material (clay_v1h_laptop_alu) is still corrected here
  whenNodes(['laptop'], () => { for (const n of ['laptop', 'laptop_lid']) node(n)?.traverse(m => { if (m.isMesh && m.material?.isMeshStandardMaterial && /clay_v1h_laptop|^pr_v1h_laptop/.test(m.material.name)) {
    m.material.metalness = 0.35; m.material.roughness = Math.max(m.material.roughness, 0.42); m.material.color?.set('#c3c5c8'); } }); });
  // v1h: the cryostat insert is tall and slim: a closer, slightly raised close-up
  FOCUS_VIEW.ix_cryostat = { dist: 0.62, up: 0.12 };
  // v1k: the two card objects on existing props (law volumes in the low bookcase, the open essay on the armchair's arm): clickable even
  // before content.json gives them a card ("pick": true does the same); close-up framing for each
  ctx.pickable('law_books'); ctx.pickable('essay_book');
  FOCUS_VIEW.law_books = { dist: 0.7, up: 0.1 };
  FOCUS_VIEW.essay_book = { dist: 0.36, up: 0.9, yaw: 1.57 };   // from the seat side: the pages read upright
  // v1k follow-up (owner: the bookcase under the gable window is the obvious one to click): its books open the same card as law_books,
  // framed on the upper row (over the floor stack, clear of the armchair). The law bookcase sits in the darkest corner: lifted close-up.
  ctx.pickable('bookcase_gable_a_books'); if (ctx.cardAlias) ctx.cardAlias.bookcase_gable_a_books = 'ix_scope'   // its spines are physics titles: the Physics card;
  FOCUS_VIEW.bookcase_gable_a_books = { dist: 0.62, up: 0.25, yaw: -0.22, offset: [0, 0.13, 0], fixed: true };
  FOCUS_VIEW.law_books.gain = 1.6;
  const PHONE_LIKE = () => !!ctx.PHONE || innerWidth < innerHeight;   // phone or portrait: lighter canvas, a little further back
  // small deterministic PRNG (the drawing must look the same on every load and in ?still captures)
  const prng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // --- Patent (v1h, owner: "a patent with drawings; the first page is just text, we can't read it"): the DRAWING sheet of
  // T. A. Edison's electric lamp, US 223,898 (1880, public domain), in the line-art style of the Patent Office drawings of the
  // time (Fig. 1 the lamp: bulb, carbon spiral, clamps, platina leading-wires through the sealed stem, base; Fig. 2 the spiral;
  // Fig. 3 a clamp), on yellowed paper; the first printed text page lies under it, turned a little, one corner showing.
  function paper(g, W, H, rnd, c0, c1) {
    const pg = g.createLinearGradient(0, 0, W, H); pg.addColorStop(0, c0); pg.addColorStop(1, c1); g.fillStyle = pg; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 2600; k++) { g.fillStyle = `rgba(120,95,60,${rnd() * 0.05})`; g.fillRect(rnd() * W, rnd() * H, 2, 2); }   // paper fibre
    for (let k = 0; k < 7; k++) { const x = rnd() * W, y = rnd() * H, r = 6 + rnd() * 18, f = g.createRadialGradient(x, y, 0, x, y, r);   // foxing
      f.addColorStop(0, 'rgba(150,100,40,.10)'); f.addColorStop(1, 'rgba(150,100,40,0)'); g.fillStyle = f; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    const e = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .42, W / 2, H / 2, Math.max(W, H) * .75);   // aged edges
    e.addColorStop(0, 'rgba(140,100,45,0)'); e.addColorStop(1, 'rgba(140,100,45,.22)'); g.fillStyle = e; g.fillRect(0, 0, W, H);
  }
  function paintTextPage(g, W, H) {   // the first printed page of the specification (v1g)
    paper(g, W, H, prng(7), '#ece4cf', '#e2d7bb');
    const ink = '#23201c', L = 110, R = W - 90; let y = 120; const center = t => g.fillText(t, (L + R - g.measureText(t).width) / 2, y);
    g.fillStyle = ink;
    g.font = 'bold 34px Georgia,serif'; center('UNITED STATES PATENT OFFICE.'); y += 40;
    g.fillRect((L + R) / 2 - 90, y - 18, 180, 1.5); y += 34;
    g.font = '24px Georgia,serif'; center('THOMAS A. EDISON, OF MENLO PARK, NEW JERSEY.'); y += 48;
    g.font = 'bold 28px Georgia,serif'; center('ELECTRIC-LAMP.'); y += 40;
    g.font = 'italic 19px Georgia,serif'; center('SPECIFICATION forming part of Letters Patent No. 223,898, dated January 27, 1880.'); y += 28;
    g.font = 'italic 17px Georgia,serif'; center('Application filed November 4, 1879.'); y += 56;
    const body = ['To all whom it may concern:',
      'Be it known that I, THOMAS ALVA EDISON, of Menlo Park, in the State of New Jersey, United States of America, have invented an Improvement in Electric Lamps, and in the method of manufacturing the same, (Case No. 186,) of which the following is a specification.',
      'The object of this invention is to produce electric lamps giving light by incandescence, which lamps shall have high resistance, so as to allow of the practical subdivision of the electric light.',
      'The invention consists in a light-giving body of carbon wire or sheets coiled or arranged in such a manner as to offer great resistance to the passage of the electric current, and at the same time present but a slight surface from which radiation can take place.',
      'The invention further consists in placing such burner of great resistance in a nearly-perfect vacuum, to prevent oxidation and injury to the conductor by the atmosphere. The current is conducted into the vacuum-bulb through platina wires sealed into the glass.',
      'The invention further consists in the method of manufacturing carbon conductors of high resistance, so as to be suitable for giving light by incandescence, and in the manner of securing perfect contact between the metallic conductors or leading-wires and the carbon conductor.'];
    g.font = '21px Georgia,serif'; const LH = 31; let line = 0;
    for (const [pi, para] of body.entries()) {
      const words = para.split(' '), rows = []; let cur = [];
      for (const w of words) { const t = [...cur, w].join(' '); if (g.measureText(t).width > R - L - (cur.length ? 0 : 36) && cur.length) { rows.push(cur); cur = [w]; } else cur.push(w); }
      if (cur.length) rows.push(cur);
      rows.forEach((ws, ri) => {
        const x0 = L + (ri === 0 && pi > 0 ? 36 : 0), last = ri === rows.length - 1;
        if (last || ws.length === 1) g.fillText(ws.join(' '), x0, y);
        else { const tw = ws.reduce((a, w) => a + g.measureText(w).width, 0), gap = (R - x0 - tw) / (ws.length - 1); let x = x0; for (const w of ws) { g.fillText(w, x, y); x += g.measureText(w).width + gap; } }
        line++; if (line % 5 === 0) { g.font = '15px Georgia,serif'; g.fillText(String(line), L - 52, y); g.font = '21px Georgia,serif'; }
        y += LH;
      });
      y += 8;
    }
  }
  function paintDrawing(g, W, H) {
    const rnd = prng(23); paper(g, W, H, rnd, '#ebdfbd', '#ddcb9d');
    const ink = '#1c1915'; g.strokeStyle = ink; g.fillStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round';
    const lw = w => { g.lineWidth = w; };
    const line = (pts, w = 2.2) => { lw(w); g.beginPath(); pts.forEach(([x, y], k) => k ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
    const label = (t, x, y, lead) => { g.font = 'italic 27px Georgia,serif'; g.fillText(t, x, y);   // a reference letter and its curved leader
      if (lead) { lw(1.1); g.beginPath(); const sx = x + (lead[0] < x ? -3 : 16), sy = y - 9; g.moveTo(sx, sy); g.quadraticCurveTo((sx + lead[0]) / 2, sy - 14, lead[0], lead[1]); g.stroke(); } };
    // border and heading, as on the sheet
    lw(2.4); g.strokeRect(46, 46, W - 92, H - 92);
    g.textAlign = 'center';
    g.font = 'bold 30px Georgia,serif'; g.fillText('T. A. EDISON.', W / 2, 112);
    g.font = 'italic 30px Georgia,serif'; g.fillText('Electric-Lamp.', W / 2, 152);
    g.textAlign = 'left'; g.font = '24px Georgia,serif'; g.fillText('No. 223,898.', 96, 194);
    g.textAlign = 'right'; g.fillText('Patented Jan. 27, 1880.', W - 96, 194); g.textAlign = 'left';
    // helix seen slightly from above: front strands strong, back strands fine
    function helix(cx, y0, y1, r, turns, w = 2.6) {
      const N = Math.round(turns * 48), pts = [];
      for (let k = 0; k <= N; k++) { const t = k / N * turns * Math.PI * 2; pts.push([cx + r * Math.sin(t), y0 + (y1 - y0) * k / N + r * .26 * Math.cos(t), Math.cos(t)]); }
      for (let k = 0; k < N; k++) { const [x, y, f] = pts[k], [x2, y2] = pts[k + 1]; lw(f > 0 ? w : w * .45); g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); }
      return [pts[0], pts[N]];
    }
    // ---- Fig. 1: the lamp
    const X = 360;
    lw(2.6); g.beginPath(); g.moveTo(345, 850); g.bezierCurveTo(330, 760, 180, 700, 180, 540); g.bezierCurveTo(180, 400, 268, 316, 350, 312);
    g.lineTo(355, 292); g.quadraticCurveTo(360, 284, 365, 292); g.lineTo(370, 312); g.bezierCurveTo(452, 316, 540, 400, 540, 540); g.bezierCurveTo(540, 700, 390, 760, 375, 850); g.stroke();
    line([[345, 850], [345, 905]], 2.6); line([[375, 850], [375, 905]], 2.6);
    for (let k = 0; k < 9; k++) { lw(1.1); g.beginPath(); g.arc(X, 540, 172 - k * 5.5, -0.75 + k * .05, 0.55 - k * .07); g.stroke(); }   // shading of the glass
    for (let k = 0; k < 4; k++) { lw(1.0); g.beginPath(); g.arc(X, 540, 168 - k * 6, Math.PI * 1.12, Math.PI * 1.32); g.stroke(); }
    line([[350, 850], [352, 694]], 1.8); line([[370, 850], [368, 694]], 1.8);                       // re-entrant stem
    lw(1.8); g.beginPath(); g.ellipse(X, 690, 15, 6, 0, 0, Math.PI * 2); g.stroke();                 // pinch where the wires are sealed
    line([[355, 690], [348, 650], [322, 614]], 1.6); line([[365, 690], [372, 650], [398, 614]], 1.6);   // platina leading-wires
    line([[357, 700], [357, 905]], 1.3); line([[363, 700], [363, 905]], 1.3);                         // the wires down the stem
    for (const cx of [318, 402]) { lw(2); g.strokeRect(cx - 9, 588, 18, 26); line([[cx - 9, 601], [cx + 9, 601]], 1); }   // clamps
    const [h0, h1] = helix(X, 410, 560, 58, 7);
    line([[h1[0], h1[1]], [398, 575], [402, 588]], 2.4);                                                // lower end to the right clamp
    line([[h0[0], h0[1]], [372, 400], [300, 420], [292, 520], [312, 570], [318, 588]], 2.4);             // upper end round to the left clamp
    lw(2.2); g.strokeRect(298, 905, 124, 70);                                                            // base
    g.save(); g.beginPath(); g.rect(298, 905, 124, 70); g.clip(); lw(1);
    for (let k = -80; k < 140; k += 9) { g.beginPath(); g.moveTo(298 + k, 975); g.lineTo(298 + k + 70, 905); g.stroke(); } g.restore();
    line([[345, 975], [338, 1010], [322, 1040]], 1.8); line([[375, 975], [382, 1010], [398, 1040]], 1.8);   // wires out of the base
    for (const [x, y] of [[322, 1040], [398, 1040]]) { lw(1.6); g.beginPath(); g.arc(x, y + 6, 6, 0, Math.PI * 2); g.stroke(); }
    label('a', 452, 470, [418, 482]); label('b', 560, 430, [532, 452]); label('c', 262, 610, [306, 600]); label('c', 430, 640, [410, 610]);
    label('d', 300, 680, [342, 664]); label('d', 412, 690, [378, 664]); label('e', 402, 728, [376, 694]); label('m', 384, 286);
    label('x', 296, 1060); label('x', 410, 1060); label('f', 440, 950, [424, 940]);
    g.font = 'italic 32px Georgia,serif'; g.fillText('Fig. 1.', 300, 1118);
    // ---- Fig. 2: the carbon spiral alone, its ends flattened for the clamps
    const [s0, s1] = helix(760, 310, 520, 46, 9, 2.4);
    line([[s0[0], s0[1]], [760, 296], [760, 268]], 2.4); line([[s1[0], s1[1]], [760, 540], [760, 566]], 2.4);
    lw(2); g.strokeRect(752, 246, 16, 22); g.strokeRect(752, 566, 16, 22);
    label("a'", 826, 420, [806, 420]); label('a', 784, 262, [770, 256]);
    g.font = 'italic 32px Georgia,serif'; g.fillText('Fig. 2.', 708, 640);
    // ---- Fig. 3: a clamp holding the carbon on the platina wire
    lw(2.2); g.strokeRect(728, 758, 64, 46); lw(1.6); g.beginPath(); g.arc(760, 781, 9, 0, Math.PI * 2); g.stroke(); line([[754, 775], [766, 787]], 1.4);
    line([[760, 700], [760, 758]], 4.2); line([[756, 804], [752, 880]], 1.8); line([[764, 804], [768, 880]], 1.8);
    label('a', 778, 724, [764, 726]); label('c', 812, 790, [794, 784]); label('d', 724, 866, [752, 856]);
    g.font = 'italic 32px Georgia,serif'; g.fillText('Fig. 3.', 708, 950);
    // ---- witnesses and inventor (signatures left as illegible scribbles)
    const scrib = (x, y, w) => { lw(1.6); g.beginPath(); g.moveTo(x, y); let cx = x; while (cx < x + w) { const s = 10 + rnd() * 16; g.bezierCurveTo(cx + s * .3, y - 16 - rnd() * 14, cx + s * .7, y + 10, cx + s, y - 2 + rnd() * 6); cx += s; } g.stroke(); };
    g.font = 'italic 23px Georgia,serif'; g.fillText('Witnesses:', 96, 1196); scrib(110, 1240, 200); scrib(110, 1290, 170);
    g.fillText('Inventor:', 560, 1196); g.font = 'italic 34px Georgia,serif'; g.fillText('Thomas A. Edison', 572, 1246);
    g.font = 'italic 23px Georgia,serif'; g.fillText('per', 572, 1292); scrib(616, 1290, 150); g.fillText('Atty.', 790, 1292);
  }
  whenNodes(['ix_patent'], () => {
    const mesh = node('ix_patent');
    if (!mesh) return;
    const W = 960, H = 1360;
    // v1h: the sheet is turned a quarter turn in its own plane so the page reads upright from the room (its top away from the
    // visitor); it is unbaked and flat, the glasses still stand on it
    const turn = (geo, ang, shift) => { const P = geo.attributes.position, c = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), o = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) c.add(o.fromBufferAttribute(P, i)); c.divideScalar(P.count);
      o.fromBufferAttribute(P, 0); a.fromBufferAttribute(P, 1).sub(o); b.fromBufferAttribute(P, 3 % P.count).sub(o);
      const n = a.clone().cross(b).normalize(), e1 = a.clone().normalize(), e2 = n.clone().cross(e1).normalize(), sz = Math.max(a.length(), b.length());
      geo.translate(-c.x, -c.y, -c.z); geo.applyMatrix4(new THREE.Matrix4().makeRotationAxis(n, ang));
      const sh = e1.clone().multiplyScalar(shift[0] * sz).addScaledVector(e2, shift[1] * sz).add(c); geo.translate(sh.x, sh.y, sh.z);
      geo.computeBoundingBox(); geo.computeBoundingSphere(); };
    turn(mesh.geometry, ctx.num('prot', Math.PI / 2), [ctx.num('psx', 0.09), ctx.num('psy', 0)]);
    // the text page underneath: the same quad turned a few degrees and shifted, so a corner shows from under the drawing
    const S2 = makeCanvas(W, H); paintTextPage(S2.g, W, H);
    const geo = mesh.geometry.clone(); turn(geo, -0.11, [-0.07, 0.05]);
    const under = new THREE.Mesh(geo); under.name = 'patent_page1'; under.userData = { ...mesh.userData }; paintMesh(under, S2.c);
    under.material.toneMapped = true; under.material.color.setScalar(0.55); under.material.polygonOffset = true; under.material.polygonOffsetFactor = -1; under.material.polygonOffsetUnits = -2;
    mesh.add(under); under.material.map.needsUpdate = true;
    const S = makeCanvas(W, H); paintMesh(mesh, S.c); const tex = mesh.material.map;
    mesh.material.toneMapped = true; mesh.material.color.setScalar(0.62);   // unlit but not glowing: sits with the lit papers around it
    mesh.material.polygonOffset = true; mesh.material.polygonOffsetFactor = -2; mesh.material.polygonOffsetUnits = -4;
    paintDrawing(S.g, W, H); tex.anisotropy = 8; tex.needsUpdate = true;
    instruments.ix_patent = {};
    FOCUS_VIEW.ix_patent = { dist: 0.42 };   // read by main.js for flat objects once it honours V.dist there (see the v1h report)
  });

  // --- AR sandbox (v1h, owner: "get closer, from a bit higher, play with the sand and have the projected colours change").
  // Close-up from above; while focused, dragging over the sand digs (or piles up: tap the red shovel, or press P / D) the
  // heightfield of `sandbox_sand`; the sand slumps to its angle of repose and the projected Magic-Sand picture (elevation colours,
  // contour lines, shoreline, hillshade: the same ramp as blender/make_sandbox_texture.py) is redrawn live on a canvas. On leaving
  // (or after 40 s untouched) the sand eases back to its sculpted shape and the baked picture comes back.
  // Magic-Sand port (ix/paris/magicsand/, GPL-2.0, see its NOTICE): once loaded, the projected picture is drawn by the real
  // Magic-Sand shaders on the GPU (colour map + contour lines from the live heightfield) and stays on the sand at all times; the
  // canvas painter below is only the fallback. While focused, a small panel toggles the original's animals (fish, sharks and
  // rabbits, or the mothers game) and moves the sea level (keys: A animals, M mothers, + / - sea level). ?ms=0 turns it off.
  whenNodes(['sandbox_sand', 'ix_sandbox'], () => {
    const sand = node('sandbox_sand'), root = node('ix_sandbox'), shovel = node('sandbox_shovel');
    const P = sand?.geometry?.attributes?.position; if (!P) return;
    const NU = 84, NV = 62, NY = NV + 1, XI = 0.255, YI = 0.175, Z0 = 0.17;     // sandbox.py: grid, inner half sizes, box floor
    const H = new Float32Array((NU + 1) * NY), CAP = new Float32Array(H.length), vmap = [];
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i); if (y < Z0 + 0.004) continue;   // skirt bottoms and the floor face stay put
      const ci = Math.round((P.getX(i) + XI) / (2 * XI) * NU), cj = Math.round((-P.getZ(i) + YI) / (2 * YI) * NV);
      if (ci < 0 || ci > NU || cj < 0 || cj > NV) continue;
      const c = ci * NY + cj; H[c] = y - Z0; vmap.push(i, c);
    }
    if (!vmap.length) return;
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const e = Math.min(i / NU, 1 - i / NU, j / NV, 1 - j / NV); CAP[i * NY + j] = Math.min(0.15, 0.104 + Math.max(0, e - 0.03) * 0.9); }
    const H0 = H.slice(), DX = 2 * XI / NU, DY = 2 * YI / NV;
    // projected picture: canvas painted from the heightfield
    const CW = PHONE_LIKE() ? 288 : 448, CH = Math.round(CW * YI / XI), S = makeCanvas(CW, CH), img = S.g.createImageData(CW, CH);
    const tex = new THREE.CanvasTexture(S.c); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 4;
    const WATER = 0.060, STEP = 0.005;
    const RAMP = [[0.028, [8, 16, 120]], [0.045, [10, 70, 200]], [WATER - 0.001, [70, 170, 245]], [WATER + 0.0005, [40, 150, 60]], [0.078, [110, 190, 50]],
      [0.092, [230, 225, 50]], [0.106, [235, 150, 40]], [0.120, [190, 80, 35]], [0.134, [140, 70, 50]], [0.146, [245, 245, 245]]];
    const LUTN = 640, HMAX = 0.16, LUT = new Float32Array(LUTN * 3);
    for (let k = 0; k < LUTN; k++) { const h = k / (LUTN - 1) * HMAX; let r = RAMP[0][1];
      if (h >= RAMP[RAMP.length - 1][0]) r = RAMP[RAMP.length - 1][1];
      else for (let q = 0; q < RAMP.length - 1; q++) if (h >= RAMP[q][0] && h < RAMP[q + 1][0]) { const f = (h - RAMP[q][0]) / (RAMP[q + 1][0] - RAMP[q][0]); r = RAMP[q][1].map((x, z) => x + (RAMP[q + 1][1][z] - x) * f); break; }
      LUT.set(r, k * 3); }
    const NPX = CW * CH, I0 = new Int32Array(NPX), WX = new Float32Array(NPX), WY = new Float32Array(NPX), GR = new Float32Array(NPX), HP = new Float32Array(NPX);
    { const rnd = prng(11); for (let py = 0; py < CH; py++) for (let px = 0; px < CW; px++) {
        const p = py * CW + px, fx = (px + .5) / CW * NU, fy = (1 - (py + .5) / CH) * NV, i = Math.min(NU - 1, fx | 0), j = Math.min(NV - 1, fy | 0);
        I0[p] = i * NY + j; WX[p] = fx - i; WY[p] = fy - j; GR[p] = 1 + 0.07 * (rnd() + rnd() + rnd() - 1.5) * 1.4; } }
    const SUN = [-0.6, 0.55, 0.58], SL = Math.hypot(...SUN); SUN.forEach((x, k) => SUN[k] = x / SL);
    const PXS = 2 * XI / CW;
    function paint() {
      for (let p = 0; p < NPX; p++) { const c = I0[p], wx = WX[p], wy = WY[p];
        HP[p] = (H[c] * (1 - wx) + H[c + NY] * wx) * (1 - wy) + (H[c + 1] * (1 - wx) + H[c + NY + 1] * wx) * wy; }
      const d = img.data;
      for (let py = 0; py < CH; py++) for (let px = 0; px < CW; px++) {
        const p = py * CW + px, h = HP[p];
        const gx = (HP[px < CW - 1 ? p + 1 : p] - HP[px > 0 ? p - 1 : p]) * .5, gy = (HP[py < CH - 1 ? p + CW : p] - HP[py > 0 ? p - CW : p]) * .5;
        const gm = Math.hypot(gx, gy) + 1e-9, f = h / STEP, fr = Math.round(f), dist = Math.abs(f - fr) * STEP / gm;
        let ln = Math.min(1, Math.max(0, 1 - (dist - (fr % 4 === 0 ? 1.3 : 0.7) * .5))) * (fr % 4 === 0 ? .8 : .6); if (h < WATER - 0.0008) ln *= .45;
        const sw = 1 - 0.7 * Math.min(1, Math.max(0, 1.6 - Math.abs(h - WATER) / gm));
        const nx = -gx / PXS, ny = gy / PXS, nl = Math.hypot(nx, ny, 1), sh = Math.max(0, (nx * SUN[0] + ny * SUN[1] + SUN[2]) / nl) / SUN[2];
        const k = (1 - ln) * sw * (.72 + .28 * sh) * GR[p], li = Math.min(LUTN - 1, Math.max(0, Math.round(h / HMAX * (LUTN - 1)))) * 3, q = p * 4;
        d[q] = LUT[li] * k; d[q + 1] = LUT[li + 1] * k; d[q + 2] = LUT[li + 2] * k; d[q + 3] = 255;
      }
      S.g.putImageData(img, 0, 0); tex.needsUpdate = true;
    }
    let ms = null;   // the Magic-Sand port, once loaded
    const paintAny = () => ms ? ms.markDirty() : paint();
    function pushMesh() { for (let k = 0; k < vmap.length; k += 2) P.setY(vmap[k], Z0 + H[vmap[k + 1]]); P.needsUpdate = true; }
    // sand physics: a brush that digs (the sand removed is thrown onto a ring round the hole) or piles up, then slumping to the
    // angle of repose (about 33 degrees)
    const R = 0.03, R2 = R * R;
    function brush(u, v, amt, dig) {
      const x0 = u * 2 * XI, y0 = v * 2 * YI, i0 = Math.max(0, Math.floor((x0 - 1.8 * R) / DX)), i1 = Math.min(NU, Math.ceil((x0 + 1.8 * R) / DX)),
        j0 = Math.max(0, Math.floor((y0 - 1.8 * R) / DY)), j1 = Math.min(NV, Math.ceil((y0 + 1.8 * R) / DY));
      let moved = 0, ringW = 0;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const dx = i * DX - x0, dy = j * DY - y0, d2 = dx * dx + dy * dy, c = i * NY + j;
        if (d2 < R2) { const w = (1 - d2 / R2) ** 2, a = amt * w;
          if (dig) { const t = Math.min(a, H[c] - 0.02); if (t > 0) { H[c] -= t; moved += t; } }
          else { const t = Math.min(a, CAP[c] - H[c]); if (t > 0) H[c] += t; } }
        else if (d2 < 3.2 * R2) ringW += 1;
      }
      if (dig && moved > 0 && ringW > 0) { const add = moved / ringW;
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const dx = i * DX - x0, dy = j * DY - y0, d2 = dx * dx + dy * dy, c = i * NY + j;
          if (d2 >= R2 && d2 < 3.2 * R2) H[c] = Math.min(CAP[c], H[c] + add); } }
    }
    const MAXD = Math.min(DX, DY) * 0.65;
    function relax(iters) {
      let worst = 0;
      for (let it = 0; it < iters; it++) {
        const fw = it % 2 === 0;
        for (let ii = 0; ii <= NU; ii++) { const i = fw ? ii : NU - ii;
          for (let jj = 0; jj <= NV; jj++) { const j = fw ? jj : NV - jj, c = i * NY + j;
            if (i < NU) { const n = c + NY, d = H[c] - H[n], ex = Math.abs(d) - MAXD; if (ex > 0) { const t = Math.sign(d) * ex * .25; H[c] -= t; H[n] += t; if (ex > worst) worst = ex; } }
            if (j < NV) { const n = c + 1, d = H[c] - H[n], ex = Math.abs(d) - MAXD; if (ex > 0) { const t = Math.sign(d) * ex * .25; H[c] -= t; H[n] += t; if (ex > worst) worst = ex; } }
          } }
      }
      return worst;
    }
    const mat = sand.material, orig = { map: mat.map, em: mat.emissiveMap };
    const st = { live: false, restoring: false, down: false, dig: true, cur: null, last: null, idle: 0, acc: 1, settle: 0, changed: false };
    const hintText = () => st.dig ? 'Drag on the sand to dig. Tap the red shovel to pile sand up instead.' : 'Drag on the sand to pile it up. Tap the red shovel to dig instead.';
    const cone = node('sandbox_cone');   // the faint projection beam reads as a glass sheet when looked down through: hidden in the close-up
    function showTex(t) { mat.map = t; if ('emissiveMap' in mat && orig.em) mat.emissiveMap = t; }
    function goLive() { if (st.live) return; st.live = true; if (!ms) showTex(tex); paintAny(); }
    function goBaked() { st.live = false; st.restoring = false; H.set(H0); pushMesh(); if (ms) ms.markDirty(); else showTex(orig.map); sand.geometry.computeBoundingSphere(); }
    const rc = new THREE.Raycaster(), ndc = new THREE.Vector2(), lp = new THREE.Vector3();
    function hitAt(e, withShovel) {
      ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); rc.setFromCamera(ndc, camera);
      const h = rc.intersectObjects(withShovel && shovel ? [sand, shovel] : [sand], true)[0]; if (!h) return null;
      if (h.object !== sand) return { shovel: true };
      sand.worldToLocal(lp.copy(h.point)); return { u: (lp.x + XI) / (2 * XI), v: (-lp.z + YI) / (2 * YI) };
    }
    tickers.push(dt => {
      if (!st.live) return;
      let dirty = false;
      if (st.down && st.cur) {
        const L = st.last ?? st.cur, du = (st.cur.u - L.u) * 2 * XI, dv = (st.cur.v - L.v) * 2 * YI, dist = Math.hypot(du, dv);
        const n = Math.max(1, Math.ceil(dist / (R * .35))), amt = (0.05 * dt + 0.2 * dist) / n;
        for (let k = 1; k <= n; k++) brush(L.u + (st.cur.u - L.u) * k / n, L.v + (st.cur.v - L.v) * k / n, amt, st.dig);
        st.last = st.cur; st.settle = 1.2; st.changed = true; st.idle = 0; dirty = true;
      } else st.idle += dt;
      if (focusKey() === 'ix_sandbox' && st.changed && st.idle > 40) st.restoring = true;
      if (st.restoring) {
        const k = 1 - Math.exp(-dt * 2.2); let m = 0;
        for (let c = 0; c < H.length; c++) { const d = H0[c] - H[c]; H[c] += d * k; m = Math.max(m, Math.abs(d)); }
        dirty = true; st.changed = false;
        if (m < 0.0004) { if (focusKey() === 'ix_sandbox') { H.set(H0); st.restoring = false; } else { goBaked(); return; } }
      } else if (st.settle > 0) { st.settle -= dt; if (relax(2) > 1e-4) { dirty = true; st.settle = Math.max(st.settle, .2); } }
      if (!dirty) return;
      pushMesh(); st.acc += dt;
      if (st.acc >= 1 / 30) { st.acc = 0; paintAny(); }
    });
    instruments.ix_sandbox = {
      hint: hintText(),
      enter() {
        goLive(); st.restoring = false; st.idle = 0; if (cone) cone.visible = false; msPanel(true);
        // close-up from above the middle of the sand (the empty's box also holds the stand and the table)
        const bc = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3()), sc = new THREE.Box3().setFromObject(sand).getCenter(new THREE.Vector3());
        FOCUS_VIEW.ix_sandbox = { offset: sc.sub(bc).toArray(), dist: PHONE_LIKE() ? 0.72 : 0.6, up: 1.8, fixed: true };
        this.hint = hintText();
      },
      leave() { msPanel(false); if (cone) cone.visible = true; st.down = false; st.cur = st.last = null; if (st.live) st.restoring = true; },
      pointer(type, hit, e) {
        if (type === 'down') {
          const h = hitAt(e, true); if (!h) return false;
          if (h.shovel) { st.dig = !st.dig; this.hint = hintText(); setHint(this.hint); beep(st.dig ? 330 : 440, .12, 'sine', .05); return true; }
          st.down = true; st.cur = h; st.last = null; return true;
        }
        if (type === 'move') { if (!st.down) return false; const h = hitAt(e, false); if (h) st.cur = h; else { st.cur = null; st.last = null; } return true; }
        if (type === 'up') { const was = st.down; st.down = false; st.cur = st.last = null; sand.geometry.computeBoundingSphere(); return was; }
        return false;
      },
      key(e) {
        if (ms && msKey(e.key)) return true;
        const k = e.key.toLowerCase(); if (k !== 'p' && k !== 'd') return false;
        st.dig = k === 'd'; this.hint = hintText(); setHint(this.hint); return true;
      },
    };
    // debug / capture hook: window.__sandbox.dig(u, v, strokes, dig) carves a stroke without a pointer
    window.__sandbox = { st, dig(u0, v0, u1, v1, dig = true, steps = 30) { goLive(); for (let k = 0; k <= steps; k++) brush(u0 + (u1 - u0) * k / steps, v0 + (v1 - v0) * k / steps, 0.012, dig); relax(40); pushMesh(); paintAny(); st.changed = true; },
      get ms() { return ms; }, animals: m => msSet(m), sea: mm => msSea(mm) };
    // --- Magic-Sand hook (everything else lives in ix/paris/magicsand/)
    let msUI = null;
    const msRun = () => focusKey() === 'ix_sandbox';   // the animals move only in the close-up (the box is out of view from the corner)
    function msSet(m) { if (!ms) return; ms.setAnimals(ms.mode === m ? 'off' : m); msSync(); }
    function msSea(mm) { if (!ms) return; ms.seaLevel(mm); msSync(); }
    function msKey(key) { const k = key.toLowerCase();
      if (k === 'a') msSet('animals'); else if (k === 'm') msSet('mothers'); else if (k === '+' || k === '=') msSea(10); else if (k === '-' || k === '_') msSea(-10); else return false; return true; }
    function msSync() { if (!msUI) return; for (const b of msUI.querySelectorAll('[data-m]')) b.classList.toggle('on', ms.mode === b.dataset.m);
      const v = -ms.kinect.verticalOffset; msUI.querySelector('.lv').textContent = (v > 0 ? '+' : '') + v + ' mm'; }
    function msPanel(on) {
      if (!ms) return;
      if (!msUI) {
        const css = document.createElement('style');
        css.textContent = `#msctl{position:fixed;z-index:4;left:50%;transform:translateX(-50%);top:max(20px,env(safe-area-inset-top));display:flex;gap:6px;align-items:center;
          font:15px "Instrument Serif",Georgia,serif;color:var(--ink,#f3e6d0);opacity:0;pointer-events:none;transition:opacity .4s}
          #msctl.on{opacity:1;pointer-events:auto}#msctl button{font:inherit;color:inherit;background:rgba(12,9,7,.55);border:1px solid rgba(243,230,208,.32);
          border-radius:15px;padding:4px 11px;cursor:pointer;-webkit-tap-highlight-color:transparent}#msctl button.on{background:rgba(243,230,208,.88);color:#16110c}
          #msctl .sea{display:flex;align-items:center;gap:2px;background:rgba(12,9,7,.55);border:1px solid rgba(243,230,208,.32);border-radius:15px;padding:0 3px 0 10px}
          #msctl .sea button{border:0;background:none;padding:4px 7px}#msctl .lv{min-width:4.2em;text-align:center;color:var(--dim,#cfc3ae);font-style:italic}
          @media (max-width:640px){#msctl{top:calc(max(22px,env(safe-area-inset-top)) + 46px);font-size:14px;gap:5px}#msctl button{padding:4px 9px}}`;
        document.head.append(css);
        msUI = document.createElement('div'); msUI.id = 'msctl';
        msUI.innerHTML = '<button data-m="animals" title="Fish, sharks and rabbits (A)">Animals</button><button data-m="mothers" title="Help them reach their mothers (M)">Mothers</button>' +
          '<span class="sea">Sea<button data-s="-10" aria-label="Lower the sea">\u2212</button><span class="lv"></span><button data-s="10" aria-label="Raise the sea">+</button></span>';
        msUI.addEventListener('pointerdown', e => e.stopPropagation());
        msUI.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
          if (b.dataset.m) msSet(b.dataset.m); else msSea(Number(b.dataset.s)); beep(b.dataset.m ? 520 : 380, .08, 'sine', .04); });
        document.body.append(msUI);
      }
      msSync(); msUI.classList.toggle('on', on);
    }
    if (ctx.params.get('ms') !== '0') {
      // sea level (Magic-Sand's base plane, fitted to the flattened sand at calibration): 15 mm (model) under the mean height of the
      // sculpted sand, so that its hollow is the sea and the plain low land; ?mssea=<mm> shifts it
      let hsea = 0; for (let c = 0; c < H0.length; c++) hsea += H0[c]; hsea = hsea / H0.length - 0.015;
      import('./paris/magicsand/magicsand.js').then(M => M.createMagicSand({ THREE, renderer: ctx.renderer, NU, NV, H, XI, YI,
        hsea: hsea + ctx.num('mssea', 0) / 1000, scale: ctx.num('msscale', 2), projW: ctx.num('msres', 768), onTexture: t => showTex(t) })).then(m => {
        ms = m; showTex(ms.texture); window.__sandbox.msReady = true;
        // owner (2026-11-21): the animals are on by default (?msa=0 off, ?msa=m the mothers game)
        if (ctx.params.get('msa') !== '0') ms.setAnimals(ctx.params.get('msa') === 'm' ? 'mothers' : 'animals');
        tickers.push((dt, t) => ms.tick(dt, t, msRun()));
        if (focusKey() === 'ix_sandbox') msPanel(true);
      }).catch(e => console.warn('Magic-Sand port not available, canvas fallback', e));
    }
  });

  // v1h (owner: "the glasses don't cast a shadow on the patent paper"): the patent sheets are painted canvases with no baked light, and a
  // wire frame is far finer than a lightmap texel anyway: one real-time shadow, glasses -> sheets only, along the Paris sun (skylight
  // marker). Rendered once (nothing moves), so it costs one shadow pass at start-up and a texture lookup on the two sheets.
  whenNodes(['reading_glasses', 'ix_patent', 'paris_sun_sky_a', 'paris_sun_sky_b'], () => {
    if (ctx.params.get('gshadow') === '0') return;
    const renderer = ctx.renderer, glasses = node('reading_glasses');
    const sun = worldPos(node('paris_sun_sky_a')).sub(worldPos(node('paris_sun_sky_b'))).normalize();
    const c = new THREE.Box3().setFromObject(glasses).getCenter(new THREE.Vector3());
    const L = new THREE.DirectionalLight(0xffffff, 0); L.position.copy(c).addScaledVector(sun, 0.6); L.target.position.copy(c);
    L.castShadow = true; L.shadow.mapSize.set(1024, 1024); L.shadow.radius = 3; L.shadow.bias = -0.0008; L.shadow.normalBias = 0.003;
    Object.assign(L.shadow.camera, { left: -0.16, right: 0.16, top: 0.16, bottom: -0.16, near: 0.2, far: 1.0 }); L.shadow.camera.updateProjectionMatrix();
    scene.add(L, L.target);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    glasses.traverse(m => { if (m.isMesh && !/lens/.test(m.name)) m.castShadow = true; });
    for (const n of ['ix_patent', 'patent_page1']) {
      const paper = node(n) ?? scene.getObjectByName(n); if (!paper?.isMesh) continue;
      // lifted 0.6 mm along the sheet's normal (polygon offset alone z-fought with the canvas page and flickered)
      const g = paper.geometry.clone(); g.computeVertexNormals(); const nA = g.attributes.normal, pA = g.attributes.position;
      for (let k = 0; k < pA.count; k++) pA.setXYZ(k, pA.getX(k) + nA.getX(k) * 0.0006, pA.getY(k) + nA.getY(k) * 0.0006, pA.getZ(k) + nA.getZ(k) * 0.0006);
      // v1k: the sheets draw with a polygon offset (factor -2 / -1, units -4 / -2) that, at grazing angles (the room view), pulls them
      // in front of the 0.6 mm lift: the shadow was hidden or patchy except in steep close-ups. Its own, larger offset keeps it on top.
      const sh = new THREE.Mesh(g, new THREE.ShadowMaterial({ opacity: ctx.num('gso', 0.42), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
      sh.receiveShadow = true; sh.renderOrder = 3; sh.name = n + '_glasses_shadow'; paper.add(sh);
    }
    renderer.shadowMap.needsUpdate = true; setTimeout(() => { renderer.shadowMap.needsUpdate = true; }, 1500);   // after the canvases are painted
  });
}
