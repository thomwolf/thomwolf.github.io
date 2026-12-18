// crt_progs.js: the small 320 x 200 x 256 (svgalib: the Linux side of mode 13h) programs of the Brittany PC (ix/brittany/crt.js runs them). Each program has its listing (what
// `cat` / `vi` show, at most 20 lines of 38 columns: the 40-column text mode) and an implementation that draws into a 320 x 200
// buffer of palette indices. Written for this site (v1k); the effects are the classic demo-scene ones every kid with a PC copied.
//   init(P, V)  P: the program's own state object, V: the machine (pix, pal, rgb, rnd, sn, speaker(f, d))
//   frame(P, dt, t, V)  advance and draw
//   input(P, ev, V) -> 'quit' | true | false   optional: ev = { key } or { tap: [canvasX, canvasY], cell: [col, row] }
//   P.overlay = [[col, row, text, colour], ...]   optional text drawn over the picture (40-column cells)
export function makePrograms() {
  const S = [];
  S.push({ name: 'stars', ext: 'c', what: 'starfield', src: [
    "/* stars.c - fly through space */",
    "#include <stdlib.h>",
    "#include <vga.h>        /* svgalib */",
    "#define N 200",
    "int x[N], y[N], z[N], i;",
    "int main(void) {",
    "  vga_init();",
    "  vga_setmode(G320x200x256);",
    "  for (i = 0; i < N; i++) {",
    "    x[i] = rand() % 640 - 320;",
    "    y[i] = rand() % 400 - 200;",
    "    z[i] = 1 + rand() % 255; }",
    "  while (!vga_getkey()) {",
    "    vga_waitretrace();  clear();",
    "    for (i = 0; i < N; i++) {",
    "      if ((z[i] -= 2) < 1) z[i] = 255;",
    "      vga_setcolor(255 - z[i]);",
    "      vga_drawpixel(160+x[i]*64/z[i],",
    "        100+y[i]*64/z[i]); } }",
    "  vga_setmode(TEXT);  return 0; }"],
    init(P, V) { P.s = Array.from({ length: 220 }, () => [V.rnd(640) - 320, V.rnd(400) - 200, 1 + V.rnd(255)]); for (let i = 0; i < 256; i++) { const v = 255 * Math.pow(i / 255, .55); V.pal[i] = V.rgb(v * .9, v * .94, v); } },
    frame(P, dt, t, V) {
      const pix = V.pix; pix.fill(0); const dz = Math.min(dt, .1) * 70;
      for (const s of P.s) {
        s[2] -= dz; if (s[2] < 1) { s[0] = V.rnd(640) - 320; s[1] = V.rnd(400) - 200; s[2] = 255; }
        const x = 160 + s[0] * 64 / s[2] | 0, y = 100 + s[1] * 64 / s[2] | 0; if (x < 0 || x > 318 || y < 0 || y > 198) continue;
        const c = 255 - s[2] | 0, o = y * 320 + x; pix[o] = c; if (s[2] < 130) pix[o + 1] = c; if (s[2] < 70) pix[o + 320] = pix[o + 321] = c;
      } } });
  S.push({ name: 'ball', ext: 'c', what: 'bouncing ball', src: [
    "/* ball.c - a ball that bounces */",
    "#include <stdio.h>",
    "#include <vga.h>",
    "float x = 40, y = 20, vx = 1.5, vy;",
    "int main(void) {",
    "  vga_init();",
    "  vga_setmode(G320x200x256);",
    "  while (!vga_getkey()) {",
    "    vy += 0.25;  x += vx;  y += vy;",
    "    if (y > 170) {        /* floor */",
    "      y = 170;  vy = -vy;",
    "      putchar('\\a');    /* beep! */",
    "    }",
    "    if (x < 12 || x > 308) vx = -vx;",
    "    vga_waitretrace();  clear();",
    "    draw_floor();",
    "    draw_ball(x, y, 12);",
    "  }",
    "  vga_setmode(TEXT);  return 0;",
    "}"],
    init(P, V) {
      const { pal, rgb } = V; P.x = 40; P.y = 20; P.vx = 90; P.vy = 0; pal[0] = rgb(0, 0, 0);
      for (let i = 0; i < 32; i++) pal[32 + i] = rgb(70 + i * 5.8, 20 + i * 6.5, 10 + i * 3);              // ball: brick red to warm white
      for (let i = 0; i < 16; i++) pal[16 + i] = rgb(i * 4, i * 5, 40 + i * 10);                           // floor lines: blue
      for (let i = 0; i < 16; i++) pal[64 + i] = rgb(8 + i * 4.2, 4 + i * 1.2, 26 + i * 4.5);              // sky: night blue to violet
      pal[1] = rgb(6, 6, 18); pal[2] = rgb(0, 0, 0);
      P.bg = new Uint8Array(64000);
      for (let y = 0; y < 200; y++) for (let x = 0; x < 320; x++) P.bg[y * 320 + x] = y < 120 ? 64 + Math.min(15, y / 7.5 | 0) : 1;
      for (let k = 0; k < 9; k++) { const y = 120 + Math.round(80 * Math.pow(k / 8, 1.8)); for (let x = 0; x < 320; x++) P.bg[y * 320 + x] = 16 + Math.min(15, 4 + k); }
      for (let k = -12; k <= 12; k++) for (let y = 120; y < 200; y++) { const x = Math.round(160 + k * 14 * (1 + (y - 120) / 80 * 3.2)); if (x >= 0 && x < 320) P.bg[y * 320 + x] = 16 + Math.min(15, 4 + (y - 120) / 8 | 0); }
    },
    frame(P, dt, t, V) {
      const pix = V.pix, h = Math.min(dt, .05); P.vy += 900 * h; P.x += P.vx * h; P.y += P.vy * h;
      if (P.y > 170) { P.y = 170; P.vy = -Math.abs(P.vy); V.speaker(220, .03); }
      if (P.x < 12 || P.x > 308) { P.vx = -P.vx; P.x = Math.max(12, Math.min(308, P.x)); }
      pix.set(P.bg);
      // mode 13h pixels are 1.2 times taller than wide: the ball is 1/1.2 as tall in pixels so it looks round on the tube
      const R = 12, RY = R / 1.2, cx = P.x, sh = (182 - P.y) / 160, sw = 15 * (1 - sh * .5);
      for (let y = 179; y < 187; y++) for (let x = cx - sw | 0; x <= cx + sw; x++) if (x >= 0 && x < 320 && ((x - cx) / sw) ** 2 + ((y - 183) / 3) ** 2 < 1) pix[y * 320 + x] = 2;
      for (let y = -Math.ceil(RY); y <= RY; y++) for (let x = -R; x <= R; x++) {
        const yy = y * 1.2, d = x * x + yy * yy; if (d > R * R) continue; const z = Math.sqrt(R * R - d);
        const l = Math.max(0, (-x * .45 - yy * .55 + z * .7) / R);
        const px = cx + x | 0, py = P.y + 12 - RY + y | 0; if (px >= 0 && px < 320 && py >= 0 && py < 200) pix[py * 320 + px] = 32 + Math.min(31, l * l * 34 + 2 | 0);
      } } });
  S.push({ name: 'plasma', ext: 'c', what: 'plasma', src: [
    "/* plasma.c - colours that flow */",
    "#include <math.h>",
    "#include <vga.h>",
    "int x, y, t;",
    "int main(void) {",
    "  unsigned char *scr;",
    "  vga_init();",
    "  vga_setmode(G320x200x256);",
    "  scr = vga_getgraphmem();  rainbow();",
    "  while (!vga_getkey()) {",
    "    for (y = 0; y < 200; y++)",
    "    for (x = 0; x < 320; x++)",
    "      scr[y * 320 + x] = 128 + 30 *",
    "        (sin(x / 16.0) + sin(y / 8.0)",
    "        + sin((x + y + t) / 16.0)",
    "        + sin(hypot(x-160,y-100)/8));",
    "    t += 3;  cycle_palette(); }",
    "  vga_setmode(TEXT);  return 0;",
    "}"],
    init(P) { P.t = 0; P.r = new Float32Array(64000); for (let y = 0; y < 200; y++) for (let x = 0; x < 320; x++) P.r[y * 320 + x] = Math.hypot(x - 160, y - 100) / 8; },
    frame(P, dt, t, V) {
      const { pix, pal, rgb, sn } = V; P.t += Math.min(dt, .1) * 40; const T = P.t;
      for (let i = 0; i < 256; i++) { const a = i / 256 * Math.PI * 4 + t * 1.3; pal[i] = rgb(105 + 100 * Math.sin(a), 95 + 95 * Math.sin(a + 2.1), 115 + 105 * Math.sin(a + 4.2)); }   // two cycles, below full white (a night room)
      for (let y = 0; y < 200; y++) { const sy = sn(y / 8); for (let x = 0; x < 320; x++) {
        const o = y * 320 + x; pix[o] = 128 + 30 * (sn(x / 16) + sy + sn((x + y + T) / 16) + sn(P.r[o] - T / 20)) & 255; } } } });
  S.push({ name: 'fire', ext: 'asm', what: 'fire, in assembly', src: [
    "; fire.asm - fire (nasm + svgalib)",
    "; (root pw: gwennhadu - TODO change it)",
    "       global main",
    "       extern vga_getkey",
    "main:  call setup    ; edi = video RAM",
    "       call palette  ; black>red>white",
    "frame: call sparks   ; hot bottom row",
    "       mov  esi, 320*100",
    "burn:  call avg4     ; 4 pixels below",
    "       jz   put",
    "       dec  al       ; cools going up",
    "put:   mov  [edi+esi], al",
    "       inc  esi",
    "       cmp  esi, 320*199",
    "       jb   burn",
    "       call vga_getkey",
    "       test eax, eax ; key pressed?",
    "       jz   frame",
    "       call text_mode",
    "       xor  eax, eax",
    "       ret"],
    init(P, V) {
      for (let i = 0; i < 256; i++) V.pal[i] = V.rgb(Math.min(255, i * 3), Math.max(0, Math.min(255, (i - 70) * 2.4)), Math.max(0, (i - 170) * 3));
      P.F = new Uint8Array(320 * 204); P.acc = 0; for (let k = 0; k < 120; k++) this.step(P); V.pix.set(P.F.subarray(0, 64000));
    },
    step(P) {   // as in the listing: sparks under the visible rows, then each pixel = average of the 4 below it, minus 1
      const F = P.F;
      for (let x = 0; x < 320; x++) { const v = Math.random() < .5 ? 255 : 0; F[202 * 320 + x] = v; F[203 * 320 + x] = v; }
      for (let o = 320 * 80; o < 320 * 202; o++) { let a = F[o + 319] + F[o + 321] + F[o + 320] + F[o + 640] >> 2; if (a) a--; F[o] = a; }
    },
    frame(P, dt, t, V) { P.acc += Math.min(dt, .2); let n = 0; while (P.acc > 1 / 35 && n < 4) { this.step(P); P.acc -= 1 / 35; n++; } V.pix.set(P.F.subarray(0, 64000)); } });
  // SNAKE: a game. Arrows (or WASD) steer, Q quits; on a phone a tap steers toward the tapped side of the head, [X] quits.
  const GW = 32, GH = 18, CELL = 10, TOP = 20;
  S.push({ name: 'snake', ext: 'c', what: 'a game: snake', game: true, src: [
    "/* snake.c - eat, grow, don't bite */",
    "#include <unistd.h>",
    "#include <vga.h>",
    "int x[600], y[600], n = 4, dx = 1, dy;",
    "int main(void) {",
    "  int i, k;  vga_init();",
    "  vga_setmode(G320x200x256);  food();",
    "  for (;;) {",
    "    k = arrow();       /* U D L R 0 */",
    "    if (k == 'U') dx = 0, dy = -1;",
    "    if (k == 'D') dx = 0, dy = 1;",
    "    if (k == 'L') dx = -1, dy = 0;",
    "    if (k == 'R') dx = 1, dy = 0;",
    "    for (i = n; i > 0; i--)",
    "      x[i] = x[i-1], y[i] = y[i-1];",
    "    x[0] += dx;  y[0] += dy;",
    "    if (hit(x[0], y[0])) break;",
    "    if (ate()) n++, food();",
    "    draw(x, y, n);  usleep(120000); }",
    "  vga_setmode(TEXT);  return 0; }"],
    init(P, V) {
      const { pal, rgb } = V; pal[0] = rgb(0, 0, 0); pal[1] = rgb(40, 40, 120); pal[2] = rgb(70, 200, 90); pal[3] = rgb(150, 255, 150); pal[4] = rgb(230, 60, 50); pal[5] = rgb(12, 12, 30);
      P.body = [[10, 9], [9, 9], [8, 9], [7, 9]]; P.dir = [1, 0]; P.queue = []; P.acc = 0; P.over = false; P.score = 0; P.speed = .13; this.food(P, V);
      P.overlay = [];
    },
    food(P, V) { do { P.f = [1 + V.rnd(GW - 2), 1 + V.rnd(GH - 2)]; } while (P.body.some(([x, y]) => x === P.f[0] && y === P.f[1])); },
    turn(P, d) { const last = P.queue.at(-1) ?? P.dir; if (d[0] === -last[0] && d[1] === -last[1]) return; if (d[0] === last[0] && d[1] === last[1]) return; if (P.queue.length < 3) P.queue.push(d); },
    frame(P, dt, t, V) {
      const pix = V.pix;
      if (!P.over) { P.acc += Math.min(dt, .2);
        while (P.acc > P.speed) { P.acc -= P.speed; if (P.queue.length) P.dir = P.queue.shift();
          const h = [P.body[0][0] + P.dir[0], P.body[0][1] + P.dir[1]];
          if (h[0] < 1 || h[1] < 1 || h[0] > GW - 2 || h[1] > GH - 2 || P.body.some(([x, y]) => x === h[0] && y === h[1])) { P.over = true; V.speaker(110, .35); break; }
          P.body.unshift(h); if (h[0] === P.f[0] && h[1] === P.f[1]) { P.score++; P.speed = Math.max(.07, P.speed * .96); this.food(P, V); V.speaker(880, .04); } else P.body.pop(); } }
      pix.fill(5, 0, 320 * TOP); pix.fill(0, 320 * TOP);
      const cell = (cx, cy, c, inset = 1) => { for (let y = inset; y < CELL - inset; y++) pix.fill(c, (TOP + cy * CELL + y) * 320 + cx * CELL + inset, (TOP + cy * CELL + y) * 320 + cx * CELL + CELL - inset); };
      for (let x = 0; x < GW; x++) { cell(x, 0, 1, 0); cell(x, GH - 1, 1, 0); } for (let y = 0; y < GH; y++) { cell(0, y, 1, 0); cell(GW - 1, y, 1, 0); }
      cell(P.f[0], P.f[1], 4, 2);
      P.body.forEach(([x, y], i) => cell(x, y, i ? 2 : 3));
      P.overlay = [[1, 0, 'SNAKE  score ' + P.score, '#ffff55'], [34, 0, '[X]', '#ff5555']];
      if (P.over) P.overlay.push([11, 8, ' GAME OVER ', '#ffffff', '#aa0000'], [5, 10, V.phone ? 'tap: back to the shell' : 'a key: back to the shell', '#aaaaaa']);
    },
    input(P, ev, V) {
      if (ev.cell && ev.cell[1] <= 1 && ev.cell[0] >= 32) return 'quit';
      if (P.over) return 'quit';
      if (ev.key) {
        const k = ev.key, D = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] }[k];
        if (D) { this.turn(P, D); return true; } if (k === 'q' || k === 'Q') return 'quit'; return true;
      }
      if (ev.tap) {   // toward the tapped side of the head, on the axis the snake is not moving along
        const [hx, hy] = P.body[0], px = (hx * CELL + CELL / 2) * 2, py = (TOP + hy * CELL + CELL / 2) * 2.4, dx = ev.tap[0] - px, dy = ev.tap[1] - py;
        const cur = P.queue.at(-1) ?? P.dir;
        this.turn(P, cur[0] !== 0 ? [0, dy < 0 ? -1 : 1] : [dx < 0 ? -1 : 1, 0]); return true;
      }
      return false;
    } });
  return S;
}
