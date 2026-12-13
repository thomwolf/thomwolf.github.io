// clog.js: the guest book of the Brittany PC. The lines a visitor types (or taps) in its shell go, in small batches, to the site's
// collector (a Cloudflare Worker at /api/console/log on thomwolf.io); `write thom ...` goes at once. No cookie, no storage: a random
// session id per page load. The owner is pinged about the funny ones (the sorting happens on the server side, not here).
// Off away from thomwolf.io unless ?clog=<url> (a test collector); ?clog=0 turns it off anywhere.
export function makeLog(params) {
  const p = params.get('clog'), url = p === '0' ? null : p || (/(^|\.)thomwolf\.io$/.test(location.hostname) ? '/api/console/log' : null);
  const off = { cmd() {}, note() {} };
  if (!url) return off;
  const sid = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
  const buf = []; let n = 0, timer = 0;
  function flush(leaving) {
    clearTimeout(timer); timer = 0; if (!buf.length) return;
    const body = JSON.stringify({ sid, ev: buf.splice(0) });   // text/plain: a simple request, no preflight
    try { if (leaving && navigator.sendBeacon?.(url, new Blob([body], { type: 'text/plain' }))) return;
      fetch(url, { method: 'POST', body, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(() => {}); } catch { /* offline */ }
  }
  function push(k, s, now) {
    if (++n > 400) return;   // one page load says at most this much
    buf.push({ k, s: String(s).slice(0, 300), t: Date.now() });
    if (now || buf.length >= 40) flush(); else if (!timer) timer = setTimeout(flush, 5000);
  }
  addEventListener('pagehide', () => flush(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });
  return { cmd: s => push('cmd', s), note: s => push('note', s, true) };
}
