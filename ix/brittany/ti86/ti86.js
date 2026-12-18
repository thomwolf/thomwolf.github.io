// ti86.js: a small TI-86 machine around the Z80 core, WITHOUT Texas Instruments' ROM (none is shipped or needed).
// Enough of the hardware and of the operating system for TI-86 assembly programs that stick to a handful of ROM calls (written
// for Worms86 by Asso and Thot): every ROM entry point the program calls is replaced by a JavaScript routine. See NOTES.md.
//
// How the ROM is replaced: the ROM area ($0000-$7FFF) reads as HALT ($76). A `call _puts` lands on a HALT inside the ROM area;
// a halted step of the core reports 1 T-state, the machine then looks at PC - 1, runs the JavaScript version of that entry point
// and returns to the caller (pops PC). The IM 1 interrupt (RST $38) is handled the same way.
//
// Memory: $0000-$7FFF ROM (traps), $8000-$BFFF one of 8 RAM pages (port 6), $C000-$FFFF RAM page 0; LCD at $FC00 (128 x 64, 1 bpp).
import { Z80 } from './z80.js?v=c31b49fe';
import { LARGE, SMALL, SMALL_W } from './font.js?v=c31b49fe';

export const CPU_HZ = 6e6, INT_HZ = 200;                 // TI-86: 6 MHz Z80, ~200 Hz timer interrupt
const ASM_EXEC = 0xD748, IY0 = 0xC3E5, LCD = 0xFC00;
const T_EXIT = 0x0050, T_INTRET = 0x0040;                  // our own traps: program returned / user interrupt routine returned
const CUR_ROW = 0xC00F, CUR_COL = 0xC010, PEN_COL = 0xC37C, PEN_ROW = 0xC37D, CONTRAST = 0xC008, TEXT_SHADOW = 0xC0F9, OP6 = 0xC0C0;
const OP1 = 0xC089, OP2 = 0xC094, OP4 = 0xC0AA, OP5 = 0xC0B5;   // floating point registers, 11 bytes apart
const VAT_END_PTR = 0xD298;                                // word: lowest address of the symbol table (page 7, mapped at $8000)
const ALT_INT = 0xD2FE, ALT_SUM = 0xD2FD;

// _getky scan codes (group * 8 + bit + 1 on the keyboard port); ON is not on the matrix (port 3)
export const KEY = { DOWN: 0x01, LEFT: 0x02, RIGHT: 0x03, UP: 0x04, ENTER: 0x09, PLUS: 0x0A, MINUS: 0x0B, MUL: 0x0C, DIV: 0x0D, POW: 0x0E,
  CLEAR: 0x0F, NEG: 0x11, K3: 0x12, K6: 0x13, K9: 0x14, RPAREN: 0x15, TAN: 0x16, CUSTOM: 0x17, DOT: 0x19, K2: 0x1A, K5: 0x1B, K8: 0x1C,
  LPAREN: 0x1D, COS: 0x1E, PRGM: 0x1F, DEL: 0x20, K0: 0x21, K1: 0x22, K4: 0x23, K7: 0x24, EE: 0x25, SIN: 0x26, TABLE: 0x27, XVAR: 0x28,
  ON: 0x29, STO: 0x2A, COMMA: 0x2B, SQUARE: 0x2C, LN: 0x2D, LOG: 0x2E, GRAPH: 0x2F, ALPHA: 0x30, F5: 0x31, F4: 0x32, F3: 0x33, F2: 0x34,
  F1: 0x35, SECOND: 0x36, EXIT: 0x37, MORE: 0x38 };
const REPEATS = new Set([KEY.UP, KEY.DOWN, KEY.LEFT, KEY.RIGHT, KEY.DEL]);

// ---- TI-86 link files (.86p program, .86s string, ...): returns [{ name, type, data }] (data = the variable's bytes, incl. size word)
export function parse86(buf) {
  const d = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (String.fromCharCode(...d.subarray(0, 8)) !== '**TI86**') throw new Error('not a TI-86 file');
  const len = d[53] | (d[54] << 8), out = [];
  for (let p = 55; p < 55 + len;) {
    const hl = d[p] | (d[p + 1] << 8), type = d[p + 4], nl = d[p + 5];
    const name = String.fromCharCode(...d.subarray(p + 6, p + 6 + nl));
    p += 2 + hl; const vl = d[p] | (d[p + 1] << 8);
    out.push({ name, type, data: d.slice(p + 2, p + 2 + vl) }); p += 2 + vl;
  }
  return out;
}

export class TI86 {
  constructor() {
    this.ram = new Uint8Array(8 * 0x4000);
    this.page6 = 1;                       // RAM page at $8000
    this.portKeyMask = 0xFF; this.port3 = 0x0B; this.contrastPort = 0x18;
    this.down = new Uint8Array(0x40); this.downAt = new Float64Array(0x40); this.upPending = new Set();
    this.keyQueue = []; this.repeatKey = 0; this.repeatAt = 0;
    this.t = 0; this.nextInt = 0;         // emulated T-states
    this.vars = []; this.calls = new Map(); this.unknown = new Map(); this.exited = false; this.lcdOn = true;
    this.waitingPause = false;
    const ram = this.ram, self = this;
    this.cpu = new Z80({
      mem_read(a) { return a < 0x8000 ? 0x76 : a < 0xC000 ? ram[(self.page6 << 14) | (a & 0x3FFF)] : ram[a & 0x3FFF]; },
      mem_write(a, v) { if (a >= 0xC000) ram[a & 0x3FFF] = v; else if (a >= 0x8000) ram[(self.page6 << 14) | (a & 0x3FFF)] = v; },
      io_read(p) { return self.inPort(p & 0xFF); },
      io_write(p, v) { self.outPort(p & 0xFF, v); },
    });
  }
  // ---- memory helpers (CPU view)
  rd(a) { a &= 0xFFFF; return a < 0x8000 ? 0x76 : a < 0xC000 ? this.ram[(this.page6 << 14) | (a & 0x3FFF)] : this.ram[a & 0x3FFF]; }
  wr(a, v) { a &= 0xFFFF; if (a >= 0xC000) this.ram[a & 0x3FFF] = v & 0xFF; else if (a >= 0x8000) this.ram[(this.page6 << 14) | (a & 0x3FFF)] = v & 0xFF; }
  rw(a) { return this.rd(a) | (this.rd(a + 1) << 8); }
  ww(a, v) { this.wr(a, v); this.wr(a + 1, v >> 8); }
  lcd() { return this.ram.subarray(0x3C00, 0x4000); }   // $FC00-$FFFF of RAM page 0

  // ---- ports: 1 keyboard, 2 contrast, 3 interrupt mask / LCD power / ON key, 5 ROM page (ignored), 6 RAM page
  inPort(p) {
    if (p === 1) {
      let bits = 0;
      // which bits the program tests just after `in a,(1)` (`bit n,a` in the next 12 bytes, before another port access): only
      // those keys count as seen
      const pc = this.cpu.getState().pc; let tb = 0;
      for (let i = 1; i < 12; i++) { const op = this.rd(pc + i); if (op === 0xD3 || op === 0xDB) break; if (op === 0xCB && (this.rd(pc + i + 1) & 0xC7) === 0x47) tb |= 1 << ((this.rd(pc + i + 1) >> 3) & 7); }
      for (let g = 0; g < 7; g++) if (!(this.portKeyMask & (1 << g))) for (let b = 0; b < 8; b++) { const c = g * 8 + b + 1; if (this.down[c]) { bits |= 1 << b; if (tb & (1 << b)) this._consume(c); } }
      return ~bits & 0xFF;
    }
    if (p === 3) return this.down[KEY.ON] ? 0x00 : 0x08;
    if (p === 6) return 0x40 | this.page6;
    return 0xFF;
  }
  outPort(p, v) {
    if (p === 1) this.portKeyMask = v;
    else if (p === 2) this.contrastPort = v;
    else if (p === 3) { this.port3 = v; this.lcdOn = !!(v & 0x08); }
    else if (p === 6) this.page6 = v & 7;
  }

  // ---- keys: down/up from the UI; a press is held for at least 50 ms of emulated time so a quick tap is seen by programs that
  // poll the keyboard port; _getky gets each new press once (arrows and DEL repeat while held, like the OS)
  keyDown(code) {
    if (!code || this.down[code]) return;
    this.down[code] = 1; this.downAt[code] = this.t; this.upPending.delete(code);
    if (code !== KEY.ON) { this.keyQueue.push(code); if (this.keyQueue.length > 8) this.keyQueue.shift(); }
    if (REPEATS.has(code)) { this.repeatKey = code; this.repeatAt = this.t + 0.45 * CPU_HZ; }
    if (code === KEY.ON && (this.port3 & 1)) this.onInt = true;
  }
  // a press the program has already seen on the keyboard port is not handed to _getky as well (the OS's debounced scan
  // and the program's own polling would race on a real TI-86; Worms86 opens its map on MORE seen on the port and closes it on
  // a MORE from _getky, so the same press must not do both). Only keys whose bit the program tests right after the read count.
  _consume(code) { const i = this.keyQueue.indexOf(code); if (i >= 0) this.keyQueue.splice(i, 1); }
  keyUp(code) { if (this.down[code]) this.upPending.add(code); }
  releaseAll() { for (let c = 0; c < 0x40; c++) this.keyUp(c); }
  _keyTick() {
    for (const c of this.upPending) if (this.t - this.downAt[c] > 0.05 * CPU_HZ) { this.down[c] = 0; this.upPending.delete(c); if (this.repeatKey === c) this.repeatKey = 0; }
    if (this.repeatKey && this.down[this.repeatKey] && this.t >= this.repeatAt) { if (!this.keyQueue.length) this.keyQueue.push(this.repeatKey); this.repeatAt = this.t + 0.09 * CPU_HZ; }
  }

  // ---- variables: a symbol table (VAT) at the top of RAM page 7, variables' data in pages 4-6 (absolute address = page << 14 | offset, so
  // the high byte A of AHL is never 0: Worms86 uses A = 0 as the end of its level list)
  addVar(name, type, data) { this.vars.push({ name, type, data }); }
  _buildVat() {
    let abs = 4 << 14, vat = (7 << 14) | 0x3FFF;    // data pointer, symbol table pointer (grows down)
    for (const v of this.vars) {
      if ((abs & 0x3FFF) + v.data.length > 0x3FFF) abs = ((abs >> 14) + 1) << 14;   // keep each variable inside one page
      this.ram.set(v.data, abs);
      const r = this.ram; r[vat] = v.type; r[vat - 1] = abs & 0xFF; r[vat - 2] = (abs >> 8) & 0xFF; r[vat - 3] = abs >> 16; r[vat - 4] = 0;
      r[vat - 5] = v.name.length; for (let i = 0; i < v.name.length; i++) r[vat - 6 - i] = v.name.charCodeAt(i);
      vat -= 6 + v.name.length; abs += v.data.length;
    }
    this.ww(VAT_END_PTR, 0x8000 | (vat & 0x3FFF));
  }

  // ---- start a program: prog = the .86p variable data (size word, $8E $28, code assembled for $D748)
  boot(prog) {
    const code = prog.subarray(4);
    this.ram.fill(0); this.page6 = 1; this.port3 = 0x0B; this.lcdOn = true; this.exited = false; this.waitingPause = false;
    this._buildVat();
    for (let i = 0; i < code.length; i++) this.wr(ASM_EXEC + i, code[i]);
    this.wr(IY0 + 13, 0x02);              // appflags: appTextSave on (as on the home screen)
    this.wr(CONTRAST, 0x0E);
    const cpu = this.cpu; cpu.reset();
    const st = cpu.getState(); st.sp = 0xFBFE; st.iy = IY0; st.pc = ASM_EXEC; st.imode = 1; st.iff1 = st.iff2 = 1;
    this.ww(st.sp, T_EXIT); cpu.setState(st);
    this.nextInt = this.t + CPU_HZ / INT_HZ;
  }

  // ---- run for `cycles` T-states (returns the T-states actually used)
  run(cycles) {
    const cpu = this.cpu, end = this.t + cycles, intDt = CPU_HZ / INT_HZ;
    if (this.exited) { this.t = end; return cycles; }
    while (this.t < end) {
      if (this.t >= this.nextInt) {
        this.nextInt += intDt; this._keyTick();
        if ((this.port3 & 2) || this.onInt) {
          const st = cpu.getState();
          if (!(st.halted && ((st.pc - 1) & 0xFFFF) < 0x8000)) { this.onInt = false; cpu.interrupt(false, 0); }
        }
      }
      const c = cpu.run_instruction();
      if (c !== 1) { this.t += c; continue; }
      const st = cpu.getState(), at = (st.pc - 1) & 0xFFFF;
      if (at >= 0x8000) { this.t = Math.min(end, this.nextInt); continue; }   // a real HALT: sleep until the next interrupt
      if (!this._trap(at, st)) { this.t = end; break; }                         // blocking call (_PAUSE) or program ended
      this.t += 40;
    }
    return cycles;
  }

  // ---- the ROM, rewritten: returns false when the call blocks (the CPU stays on the trap and retries next frame)
  _trap(at, st) {
    const cpu = this.cpu, HL = (st.h << 8) | st.l, DE = (st.d << 8) | st.e;
    const ret = () => { st.pc = this.rw(st.sp); st.sp = (st.sp + 2) & 0xFFFF; st.halted = false; cpu.setState(st); return true; };
    const setHL = v => { st.h = (v >> 8) & 0xFF; st.l = v & 0xFF; };
    // the OS clears the LCD with ld hl,$FC00 / ld de,$FC01 / ld bc,$3FF / ldir: programs rely on DE = 0 afterwards (Worms86 sets
    // the cursor with ld (_curRow),de right after _clrLCD)
    const clrRegs = () => { st.h = st.l = 0xFF; st.d = st.e = 0; st.b = st.c = 0; };
    this.calls.set(at, (this.calls.get(at) ?? 0) + 1);
    switch (at) {
      case 0x0038: {                       // IM 1 interrupt: the OS handler, reduced to running the user routine at $D2FE
        const flags = this.rd(IY0 + 0x23);
        if (flags & 0x04) {
          let s = 0; for (const o of [0, 0x27, 0x4F, 0x77, 0x9F, 0xC7]) s += this.rd(ALT_INT + o);
          if ((s & 0xFF) === this.rd(ALT_SUM)) { st.sp = (st.sp - 2) & 0xFFFF; this.ww(st.sp, T_INTRET); st.pc = ALT_INT; st.halted = false; cpu.setState(st); return true; }
        }
        st.iff1 = st.iff2 = 1; return ret();
      }
      case T_INTRET: st.iff1 = st.iff2 = 1; return ret();
      case T_EXIT: this.exited = true; st.halted = true; cpu.setState(st); return false;
      case 0x49DC: case 0x4AB1: return ret();                       // _flushAllMenus, _runIndicOff
      case 0x4A7E: this.lcd().fill(0); clrRegs(); return ret();     // _clrLCD
      case 0x4A82: this.lcd().fill(0); clrRegs(); if (this.rd(IY0 + 13) & 2) for (let i = 0; i < 168; i++) this.wr(TEXT_SHADOW + i, 0x20); return ret();   // _clrScrn
      case 0x4A95: this.wr(CUR_ROW, 0); this.wr(CUR_COL, 0); return ret();   // _homeUp
      case 0x4A37: { let p = HL, ch; while ((ch = this.rd(p++))) this._putc(ch); setHL(p); return ret(); }   // _puts
      case 0x4A33: {                                                // _dispHL: AHL as 5 right-justified digits at the cursor
        const s = String((st.a << 16 | HL) % 100000).padStart(5, ' ');
        for (let i = 0; i < 5; i++) { this.wr(OP6 + i, s.charCodeAt(i)); this._putc(s.charCodeAt(i)); }
        this.wr(OP6 + 5, 0); setHL(OP6 + 5); return ret();          // HL: end of the digits (Worms86 prints the last one with DEC HL)
      }
      case 0x4AA5: { let p = HL, ch; while ((ch = this.rd(p++))) this._vputc(ch); setHL(p); return ret(); }   // _vputs
      case 0x4AA9: { let p = HL; for (let n = st.b || 256; n > 0; n--) this._vputc(this.rd(p++)); setHL(p); st.b = 0; return ret(); }   // _vputsn
      case 0x4547: setHL(st.h * st.l); return ret();                // _HTIMESL
      case 0x403C: { const d = HL - DE; st.flags.Z = d === 0 ? 1 : 0; st.flags.C = d < 0 ? 1 : 0; st.flags.S = (d & 0x8000) ? 1 : 0; st.flags.N = 1; return ret(); }   // _cphlde
      case 0x4048: { const a = st.a || 1; st.a = HL % a; setHL(Math.floor(HL / a)); return ret(); }   // _divHLbyA
      case 0x4637: { const v = ((st.a << 16) | HL) + 1; st.a = (v >> 16) & 0xFF; setHL(v & 0xFFFF); return ret(); }   // _INC_PTR_AHL
      case 0x46C3: { const abs = ((st.a << 16) | HL) & 0x1FFFF; this.page6 = abs >> 14; setHL(0x8000 | (abs & 0x3FFF)); st.a = this.ram[abs]; return ret(); }   // _GETB_AHL
      case 0x47E3: this.page6 = 1; return ret();                    // _RAM_PAGE_1
      case 0x47F3: this.page6 = 7; return ret();                    // _RAM_PAGE_7
      case 0x4D43:                                                  // _PAUSE: wait for ENTER
        { const i = this.keyQueue.indexOf(KEY.ENTER); if (i < 0) { this.waitingPause = true; return false; } this.keyQueue.splice(0, i + 1); this.waitingPause = false; return ret(); }
      case 0x5371: st.a = this.keyQueue.shift() ?? 0; return ret(); // _getky
      // floating point (OP registers in TI-86 format, arithmetic in JavaScript doubles): the shot trajectory
      case 0x4613: this.fpSet(OP1, st.a); return ret();            // _SetXXOP1
      case 0x4617: this.fpSet(OP2, st.a); return ret();            // _SetXXOP2
      case 0x461B: this.fpSet(OP2, HL); return ret();              // _SetXXXXOP2
      case 0x42F7: this.fpSet(OP2, 5); return ret();               // _OP2SET5
      case 0x5488: { const x = this.fpGet(OP1); this.fpSet(OP1, x * x); return ret(); }   // _FPSQUARE
      case 0x0028: this.fpSet(OP1, this.fpGet(OP1) * this.fpGet(OP2)); return ret();     // rst 28h: _FPMULT
      case 0x0030: this.fpSet(OP1, this.fpGet(OP1) + this.fpGet(OP2)); return ret();     // rst 30h: _FPADD
      case 0x5474: this.fpSet(OP1, this.fpGet(OP1) - this.fpGet(OP2)); return ret();     // _FPSUB
      case 0x54A8: { const d = this.fpGet(OP2); this.fpSet(OP1, d === 0 ? 9.9e99 : this.fpGet(OP1) / d); return ret(); }   // _FPDIV (the OS would stop on ERR:DIV BY 0)
      case 0x5494: this.ram[OP1 & 0x3FFF] ^= 0x80; return ret();   // _INVOP1S
      case 0x5498: this.ram[OP2 & 0x3FFF] ^= 0x80; return ret();   // _INVOP2S
      case 0x448F: this.opSwap(OP1, OP2); return ret();            // _OP1EXOP2
      case 0x447F: this.opSwap(OP2, OP4); return ret();            // _OP2EXOP4
      case 0x426B: this.opCopy(OP1, OP5); return ret();            // _OP1TOOP5
      case 0x4227: this.opCopy(OP5, OP2); return ret();            // _OP5TOOP2
      case 0x5577: { const v = Math.min(9999, Math.trunc(Math.abs(this.fpGet(OP1)))); st.d = v >> 8; st.e = v & 0xFF; st.a = v & 0xFF; return ret(); }   // _CONVOP1: |OP1| -> DE (and A = E)
      default:
        this.unknown.set(at, (this.unknown.get(at) ?? 0) + 1);
        if (this.unknown.get(at) === 1) console.warn(`ti86: unknown ROM call $${at.toString(16)} from $${this.rw(st.sp).toString(16)}`);
        return ret();
    }
  }
  // TI-86 floating point: 10 bytes, sign (bit 7 of byte 0), exponent word (little-endian, $FC00 = 10^0), 14 BCD digits d.ddd...
  fpGet(a) {
    const r = this.ram, o = a & 0x3FFF; let m = 0;
    for (let i = 0; i < 7; i++) { const b = r[o + 3 + i]; m = m * 100 + (b >> 4) * 10 + (b & 15); }
    const e = ((r[o + 1] | (r[o + 2] << 8)) - 0xFC00) << 16 >> 16;
    const v = m / 1e13 * Math.pow(10, e); return r[o] & 0x80 ? -v : v;
  }
  fpSet(a, v) {
    const r = this.ram, o = a & 0x3FFF; r.fill(0, o, o + 10);
    if (!v || !isFinite(v)) { r[o + 1] = 0x00; r[o + 2] = 0xFC; return; }
    let e = Math.floor(Math.log10(Math.abs(v))), m = Math.round(Math.abs(v) / Math.pow(10, e) * 1e13);
    if (m >= 1e14) { m = Math.round(m / 10); e++; } else if (m < 1e13) { m *= 10; e--; }
    const ds = String(m).padStart(14, '0');
    r[o] = v < 0 ? 0x80 : 0; const ex = (0xFC00 + e) & 0xFFFF; r[o + 1] = ex & 0xFF; r[o + 2] = ex >> 8;
    for (let i = 0; i < 7; i++) r[o + 3 + i] = (+ds[2 * i] << 4) | +ds[2 * i + 1];
  }
  opSwap(a, b) { const r = this.ram; for (let i = 0; i < 11; i++) { const t = r[(a & 0x3FFF) + i]; r[(a & 0x3FFF) + i] = r[(b & 0x3FFF) + i]; r[(b & 0x3FFF) + i] = t; } }
  opCopy(a, b) { this.ram.copyWithin(b & 0x3FFF, a & 0x3FFF, (a & 0x3FFF) + 11); }
  // large font (home screen): 21 x 8 cells of 6 x 8 pixels; text inverse = (IY+5) bit 3
  _putc(ch) {
    let row = this.rd(CUR_ROW), col = this.rd(CUR_COL);
    if (row < 8 && col < 21) {
      const inv = this.rd(IY0 + 5) & 8, lcd = this.lcd();
      for (let y = 0; y < 8; y++) { const bits = (LARGE[ch * 8 + y] << 1) | 0; this._blit(lcd, col * 6, row * 8 + y, inv ? ~bits & 0x3F : bits, 6); }
      if (this.rd(IY0 + 13) & 2) this.wr(TEXT_SHADOW + row * 21 + col, ch);
    }
    col++; if (col >= 21 && row < 8) { col = 0; row++; }
    this.wr(CUR_ROW, row); this.wr(CUR_COL, col & 0xFF);
  }
  // small font (_vputs): a blank row then 6 rows, proportional; stops at the right edge like the OS
  _vputc(ch) {
    const x = this.rd(PEN_COL), y = this.rd(PEN_ROW), w = SMALL_W[ch];
    if (x + w > 128) return;
    const inv = this.rd(IY0 + 5) & 8, lcd = this.lcd(), mask = (1 << w) - 1;
    for (let r = 0; r < 7; r++) {
      const g = r === 0 ? 0 : SMALL[ch * 6 + r - 1], bits = (w >= 5 ? g << (w - 5) : g >> (5 - w)) & mask;
      if (y + r < 64) this._blit(lcd, x, y + r, inv ? ~bits & mask : bits, w);
    }
    this.wr(PEN_COL, x + w);
  }
  _blit(lcd, x, y, bits, w) {   // write w pixels (bits, MSB = leftmost) at x, y (replacing what was there)
    if (y < 0 || y >= 64) return;
    for (let i = 0; i < w; i++) { const px = x + i; if (px < 0 || px > 127) continue;
      const o = y * 16 + (px >> 3), m = 0x80 >> (px & 7); if ((bits >> (w - 1 - i)) & 1) lcd[o] |= m; else lcd[o] &= ~m; }
  }
}
