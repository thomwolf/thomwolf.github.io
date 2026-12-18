// crt.js (v1k): the Brittany PC, "coding since 11". A late-90s Linux box (text console) drawn into a 640 x 480 canvas (40-column text mode with
// a 12 x 24 bitmap font stretched to 16 x 22 cells; mode 13h programs in 320 x 200 x 256) and shown through a CRT shader.
// - Away from it, the PC types and runs its demo programs one after the other (stars, ball, plasma, fire).
// - First close-up of a visit: power cycle, then a short boot (BIOS memory count, LILO, kernel messages with the disk spinning up,
//   init services [ OK ], a login typing itself), skippable by a tap or key.
// - Then a small read-only bash-like shell as thom@breizh: help, ls (-l, -a), cd, pwd, cat/less/more, vi/nano/emacs (the viewer),
//   gcc, nasm, ld, make, ./program or bare names, clear, uname (-a), whoami, date, echo, history, man, exit/logout. Unknown words get
//   "bash: x: command not found" (with a hint when x is a file or a folder here); DOS habits (dir, type, cls, edit, ver, cd..) still
//   work silently. Quotes, and > / >> into a file: the visitor may write (echo, touch, mkdir, rm) in ~ and /tmp, for this visit only.
// - A small capture-the-flag, three BZH{...} flags: ~/.plan (ls -a), the root password left in a comment of fire.asm (su, a
//   Password: prompt that hides what is typed, then root@breizh#), and /root/flag.txt (root only). ps and top list funny processes.
// - Jokes for visitors who poke at it: sudo, su, rm -rf /, reboot, ssh/curl/ping (the modem), /etc/shadow, :q. `write thom <note>`
//   sends a note; every typed line goes to the owner's log (clog.js), which the first screen after the boot says.
//   Desktop: type (history on Up/Down, Tab completion). Phone (and mouse): every file, folder and command on screen is tappable,
//   plus a function-key bar on the last row; no system keyboard. Files: CONTENT.brittany.crt_fs (text) + the programs (crt_progs.js).
// - CRT shader on ix_crt_screen: barrel, phosphor glow ring, scanlines and RGB mask that fade with fwidth, vignette, flicker, a slow
//   rolling band, power on / off (raster opening from a line, squash to a line then a dot). No flicker / roll with
//   prefers-reduced-motion or ?still. ?crt=0: plain canvas (old look, 2D scanlines). ?crtglow=0: no glow quad, no desk light.
// - The screen lights its surroundings: a running average colour of what is drawn (no read-back) drives an additive halo quad and
//   main.js's screen-light term on the Brittany materials (ctx.screenLight, see USE_SCRL in main.js); ?scrl=K scales it (default 1).
// Ideas after kaiav.dev's terminal (owner's reference, 2026-11-22); all code here is new.
import { FONT_W, FONT_H, FONT_CHARS, FONT_DATA } from './dosfont.js?v=c31b49fe';
import { makePrograms } from './crt_progs.js?v=c31b49fe';
import { makeLog } from './clog.js?v=c31b49fe';

export function setupCRT(ctx, H) {
  const { THREE, scene, camera, node, whenNodes, makeCanvas, beep, actx, tickers, instruments, FOCUS_VIEW, CONTENT, STILL } = ctx;
  const { frame, phoneHint, focused, V3, camHome } = H;
  const PHONE = !!ctx.PHONE, params = ctx.params ?? new URLSearchParams(location.search);
  const SHADER = params.get('crt') !== '0', GLOW = params.get('crtglow') !== '0', SCRL_K = Number(params.get('scrl') ?? 1);
  let reduced = false; try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* old browser */ }
  const MOTION = !reduced && STILL === null;
  const LOG = STILL === null ? makeLog(params) : { cmd() {}, note() {} };   // what visitors type goes to the owner (clog.js)

  whenNodes(['ix_crt_screen'], () => {
    const mesh = node('ix_crt_screen');
    const W = 640, H = 480, S = makeCanvas(W, H), g = S.g;
    const X0 = 16, Y0 = 9, CW = 16, RH = 22, COLS = 38, ROWS = 21;
    const VGA = ['#000000', '#0000aa', '#00aa00', '#00aaaa', '#aa0000', '#aa00aa', '#aa5500', '#aaaaaa', '#555555', '#5555ff', '#55ff55', '#55ffff', '#ff5555', '#ff55ff', '#ffff55', '#ffffff'];

    // ---------------------------------------------------------------- running screen colour (drives the halo and the desk light)
    const linCache = new Map();
    const lin = hex => { let v = linCache.get(hex); if (!v) { const n = parseInt(hex.slice(1), 16); v = [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(x => x * x); linCache.set(hex, v); } return v; };
    const sum = [0, 0, 0], avg = [0, 0, 0];
    const add = (hex, area) => { const v = lin(hex); sum[0] += v[0] * area; sum[1] += v[1] * area; sum[2] += v[2] * area; };
    const fill = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); add(col, w * h); };

    // ---------------------------------------------------------------- bitmap font
    const GI = new Map([...FONT_CHARS].map((ch, i) => [ch, i]));
    const atlas = makeCanvas(FONT_CHARS.length * FONT_W, FONT_H);
    { const bits = Uint8Array.from(atob(FONT_DATA), c => c.charCodeAt(0)), img = atlas.g.createImageData(atlas.c.width, FONT_H), bpr = Math.ceil(FONT_W / 8);
      for (let i = 0; i < FONT_CHARS.length; i++) for (let y = 0; y < FONT_H; y++) for (let x = 0; x < FONT_W; x++)
        if (bits[(i * FONT_H + y) * bpr + (x >> 3)] >> (7 - (x & 7)) & 1) { const p = (y * atlas.c.width + i * FONT_W + x) * 4; img.data[p] = img.data[p + 1] = img.data[p + 2] = img.data[p + 3] = 255; }
      atlas.g.putImageData(img, 0, 0); }
    const tints = new Map();
    const tint = col => { let t = tints.get(col); if (!t) { t = makeCanvas(atlas.c.width, FONT_H); t.g.drawImage(atlas.c, 0, 0); t.g.globalCompositeOperation = 'source-in'; t.g.fillStyle = col; t.g.fillRect(0, 0, t.c.width, FONT_H); tints.set(col, t); } return t.c; };
    function text(col, row, s, fg = VGA[7], bg = null) {
      const x = X0 + col * CW, y = Y0 + row * RH;
      if (bg) fill(bg, x, y, s.length * CW, RH);
      const T = tint(fg); let n = 0;
      for (let i = 0; i < s.length; i++) { const k = GI.get(s[i]); if (k === undefined || s[i] === ' ') continue; g.drawImage(T, k * FONT_W, 1, FONT_W, RH, x + i * CW, y, CW, RH); n++; }
      add(fg, n * CW * RH * .2);
    }
    const cursorAt = (col, row, fg = VGA[7]) => fill(fg, X0 + col * CW + 1, Y0 + row * RH + RH - 5, CW - 2, 3);
    const cellOf = (cx, cy) => [Math.floor((cx - X0) / CW), Math.floor((cy - Y0) / RH)];

    // ---------------------------------------------------------------- mode 13h
    const vga = makeCanvas(320, 200), img = vga.g.createImageData(320, 200), u32 = new Uint32Array(img.data.buffer);
    const pix = new Uint8Array(64000), pal = new Uint32Array(256);
    const rgb = (r, gg, b) => (255 << 24 | Math.max(0, Math.min(255, b | 0)) << 16 | Math.max(0, Math.min(255, gg | 0)) << 8 | Math.max(0, Math.min(255, r | 0))) >>> 0;
    const SINT = new Float32Array(1024); for (let i = 0; i < 1024; i++) SINT[i] = Math.sin(i / 1024 * Math.PI * 2);
    let speakerOn = false;
    const V = { pix, pal, rgb, rnd: n => Math.floor(Math.random() * n), sn: a => SINT[(Math.floor(a * 162.97) % 1024 + 1024) % 1024],
      speaker: (f, d) => { if (speakerOn) beep(f, d, 'square', .025); }, phone: PHONE };
    function blit() {
      for (let i = 0; i < 64000; i++) u32[i] = pal[pix[i]];
      vga.g.putImageData(img, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(vga.c, 0, 0, W, H); g.imageSmoothingEnabled = true;
      let r = 0, gg = 0, b = 0, n = 0;   // average colour from ~1000 pixels
      for (let i = 0; i < 64000; i += 61) { const c = u32[i]; const R = (c & 255) / 255, G = (c >> 8 & 255) / 255, B = (c >> 16 & 255) / 255; r += R * R; gg += G * G; b += B * B; n++; }
      sum[0] += r / n * W * H; sum[1] += gg / n * W * H; sum[2] += b / n * W * H;
    }

    // ---------------------------------------------------------------- files: / with a few system folders, /home/thom from
    // CONTENT.brittany.crt_fs (text files and folders), ~/code with the programs: sources plus their binaries (already built)
    const PROGS = makePrograms(), PROG = new Map(PROGS.map(p => [p.name, p]));
    const mkdir = name => ({ dir: true, name, kids: new Map() });
    const root = mkdir('');
    const mkpath = names => { let d = root; for (const n of names) { if (!d.kids.has(n)) d.kids.set(n, mkdir(n)); d = d.kids.get(n); } return d; };
    for (const d of ['bin', 'etc', 'home', 'tmp', 'usr', 'var']) mkpath([d]);
    mkpath(['etc']).kids.set('hostname', { name: 'hostname', text: 'breizh' });
    mkpath(['etc']).kids.set('motd', { name: 'motd', text: 'Welcome to breizh. This terminal is logged: be nice, or be funny. Leave me a note with: write thom <your message>' });
    mkpath(['etc']).kids.set('passwd', { name: 'passwd', text: 'root:x:0:0:root:/root:/bin/bash\nthom:x:500:100:Thomas:/home/thom:/bin/bash\nguest:x:501:100:you:/tmp:/bin/false' });
    mkpath(['etc']).kids.set('shadow', { name: 'shadow', text: 'root:$1$kouign$amann.butter.butter:10592:0:99999:7:::\nthom:$1$crepe$NiceTryItsA1996Box:10592:0:99999:7:::\n# nothing to crack here. The real secrets are in the code.' });
    mkpath(['root']).lock = true;   // root only (dirAt says why)
    mkpath(['root']).kids.set('flag.txt', { name: 'flag.txt', text: 'BZH{3/3: kouign-amann for everyone}\nAll three flags. Well played! Tell me who you are: write thom <your name>' });
    const HOME = ['home', 'thom'], home = mkpath(HOME);
    home.kids.set('.plan', { name: '.plan', text: 'BZH{1/3: a dot hides nothing from ls -a}\nTwo more. The root password is not in /etc/shadow: someone left it in the code.' });
    (function seed(dir, obj) {
      for (const [k, v] of Object.entries(obj ?? {})) {
        if (k.startsWith('_')) continue; const name = k.toLowerCase();
        if (v && typeof v === 'object') { const d = dir.kids.get(name) ?? mkdir(name); dir.kids.set(name, d); seed(d, v); }
        else dir.kids.set(name, { name, text: String(v) });
      }
    })(home, CONTENT.brittany?.crt_fs);
    const code = home.kids.get('code') ?? mkdir('code'); home.kids.set('code', code);
    for (const p of PROGS) { code.kids.set(p.name + '.' + p.ext, { name: p.name + '.' + p.ext, prog: p, src: true, text: p.src.join('\n') });
      code.kids.set(p.name, { name: p.name, prog: p, exe: true, size: 9000 + p.src.join('').length * 5 }); }
    code.kids.set('Makefile', { name: 'Makefile', text: 'CFLAGS = -O2 -Wall\nLDLIBS = -lvga -lm\nall: ' + PROGS.map(p => p.name).join(' ') + '\n' + PROGS.filter(p => p.ext === 'asm').map(p => p.name + ': ' + p.name + '.o').join('\n') + '\n%.o: %.asm\n\tnasm -f elf $<' });
    const sizeOf = f => f.dir ? 1024 : f.size ?? f.text?.length ?? 0;
    const sorted = d => [...d.kids.values()].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);   // C locale: Makefile first
    const colOf = f => f.dir ? VGA[9] : f.exe ? VGA[10] : VGA[7];                      // ls --color: blue folders, green programs

    // ---------------------------------------------------------------- consoles: the visitor's shell, and the demo loop seen from afar
    // line = [[text, colour, action?, bg?], ...]; action = a command line run when that word is tapped
    const mkCon = cwd => ({ lines: [], input: '', cwd: [...cwd], hist: [], hi: -1, prev: [...cwd] });
    const sh = mkCon(HOME), am = mkCon([...HOME, 'code']);
    let con = am;
    const isHome = c => HOME.every((n, i) => c.cwd[i] === n);
    const pathOf = c => '/' + c.cwd.join('/');
    const shortPath = c => isHome(c) ? '~' + (c.cwd.length > 2 ? '/' + c.cwd.slice(2).join('/') : '') : pathOf(c);
    const promptOf = c => c.pw ? 'Password: ' : (c.root ? 'root' : 'thom') + '@breizh:' + shortPath(c) + (c.root ? '# ' : '$ ');
    const promptSegs = c => c.pw ? [['Password: ', VGA[7]]] : [[c.root ? 'root@breizh' : 'thom@breizh', c.root ? VGA[12] : VGA[10]], [':', VGA[7]], [shortPath(c), VGA[9]], [c.root ? '# ' : '$ ', VGA[7]]];
    const shown = c => c.pw ? '' : c.input;   // a password is not echoed
    const say = (c, segs) => { c.lines.push(typeof segs === 'string' ? [[segs, VGA[7]]] : segs); if (c.lines.length > 200) c.lines.splice(0, 50); };
    const wrapText = (s, w = COLS) => { const out = []; for (const para of s.split('\n')) { let line = ''; for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word; if (t.length > w && line) { out.push(line); line = word; } else line = t; }
      while (line.length > w) { out.push(line.slice(0, w)); line = line.slice(w); } out.push(line); } return out; };
    let denied = false;   // the last dirAt failed on a root-only folder
    const noSuch = () => denied ? 'Permission denied' : 'No such file or directory';
    const dirAt = (c, path) => {   // resolve a path (absolute, ~, or relative to the cwd) to a node, or null
      let cur = [...c.cwd], p = path;
      if (p === '~' || p.startsWith('~/')) { cur = [...HOME]; p = p.slice(2); }   // ~/x: from home (not from /)
      if (p.startsWith('/')) cur = [];
      for (const part of p.split('/').filter(Boolean)) { if (part === '.') continue; if (part === '..') { cur.pop(); continue; } cur.push(part); }
      denied = false; let n = root; for (const x of cur) { n = n.dir ? n.kids.get(x) : null; if (!n) return null; if (n.lock && !c.root) { denied = true; return null; } }
      return { n, path: cur };
    };
    const rel = (c, path) => { if (path.join('/') === c.cwd.join('/')) return ''; const a = pathOf(c) === '/' ? '/' : pathOf(c) + '/', full = '/' + path.join('/'); return full.startsWith(a) ? full.slice(a.length) : full; };
    const progByName = (c, word) => {   // ./stars, ~/code/stars, or a bare name (~/code is on the PATH)
      if (!word.includes('/')) return PROG.get(word) ?? null;
      const f = dirAt(c, word)?.n; return f?.exe ? f.prog : null;
    };

    // ---------------------------------------------------------------- the shell (bash-like)
    let mode = 'shell', prog = null, P = {}, ed = null, busy = 0, booted = false, bootT = 0;
    const queue = [];   // [seconds, fn]: output that takes a moment (compiling)
    const later = (s, fn) => { queue.push([s, fn]); busy = queue.length; };
    const MAN = {
      help: 'list the commands', ls: 'list a folder (ls -l: long)', cd: 'change folder (cd code, cd ..)', pwd: 'print the folder',
      cat: 'print a file (head: its start; less: page it)', vi: 'look at a source file (also nano)', gcc: 'the C compiler', nasm: 'the assembler',
      make: 'compile a program: make snake', clear: 'clear the screen', uname: 'the system (uname -a)', whoami: 'who you are',
      date: 'the date', echo: 'print its words', history: 'the commands typed', man: 'one line on a command', write: 'leave me a note: write thom hello!', ps: 'what is running (also top)', exit: 'step back (also logout)' };
    const notFound = (c, w) => say(c, 'bash: ' + w + ': command not found');
    function lsCmd(c, a) {
      const long = a.some(x => /^-\w*l/.test(x)), all = a.some(x => /^-\w*a/.test(x)), target = a.find(x => !x.startsWith('-')) ?? '.';
      const r = dirAt(c, target); if (!r) { say(c, 'ls: ' + target + ': ' + noSuch()); return; }
      const list = r.n.dir ? sorted(r.n).filter(f => all || !f.name.startsWith('.')) : [r.n], pre = r.n.dir ? rel(c, r.path) : '';
      const actOf = f => { const p = (pre && pre !== '.' ? pre.replace(/\/?$/, '/') : '') + f.name;
        return f.dir ? 'cd ' + p : f.exe ? (p.includes('/') ? p : './' + p) : f.src ? 'vi ' + p : 'cat ' + p; };
      if (long) { say(c, 'total ' + Math.ceil(list.reduce((s, f) => s + sizeOf(f), 0) / 1024));
        if (all) say(c, [['drwxr-xr-x thom   1024 ', VGA[7]], ['..', VGA[9], 'cd ..']]);
        for (const f of list) say(c, [[(f.dir ? 'drwxr-xr-x' : f.exe ? '-rwxr-xr-x' : '-rw-r--r--') + ' thom ' + String(sizeOf(f)).padStart(6) + ' ', VGA[7]], [f.name, colOf(f), actOf(f)]]);
        return; }
      const items = (all ? [{ name: '..', dir: true }] : []).concat(list), w = Math.max(...items.map(f => f.name.length)) + 2, per = Math.max(1, Math.floor(COLS / w));
      for (let i = 0; i < items.length; i += per) say(c, items.slice(i, i + per).flatMap(f => [[f.name, colOf(f), f.name === '..' ? 'cd ..' : actOf(f)], [' '.repeat(w - f.name.length), VGA[7]]]));
    }
    function catCmd(c, a, cmd) {
      if (!a[0]) { say(c, cmd + ': missing file operand'); return; }
      for (const x of a) { const f = dirAt(c, x)?.n;
        if (!f) { say(c, cmd + ': ' + x + ': ' + noSuch()); continue; }
        if (f.dir) { say(c, cmd + ': ' + x + ': Is a directory'); continue; }
        if (f.exe) { say(c, [['(a program: ', VGA[8]], ['./' + f.name, VGA[10], './' + f.name], [' runs it)', VGA[8]]]); continue; }
        for (const l of (f.src ? f.prog.src : wrapText(f.text))) say(c, l); }
    }
    function viCmd(c, a) {
      const f = a[0] && dirAt(c, a[0])?.n; if (!f || f.dir || f.exe) { say(c, (f?.exe ? '"' + a[0] + '" is a program; try: cat' : a[0] ? '"' + a[0] + '" [New File]' : 'vi: no file name')); return; }
      ed = { f, lines: f.src ? f.prog.src : wrapText(f.text), t: 0 }; go('edit');
    }
    function build(c, p, quiet) {   // the commands make prints, after a moment each
      const lines = p.ext === 'c' ? ['gcc -O2 -Wall -o ' + p.name + ' ' + p.name + '.c -lvga -lm'] : ['nasm -f elf ' + p.name + '.asm', 'gcc -o ' + p.name + ' ' + p.name + '.o -lvga'];
      for (const l of lines) later(.35, () => { if (!quiet) say(c, l); });
    }
    const sayW = (c, t, fg = VGA[7]) => { for (const l of wrapText(t)) say(c, [[l, fg]]); };   // a long message wraps between words
    function modem(c, a) {   // no network in 1996 Brittany: the phone line is busy
      say(c, 'ATDT 0297' + String(Math.floor(Math.random() * 9000 + 1000)) + (a[0] ? '   (' + a[0].slice(0, 20) + ')' : ''));
      later(1.4, () => { say(c, [['NO CARRIER', VGA[12]]]); }); later(.5, () => { sayW(c, '(someone is on the phone; try again after dinner)', VGA[8]); });
    }
    const writable = path => HOME.every((n, i) => path[i] === n) || path[0] === 'tmp';   // the visitor's own files, this visit only
    function newNode(c, target, cmd, node) {   // a file or folder the visitor makes: its parent folder, or null (and why not)
      const i = target.replace(/\/+$/, '').lastIndexOf('/'), name = target.replace(/\/+$/, '').slice(i + 1), up = dirAt(c, i < 0 ? '.' : target.slice(0, i) || '/');
      if (!up?.n.dir || !name || name === '.' || name === '..') { say(c, cmd + ': ' + target + ': No such file or directory'); return null; }
      const old = up.n.kids.get(name);
      if (!writable(up.path) || (old && !old.mine)) { say(c, cmd + ': ' + target + ': ' + (writable(up.path) ? 'Permission denied' : 'Read-only file system')); return null; }
      if (old?.dir) { say(c, cmd + ': ' + target + ': Is a directory'); return null; }
      if (node) up.n.kids.set(name, { name, mine: true, ...node(old) }); return up;
    }
    function nuke(c) {   // rm -rf /: the files go one by one, then the kernel gives up, then the PC boots again
      const files = ['/bin/bash', '/bin/ls', '/etc/passwd', '/etc/shadow', '/home/thom/code/snake.c', '/home/thom/code/fire.asm', '/home/thom/games/worms86.txt', '/usr/lib/libvga.so', '/var/log/messages', '/vmlinuz'];
      for (const f of files) later(.12, () => { say(c, "removed '" + f + "'"); });
      later(.5, () => { sayW(c, 'Kernel panic: not syncing: you deleted Brittany', VGA[12]); });
      later(2.2, () => reboot());
    }
    function reboot() { booted = false; sh.root = false; sh.pw = null; sh.cwd = [...HOME]; sh.lines.length = 0; if (focused('ix_crt_screen') && STILL === null) { mode = 'boot'; bootT = 0; bootSound = 0; go('boot'); } else endBoot(); }
    const PS = [['USER', '  PID', 'STAT', 'COMMAND'],   // ps and top; [user, pid, stat, command, %cpu]
      ['root', '    1', 'S   ', 'init', '0.0'], ['root', '    7', 'S   ', 'kflushd', '0.1'], ['root', '   88', 'R   ', 'rain --forever', '61.2'],
      ['root', '  133', 'S   ', 'crepe-maker -d', '18.4'], ['thom', '  204', 'Z   ', 'homework <defunct>', '0.0'],
      ['thom', '  251', 'S   ', 'modem (busy: phone)', '0.0'], ['root', '  317', 'S   ', 'vi fire.asm', '0.3'],
      ['thom', '  402', 'S   ', 'tetris --boss-key', '12.6'], ['thom', '  511', 'S   ', 'bash', '0.2'], ['thom', '  512', 'R   ', 'ps', '0.1']];
    const CMDS = {
      help: (c) => { say(c, [['GNU bash, version 2.03. Tap a command:', VGA[15]]]);
        const ks = Object.keys(MAN); for (let i = 0; i < ks.length; i += 4) say(c, ks.slice(i, i + 4).flatMap(k => [[k, VGA[15], /^(cd|man|echo)$/.test(k) ? null : k], [' '.repeat(9 - k.length), VGA[7]]]));
        say(c, [['programs: ', VGA[7]], ...PROGS.flatMap(p => [['./' + p.name, VGA[10], './' + p.name], [' ', VGA[7]]])]); },
      ls: lsCmd,
      cd: (c, a) => { const t = a[0] ?? '~', r = t === '-' ? { n: { dir: true }, path: c.prev } : dirAt(c, t);
        if (!r) { say(c, 'bash: cd: ' + t + ': ' + noSuch()); return; } if (!r.n.dir) { say(c, 'bash: cd: ' + t + ': Not a directory'); return; }
        c.prev = c.cwd; c.cwd = r.path; },
      pwd: (c) => say(c, pathOf(c)),
      cat: (c, a) => catCmd(c, a, 'cat'), less: viCmd, more: viCmd,   // a pager: the viewer, from the top (cat scrolls a long file away)
      head: (c, a) => { const n = /^-n?\d+$/.test(a[0] ?? '') ? +a.shift().replace(/\D/g, '') : 10, keep = c.lines.length; catCmd(c, a, 'head'); c.lines.splice(keep + n); },
      vi: viCmd, vim: viCmd, nano: viCmd, emacs: viCmd,
      gcc: (c, a) => { const src = a.find(x => /\.c$/.test(x)); if (!src) { say(c, 'gcc: No input files'); return; }
        const f = dirAt(c, src)?.n; if (!f?.src) { say(c, 'gcc: ' + src + ': No such file or directory'); return; } build(c, f.prog, true); },
      nasm: (c, a) => { const src = a.find(x => /\.asm$/.test(x)); if (!src) { say(c, 'nasm: error: no input file specified'); return; }
        const f = dirAt(c, src)?.n; if (!f?.src) { say(c, 'nasm: fatal: unable to open input file `' + src + "'"); return; } later(.35, () => {}); },
      ld: (c, a) => { if (!a.length) say(c, 'ld: no input files'); else later(.25, () => {}); },
      make: (c, a) => { if (pathOf(c) !== '/' + [...HOME, 'code'].join('/')) { say(c, 'make: *** No targets specified and no makefile found.  Stop.'); return; }
        if (!a[0] || a[0] === 'all') { say(c, "make: Nothing to be done for `all'."); return; }
        const p = PROG.get(a[0].replace(/\.(c|asm)$/, '')); if (!p) { say(c, "make: *** No rule to make target `" + a[0] + "'.  Stop."); return; } build(c, p); },
      clear: (c) => { c.lines.length = 0; },
      uname: (c, a) => say(c, a.some(x => /^-\w*a/.test(x)) ? 'Linux breizh 2.0.36 #1 i486 unknown' : 'Linux'),
      whoami: (c) => say(c, c.root ? 'root' : 'thom'),
      date: (c) => say(c, new Date().toString().replace(/ GMT.*$/, '').replace(/^(\w+ \w+ \d+) (\d+) (.*)$/, '$1 $3 $2')),
      echo: (c, a) => say(c, a.join(' ')),
      history: (c) => c.hist.slice(-15).forEach((h, i, arr) => say(c, [[String(c.hist.length - arr.length + i + 1).padStart(5) + '  ', VGA[7]], [h, VGA[15], h]])),
      man: (c, a) => { if (!a[0]) { say(c, 'What manual page do you want?'); return; } const k = ALIAS[a[0]] ?? a[0];
        say(c, MAN[k] ? k + ' - ' + MAN[k] : PROG.get(k) ? k + ' - ' + PROG.get(k).what : 'No manual entry for ' + a[0]); },
      sudo: (c, a) => { if (!a.length) { say(c, 'usage: sudo command'); return; } if (c.root) { exec(c, a.join(' '), false, false); return; }
        say(c, '[sudo] password for thom:'); later(.8, () => { say(c, 'Sorry, try again.'); }); later(.8, () => { sayW(c, 'thom is not in the sudoers file.  This incident will be reported.', VGA[12]); }); },
      su: (c) => { if (c.root) { say(c, 'You are already root.'); return; } c.pw = 'su'; },   // the next line is the password (see exec)
      ps: (c) => { for (const l of PS) say(c, l.slice(0, 4).join(' ').trimEnd()); },
      top: (c) => { say(c, 'top - ' + new Date().toTimeString().slice(0, 5) + ' up 9 days, load: 0.42'); say(c, 'Tasks: ' + (PS.length - 1) + ', 1 running, 1 zombie');
        say(c, ''); say(c, [[' PID USER  %CPU COMMAND', VGA[0], null, VGA[7]]]); for (const l of PS.slice(1)) say(c, l[1] + ' ' + l[0].padEnd(5) + l[4].padStart(5) + ' ' + l[3]); },
      rm: (c, a) => { const flags = a.filter(x => x.startsWith('-')).join(''), t = a.filter(x => !x.startsWith('-'));
        if (/r/i.test(flags) && t.some(x => /^(\/|\/\*|~|~\/|\.\.?|\*)$/.test(x))) { nuke(c); return; }
        if (!t.length) { say(c, 'rm: missing operand'); return; }
        for (const x of t) { const r = dirAt(c, x); if (r?.n.mine && (!r.n.dir || /r/i.test(flags))) { dirAt(c, x.replace(/\/?[^/]+\/?$/, '') || '.').n.kids.delete(r.n.name); continue; }
          sayW(c, "rm: cannot remove '" + x + "': " + (!r ? 'No such file or directory' : r.n.mine ? 'Is a directory' : 'Read-only file system')); } },
      touch: (c, a) => { if (!a[0]) { say(c, 'touch: missing file operand'); return; } for (const x of a) if (!dirAt(c, x)) newNode(c, x, 'touch', () => ({ text: '' })); },
      mkdir: (c, a) => { if (!a[0]) { say(c, 'mkdir: missing operand'); return; }
        for (const x of a) { if (dirAt(c, x)) { say(c, "mkdir: cannot create directory '" + x + "': File exists"); continue; } newNode(c, x, 'mkdir', () => ({ dir: true, kids: new Map() })); } },
      ll: (c, a) => lsCmd(c, ['-l', ...a]),
      reboot: (c) => { sayW(c, 'Broadcast message from thom: the system is going down for reboot NOW!'); later(1, () => reboot()); },
      shutdown: (c) => CMDS.reboot(c), halt: (c) => CMDS.reboot(c),
      ssh: (c, a) => modem(c, a), telnet: (c, a) => modem(c, a), ftp: (c, a) => modem(c, a), ping: (c, a) => modem(c, a),
      curl: (c, a) => modem(c, a), wget: (c, a) => modem(c, a), lynx: (c, a) => modem(c, a), irc: (c, a) => modem(c, a), nc: (c, a) => modem(c, a),
      write: (c, a) => { const who = (a[0] ?? '').toLowerCase(), msg = a.slice(1).join(' ').trim();
        if (who !== 'thom' && who !== 'thomas') { say(c, a[0] ? 'write: ' + a[0] + ' is not logged in' : 'usage: write thom your message'); return; }
        if (!msg) { sayW(c, 'usage: write thom your message (add your email if you want an answer)'); return; }
        LOG.note(msg); sayW(c, 'Message from guest@breizh on tty1 ... sent.'); later(.6, () => { sayW(c, "thom's pager beeps. Thanks for the note!", VGA[10]); }); },
      ':q': (c) => sayW(c, 'You are not in vi. But respect for knowing how to quit it.'),
      exit: (c) => { if (c?.root) { c.root = false; c.cwd = [...HOME]; say(c, 'logout'); return; } setTimeout(() => ctx.unfocus?.(), 30); }, logout: () => { setTimeout(() => ctx.unfocus?.(), 30); },   // after the click that typed it (main.js would refocus)
    };
    const ALIAS = { mail: 'write', talk: 'write', wall: 'write', ':q!': ':q', ':wq': ':q', ':x': ':q', poweroff: 'reboot', dir: 'ls', type: 'cat', cls: 'clear', edit: 'vi', ver: 'uname', run: '', md: '', vim: 'vi', nano: 'vi', emacs: 'vi', logout: 'exit' };   // DOS habits still work
    function exec(c, line, echo = true, log = true) {
      if (c.pw) { c.pw = null; say(c, 'Password:');   // su: this line is the password, not a command (logged: it is a game)
        if (log) LOG.cmd('(su password) ' + line);
        later(.6, () => { if (/^gwenn?\s*ha\s*du$/i.test(line.trim())) { c.root = true; c.cwd = ['root']; say(c, [['BZH{2/3: root, the 1996 way}', VGA[14]]]); sayW(c, 'The last flag is in this folder.', VGA[8]); LOG.note('[CTF] a visitor got root'); }
          else { say(c, 'su: Authentication failure'); sayW(c, '(the root password is not on a post-it this time)', VGA[8]); } }); return; }
      if (echo) say(c, [...promptSegs(c), [line, VGA[15]]]);
      let words = (line.match(/>>?|"[^"]*"?|'[^']*'?|[^\s"'>]+/g) ?? []).map(w => w.replace(/^(["'])(.*?)\1?$/, '$2')); if (!words.length) return;
      const ri = words.findIndex(w => w === '>' || w === '>>');   // echo hello > note.txt: the output goes into a file (a quoted ">" is a word)
      if (ri >= 0 && line.match(/>>?|"[^"]*"?|'[^']*'?|[^\s"'>]+/g)[ri].length <= 2) { const to = words[ri + 1], app = words[ri] === '>>';
        if (!to) { say(c, "bash: syntax error near unexpected token `newline'"); return; }
        const keep = c.lines; c.lines = []; exec(c, words.slice(0, ri).map(w => /\s/.test(w) ? '"' + w + '"' : w).join(' '), false, false); const out = c.lines; c.lines = keep;
        newNode(c, to, 'bash', old => ({ text: (app && old?.text ? old.text + '\n' : '') + out.map(l => l.map(x => x[0]).join('')).join('\n') })); return; }
      c.cur = null; if (c === sh && log && (!c.hist.length || c.hist.at(-1) !== line)) c.hist.push(line); c.hi = -1;
      if (c === sh && log) LOG.cmd(line);
      let k = words[0]; const lower = k.toLowerCase();
      if (/^cd(\.\.|\\)$/i.test(k)) { words = ['cd', k.slice(2) === '\\' ? '/' : '..', ...words.slice(1)]; k = 'cd'; }
      else if (!CMDS[k] && ['dir', 'type', 'cls', 'edit', 'ver', 'run'].includes(lower)) k = lower;   // DIR, TYPE... in capitals too
      const a = words.slice(1).map(x => x.replace(/\\/g, '/'));
      if (k === 'run') { const p = a[0] && progByName(c, a[0].replace(/\.(exe|com)$/i, '')); if (p) runProg(p); else notFound(c, a[0] ?? 'run'); return; }
      if (k === 'ver') { CMDS.uname(c, ['-a']); return; }
      const f = CMDS[k] ?? (ALIAS[k] && CMDS[ALIAS[k]]); if (f) { f(c, a); return; }
      const p = progByName(c, k); if (p) { runProg(p); return; }
      if (k.includes('/')) { const n = dirAt(c, k)?.n; say(c, 'bash: ' + k + ': ' + (!n ? 'No such file or directory' : n.dir ? 'is a directory' : 'Permission denied')); return; }
      notFound(c, k);
      const n = dirAt(c, k)?.n; if (n) say(c, [['(', VGA[8]], [n.dir ? 'cd ' + k : 'cat ' + k, VGA[15], n.dir ? 'cd ' + k : 'cat ' + k], [n.dir ? ' goes in that folder)' : ' shows that file)', VGA[8]]]);
    }
    function complete(c) {   // Tab: a command (first word) or a path
      const m = c.input.match(/^(\S*)$|^(.*\s)(\S*)$/); if (!m) return;
      const first = m[1] !== undefined, part = first ? m[1] : m[3];
      let pool;
      if (first && !part.includes('/')) pool = [...Object.keys(CMDS), ...PROGS.map(p => p.name)];
      else { const cut = part.lastIndexOf('/'), base = cut >= 0 ? part.slice(0, cut + 1) : '', d = dirAt(c, base || '.');
        pool = d?.n?.dir ? sorted(d.n).map(f => base + f.name + (f.dir ? '/' : '')) : []; }
      const hits = [...new Set(pool)].filter(x => x.startsWith(part)); if (!hits.length) return;
      let pre = hits[0]; for (const h of hits) while (!h.startsWith(pre)) pre = pre.slice(0, -1);
      if (hits.length > 1 && pre.length === part.length) { say(c, [...promptSegs(c), [c.input, VGA[15]]]); say(c, hits.map(h => h.slice(h.lastIndexOf('/', h.length - 2) + 1)).join('  ').slice(0, 200)); return; }
      c.input = (first ? '' : m[2]) + pre + (hits.length === 1 && !pre.endsWith('/') ? ' ' : '');
    }
    function runProg(p) { prog = p; P = {}; p.init(P, V); kbdBlur(); go('run'); }
    function quitProg() { prog = null; P = {}; go('shell'); }   // back to the text console; what was on it stays

    // ---------------------------------------------------------------- drawing
    let TOUCH = PHONE; try { TOUCH ||= matchMedia('(pointer: coarse)').matches; } catch { /* old browser */ }
    const BAR = TOUCH   // on a touch screen the bar opens the system keyboard (kbd)
      ? [['1', 'help', 'help'], ['2', 'ls', 'ls'], ['3', 'cd..', 'cd ..'], ['4', 'kbd', 'kbd'], ['5', 'snake', 'snake'], ['6', 'exit', 'exit']]
      : [['1', 'help', 'help'], ['2', 'ls', 'ls'], ['3', 'cd ..', 'cd ..'], ['4', 'clear', 'clear'], ['5', 'snake', 'snake'], ['6', 'exit', 'exit']];
    let promptRow = -1, kbdOn = false, kbdUp = false;
    let hit = [];   // per row: [[c0, c1, action]]
    const splitRows = segs => {   // a line longer than the screen wraps onto the next rows, as on a console
      const rows = [[]]; let col = 0;
      for (const sg of segs) { let t = sg[0];
        while (t.length) { const room = COLS - col; if (room <= 0) { rows.push([]); col = 0; continue; }
          const part = t.slice(0, room); rows.at(-1).push([part, sg[1], sg[2], sg[3]]); col += part.length; t = t.slice(room); } }
      return rows;
    };
    function drawShell(c, blink, bar) {
      fill('#000000', 0, 0, W, H); hit = [];
      const rowsN = kbdUp ? 11 : bar ? ROWS - 1 : ROWS;   // system keyboard up: the prompt stays in the upper half of the screen
      const promptLine = busy || mode === 'boot' ? null : [...promptSegs(c), [shown(c), VGA[15]]];
      const rows = []; for (const l of (promptLine ? [...c.lines, promptLine] : c.lines)) rows.push(...splitRows(l));
      const first = Math.max(0, rows.length - rowsN);
      rows.slice(first).forEach((segs, r) => { let col = 0; hit[r] = [];
        for (const [t, fg, act, bg] of segs) { if (act && t.trim()) { const lead = t.length - t.trimStart().length; hit[r].push([col + lead, col + t.trimEnd().length, act]); }
          text(col, r, t, fg, bg); col += t.length; } });
      const last = rows.length - first - 1; promptRow = promptLine ? last : -1;
      if (promptLine && blink) { const end = promptOf(c).length + shown(c).length, n = promptOf(c).length + caretOf(c);
        if (n >= end) cursorAt(n % COLS === 0 && n ? COLS : n % COLS, last);
        else cursorAt(n % COLS, last - ((end % COLS === 0 ? end / COLS - 1 : Math.floor(end / COLS)) - Math.floor(n / COLS))); }   // Left / Right moved it back
      else if (!promptLine && blink && mode !== 'boot') cursorAt(0, Math.min(rowsN - 1, last + 1));
      if (bar) { const r = ROWS - 1; let col = 0; hit[r] = [];   // mc-style function-key bar
        for (const [n, label, act] of BAR) { const w = label.length + 2; text(col, r, n, VGA[15]); text(col + 1, r, label.padEnd(w - 1), VGA[0], VGA[3]); hit[r].push([col, col + w, act]); col += w; } }
    }
    function drawEditor(blink) {   // vi: the file, ~ under its end, the status line
      fill('#000000', 0, 0, W, H); hit = [];
      const n = Math.floor(ed.t * 420); let left = n, r = 0, cc = 0, cr = 0;
      const colour = l => /^\s*(\/\*|;)/.test(l) ? VGA[9] : /^#/.test(l) ? VGA[13] : VGA[7];
      for (const line of ed.lines.slice(0, 20)) { if (left <= 0) break; const s = line.slice(0, left); text(0, r, s, colour(line)); cc = s.length; cr = r; left -= line.length + 1; r++; }
      const done = left > 0;
      if (done) for (let k = r; k < 20; k++) text(0, k, '~', VGA[9]);
      const p = ed.f.prog, info = '"' + ed.f.name + '" ' + ed.lines.length + 'L, ' + ed.lines.join('\n').length + 'C';
      text(0, 20, info.slice(0, p ? 22 : 33), VGA[7]);
      if (p) text(23, 20, ':make', VGA[0], VGA[10]);
      text(33, 20, ':q', VGA[0], VGA[7]);
      hit[20] = [[32, 38, 'close'], ...(p ? [[0, 32, 'make']] : [])];
      if (!done) cursorAt(cc, cr, VGA[15]); else if (blink) cursorAt(0, 0, VGA[15]);
    }

    // ---------------------------------------------------------------- boot (first close-up of the visit): BIOS, LILO, kernel, login
    const OK = [' [ ', VGA[7]], OKG = ['OK', VGA[10]], OKE = [' ]', VGA[7]];
    const dots = (t0, n, dt) => '.'.repeat(Math.max(0, Math.min(n, Math.floor((bootT - t0) / dt))));
    const BOOT = [   // [time, () => segments]
      [0.0, () => [['BIOS v2.1  Memory test: ' + String(Math.min(16384, Math.floor(Math.max(0, bootT) / .35 * 16384))).padStart(5) + 'K', VGA[7]], [bootT > .36 ? ' OK' : '', VGA[15]]]],
      [0.42, () => [['LILO boot: ', VGA[7]], ['linux'.slice(0, Math.floor((bootT - .42) / .03)), VGA[15]]]],
      [0.6, () => [['Loading linux' + dots(.6, 8, .04), VGA[7]]]],
      [0.95, () => [['Linux version 2.0.36 (gcc 2.7.2.3)', VGA[7]]]],
      [1.03, () => [['Memory: 15392k/16384k available', VGA[7]]]],
      [1.1, () => [['hda: spinning up' + dots(1.1, 5, .08), VGA[7]], [bootT > 1.55 ? ' 540MB, CHS=1048/16/63' : '', VGA[7]]]],
      [1.6, () => [['VFS: Mounted root (ext2 filesystem).', VGA[7]]]],
      [1.68, () => [['INIT: version 2.74 booting', VGA[7]]]],
      [1.78, () => [['Starting system logger:  ', VGA[7]], OK, OKG, OKE]],
      [1.86, () => [['Starting network:        ', VGA[7]], OK, OKG, OKE]],
      [1.94, () => [['', VGA[7]]]],
      [2.0, () => [['breizh login: ', VGA[7]], ['thom'.slice(0, Math.floor((bootT - 2.05) / .05)), VGA[15]]]],
      [2.32, () => [['Password:', VGA[7]]]] ];
    const BOOT_END = 2.55;
    let bootSound = 0;
    function bootDraw(blink) {
      fill('#000000', 0, 0, W, H); hit = [];
      let r = 0; for (const [t0, x] of BOOT) { if (bootT < t0) break; let col = 0; for (const [s, fg] of x()) { text(col, r, s, fg); col += s.length; } r++; }
      text(0, ROWS - 1, PHONE ? 'tap to skip' : 'any key to skip', VGA[8]);
      if (blink) cursorAt(0, r);
      if (bootSound === 0 && bootT > .36) { bootSound = 1; if (speakerOn) beep(1000, .12, 'square', .03); }   // the POST beep
      if (bootSound === 1 && bootT > 1.1) { bootSound = 2; whir(); }                                          // hda spins up
    }
    function whir() {   // disk spin-up: filtered noise rising in pitch
      if (!speakerOn || STILL !== null) return;
      try { const a = actx(), n = a.createBufferSource(), b = a.createBuffer(1, a.sampleRate * .8, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        n.buffer = b; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 8; f.frequency.setValueAtTime(150, a.currentTime); f.frequency.exponentialRampToValueAtTime(900, a.currentTime + .75);
        const gn = a.createGain(); gn.gain.setValueAtTime(.0001, a.currentTime); gn.gain.exponentialRampToValueAtTime(.05, a.currentTime + .15); gn.gain.exponentialRampToValueAtTime(.0001, a.currentTime + .8);
        n.connect(f).connect(gn).connect(a.destination); n.start(); } catch { /* audio blocked */ }
    }
    function endBoot() { mode = 'shell'; booted = true; sh.lines.length = 0; say(sh, 'Linux 2.0.36 on breizh (tty1)'); say(sh, ''); say(sh, [['This PC is logged: be nice or funny.', VGA[8]]]); say(sh, [['Type help, or tap a word.', VGA[8]]]); exec(sh, 'ls', true, false); go('shell'); }

    // ---------------------------------------------------------------- the demo loop (nobody at the desk)
    const DEMO = ['./stars', './ball', './plasma', './fire']; let dI = 0, dT = 0, dPhase = 'type';
    function demoTick(dt) {
      dT += dt;
      if (dPhase === 'type') { const w = DEMO[dI]; am.input = w.slice(0, Math.floor(Math.max(0, dT - .6) * 7)); if (dT > .6 + w.length / 7 + .5) { am.input = ''; exec(am, w); dPhase = 'run'; dT = 0; } }
      else if (dPhase === 'run' && dT > 9) { quitProg(); dPhase = 'type'; dT = 0; dI = (dI + 1) % DEMO.length; }
    }

    // ---------------------------------------------------------------- screen material: CRT shader (or the plain canvas)
    const tex = new THREE.CanvasTexture(S.c); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = !!mesh.userData.placeholder; tex.anisotropy = 8;
    const K = .055;   // barrel strength (the same function maps taps back onto the canvas)
    const U = { uMap: { value: tex }, uT: { value: 0 }, uMot: { value: MOTION ? 1 : 0 }, uSx: { value: 1 }, uSy: { value: 1 }, uBoost: { value: 0 }, uK: { value: K } };
    if (SHADER) mesh.material = new THREE.ShaderMaterial({ uniforms: U, toneMapped: false, defines: { TAPS: PHONE ? 3 : 6 },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D uMap; uniform float uT, uMot, uSx, uSy, uBoost, uK; varying vec2 vUv;
void main() {
  vec2 p = vUv - 0.5; p.x /= max(uSx, 0.002); p.y /= max(uSy, 0.002);           // power on / off: the raster opens from a line
  vec2 c = p; c *= 1.0 + uK * dot(c, c) * 4.0; vec2 q = c + 0.5;               // barrel
  float edge = smoothstep(0.0, 0.006, q.x) * smoothstep(0.0, 0.006, 1.0 - q.x) * smoothstep(0.0, 0.006, q.y) * smoothstep(0.0, 0.006, 1.0 - q.y);
  vec3 col = texture2D(uMap, q).rgb, ring = vec3(0.0);
  for (int i = 0; i < TAPS; i++) { float a = float(i) * 6.2832 / float(TAPS) + 0.4; ring += texture2D(uMap, q + vec2(cos(a) / 640.0, sin(a) / 480.0) * 2.4).rgb; }
  col += ring * (0.32 / float(TAPS));                                           // phosphor glow
  float sl = q.y * 240.0, sf = 1.0 - smoothstep(0.3, 0.6, fwidth(sl));          // scanlines, gone before they could shimmer
  col *= mix(1.0, 0.76 + 0.24 * cos(6.2832 * sl), sf) * (1.0 + 0.12 * sf);
  float mx = q.x * 640.0, mf = 1.0 - smoothstep(0.25, 0.45, fwidth(mx));       // RGB mask, only with enough pixels on it
  float m = mod(floor(mx), 3.0); vec3 mask = m < 0.5 ? vec3(1.2, 0.86, 0.86) : (m < 1.5 ? vec3(0.86, 1.2, 0.86) : vec3(0.86, 0.86, 1.2));
  col *= mix(vec3(1.0), mask, mf * 0.55);
  vec2 v = q * (1.0 - q); col *= pow(clamp(v.x * v.y * 16.0, 0.0, 1.0), 0.22);  // vignette
  float yb = fract(uT * 0.085), d = q.y - yb;
  col *= 1.0 + uMot * (0.012 * sin(uT * 113.0) + 0.05 * exp(-d * d * 200.0));   // flicker, rolling refresh band
  col = (col * (1.0 + uBoost) + uBoost * vec3(0.5, 0.55, 0.6)) * edge;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}` });
    else mesh.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const glass2d = !SHADER && makeCanvas(W, H);   // ?crt=0: the scanlines / vignette drawn into the canvas, as before
    if (glass2d) { const o = glass2d.g; o.fillStyle = 'rgba(0,0,0,.24)'; for (let y = 2; y < H; y += 3) o.fillRect(0, y, W, 1);
      const vg = o.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, H * .78); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)'); o.fillStyle = vg; o.fillRect(0, 0, W, H); }
    const barrel = (u, v) => { const x = u - .5, y = v - .5, k = 1 + K * (x * x + y * y) * 4; return SHADER ? [x * k + .5, y * k + .5] : [u, v]; };

    // ---------------------------------------------------------------- power on / off
    const pw = { a: null, t: 0, on: true };
    function power(on) { if (pw.on === on && !pw.a) return; pw.on = on; if (!MOTION) { setPw(on ? 1 : 0); return; } pw.a = on ? 'on' : 'off'; pw.t = 0; }
    function setPw(k, phase = null) {   // k: 0 off .. 1 on
      if (phase === 'on') { const a = Math.min(1, k / .3), b = Math.max(0, (k - .3) / .7); U.uSx.value = .02 + .98 * a; U.uSy.value = .006 + .994 * b * b; U.uBoost.value = 2.5 * (1 - b); }
      else if (phase === 'off') { const a = Math.min(1, k / .55), b = Math.max(0, (k - .55) / .45); U.uSy.value = Math.max(.006, 1 - a); U.uSx.value = Math.max(.012, 1 - b); U.uBoost.value = 2.5 * Math.min(1, a * 1.5) * (b < 1 ? 1 : 0); if (b >= 1) U.uSx.value = U.uSy.value = 0; }
      else { U.uSx.value = U.uSy.value = k; U.uBoost.value = 0; }
    }
    function powerTick(dt) {
      if (!pw.a) return; pw.t += dt / (pw.a === 'on' ? .45 : .38);
      if (pw.t >= 1) { setPw(pw.a === 'on' ? 1 : 0); const was = pw.a; pw.a = null; if (was === 'off' && pw.then) { const f = pw.then; pw.then = null; f(); } return; }
      setPw(pw.t, pw.a);
    }

    // ---------------------------------------------------------------- light: halo quad + desk light (main.js USE_SCRL)
    // placed lazily: when the chunk arrives its parents may not be in their final place yet
    let sC = null, sN = null, sS = null, halo = null, placeT = 0;
    const SL = ctx.screenLight;
    function place() {
      mesh.updateWorldMatrix(true, false);
      const box = new THREE.Box3().setFromObject(mesh); sC = box.getCenter(V3()); sS = box.getSize(V3());
      const nA = mesh.geometry.attributes.normal;
      sN = V3(); if (nA) { for (let i = 0; i < nA.count; i += Math.max(1, nA.count >> 6)) sN.add(V3(nA.getX(i), nA.getY(i), nA.getZ(i))); sN.transformDirection(mesh.matrixWorld); }   // mean normal of the convex glass
      if (!nA || sN.lengthSq() < 1e-6) sN = camHome().sub(sC).normalize();
      if (sN.dot(camHome().sub(sC)) < 0) sN.negate();
      if (GLOW && !halo) {
        const hc = makeCanvas(128, 96), hg = hc.g.createRadialGradient(64, 48, 10, 64, 48, 64);
        hg.addColorStop(0, 'rgba(255,255,255,.0)'); hg.addColorStop(.55, 'rgba(255,255,255,.55)'); hg.addColorStop(.75, 'rgba(255,255,255,.18)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
        hc.g.fillStyle = hg; hc.g.fillRect(0, 0, 128, 96);
        const ht = new THREE.CanvasTexture(hc.c); ht.colorSpace = THREE.SRGBColorSpace;
        halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ht, color: 0x000000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        halo.raycast = () => {}; halo.renderOrder = 5; scene.add(halo);
      }
      if (halo) { halo.scale.set(Math.hypot(sS.x, sS.z) * 1.45, sS.y * 1.5, 1); halo.position.copy(sC).addScaledVector(sN, .012); halo.lookAt(sC.clone().addScaledVector(sN, 1)); }
      if (GLOW && SL) { SL.uScrP.value.copy(sC).addScaledVector(sN, .03); SL.uScrN.value.copy(sN); }
    }
    function lightTick(dt) {
      const k = 1 - Math.exp(-dt * 6), on = SHADER ? U.uSy.value * U.uSx.value : 1, e = (STILL !== null || dt === 0) ? 1 : k;
      for (let i = 0; i < 3; i++) avg[i] += (sum[i] / (W * H) - avg[i]) * e;
      if (halo) halo.material.color.setRGB(avg[0] * .5 * on, avg[1] * .5 * on, avg[2] * .5 * on);
      if (GLOW && SL) SL.uScrC.value.setRGB(avg[0] * .25 * SCRL_K * on, avg[1] * .25 * SCRL_K * on, avg[2] * .25 * SCRL_K * on);
    }

    // ---------------------------------------------------------------- mode changes and hints
    const SHELL_HINT = TOUCH ? 'Tap a word or the bottom bar; kbd (or the prompt) opens the keyboard.' : 'Type a command (help), Tab completes, or click a word. Esc steps back.';
    function go(m) {
      mode = m; dirty = true; if (m === 'edit') ed.t = STILL !== null ? 99 : 0;
      if (!focused('ix_crt_screen')) return;
      const h = { boot: PHONE ? 'Booting Linux... tap to skip.' : 'Booting Linux... any key to skip.',
        shell: SHELL_HINT,
        edit: ed?.f.prog ? (PHONE ? 'Tap to compile and run it, :q to close.' : 'Enter compiles and runs it (make), q closes.') : (PHONE ? 'Tap to close.' : 'Any key closes.'),
        run: prog?.game ? (PHONE ? 'Tap beside the head to steer. [X] quits.' : 'Arrow keys steer, Q quits.') : (PHONE ? 'Tap the screen to quit back to the shell.' : 'Click or press a key to quit back to the shell.') }[m];
      if (h) { ctx.hint?.(h); phoneHint(h); }
    }

    // ---------------------------------------------------------------- frame
    let acc = 0, dirty = true, here = false, away = false;
    tickers.push((dt, t) => {
      const f = focused('ix_crt_screen'), inRoom = f || ctx.state().stop === 0 || STILL !== null;
      U.uT.value = t; powerTick(dt); if (!sC || (placeT >= 0 && (placeT += Math.max(dt, .02)) > 3 && (placeT = -1))) place();   // again once settled
      if (!inRoom) { if (!away && !pw.a) { away = true; power(false); } lightTick(dt); return; }   // nobody looks at Brittany: off, no work
      if (away) { away = false; power(true); }
      if (f !== here) { if (mode === 'run') quitProg();   // whatever ran on the other console stops (and clears it)
        here = f; con = f ? sh : am; speakerOn = f;
        if (f) {
          if (!booted && STILL === null && params.get('boot') !== '0') { const startBoot = () => { mode = 'boot'; bootT = 0; bootSound = 0; go('boot'); power(true); };
            if (MOTION) { pw.then = startBoot; power(false); } else startBoot(); }
          else { if (!booted) endBoot(); go(mode === 'edit' ? 'edit' : 'shell'); } }
        else { if (mode === 'boot') endBoot(); mode = 'shell'; dPhase = 'type'; dT = 0; am.lines.length = 0; } }
      if (!f) demoTick(dt);
      if (mode === 'boot') { bootT += dt; if (bootT >= BOOT_END) endBoot(); }
      if (mode === 'edit') ed.t += dt;
      if (queue.length) { queue[0][0] -= dt; while (queue.length && queue[0][0] <= 0) { queue.shift()[1](); dirty = true; } busy = queue.length; if (!busy && pendingRun) { const p = pendingRun; pendingRun = null; say(sh, [...promptSegs(sh), ['./' + p.name, VGA[15]]]); later(.25, () => runProg(p)); } }
      const running = mode === 'run', fps = running ? (f ? 24 : 15) : 12;
      acc += dt; if (acc < 1 / fps && !dirty && STILL === null) return; acc = 0; dirty = false;
      const blink = Math.floor(t * 2.5) % 2 === 0; sum[0] = sum[1] = sum[2] = 0;
      g.imageSmoothingEnabled = true;
      if (running) { prog.frame(P, dt, t, V); blit(); hit = []; for (const [c, r, s, fg, bg] of P.overlay ?? []) text(c, r, s, fg, bg); }
      else if (mode === 'boot') bootDraw(blink);
      else if (mode === 'edit') drawEditor(blink);
      else drawShell(con, blink, con === sh);
      if (glass2d) g.drawImage(glass2d.c, 0, 0);
      tex.needsUpdate = true; lightTick(Math.max(dt, 1 / fps));
    });
    if (STILL !== null) { dI = 2; exec(am, './plasma'); dPhase = 'run'; }   // frozen captures from afar: the plasma

    // ---------------------------------------------------------------- input
    let pendingRun = null;
    function make() {   // from the editor: back to the prompt, compile, then run
      const f = ed.f, p = f.prog; mode = 'shell'; go('shell');
      if (pathOf(sh) !== '/' + [...HOME, 'code'].join('/')) { exec(sh, 'cd ~/code'); }
      exec(sh, 'make ' + p.name); pendingRun = p; busy = queue.length;
    }
    function act(a) {
      if (a === 'kbd') { kbdFocus(); return; }
      if (a === 'close') { go('shell'); return; } if (a === 'make') { kbdBlur(); make(); return; }
      if (busy) return; sh.input = ''; kbd.value = ''; exec(sh, a); if (/^cd\b/.test(a) && mode === 'shell') exec(sh, 'ls', true, false);   // a tapped folder also lists itself
      if (mode === 'shell') go('shell'); else kbdBlur(); dirty = true;
    }

    // ---------------------------------------------------------------- touch keyboard (owner's iPhone test): a hidden <input> that the
    // kbd key of the bar, or a tap on the prompt line, focuses inside the tap (iOS opens its keyboard only then). Its value mirrors the
    // prompt (so autocorrect / composition edits just work); Enter or the keyboard's Go runs the line. Its keydown events stop at the
    // input: main.js's window keydown never sees them (digits would switch corners). Blurred when a program or the viewer starts and
    // when leaving the close-up. While the keyboard is up the close-up is framed above it and the shell shows 11 rows.
    const kbdForm = document.createElement('form'), kbd = document.createElement('input');
    kbdForm.style.cssText = 'position:fixed;left:0;top:35%;width:1px;height:1px;opacity:0;pointer-events:none';   // v1l: not clipped, not behind the page: iOS refuses to raise the keyboard for an input it considers hidden
    Object.assign(kbd, { type: 'text', autocomplete: 'off', spellcheck: false }); kbd.setAttribute('aria-label', 'Shell input');
    for (const [k, v] of Object.entries({ autocapitalize: 'off', autocorrect: 'off', enterkeyhint: 'go', inputmode: 'text' })) kbd.setAttribute(k, v);
    kbd.style.cssText = 'font-size:16px;width:200px;height:24px;border:0;padding:0;margin:0;background:transparent;color:transparent;caret-color:transparent';
    kbdForm.append(kbd); document.body.append(kbdForm);
    // v1l: iOS Safari only raises the keyboard when focus() runs inside a touchend or click handler; our taps arrive through main.js's
    // pointerup, which does not count there. So kbdFocus() also leaves a short-lived request that the touchend / click of the same tap
    // (they fire right after pointerup) honours.
    let kbdWant = 0;
    function kbdFocusNow() { kbd.value = sh.input; try { kbd.focus({ preventScroll: true }); } catch { kbd.focus(); } try { kbd.setSelectionRange(kbd.value.length, kbd.value.length); } catch { /* fine */ } }
    function kbdFocus() { if (mode === 'run' || mode === 'boot') return; kbdWant = performance.now(); kbdFocusNow(); }
    for (const t of ['touchend', 'click']) document.addEventListener(t, () => { if (kbdWant && performance.now() - kbdWant < 700 && mode !== 'run' && mode !== 'boot') { kbdWant = 0; kbdFocusNow(); } }, true);
    function kbdBlur() { try { if (document.activeElement === kbd) kbd.blur(); } catch { /* not made yet (a frozen capture runs a program at set-up) */ } }
    let enterT = 0;
    function kbdEnter() {
      const now = performance.now(); if (now - enterT < 250) return; enterT = now;   // keydown Enter and the form submit may both come
      dirty = true;
      if (mode === 'edit') { if (ed.f.prog) { kbdBlur(); make(); } else go('shell'); return; }
      if (mode !== 'shell' || busy) return;
      const l = sh.input; sh.input = ''; kbd.value = ''; exec(sh, l); if (mode !== 'shell') kbdBlur();
    }
    kbd.addEventListener('keydown', e => {
      e.stopPropagation(); dirty = true;
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') { e.preventDefault(); kbdEnter(); }
      else if (e.key === 'Tab') { e.preventDefault(); complete(sh); kbd.value = sh.input; }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const c = sh; if (!c.hist.length) return; c.hi = c.hi < 0 ? c.hist.length : c.hi; c.hi = Math.max(0, Math.min(c.hist.length, c.hi + (e.key === 'ArrowUp' ? -1 : 1))); c.input = kbd.value = c.hist[c.hi] ?? ''; }
      else if (e.key === 'Escape') kbdBlur();
    });
    kbd.addEventListener('keyup', e => { e.stopPropagation(); dirty = true; });   // a caret moved by Left / Right / Home / End is drawn
    function caretOf(c) {   // where the cursor is drawn: the line's end, or c.cur (desktop keys), or the system keyboard input's caret
      if (c.pw) return 0; const i = c === sh && document.activeElement === kbd ? kbd.selectionStart : c.cur;
      return i == null ? c.input.length : Math.min(i, c.input.length); }
    kbd.addEventListener('input', () => { if (mode !== 'shell' || busy) { kbd.value = sh.input; return; } sh.input = kbd.value.replace(/[\r\n]/g, '').slice(0, 160); dirty = true; });
    kbdForm.addEventListener('submit', e => { e.preventDefault(); kbdEnter(); });
    // v1l: a real page button on touch devices: its own click is the user gesture iOS wants, and it is a far bigger target than the
    // 'kbd' cell of the bar drawn on the little screen
    const kbdBtn = document.createElement('button'); kbdBtn.type = 'button'; kbdBtn.textContent = 'Keyboard'; kbdBtn.setAttribute('aria-label', 'Open the keyboard to type in the shell');
    kbdBtn.style.cssText = 'position:fixed;left:50%;top:60%;transform:translateX(-50%);z-index:5;display:none;font:inherit;font-size:16px;padding:10px 22px;border-radius:999px;border:1px solid rgba(243,230,208,.55);background:rgba(20,16,12,.72);color:#f3e6d0;-webkit-tap-highlight-color:transparent;touch-action:manipulation';
    document.body.append(kbdBtn);
    kbdBtn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (mode === 'boot') go('shell'); kbdFocusNow(); });
    let crtFocused = false; const kbdBtnShow = () => { kbdBtn.style.display = TOUCH && crtFocused && !kbdOn && mode !== 'run' ? 'block' : 'none'; };
    if (TOUCH) setInterval(kbdBtnShow, 300);   // follows the shell's mode (hidden while a program runs)
    kbd.addEventListener('focus', () => { kbdOn = true; dirty = true; kbdBtnShow(); setTimeout(viewport, 350); });
    kbd.addEventListener('blur', () => { kbdOn = false; dirty = true; kbdBtnShow(); viewport(); });
    let vvT = 0;
    function viewport() {   // keyboard up = the visual viewport lost more than 15 % of the window: frame the screen above it
      const vv = window.visualViewport, frac = kbdSim ?? (vv ? Math.max(0, 1 - (vv.height + vv.offsetTop) / innerHeight) : 0);
      const up = (kbdOn || kbdSim !== null) && frac > .15, changed = up !== kbdUp || (up && Math.abs(frac - kbdFrac) > .03); kbdUp = up; kbdFrac = up ? frac : 0; dirty = true;
      if (changed && focused('ix_crt_screen')) { ctx.focusOn?.('ix_crt_screen'); if (up) phoneHint(''); else go(mode); }   // the hint line would cover the screen's top
    }
    let kbdFrac = 0, kbdSim = null;   // kbdSim: test hook (headless browsers have no soft keyboard)
    window.visualViewport?.addEventListener('resize', () => { clearTimeout(vvT); vvT = setTimeout(viewport, 120); });
    instruments.ix_crt_screen = {
      hint: SHELL_HINT,
      enter() { crtFocused = true; kbdBtnShow();
        place(); const c = sC, s = sS;
        FOCUS_VIEW.ix_crt_screen = frame('ix_crt_screen', c, sN.clone(), Math.hypot(s.x, s.z) / 2 * 1.06, s.y / 2 * 1.08,
          kbdUp ? { top: .03, bottom: Math.min(.7, kbdFrac + .02) } : { bottom: camera.aspect < 1 ? .33 : .06 });
      },
      leave() { phoneHint(''); kbdBlur(); crtFocused = false; kbdBtnShow(); },
      click(h) {
        if (!focused('ix_crt_screen') || !h.uv) return;
        const [u, v] = barrel(h.uv.x, mesh.userData.placeholder ? 1 - h.uv.y : h.uv.y), cx = u * W, cy = v * H, [col, row] = cellOf(cx, cy);
        lastTap = [col, row]; dirty = true;
        if (mode === 'boot') { bootT = BOOT_END; return; }
        if (mode === 'run') { const r = prog.input?.(P, { tap: [cx, cy], cell: [col, row] }, V); if (r === 'quit' || !prog.input) quitProg(); return; }
        if (mode === 'edit') { const a = (hit[20] ?? []).find(([c0, c1]) => row >= 19 && col >= c0 && col < c1)?.[2]; if (ed.t * 420 < ed.lines.join(' ').length) ed.t = 99; else if (a) act(a); else if (ed.f.prog) make(); else go('shell'); return; }
        for (const dr of [0, -1, 1]) { const a = (hit[row + dr] ?? []).find(([c0, c1]) => col >= c0 - 1 && col <= c1)?.[2]; if (a) { beep(1800, .012, 'square', .02); act(a); return; } }
        if (TOUCH && mode === 'shell' && promptRow >= 0 && Math.abs(row - promptRow) <= 1) kbdFocus();   // a tap on the prompt line types
      },
      key(e) {
        if (!focused('ix_crt_screen') || e.key === 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return false;
        dirty = true;
        if (mode === 'boot') { bootT = BOOT_END; return true; }
        if (mode === 'run') { const r = prog.input ? prog.input(P, { key: e.key }, V) : 'quit'; if (r === 'quit') quitProg(); return true; }
        if (mode === 'edit') { if ((e.key === 'Enter' || e.key === 'F9') && ed.f.prog) make(); else if (!/^(Shift|Control|Alt|Meta|:)$/.test(e.key)) go('shell'); return true; }
        const fk = /^F([1-6])$/.exec(e.key); if (fk) { act(BAR[+fk[1] - 1][2]); return true; }
        if (busy) return true;
        const c = sh;
        const at = c.cur ?? c.input.length;   // the cursor in the line (owner 18/12: Left / Right should move it)
        if (e.key === 'Enter') { const l = c.input; c.input = ''; exec(c, l); }
        else if (e.key === 'Backspace') { if (at) { c.input = c.input.slice(0, at - 1) + c.input.slice(at); c.cur = at - 1; } }
        else if (e.key === 'Delete') c.input = c.input.slice(0, at) + c.input.slice(at + 1);
        else if (e.key === 'ArrowLeft') c.cur = Math.max(0, at - 1);
        else if (e.key === 'ArrowRight') c.cur = Math.min(c.input.length, at + 1);
        else if (e.key === 'Home') c.cur = 0;
        else if (e.key === 'End') c.cur = null;
        else if (e.key === 'Tab') { complete(c); c.cur = null; }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { c.cur = null; if (!c.hist.length) return true; c.hi = c.hi < 0 ? c.hist.length : c.hi; c.hi = Math.max(0, Math.min(c.hist.length, c.hi + (e.key === 'ArrowUp' ? -1 : 1))); c.input = c.hist[c.hi] ?? ''; }
        else if (e.key.length === 1) { if (c.input.length < 160) { c.input = c.input.slice(0, at) + e.key + c.input.slice(at); c.cur = at + 1; } }
        else return false;
        return true;
      },
    };
    let lastTap = null;
    // test hooks
    window.__brittany = Object.assign(window.__brittany ?? {}, {
      crtMode: () => 'here=' + here + ' f=' + focused('ix_crt_screen') + ' pw=' + JSON.stringify(pw) + ' ' + mode + (prog ? ' ' + prog.name : '') + ' tap ' + JSON.stringify(lastTap) + ' cwd ' + pathOf(sh),
      crtExec: l => { if (mode === 'boot') endBoot(); act(l); }, crtRun: n => runProg(PROG.get(n.toLowerCase())), crtSkip: s => { if (pw.a) pw.t += s * 2.5; bootT += s; if (ed) ed.t += s; dT += s; for (const q of queue) q[0] -= s; },
      crtCell: a => { for (let r = 0; r < hit.length; r++) for (const [c0, c1, x] of hit[r] ?? []) if (x === a) return [(X0 + (c0 + c1) / 2 * CW) / W, (Y0 + r * RH + RH / 2) / H]; return null; },
      crtHit: () => JSON.stringify(hit), crtKbdSim: f => { kbdSim = f; viewport(); }, crtKbd: () => JSON.stringify({ active: document.activeElement === kbd, kbdOn, kbdUp, kbdFrac: +kbdFrac.toFixed(2), value: kbd.value, input: sh.input, promptRow, touch: TOUCH }), crtAmb: () => JSON.stringify([...am.lines.map(l => l.map(s => s[0]).join('')).slice(-4), promptOf(am) + am.input, mode + ' ' + (prog?.name ?? '')]),
      crtLines: () => sh.lines.map(l => l.map(s => s[0]).join('')).slice(-12), crtAvg: () => avg.map(x => +x.toFixed(4)), crtPower: () => [U.uSx.value, U.uSy.value] });
  });
}
