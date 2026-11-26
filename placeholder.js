// Placeholder house: the star-shaped room from SPEC.md, built from simple meshes carrying the same node names
// as the real house.glb. Built in Blender convention (Z up, metres) inside a group rotated to glTF's Y up,
// so (x, y, z) in the plan becomes (x, z, -y) in the scene, exactly like the glTF exporter does.
import * as THREE from 'three';

const T1 = [0, 3.4], T2 = [2.944, -1.7], T3 = [-2.944, -1.7];
const IA = [2.156, 1.245], IB = [-2.156, 1.245], IC = [0, -2.49];
const OUTLINE = [T1, IA, T2, IC, T3, IB];
const H = 2.3;

function noiseTex(base, spread, scale = 1, stripes = 0) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = Math.floor((Math.random() - .5) * spread);
    g.fillStyle = v > 0 ? `rgba(255,235,200,${v / 400})` : `rgba(0,0,0,${-v / 300})`;
    const s = 2 + Math.random() * 12 * scale; g.fillRect(Math.random() * 256, Math.random() * 256, s, s * (stripes ? 4 : 1));
  }
  if (stripes) { g.fillStyle = 'rgba(0,0,0,.55)'; for (let x = 0; x < 256; x += 256 / stripes) g.fillRect(x, 0, 2, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, side: THREE.DoubleSide, ...o });

export function buildPlaceholder() {
  const root = new THREE.Group(); root.name = 'placeholder_root';
  const z = new THREE.Group(); z.rotation.x = -Math.PI / 2; root.add(z);

  const granite = mat('#8d8780', { map: noiseTex('#8d8780', 120, 3), roughness: 1 });
  const pine = mat('#6a4a2e', { map: noiseTex('#6a4a2e', 70, 1, 9) });
  const plain = mat('#5b4c40', { map: noiseTex('#5b4c40', 40) });
  const wood = mat('#7a5231'), dark = mat('#22252b', { roughness: .5 }), black = mat('#16110e', { roughness: .35 });
  const beige = mat('#cdbf9f');
  const box = (p, w, d, h, m, x, y, zz, name) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), m); o.position.set(x, y, zz); if (name) o.name = name; p.add(o); return o; };
  const emissive = (color, i = 1.4) => new THREE.MeshStandardMaterial({ color: '#000', emissive: color, emissiveIntensity: i });

  // floor, ceiling, beams
  const shape = new THREE.Shape(OUTLINE.map(([x, y]) => new THREE.Vector2(x, y)));
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat('#4a3423', { map: noiseTex('#4a3423', 60, 1, 14) })); floor.name = 'floor'; z.add(floor);
  const ceil = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat('#2a1d14')); ceil.position.z = H; ceil.name = 'ceiling'; z.add(ceil);
  for (const [x, y] of [T1, T2, T3]) { const len = Math.hypot(x, y), b = box(z, .14, len, .16, mat('#1d130c'), x / 2, y / 2, H - .08, 'beam'); b.rotation.z = Math.atan2(y, x) - Math.PI / 2; }
  // rug
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), mat('#5a2a22', { map: noiseTex('#5a2a22', 100, 2) })); rug.position.set(0, 1.4, .01); rug.scale.set(1.1, .8, 1); rug.rotation.z = 0; z.add(rug);

  // walls: each wall gets a local frame, x along the wall, local -y into the room, z up
  const wallMats = [pine, granite, plain, plain, plain, granite]; // T1->Ia pine, Ib->T1 granite (last)
  const frames = [];
  OUTLINE.forEach((A, i) => {
    const B = OUTLINE[(i + 1) % 6], dx = B[0] - A[0], dy = B[1] - A[1], len = Math.hypot(dx, dy);
    const g = new THREE.Group(); g.position.set(A[0], A[1], 0); g.rotation.z = Math.atan2(dy, dx); g.name = `wall_${i}`; z.add(g); frames.push({ g, len });
    const hole = i === 0 ? { u: 0.85, name: 'win_montagne' } : i === 5 ? { u: 1.5, name: 'win_bretagne' } : null;
    const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(len, 0), new THREE.Vector2(len, H), new THREE.Vector2(0, H)]);
    if (hole) { const w = .9, h = .7, x0 = hole.u - w / 2, y0 = 1.1; s.holes.push(new THREE.Path([new THREE.Vector2(x0, y0), new THREE.Vector2(x0, y0 + h), new THREE.Vector2(x0 + w, y0 + h), new THREE.Vector2(x0 + w, y0)])); }
    const geo = new THREE.ExtrudeGeometry(s, { depth: .12, bevelEnabled: false }); geo.rotateX(Math.PI / 2); // extrusion goes into the room
    const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * .35, uv.getY(k) * .35);
    const wm = new THREE.Mesh(geo, wallMats[i]); wm.name = `wallmesh_${i}`; g.add(wm);
    if (hole) {
      const w = .9, h = .7, cy = 1.1 + h / 2, pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1a2438' }));
      pane.position.set(hole.u, -.06, cy); pane.name = hole.name; pane.userData.placeholder = true; g.add(pane);
      const fm = mat('#2d1f14'); const t = .05;
      box(g, w + t * 2, .1, t, fm, hole.u, -.07, 1.1 - t / 2); box(g, w + t * 2, .1, t, fm, hole.u, -.07, 1.1 + h + t / 2);
      box(g, t, .1, h, fm, hole.u - w / 2 - t / 2, -.07, cy); box(g, t, .1, h, fm, hole.u + w / 2 + t / 2, -.07, cy); box(g, t * .6, .08, h, fm, hole.u, -.07, cy); box(g, w, .08, t * .6, fm, hole.u, -.07, cy);
    }
  });
  const wallR = frames[0].g, wallL = frames[5].g; // right wall (T1->Ia) and left wall (Ib->T1) as seen facing north

  // ---- left wall: granite, desk, CRT, calculator, stove, lamp
  const desk = new THREE.Group(); wallL.add(desk); desk.position.set(2.0, -.12, 0);
  box(desk, 1.2, .6, .05, wood, 0, -.3, .75); for (const sx of [-.55, .55]) for (const sy of [-.05, -.55]) box(desk, .06, .06, .75, wood, sx, sy, .375);
  box(desk, 1.0, .02, .2, wood, 0, -.3, .6).visible = false;
  const crt = new THREE.Group(); crt.position.set(-.1, -.3, .78); desk.add(crt);
  box(crt, .4, .38, .34, beige, 0, -.02, .17 + .0, 'crt_body'); box(crt, .26, .2, .24, beige, 0, .22, .15, 'crt_back');
  const crtScr = new THREE.Mesh(new THREE.PlaneGeometry(.29, .22).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a2a14' }));
  crtScr.position.set(0, -.215, .19); crtScr.name = 'ix_crt_screen'; crtScr.userData.placeholder = true; crt.add(crtScr);
  box(desk, .45, .15, .02, beige, -.1, -.45, .8); // keyboard
  box(desk, .35, .5, .35, beige, .85, -.2, .0 + .17, 'pc_tower').position.x = -.8;
  // calculator, leaning back
  const calc = new THREE.Group(); calc.name = 'ix_calc'; calc.position.set(.35, -.4, .78); calc.rotation.x = -1.0; desk.add(calc);
  box(calc, .095, .02, .18, dark, 0, 0, .09, 'calc_body');
  const cs = new THREE.Mesh(new THREE.PlaneGeometry(.07, .04).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#9fae8d' }));
  cs.position.set(0, -.012, .14); cs.name = 'ix_calc_screen'; cs.userData.placeholder = true; calc.add(cs);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) box(calc, .018, .008, .012, mat('#3b4048'), -.03 + c * .02, -.012, .01 + r * .02 + .0);
  // paper
  box(desk, .24, .3, .005, mat('#efe9d8'), -.55, -.3, .78).rotation.z = .2;
  // table lamp
  const lamp = new THREE.Group(); lamp.name = 'lamp_table'; lamp.position.set(-.45, -.15, .78); desk.add(lamp);
  const cyl = (p, r1, r2, h, m, x, y, zz) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, h, 16).rotateX(Math.PI / 2), m); o.position.set(x, y, zz); p.add(o); return o; };
  cyl(lamp, .05, .05, .02, mat('#b08a3a', { metalness: .8 }), 0, 0, .01); cyl(lamp, .04, .04, .12, mat('#b08a3a', { metalness: .8 }), 0, 0, .08);
  cyl(lamp, .03, .03, .1, emissive('#ffb45a', 2.2), 0, 0, .19).name = 'lamp_glass';
  // chair
  const chair = new THREE.Group(); chair.position.set(2.0, -.9, 0); wallL.add(chair);
  box(chair, .4, .4, .04, wood, 0, 0, .45); box(chair, .4, .04, .45, wood, 0, -.2, .68); for (const sx of [-.17, .17]) for (const sy of [-.17, .17]) box(chair, .04, .04, .45, wood, sx, sy, .22);
  // stove, in the corner end of the left wall
  const stove = new THREE.Group(); stove.name = 'ix_stove'; stove.position.set(.45, -.35, 0); wallL.add(stove);
  box(stove, .5, .45, .75, mat('#1c1a19', { roughness: .5, metalness: .4 }), 0, 0, .45, 'stove_body'); box(stove, .56, .5, .04, mat('#1c1a19'), 0, 0, .83, 'stove_top');
  box(stove, .26, .02, .22, emissive('#ff8a2a', 3.0), 0, -.235, .5, 'stove_fire'); cyl(stove, .05, .05, 1.4, mat('#17130f'), 0, .1, 1.55);
  box(wallL, .5, .3, .04, mat('#2a1c12'), .45, -.45, .02); // hearth
  // books on window sill
  for (let i = 0; i < 4; i++) box(wallL, .04, .12, .17, mat(['#6b2d22', '#314a63', '#4a5b2f', '#8a6a2a'][i]), 1.2 + i * .045, -.1, 1.1 + .085);

  // ---- right wall: pine, piano, rope, maps, backpack
  const piano = new THREE.Group(); piano.name = 'ix_piano'; piano.position.set(2.05, -.33, 0); wallR.add(piano);
  box(piano, 1.5, .62, 1.2, black, 0, 0, .6, 'piano_body'); box(piano, 1.5, .18, .06, black, 0, -.4, .77, 'piano_shelf');
  const keys = box(piano, 1.3, .16, .03, mat('#f3ecdc', { roughness: .4 }), 0, -.3, .76, 'ix_piano_keys');
  for (let i = 0; i < 9; i++) box(piano, .018, .09, .018, mat('#111'), -.55 + i * .14 + (i > 2 ? .14 : 0), -.34, .785);
  box(piano, .7, .02, .3, mat('#f4efe2'), 0, -.12, 1.05).rotation.x = .2;
  box(piano, .8, .3, .06, black, 0, -.62, .3, 'piano_bench');
  const rope = new THREE.Mesh(new THREE.TorusGeometry(.12, .02, 8, 24), mat('#c8261c')); rope.position.set(.0, -.05, 1.35); rope.rotation.x = Math.PI / 2; rope.scale.y = 1.6; piano.add(rope); rope.name = 'rope';
  for (let i = 0; i < 2; i++) box(wallR, .02, .02, .1, mat('#c9ced3', { metalness: .9, roughness: .3 }), 1.0 + i * .07, -.14, 1.55);
  box(wallR, .4, .005, .3, mat('#c9b88e'), .4, -.13, 1.5); box(wallR, .3, .005, .22, mat('#b9c7a8'), 1.2, -.13, 1.7);
  const pack = new THREE.Mesh(new THREE.CylinderGeometry(.14, .17, .5, 14).rotateX(Math.PI / 2), mat('#6f6247')); pack.position.set(1.1, -.28, .25); wallR.add(pack);
  // empties from the naming contract
  const empty = (name, x, y, zz) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, zz); z.add(o); };
  empty('cam_center', 0, 0, 1.35);
  [T1, T2, T3].forEach(([x, y], i) => empty(`look_corner${i + 1}`, x, y, 1.2));
  return root;
}
