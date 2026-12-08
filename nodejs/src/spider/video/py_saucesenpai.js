import req from '../../util/req.js';
import crypto from 'crypto';

// SauceSenpai (py_saucesenpai) — saucesenpai.com OnlyFans 泄漏站（WordPress）
// 2026-12-08 新增：最新/热门/最多观看/最长（站方 filter）+ 模特/分类筛选卡；
// 详情 sauceplayer 嵌页 JWT 解出 VOE/Filemoon/Dood 嵌链；VOE/Filemoon 都按分片 SPS 实测宽高+码率标注
// （竖屏标 WxH，不再把 404x720 标成 720p），点播现铸刷新地址。
// 取数：直连→dfetch 中转→jina HTML。

const SITE = 'https://saucesenpai.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}
function absUrl(u) {
  u = t(u).replace(/\\\//g, '/');
  if (!u) return '';
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.charAt(0) === '/') return SITE + u;
  return SITE + '/' + u;
}
function b64d(s) {
  try { return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch (e) { return ''; }
}
function rot13(s) {
  return String(s).replace(/[a-zA-Z]/g, (c) => {
    const b = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b);
  });
}
async function fetchOnce(url, referer, jinaHtml) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 25000, responseType: 'text' });
  return typeof r === 'string' ? r : String((r && r.data) || '');
}
async function fetchParsed(url, parser) {
  const legs = [
    () => fetchOnce(url, SITE + '/'),
    () => fetchOnce(DFETCH + encodeURIComponent(url), ''),
    () => fetchOnce('https://r.jina.ai/' + url, '', true),
  ];
  let last = null;
  for (const leg of legs) {
    let html = '';
    try { html = await leg(); } catch (e) { html = ''; }
    if (!html) continue;
    let parsed = null;
    try { parsed = parser(html); } catch (e) { parsed = null; }
    last = parsed;
    const ok = Array.isArray(parsed) ? parsed.length > 0 : !!parsed;
    if (ok) return parsed;
  }
  return last;
}
function parseCards(html) {
  const list = [];
  const seen = {};
  const re = /<a[^>]+href="(https:\/\/saucesenpai\.com\/[a-z0-9-]+\/[a-z0-9-]+\/)"[^>]*title="([^"]*)"/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (/\/page\/|\/Pornstar\/|\/Category\/|\/pornstars\/|\/categories\//i.test(id)) continue;
    if (seen[id]) continue;
    const win = html.slice(Math.max(0, m.index - 500), m.index + 900);
    const pic = (win.match(/data-main-thumb="([^"]+)"/i) || win.match(/data-src="(https:[^"]+)"/i) || win.match(/<img[^>]+src="(https:[^"]+)"/i) || [])[1] || '';
    seen[id] = true;
    list.push({
      vod_id: id,
      vod_name: clean(m[2]) || clean(id.split('/').filter(Boolean).pop().replace(/-/g, ' ')),
      vod_pic: absUrl(pic),
      vod_remarks: '',
    });
  }
  return list;
}
function parseTax(html, kind) {
  const out = [];
  const seen = {};
  const re = kind === 'stars'
    ? /<a[^>]+href="https:\/\/saucesenpai\.com\/Pornstar\/([a-z0-9-]+)\/"[^>]*title="([^"]*)"/gi
    : /<a[^>]+href="https:\/\/saucesenpai\.com\/Category\/([a-z0-9-]+)\/"[^>]*title="View all post filed under ([^"]*)"/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    out.push({ name: clean(m[2]) || m[1], value: m[1] });
  }
  return out;
}
async function loadTaxonomy(kind) {
  const base = kind === 'stars' ? SITE + '/pornstars/' : SITE + '/categories/';
  const all = [];
  const seen = {};
  for (let p = 1; p <= 10; p++) {
    const terms = await fetchParsed(base + (p > 1 ? 'page/' + p + '/' : ''), (h) => parseTax(h, kind));
    let added = 0;
    for (const it of terms || []) { if (seen[it.value]) continue; seen[it.value] = true; all.push(it); added++; }
    if (!added) break;
  }
  return all.slice(0, 320);
}
function listUrl(id, page, filters) {
  const p = page > 1 ? 'page/' + page + '/' : '';
  if (id === 'stars') return t(filters.star) ? SITE + '/Pornstar/' + t(filters.star) + '/' + p : SITE + '/' + p + '?filter=latest';
  if (id === 'cats') return t(filters.cat) ? SITE + '/Category/' + t(filters.cat) + '/' + p : SITE + '/' + p + '?filter=latest';
  if (id.indexOf('cat:') === 0) return SITE + '/Category/' + id.slice(4) + '/' + p;
  const f = id === 'popular' ? 'popular' : id === 'mostviewed' ? 'most-viewed' : id === 'longest' ? 'longest' : 'latest';
  return SITE + '/' + p + '?filter=' + f;
}
function voeDecode(html) {
  try {
    const m = String(html || '').match(/<script[^>]*type=["']application\/json["'][^>]*>(.*?)<\/script>/s);
    if (!m) return {};
    let raw = t(m[1]);
    try { const j = JSON.parse(raw); raw = Array.isArray(j) && j.length ? String(j[0]) : raw; } catch (e) { /* raw */ }
    let s = String(raw);
    for (const k of ['@$', '^^', '~@', '%?', '*~', '!!', '#&']) s = s.split(k).join('_');
    s = s.split('_').join('');
    let tt = b64d(rot13(s));
    tt = [...tt].map((c) => String.fromCharCode(c.charCodeAt(0) - 3)).join('');
    tt = b64d([...tt].reverse().join(''));
    const cfg = JSON.parse(tt);
    return cfg && typeof cfg === 'object' ? cfg : {};
  } catch (e) { return {}; }
}
async function resolveVoe(embedUrl) {
  let html = '';
  try { html = await fetchOnce(embedUrl, 'https://sauceplayer.co/'); } catch (e) { html = ''; }
  if (html && /Redirecting/i.test(html)) {
    const mir = (html.match(/window\.location\.href = '([^']+)'/) || [])[1] || '';
    if (mir) { try { html = await fetchOnce(mir, 'https://sauceplayer.co/'); } catch (e) { html = ''; } }
  }
  if (!html) return '';
  const cfg = voeDecode(html);
  const src = t(cfg.source) || t(cfg.direct_access_url);
  if (/^https?:\/\//i.test(src)) return src;
  const hits = html.match(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/g) || [];
  return hits.length && !/test-videos/i.test(hits[0]) ? hits[0] : '';
}
function respBytes(r) {
  const d = r && r.data;
  if (!d) return new Uint8Array(0);
  if (d instanceof Uint8Array) return d;
  if (d instanceof ArrayBuffer) return new Uint8Array(d);
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  if (typeof d === 'string') return new Uint8Array(Buffer.from(d, 'binary'));
  return new Uint8Array(0);
}
async function fetchBytesT(url, referer, end, timeoutMs) {
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, Referer: referer || SITE + '/', Range: 'bytes=0-' + (end || 1023) }, timeout: timeoutMs || 55000, responseType: 'arraybuffer', validateStatus: () => true });
    if (!r || (r.status !== 200 && r.status !== 206)) return null;
    const bytes = respBytes(r);
    return bytes.length ? { bytes, status: r.status } : null;
  } catch (e) { return null; }
}
async function fetchBytes(url, referer, end) {
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, Referer: referer || SITE + '/', Range: 'bytes=0-' + (end || 262143) }, timeout: 12000, responseType: 'arraybuffer', validateStatus: () => true });
    if (!r || (r.status !== 200 && r.status !== 206)) return null;
    const bytes = respBytes(r);
    const hd = r.headers || {};
    const cr = String(hd['content-range'] || hd['Content-Range'] || '');
    const total = parseInt((cr.match(/\/(\d+)\s*$/) || [])[1] || '', 10) || bytes.length;
    return { bytes, total, status: r.status };
  } catch (e) { return null; }
}
function BitReader(bytes) { this.b = bytes; this.pos = 0; }
BitReader.prototype.bit = function () { const byte = this.b[this.pos >> 3] || 0; const v = (byte >> (7 - (this.pos & 7))) & 1; this.pos++; return v; };
BitReader.prototype.u = function (n) { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | this.bit(); return v; };
BitReader.prototype.ue = function () { let z = 0; while (z < 32 && this.bit() === 0) z++; return (1 << z) - 1 + this.u(z); };
BitReader.prototype.se = function () { const v = this.ue(); return (v & 1) ? (v + 1) >> 1 : -(v >> 1); };
function parseSps(rbsp) {
  try {
    if (!rbsp || rbsp.length < 4) return null;
    const br = new BitReader(rbsp);
    const profile = br.u(8); if (!profile) return null;
    br.u(8); br.u(8); br.ue();
    let chroma = 1; let separate = 0;
    if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].indexOf(profile) >= 0) {
      chroma = br.ue(); if (chroma === 3) separate = br.bit();
      br.ue(); br.ue(); br.bit();
      if (br.bit()) {
        const count = chroma !== 3 ? 8 : 12;
        for (let i = 0; i < count; i++) if (br.bit()) { const size = i < 6 ? 16 : 64; let last = 8; let next = 8; for (let j = 0; j < size; j++) { if (next) { const d = br.se(); next = (last + d + 256) % 256; } last = next || last; } }
      }
    }
    br.ue();
    const pocType = br.ue();
    if (pocType === 0) br.ue(); else if (pocType === 1) { br.bit(); br.se(); br.se(); const n = br.ue(); for (let i = 0; i < n; i++) br.se(); }
    br.ue(); br.bit();
    const wMbs = br.ue() + 1; const hMap = br.ue() + 1;
    const frameOnly = br.bit();
    if (!frameOnly) br.bit();
    br.bit();
    let cl = 0; let cr = 0; let ct = 0; let cb = 0;
    if (br.bit()) { cl = br.ue(); cr = br.ue(); ct = br.ue(); cb = br.ue(); }
    let subW = 1; let subH = 1;
    if (chroma === 1) { subW = 2; subH = 2; } else if (chroma === 2) { subW = 2; subH = 1; }
    if (separate) { subW = 1; subH = 1; }
    const cropX = chroma === 0 ? 1 : subW;
    const cropY = chroma === 0 ? (2 - frameOnly) : subH * (2 - frameOnly);
    const w = wMbs * 16 - cropX * (cl + cr);
    const h = (2 - frameOnly) * hMap * 16 - cropY * (ct + cb);
    return w > 0 && h > 0 ? { w, h } : null;
  } catch (e) { return null; }
}
function rbspFromNal(bytes, start, end) {
  const out = [];
  for (let i = start; i < end; i++) {
    if (i + 2 < end && bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 3) { out.push(0, 0); i += 2; } else out.push(bytes[i]);
  }
  return new Uint8Array(out);
}
function findSpsDims(bytes) {
  if (!bytes || !bytes.length) return null;
  const starts = [];
  for (let i = 0; i + 3 < bytes.length; i++) {
    if (i + 4 < bytes.length && bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 0 && bytes[i + 3] === 1) { starts.push({ p: i + 4, code: i }); i += 3; }
    else if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1) { starts.push({ p: i + 3, code: i }); i += 2; }
  }
  for (let s = 0; s < starts.length; s++) {
    const p = starts[s].p; if (p >= bytes.length) continue;
    if ((bytes[p] & 31) !== 7) continue;
    const end = s + 1 < starts.length ? starts[s + 1].code : bytes.length;
    const dims = parseSps(rbspFromNal(bytes, p + 1, end));
    if (dims) return dims;
  }
  for (let i = 0; i + 10 < bytes.length; i++) {
    if (bytes[i] === 0x61 && bytes[i + 1] === 0x76 && bytes[i + 2] === 0x63 && bytes[i + 3] === 0x43) {
      const p = i + 4; const num = bytes[p + 5] & 31; let q = p + 6;
      for (let n = 0; n < num && q + 2 < bytes.length; n++) { const len = (bytes[q] << 8) | bytes[q + 1]; q += 2; const dims = parseSps(rbspFromNal(bytes, q, q + len)); if (dims) return dims; q += len; }
    }
  }
  return null;
}
function findTkhdDims(bytes) {
  let best = null; if (!bytes) return null;
  for (let i = 4; i + 8 < bytes.length; i++) {
    if (bytes[i] === 0x74 && bytes[i + 1] === 0x6b && bytes[i + 2] === 0x68 && bytes[i + 3] === 0x64) {
      const size = ((bytes[i - 4] << 24) | (bytes[i - 3] << 16) | (bytes[i - 2] << 8) | bytes[i - 1]) >>> 0;
      if (size >= 32 && i - 4 + size <= bytes.length) {
        const p = i - 4 + size - 8;
        const w = (((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 16);
        const h = (((bytes[p + 4] << 24) | (bytes[p + 5] << 16) | (bytes[p + 6] << 8) | bytes[p + 7]) >>> 16);
        if (w > 0 && h > 0 && (!best || w * h > best.w * best.h)) best = { w, h };
      }
    }
  }
  return best;
}
async function probeDims(url, referer) {
  const got = await fetchBytes(url, referer, 262143);
  if (!got) return null;
  return findSpsDims(got.bytes) || findTkhdDims(got.bytes);
}
async function probeVariant(v, referer) {
  let w = v.w || 0; let h = v.h || 0; let kbps = v.kbps || 0;
  try {
    const r = await req.get(v.url, { headers: { 'User-Agent': UA, Referer: referer || SITE + '/' }, timeout: 10000, responseType: 'text', validateStatus: () => true });
    const text = String((r && r.data) || '');
    if (r && r.status === 200 && text.indexOf('#EXTM3U') >= 0) {
      const lines = text.split('\n'); let seg = ''; let dur = 0; let map = '';
      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i].trim();
        if (ln.indexOf('#EXT-X-MAP:') === 0) map = (ln.match(/URI="([^"]+)"/) || [])[1] || '';
        if (ln.indexOf('#EXTINF:') === 0) { dur = parseFloat(ln.slice(8)) || 0; const nl = (lines[i + 1] || '').trim(); if (nl && nl.charAt(0) !== '#') { seg = new URL(nl, v.url).href; break; } }
      }
      const probeUrl = map ? new URL(map, v.url).href : seg;
      if (probeUrl) {
        const got = await fetchBytes(probeUrl, referer, 262143);
        if (got) {
          const dims = findSpsDims(got.bytes) || findTkhdDims(got.bytes);
          if (dims) { w = dims.w; h = dims.h; }
          if (!kbps && dur > 0 && got.total > 0) kbps = Math.round(got.total * 8 / dur / 1000);
        }
      }
      return { url: v.url, w, h, kbps };
    }
  } catch (e) { /* 落直探 */ }
  const dims = await probeDims(v.url, referer);
  if (dims) { w = dims.w; h = dims.h; }
  return { url: v.url, w, h, kbps };
}
function tierLabel(w, h) {
  if (w && h && w < h) return w + 'x' + h + '竖屏';
  if (h >= 2160) return '2160p';
  if (h >= 1440) return '1440p';
  if (h >= 1080) return '1080p';
  if (h >= 720) return '720p';
  if (h >= 540) return '540p';
  if (h >= 480) return '480p';
  if (h >= 360) return '360p';
  if (h > 0) return h + 'p';
  if (w > 0) return w + 'x' + h;
  return 'HLS';
}
function normalizeVars(vars, source) {
  const by = {};
  for (const v of vars || []) {
    if (!v || !v.url) continue;
    const key = (v.w || 0) + 'x' + (v.h || 0);
    if (!by[key] || (v.kbps || 0) > (by[key].kbps || 0)) by[key] = v;
  }
  const arr = Object.keys(by).map((k) => by[k]).sort((a, b) => (((b.w || 0) * (b.h || 0)) - ((a.w || 0) * (a.h || 0))) || ((b.kbps || 0) - (a.kbps || 0)));
  const seen = {}; const out = [];
  for (const v of arr.slice(0, 6)) {
    let label = source + ' ' + tierLabel(v.w, v.h);
    if (seen[label]) label = label + '低码率';
    seen[label] = 1;
    out.push({ label, url: v.url, w: v.w || 0, h: v.h || 0, kbps: v.kbps || 0 });
  }
  return out;
}
async function hlsLines(masterUrl, referer, source) {
  const vars = [];
  try {
    const r = await req.get(masterUrl, { headers: { 'User-Agent': UA, Referer: referer || SITE + '/' }, timeout: 10000, responseType: 'text', validateStatus: () => true });
    const text = String((r && r.data) || '');
    if (!r || r.status !== 200 || text.indexOf('#EXTM3U') < 0) return [];
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('#EXT-X-STREAM-INF') === 0) {
        const mm = lines[i].match(/RESOLUTION=(\d+)x(\d+)/i);
        const bw = lines[i].match(/AVERAGE-BANDWIDTH=(\d+)/i) || lines[i].match(/BANDWIDTH=(\d+)/i);
        const nl = (lines[i + 1] || '').trim();
        if (nl && nl.charAt(0) !== '#') vars.push({ w: mm ? parseInt(mm[1], 10) : 0, h: mm ? parseInt(mm[2], 10) : 0, kbps: bw ? Math.round(parseInt(bw[1], 10) / 1000) : 0, url: new URL(nl, masterUrl).href });
      }
    }
    if (!vars.length) vars.push({ w: 0, h: 0, kbps: 0, url: masterUrl });
  } catch (e) { return []; }
  const probed = await Promise.all(vars.slice(0, 6).map((v) => probeVariant(v, referer)));
  return normalizeVars(probed, source).map((v) => ({ label: v.label, url: v.url, referer: referer || SITE + '/', source, w: v.w, h: v.h, kbps: v.kbps }));
}
function b64uBytes(s) { return Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64'); }
function fmSelectKeyParts(pb) {
  const parts = Array.isArray(pb && pb.key_parts) ? pb.key_parts : [];
  const map = {}; for (let n = 1; n <= 20; n++) map[String(n)] = [n, 31 - n];
  const pair = map[String((pb && pb.version) || '').trim()];
  if (!pair) return parts;
  const picked = pair.map((i) => parts[i - 1]).filter((x) => typeof x === 'string' && x.length);
  return picked.length ? picked : parts;
}
function fmDecrypt(pb) {
  try {
    const key = Buffer.concat(fmSelectKeyParts(pb).map(b64uBytes));
    const iv = b64uBytes(pb.iv); const payload = b64uBytes(pb.payload);
    if (payload.length < 17) return null;
    const tag = payload.subarray(payload.length - 16); const data = payload.subarray(0, payload.length - 16);
    const algo = key.length === 16 ? 'aes-128-gcm' : key.length === 24 ? 'aes-192-gcm' : 'aes-256-gcm';
    const d = crypto.createDecipheriv(algo, key, iv); d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
  } catch (e) { return null; }
}
async function fmJson(url, method, body, headers) {
  try {
    const opts = { headers: Object.assign({ 'User-Agent': UA, Accept: 'application/json,text/plain,*/*' }, headers || {}), timeout: 8000, responseType: 'text', validateStatus: () => true };
    const r = method === 'POST' ? await req.post(url, JSON.stringify(body || {}), opts) : await req.get(url, opts);
    const text = String((r && r.data) || '');
    let json = null; try { json = JSON.parse(text); } catch (e) { /* 非 JSON */ }
    return { status: r ? r.status : 0, json, text };
  } catch (e) { return { status: 0, json: null, text: '' }; }
}
function powHash(bytes) {
  const rot = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;
  const mul = (x, y) => Math.imul(x, y) >>> 0;
  function q(t) {
    t[0] = (t[0] + t[1]) >>> 0; t[3] = rot(t[3] ^ t[0], 16); t[2] = (t[2] + t[3]) >>> 0; t[1] = rot(t[1] ^ t[2], 12);
    t[0] = (t[0] + t[1]) >>> 0; t[3] = rot(t[3] ^ t[0], 8); t[2] = (t[2] + t[3]) >>> 0; t[1] = rot(t[1] ^ t[2], 7);
  }
  const e = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762]);
  for (let i = 0; i < bytes.length; i++) { e[0] = (e[0] + bytes[i]) >>> 0; e[0] = rot(e[0], 7); q(e); }
  for (let i = 0; i < 8; i++) q(e);
  const r = new Uint32Array(512);
  for (let i = 0; i < 512; i++) { q(e); r[i] = (e[0] ^ e[2]) >>> 0; }
  for (let round = 0; round < 2; round++) for (let s = 0; s < 512; s++) {
    const a = r[s] & 511; let c = (r[s] + r[a]) >>> 0; c = rot(c, 13); c = (c ^ mul(r[(s + 1) & 511], 2654435761)) >>> 0;
    r[s] = c; e[0] = (e[0] ^ c) >>> 0; q(e);
  }
  const out = new Uint32Array(8);
  for (let i = 0; i < 8; i++) {
    q(e); let s = e[0];
    for (let c = 0; c < 64; c++) { const d = r[i * 64 + c]; s = (s + d) >>> 0; s = rot(s, 5); s = (s ^ mul(d, 2246822519)) >>> 0; }
    out[i] = (s ^ e[2]) >>> 0;
  }
  return out;
}
function leadingZeroBits(words) {
  let n = 0;
  for (const w of words) { if (w === 0) { n += 32; continue; } return n + Math.clz32(w); }
  return n;
}
function solvePow(nonce, difficulty) {
  if (!(difficulty > 0)) return '0';
  const prefix = String(nonce) + ':';
  const start = Date.now();
  for (let s = 0; ; s++) {
    const str = prefix + s; const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 255;
    if (leadingZeroBits(powHash(bytes)) >= difficulty) return String(s);
    if (s % 256 === 255 && Date.now() - start > 5000) return null;
  }
}
async function fmCaptchaToken(origin, code, headers) {
  const cap = await fmJson(origin + '/api/videos/' + encodeURIComponent(code) + '/embed/captcha', 'POST', {}, headers);
  const cj = cap.json || {};
  if (!cj.pow_nonce || !cj.pow_token) return '';
  const sol = solvePow(cj.pow_nonce, parseInt(cj.pow_difficulty, 10) || 0);
  if (sol == null) return '';
  const ver = await fmJson(origin + '/api/videos/' + encodeURIComponent(code) + '/embed/captcha/verify', 'POST', { pow_token: cj.pow_token, solution: sol }, headers);
  return ver.json && ver.json.status === 'ok' ? t(ver.json.token) : '';
}
async function resolveFilemoon(link) {
  let u; try { u = new URL(link); } catch (e) { return []; }
  const code = (u.pathname.match(/\/(?:e|d)\/([A-Za-z0-9_-]+)/) || [])[1] || '';
  if (!code) return [];
  const origin = u.origin; const embedUrl = origin + '/e/' + code;
  for (const parent of ['saucesenpai.com', 'sauceplayer.co']) {
    const headers = { Referer: embedUrl, 'Content-Type': 'application/json', 'X-Embed-Origin': parent, 'X-Embed-Referer': 'https://' + parent + '/', 'X-Embed-Parent': 'https://' + parent + '/' };
    let r = await fmJson(origin + '/api/videos/' + encodeURIComponent(code) + '/embed/playback', 'POST', {}, headers);
    let data = r.json;
    if (!data || (!data.playback && !data.sources)) {
      const token = await fmCaptchaToken(origin, code, headers);
      if (token) { r = await fmJson(origin + '/api/videos/' + encodeURIComponent(code) + '/embed/playback', 'POST', {}, Object.assign({}, headers, { 'X-Captcha-Token': token })); data = r.json; }
    }
    if (!data) continue;
    let sources = Array.isArray(data.sources) ? data.sources : [];
    if (data.playback) { const dec = fmDecrypt(data.playback); if (dec && Array.isArray(dec.sources)) sources = dec.sources; }
    if (!sources.length) continue;
    const lines = [];
    for (const s of sources) {
      const url = t(s.url); if (!url) continue;
      const abs = /^https?:\/\//i.test(url) ? url : new URL(url, origin).href;
      const h = parseInt(s.height, 10) || parseInt(s.quality, 10) || 0;
      const kbps = parseInt(s.bitrate_kbps, 10) || 0;
      if (/\.m3u8(\?|$)/i.test(abs) || /mpegurl/i.test(t(s.mime_type))) {
        const hl = await hlsLines(abs, embedUrl, 'Filemoon');
        for (const x of hl) lines.push(x);
      } else {
        const dims = await probeDims(abs, embedUrl);
        const norm = normalizeVars([{ url: abs, w: dims ? dims.w : 0, h: dims ? dims.h : h, kbps }], 'Filemoon');
        for (const x of norm) lines.push({ label: x.label, url: x.url, referer: embedUrl, source: 'Filemoon', w: x.w, h: x.h, kbps: x.kbps });
      }
    }
    if (lines.length) return lines;
  }
  return [];
}
// 2026-12-08: some posts embed Doodstream directly (no sauceplayer/VOE) or VidHide-family
// players; resolve those too or detail comes back with no lines.
async function resolveDood(embedUrl, durl) {
  const origin = (embedUrl.match(/^(https?:\/\/[^/]+)/) || [])[1] || 'https://d000d.com';
  const legs = [
    () => fetchOnce(embedUrl, durl || SITE + '/'),
    () => fetchOnce(DFETCH + encodeURIComponent(embedUrl), ''),
  ];
  for (const leg of legs) {
    let html = '';
    try { html = await leg(); } catch (e) { html = ''; }
    if (!html || html.indexOf('pass_md5') < 0) continue;
    const pm = html.match(/\/pass_md5\/([A-Za-z0-9-]+)\/([A-Za-z0-9]+)/) || html.match(/\/pass_md5\/([A-Za-z0-9-]+)/);
    if (!pm) continue;
    const token = pm[2] || (html.match(/token\s*=\s*['"]([A-Za-z0-9]+)['"]/) || [])[1] || (html.match(/token=([A-Za-z0-9]+)/) || [])[1] || '';
    if (!token) continue;
    const passUrl = origin + pm[0];
    let base = '';
    try { base = t(await fetchOnce(passUrl, embedUrl)); } catch (e) { base = ''; }
    if (!/^https?:\/\//.test(base)) continue;
    const finalUrl = base + token + '?token=' + token + '&expiry=' + Date.now();
    const dims = await probeDims(finalUrl, origin + '/');
    const w = dims ? dims.w : 0; const h = dims ? dims.h : 0;
    return [{ label: h ? 'Dood ' + tierLabel(w, h) : 'Dood', url: finalUrl, referer: origin + '/', source: 'Dood', w, h, kbps: 0 }];
  }
  // 2026-12-08: Dood 全线加了真人验证，普通请求拿不到 pass_md5；
  // 落中转真浏览器现解流（doodplay），详情时先热身铸造，点播探活触发/命中缓存。
  const playUrl = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=doodplay&u=' + encodeURIComponent(embedUrl) + '&r=' + encodeURIComponent(durl || SITE + '/');
  try { req.get('https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=dood2&u=' + encodeURIComponent(embedUrl) + '&r=' + encodeURIComponent(durl || SITE + '/'), { headers: { 'User-Agent': UA }, timeout: 55000, responseType: 'text', validateStatus: () => true }).catch(() => {}); } catch (e) {}
  return [{ label: 'Dood', url: playUrl, referer: 'https://f4-sess-acme-a76e1.vercel.app/', source: 'Dood', w: 0, h: 0, kbps: 0 }];
}
function unpackEval(html) {
  const m = html.match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'([^']*)'\.split\('\|'\)/);
  if (!m) return '';
  let p = m[1]; const a = parseInt(m[2], 10); const c = parseInt(m[3], 10); const k = m[4].split('|');
  const e = (n) => (n < a ? '' : e(parseInt(n / a, 10))) + ((n % a) > 35 ? String.fromCharCode((n % a) + 29) : (n % a).toString(36));
  for (let i = c - 1; i >= 0; i--) { if (k[i]) p = p.replace(new RegExp('\\b' + e(i) + '\\b', 'g'), k[i]); }
  return p;
}
async function resolveVidhide(embedUrl, durl) {
  const origin = (embedUrl.match(/^(https?:\/\/[^/]+)/) || [])[1] || SITE;
  const legs = [
    () => fetchOnce(embedUrl, durl || SITE + '/'),
    () => fetchOnce(DFETCH + encodeURIComponent(embedUrl), ''),
  ];
  for (const leg of legs) {
    let html = '';
    try { html = await leg(); } catch (e) { html = ''; }
    if (!html) continue;
    let master = (html.match(/file\s*:\s*["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/) || [])[1] || '';
    if (!master) {
      const un = unpackEval(html);
      if (un) master = (un.match(/file\s*:\s*["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/) || un.match(/(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/) || [])[1] || '';
    }
    if (!master) master = (html.match(/(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/) || [])[1] || '';
    if (master) return hlsLines(master, origin + '/', 'VidHide');
  }
  return [];
}
function ssId(durl, label) { return 'SSPLAY:' + encodeURIComponent(durl) + '|' + encodeURIComponent(label); }
const mintCache = new Map();
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const html = await fetchParsed(durl, (h) => (h.indexOf('sauceplayer') >= 0 || h.indexOf('og:title') >= 0 ? h : null));
  if (!html) return null;
  const title = clean(((html.match(/og:title" content="([^"]+)"/i) || [])[1] || (html.match(/<title>([^<]+)/i) || [])[1] || 'SauceSenpai'));
  const pic = absUrl((html.match(/og:image" content="([^"]+)"/i) || [])[1] || '');
  const iframe = (html.match(/<iframe[^>]+src="([^"]*sauceplayer[^"]*)"/i) || [])[1] || '';
  const lines = [];
  const embeds = [];
  if (iframe) {
    let emb = '';
    try { emb = await fetchOnce(iframe, durl); } catch (e) { emb = ''; }
    if (!emb || emb.indexOf('dataLink') < 0) { try { emb = await fetchOnce(DFETCH + encodeURIComponent(iframe), ''); } catch (e) { emb = ''; } }
    const dlM = emb.match(/let dataLink = (\{.*?\});/s);
    if (dlM) {
      try {
        const dl = JSON.parse(dlM[1]);
        for (const e of (dl.data && dl.data.embeds) || []) {
          const payload = b64d(String(e.link || '').split('.')[1] || '');
          try { const pj = JSON.parse(payload); if (pj.link) embeds.push({ server: e.servername, link: pj.link }); } catch (e2) { /* skip */ }
        }
      } catch (e) { /* skip */ }
    }
  }
  // direct iframes in the detail page (dood/vidhide/voe/byse families)
  for (const m of html.matchAll(/<iframe[^>]+src="([^"]+)"/gi)) {
    const u = m[1];
    if (/sauceplayer\.co/i.test(u)) continue;
    if (/d000d|doodstream|dood\./i.test(u)) embeds.push({ server: 'doodstream', link: u });
    else if (/sauceplayer\.com\/embed|vidhide|streamwish|filelions|wishfast/i.test(u)) embeds.push({ server: 'vidhide', link: u });
    else if (/voe\./i.test(u)) embeds.push({ server: 'voe', link: u });
    else if (/byse|filemoon/i.test(u)) embeds.push({ server: 'filemoon', link: u });
  }
  if (embeds.length) {
    const voe = embeds.find((e) => /voe/i.test(e.server) || /voe\.sx/i.test(e.link));
    const fm = embeds.find((e) => /filemoon/i.test(e.server) || /byse/i.test(e.link));
    const dood = embeds.find((e) => /dood/i.test(e.server) || /d000d|doodstream/i.test(e.link));
    const vh = embeds.find((e) => /vidhide/i.test(e.server) || /sauceplayer\.com\/embed|vidhide|streamwish|filelions/i.test(e.link));
    const voePromise = voe ? (async () => {
      const master = await resolveVoe(voe.link);
      return master ? hlsLines(master, 'https://sauceplayer.co/', 'VOE') : [];
    })() : Promise.resolve([]);
    const fmPromise = fm ? resolveFilemoon(fm.link).catch(() => []) : Promise.resolve([]);
    const doodPromise = dood ? resolveDood(dood.link, durl).catch(() => []) : Promise.resolve([]);
    const vhPromise = vh ? resolveVidhide(vh.link, durl).catch(() => []) : Promise.resolve([]);
    const voeLines = await voePromise;
    const wait = voeLines.length ? 6000 : 15000;
    const bounded = (p) => Promise.race([p, new Promise((resolve) => setTimeout(() => resolve([]), wait))]);
    const [fmLines, doodLines, vhLines] = await Promise.all([bounded(fmPromise), bounded(doodPromise), bounded(vhPromise)]);
    const bestScore = (arr) => arr.reduce((m, x) => Math.max(m, (x.w || 0) * (x.h || 0) * 100000 + (x.kbps || 0)), 0);
    const groups = [voeLines, fmLines, doodLines, vhLines].filter((g) => g.length)
      .sort((a, b) => bestScore(b) - bestScore(a));
    const merged = [];
    for (const g of groups) for (const x of g) merged.push(x);
    for (const x of merged.slice(0, 8)) lines.push(x);
  }
  const out = { title, pic, lines };
  mintCache.set(durl, { ts: Date.now(), out });
  return out;
}

export default function createSpider() {
  return {
    meta: { key: 'py_saucesenpai', name: 'SauceSenpai', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const [stars, cats] = await Promise.all([loadTaxonomy('stars'), loadTaxonomy('cats')]);
        return {
          class: [
            { type_id: 'latest', type_name: '最新' },
            { type_id: 'popular', type_name: '热门' },
            { type_id: 'mostviewed', type_name: '最多观看' },
            { type_id: 'longest', type_name: '最长' },
            { type_id: 'cat:big-ass', type_name: '大屁股' },
            { type_id: 'cat:big-tits', type_name: '巨乳' },
            { type_id: 'cat:onlyfans', type_name: 'OnlyFans' },
            { type_id: 'cat:leaked', type_name: '泄漏' },
            { type_id: 'cat:milf', type_name: 'MILF' },
            { type_id: 'cat:asian', type_name: '亚洲' },
            { type_id: 'cat:amateur', type_name: '业余' },
            { type_id: 'cat:cosplay', type_name: 'Cosplay' },
            { type_id: 'cat:pawg', type_name: 'PAWG' },
            { type_id: 'cat:bbw', type_name: 'BBW' },
            { type_id: 'stars', type_name: '模特' },
            { type_id: 'cats', type_name: '分类' },
          ],
          filters: {
            stars: [{ key: 'star', name: '模特', value: stars.length ? stars : [{ name: '444vanessa', value: '444vanessa' }] }],
            cats: [{ key: 'cat', name: '分类', value: cats.length ? cats : [{ name: 'big ass', value: 'big-ass' }] }],
          },
        };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const filters = body.filters || body.extend || {};
        const list = await fetchParsed(listUrl(id, page, filters), parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 30, total: 30, list: list || [] };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info || !info.lines.length) {
          return { list: [{ vod_id: durl, vod_name: info ? info.title : 'SauceSenpai', vod_pic: info ? info.pic : '', vod_play_from: 'SauceSenpai', vod_play_url: '' }] };
        }
        const lines = info.lines;
        return {
          list: [{
            vod_id: durl,
            vod_name: info.title,
            vod_pic: info.pic,
            vod_play_from: lines.map((l) => l.label).join('$$$'),
            vod_play_url: lines.map((l) => l.label + '$' + ssId(durl, l.label)).join('$$$'),
          }],
        };
      });
      fastify.post('/play', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || '');
        if (id.indexOf('SSPLAY:') === 0) {
          const rest = id.slice(7);
          const cut = rest.indexOf('|');
          const durl = cut >= 0 ? decodeURIComponent(rest.slice(0, cut)) : decodeURIComponent(rest);
          const label = cut >= 0 ? decodeURIComponent(rest.slice(cut + 1)) : '';
          let info = await resolveDetail(durl);
          let line = info && info.lines ? (info.lines.find((l) => l.label === label) || info.lines[0]) : null;
          if (line) {
            const got = line.url.indexOf('mode=doodplay') >= 0
              ? await fetchBytesT(line.url, line.referer, 1023, 55000)
              : await fetchBytes(line.url, line.referer, 1023);
            if (!got) {
              mintCache.delete(durl);
              info = await resolveDetail(durl);
              line = info && info.lines ? (info.lines.find((l) => l.label === label) || info.lines[0]) : null;
            }
          }
          if (line) {
            if (line.url.indexOf('mode=doodplay') >= 0) {
              const got2 = await fetchBytesT(line.url, line.referer, 1023, 20000);
              if (!got2) {
                const emb = decodeURIComponent((line.url.match(/[?&]u=([^&]+)/) || [])[1] || '');
                if (emb) return { parse: 1, url: emb, header: { 'User-Agent': UA, Referer: SITE + '/' } };
              }
            }
            return { parse: 0, url: line.url, header: { 'User-Agent': UA, Referer: line.referer || SITE + '/' } };
          }
          return { parse: 0, url: '', header: { 'User-Agent': UA, Referer: SITE + '/' } };
        }
        if (id.indexOf('VOE:') === 0) return { parse: 0, url: id.slice(4), header: { 'User-Agent': UA, Referer: 'https://sauceplayer.co/' } };
        return { parse: 0, url: '', header: { 'User-Agent': UA, Referer: SITE + '/' } };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 30, total: 0, list: [] };
        const url = SITE + '/' + (page > 1 ? 'page/' + page + '/' : '') + '?s=' + encodeURIComponent(wd);
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 30, total: 30, list: list || [] };
      });
    },
  };
}
