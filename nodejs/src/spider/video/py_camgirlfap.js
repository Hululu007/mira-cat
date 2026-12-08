// CamgirlFap (py_viralxxxporn) — 2026-12-08 新增：KVS 站（camgirlfap.com/zh）。
// 结构（实测）：/latest-updates/<p>/、/most-popular/、/top-rated/、
// /categories/<slug>/<p>/、/models/<slug>/<p>/、搜索 /search/<q>/<p>/。
// 详情 flashvars：video_url（postfix _1080p 等）、video_alt_url*、event_reporting2 基档 mp4，
// get_file 直链带 v-acctoken，Range 探活 206。线路按真实档位分线（1080p/720p/原画）。
// 取数：直连→dfetch→jina HTML，按解析结果验收。
import req from '../../util/req.js';

const KEY = 'py_camgirlfap';
const NAME = 'CamgirlFap';
const SITE = 'https://camgirlfap.com';
const ZH = SITE + '';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';

const CATS = [
  ['latest', '最新更新'],
  ['popular', '热门'],
  ['toprated', '高分'],
  ['cats', '分类'],
  ['models', '模特'],
  ['tags', '标签'],
];

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}
function enc(s) { return encodeURIComponent(s); }
function absUrl(u) {
  u = t(u).replace(/\\\//g, '/');
  if (!u) return '';
  if (u.startsWith('//')) return 'https:' + u;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('/')) return SITE + u;
  return ZH + '/' + u;
}

async function fetchText(url, referer, jinaHtml) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 20000, responseType: 'text' });
  return typeof r === 'string' ? r : t(r && r.data != null ? r.data : r);
}

async function fetchParsed(url, parser) {
  const legs = [
    () => fetchText(url, ZH + '/'),
    () => fetchText(DFETCH + enc(url), ''),
    () => fetchText('https://r.jina.ai/' + url, '', true),
  ];
  let lastHtml = '';
  let lastParsed = null;
  for (let i = 0; i < legs.length; i++) {
    let html = '';
    try { html = await legs[i](); } catch (e) { html = ''; }
    if (!html) continue;
    lastHtml = html;
    let parsed = null;
    try { parsed = parser(html); } catch (e) { parsed = null; }
    lastParsed = parsed;
    const ok = Array.isArray(parsed) ? parsed.length > 0 : !!parsed;
    if (ok) return { html, parsed };
  }
  return { html: lastHtml, parsed: lastParsed };
}

function parseCards(html) {
  const list = [];
  const seen = {};
  const re = /<a\s+[^>]*href="((?:https:\/\/camgirlfap\.com)?\/video\/\d+\/[^"]+)"[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = absUrl(m[1]);
    if (seen[id]) continue;
    const tag = m[0];
    const win = html.slice(m.index, m.index + 2600);
    const titleM = tag.match(/title="([^"]*)"/i) || win.match(/<img[^>]+alt="([^"]*)"/i);
    const imgTag = (win.match(/<img[^>]+>/i) || [])[0] || '';
    const imgPick = (imgTag.match(/data-src="(https:[^"]+)"/i) || imgTag.match(/data-webp="(https:[^"]+)"/i) || imgTag.match(/data-original="(https:[^"]+)"/i) || imgTag.match(/src="(https:[^"]+)"/i) || [])[1] || '';
    const imgM = imgPick ? [null, imgPick] : null;
    seen[id] = true;
    list.push({
      vod_id: id,
      vod_name: clean(titleM ? titleM[1] : '') || clean(id.split('/').filter(Boolean).pop().replace(/-/g, ' ')),
      vod_pic: absUrl(imgM ? imgM[1] : ''),
      vod_remarks: '',
    });
  }
  return list;
}

function parsePagecount(html) {
  let max = 1;
  const re = /\/(?:latest-updates|most-popular|top-rated|categories\/[^/]+|models\/[^/]+|search\/[^/]+)\/(\d+)\//g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const n = parseInt(m[1], 10);
    if (n > max && n < 100000) max = n;
  }
  return max;
}

// 分类/模特筛选卡：现取站方列表页（缓存 10 分钟）
let filterCache = { ts: 0, cats: [], models: [], tags: [] };
async function loadFilters() {
  if (Date.now() - filterCache.ts < 600000 && filterCache.cats.length) return filterCache;
  const parseAnchors = (html, kind) => {
    const out = [];
    const seen = {};
    const re = new RegExp('<a\\s+[^>]*href="(?:https?://[^"/]+)?' + (ZH.replace(SITE, '') || '') + '/' + kind + '/([^"/]+)/"[^>]*>', 'gi');
    let m;
    while ((m = re.exec(html)) !== null) {
      const slug = m[1];
      if (seen[slug] || /^\d+$/.test(slug)) continue;
      const tag = m[0];
      const win = html.slice(m.index, m.index + 2600);
      let name = (tag.match(/title="([^"]*)"/i) || [])[1] || '';
      if (!name) name = (win.match(/<strong[^>]*>([^<]+)<\/strong>/i) || [])[1] || '';
      if (!name) name = clean(win.slice(0, win.indexOf('</a>') > 0 ? win.indexOf('</a>') : 200));
      name = clean(name).replace(/\s*\d[\d,]*\s*$/, '').replace(/\d+\s*(个)?视频.*$/, '').replace(/\d+\s*videos?.*$/i, '').trim();
      seen[slug] = true;
      out.push({ name: (name || slug).slice(0, 40), value: slug });
    }
    return out;
  };
  const loadPaged = async (kind) => {
    const all = [];
    const seen = {};
    for (let p = 1; p <= 12; p++) {
      const { parsed } = await fetchParsed(ZH + '/' + kind + '/' + (p > 1 ? p + '/' : ''), (h) => parseAnchors(h, kind));
      let added = 0;
      for (const it of parsed || []) {
        if (/^\d+$/.test(it.value) || seen[it.value]) continue;
        seen[it.value] = true;
        all.push(it);
        added++;
      }
      if (!added) break;
    }
    return all;
  };
  try {
    const cats = await loadPaged('categories');
    const models = await loadPaged('models');
    const tags = await loadPaged('tags');
    filterCache = { ts: Date.now(), cats: cats.slice(0, 200), models: models.slice(0, 200), tags: tags.slice(0, 200) };
  } catch (e) { /* 保持旧缓存 */ }
  return filterCache;
}

async function home(reqIn) {
  const f = await loadFilters();
  const classes = CATS.map(([id, name]) => ({ type_id: id, type_name: name }));
  const filters = {};
  if (f.cats.length) filters.cats = [{ key: 'cat', name: '分类', value: [{ n: '全部', v: '' }].concat(f.cats.map((c) => ({ n: c.name, v: c.value }))) }];
  if (f.models.length) filters.models = [{ key: 'model', name: '模特', value: [{ n: '全部', v: '' }].concat(f.models.map((c) => ({ n: c.name, v: c.value }))) }];
  if (f.tags && f.tags.length) filters.tags = [{ key: 'tag', name: '标签', value: [{ n: '全部', v: '' }].concat(f.tags.map((c) => ({ n: c.name, v: c.value }))) }];
  return { class: classes, filters };
}

function listUrl(tid, page, filters) {
  const p = page > 1 ? page + '/' : '';
  if (tid === 'popular') return ZH + '/most-popular/' + p;
  if (tid === 'toprated') return ZH + '/top-rated/' + p;
  if (tid === 'cats') {
    const v = t(filters.cat);
    return v ? ZH + '/categories/' + v + '/' + p : ZH + '/latest-updates/' + p;
  }
  if (tid === 'tags') {
    const v = t(filters.tag);
    return v ? ZH + '/tags/' + v + '/' + p : ZH + '/latest-updates/' + p;
  }
  if (tid === 'models') {
    const v = t(filters.model);
    return v ? ZH + '/models/' + v + '/' + p : ZH + '/most-popular/' + p;
  }
  return ZH + '/latest-updates/' + p;
}

async function category(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const tid = t(body.id || 'latest');
  const page = parseInt(body.page, 10) || 1;
  const filters = body.filters || body.extend || {};
  const url = listUrl(tid, page, filters);
  const { html, parsed } = await fetchParsed(url, parseCards);
  const list = parsed || [];
  return { list, page, pagecount: Math.max(page, parsePagecount(html)), limit: 24, total: 0 };
}

async function search(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const wd = t(body.wd || body.keyword || '');
  const page = parseInt(body.page, 10) || 1;
  if (!wd) return { list: [], page, pagecount: 1, limit: 24, total: 0 };
  const url = ZH + '/search/' + enc(wd) + '/' + (page > 1 ? page + '/' : '');
  const { html, parsed } = await fetchParsed(url, parseCards);
  return { list: parsed || [], page, pagecount: Math.max(page, parsePagecount(html)), limit: 24, total: 0 };
}


function kvsKey(license) {
  const d = String(license || '');
  if (d.length < 10) return '';
  let f = '';
  for (let g = 1; g < d.length; g++) { const n = parseInt(d[g], 10); f += n ? n : 1; }
  const j = parseInt(f.length / 2, 10);
  const k = parseInt(f.substring(0, j + 1), 10);
  const l = parseInt(f.substring(j), 10);
  let g = Math.abs(l - k); f = g; g = Math.abs(k - l); f += g; f *= 2; f = '' + f;
  const i = 10;
  let m = '';
  for (let gg = 0; gg < j + 1; gg++) for (let h = 1; h <= 4; h++) { let n = parseInt(d[gg + h], 10) + parseInt(f[gg], 10); if (n >= i) n -= i; m += n; }
  return m;
}
function kvsDecode(url, license) {
  if (!/^function\//.test(url)) return url;
  const g = url.replace(/^function\//, '').split('/');
  const key = kvsKey(license);
  if (!key || !g[6]) return g.slice(1).join('/');
  let h = g[6].substring(0, 32);
  const j0 = h;
  for (let k = h.length - 1; k >= 0; k--) {
    let l = k;
    for (let m = k; m < key.length; m++) l += parseInt(key[m], 10);
    while (l >= h.length) l -= h.length;
    let n = '';
    for (let o = 0; o < h.length; o++) n += o === k ? h[l] : o === l ? h[k] : h[o];
    h = n;
  }
  g[6] = g[6].replace(j0, h);
  g.splice(0, 1);
  return g.join('/');
}

function fvVal(html, key) {
  const m = html.match(new RegExp(key + ":\\s*'([^']*)'"));
  return m ? m[1] : '';
}

// ---- 外嵌帖解析（VOE / Dood 系 vide0.net）：站内帖分三类：KVS flashvars、VOE/Dood 外嵌、会员私有 ----
function b64d(s) {
  try {
    const bin = atob(String(s || '').replace(/-/g, '+').replace(/_/g, '/'));
    let out = '';
    for (let i = 0; i < bin.length; i++) out += String.fromCharCode(bin.charCodeAt(i) & 255);
    return out;
  } catch (e) { return ''; }
}
function rot13(s) {
  return String(s || '').replace(/[a-zA-Z]/g, (c) => {
    const b = c <= 'Z' ? 65 : 97;
    return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b);
  });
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
async function fetchEmbedHtml(url, referer) {
  const legs = [
    () => fetchText(url, referer || ZH + '/'),
    () => fetchText(DFETCH + enc(url), ''),
  ];
  for (const leg of legs) {
    let html = '';
    try { html = await leg(); } catch (e) { html = ''; }
    if (html && html.length > 400) return html;
  }
  return '';
}
async function resolveVoeMaster(embedUrl) {
  let html = await fetchEmbedHtml(embedUrl, ZH + '/');
  if (html && /Redirecting/i.test(html)) {
    const mir = (html.match(/window\.location\.href = '([^']+)'/) || [])[1] || '';
    if (mir) {
      let mh = '';
      try { mh = await fetchText(mir, ZH + '/'); } catch (e) { mh = ''; }
      if (mh && mh.length > 400) html = mh;
    }
  }
  if (!html) return '';
  const cfg = voeDecode(html);
  const src = t(cfg.source) || t(cfg.direct_access_url);
  if (/^https?:\/\//i.test(src)) return src;
  const hits = html.match(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/g) || [];
  return hits.length && !/test-videos/i.test(hits[0]) ? hits[0] : '';
}
function tierLabelWH(w, h) {
  if (!h) return '原画';
  if (w && w < h) return w + 'x' + h + '竖屏';
  return h + 'p';
}
async function voeLines(embedUrl) {
  const master = await resolveVoeMaster(embedUrl);
  if (!master) return [];
  let txt = '';
  try { txt = await fetchText(master, 'https://voe.sx/'); } catch (e) { txt = ''; }
  if (!txt || txt.indexOf('#EXTM3U') < 0) {
    try { txt = await fetchText(DFETCH + enc(master), ''); } catch (e) { txt = ''; }
  }
  if (!txt || txt.indexOf('#EXTM3U') < 0) return [{ label: 'VOE', url: master, referer: 'https://voe.sx/', h: 0 }];
  if (txt.indexOf('#EXT-X-STREAM-INF') < 0) {
    return [{ label: 'VOE', url: master, referer: 'https://voe.sx/', h: 0 }];
  }
  const out = [];
  const lines = txt.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (ln.indexOf('#EXT-X-STREAM-INF') !== 0) continue;
    const resM = ln.match(/RESOLUTION=(\d+)x(\d+)/i);
    const bwM = ln.match(/BANDWIDTH=(\d+)/i);
    let uri = '';
    for (let j = i + 1; j < lines.length; j++) { const u = t(lines[j]); if (u && u[0] !== '#') { uri = u; break; } }
    if (!uri) continue;
    const abs = /^https?:\/\//i.test(uri) ? uri : new URL(uri, master).href;
    const w = resM ? parseInt(resM[1], 10) : 0;
    const h = resM ? parseInt(resM[2], 10) : 0;
    out.push({ label: tierLabelWH(w, h), url: abs, referer: 'https://voe.sx/', h, bw: bwM ? parseInt(bwM[1], 10) : 0 });
  }
  const byH = {};
  for (const l of out) { const k = l.h || l.url; if (!byH[k] || l.bw > byH[k].bw) byH[k] = l; }
  let arr = Object.values(byH).sort((a, b) => b.h - a.h || b.bw - a.bw);
  const hi = arr.filter((l) => l.h >= 720);
  if (hi.length) arr = hi;
  else arr = arr.slice(0, 1);
  return arr.map((l) => ({ label: l.label === '原画' ? 'VOE' : l.label, url: l.url, referer: l.referer, h: l.h }));
}
async function doodDirect(embedUrl) {
  try {
    const html = await fetchText(embedUrl, ZH + '/');
    const m = String(html || '').match(/\/pass_md5\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)/);
    if (!m) return '';
    const origin = new URL(embedUrl).origin;
    const base = t(await fetchText(origin + '/pass_md5/' + m[1] + '/' + m[2], embedUrl));
    if (!/^https?:\/\//i.test(base)) return '';
    let rnd = '';
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 10; i++) rnd += chars.charAt(Math.floor(Math.random() * chars.length));
    return base + rnd + '?token=' + m[2] + '&expiry=' + Date.now();
  } catch (e) { return ''; }
}
async function doodLines(embedUrl) {
  let mp4 = await doodDirect(embedUrl);
  if (!mp4) {
    try {
      const txt = await fetchText(DFETCH + enc(embedUrl) + '&mode=dood&r=' + enc(ZH + '/'), '');
      const j = JSON.parse(txt || '{}');
      if (j && j.ok && j.mp4) mp4 = j.mp4;
    } catch (e) { /* 落空 */ }
  }
  if (!mp4) {
    // 2026-12-08: Dood 全线真人验证；落中转真浏览器现解流（doodplay），详情先热身。
    const playUrl = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=doodplay&u=' + enc(embedUrl) + '&r=' + enc(ZH + '/');
    try { req.get('https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=dood2&u=' + enc(embedUrl) + '&r=' + enc(ZH + '/'), { headers: { 'User-Agent': UA }, timeout: 55000, responseType: 'text', validateStatus: () => true }).catch(() => {}); } catch (e) {}
    return [{ label: 'Dood', url: playUrl, referer: 'https://f4-sess-acme-a76e1.vercel.app/', h: 0 }];
  }
  const h = await probeTkhd(mp4, embedUrl);
  return [{ label: h ? h + 'p' : 'Dood', url: mp4, referer: embedUrl, h }];
}
function collectEmbeds(html) {
  const out = [];
  const re = /<iframe[^>]*src=["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const u = absUrl(m[1]);
    if (!u || /camgirlfap\.com/i.test(u)) continue;
    if (/voe\.sx/i.test(u)) out.push({ fam: 'voe', url: u });
    else if (/(vide0\.net|d000d\.com|dood|playmogo\.com)/i.test(u)) out.push({ fam: 'dood', url: u });
  }
  return out;
}
async function resolveEmbedLines(html) {
  const embeds = collectEmbeds(html);
  if (!embeds.length) return [];
  const jobs = embeds.slice(0, 3).map(async (e) => {
    try { return e.fam === 'voe' ? await voeLines(e.url) : await doodLines(e.url); } catch (err) { return []; }
  });
  const groups = (await Promise.all(jobs)).filter((g) => g.length);
  groups.sort((a, b) => Math.max(...b.map((l) => l.h || 0)) - Math.max(...a.map((l) => l.h || 0)));
  const out = [];
  const seen = {};
  for (const g of groups) for (const l of g) {
    const key = l.label + '|' + l.url;
    if (seen[key]) continue;
    seen[key] = true;
    out.push(l);
    if (out.length >= 8) return out;
  }
  return out;
}


async function probeTkhd(url, referer) {
  const scan = (b) => {
    let best = null;
    for (let i = 0; i + 8 < b.length; i++) {
      if (b[i] === 0x74 && b[i + 1] === 0x6b && b[i + 2] === 0x68 && b[i + 3] === 0x64) {
        const ver = b[i + 4];
        const wOff = ver === 1 ? i + 4 + 88 : i + 4 + 76;
        if (wOff + 8 <= b.length) {
          const w = ((b[wOff] << 24) | (b[wOff + 1] << 16) | (b[wOff + 2] << 8) | b[wOff + 3]) / 65536;
          const h = ((b[wOff + 4] << 24) | (b[wOff + 5] << 16) | (b[wOff + 6] << 8) | b[wOff + 7]) / 65536;
          if (w > 0 && h > 0 && h < 5000 && w < 8000) { const hh = Math.round(h); if (!best || hh > best.h) best = { w: Math.round(w), h: hh }; }
        }
      }
    }
    return best;
  };
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, Referer: referer, Range: 'bytes=0-262143' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
    if (r && (r.status === 200 || r.status === 206)) { const d = scan(new Uint8Array(r.data)); if (d) return d; }
    const r2 = await req.get(url, { headers: { 'User-Agent': UA, Referer: referer, Range: 'bytes=0-1048575' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
    if (r2 && (r2.status === 200 || r2.status === 206)) return scan(new Uint8Array(r2.data));
    return null;
  } catch (e) { return null; }
}
async function detail(reqIn) {
  const ids = Array.isArray(reqIn?.body?.id) ? reqIn.body.id : [reqIn?.body?.id];
  const list = [];
  for (const raw of ids.filter(Boolean)) {
    let url = t(raw);
    if (!/^https?:\/\//i.test(url)) url = absUrl(url);
    const { html } = await fetchParsed(url, (h) => (h.includes('video_url') || collectEmbeds(h).length || /Only active members/i.test(h) ? h : null));
    const slugName = clean(url.split('/').filter(Boolean).pop().replace(/-/g, ' '));
    if (!html) {
      list.push({ vod_id: url, vod_name: slugName || 'CamgirlFap', vod_play_from: '', vod_play_url: '' });
      continue;
    }
    const name = clean(fvVal(html, 'video_title')) || clean((html.match(/<title>([^<]+)/i) || [])[1] || '') || slugName || 'CamgirlFap';
    const pic = absUrl(fvVal(html, 'preview_url') || (html.match(/property=["']og:image["'][^>]*content=["']([^"']+)/i) || [])[1] || '');
    const cats = clean(fvVal(html, 'video_categories'));
    const models = clean(fvVal(html, 'video_models'));
    const lines = [];
    if (html.includes('video_url')) {
      // KVS flashvars 帖
      const cands = [];
      const pushU = (u) => { u = absUrl(u); if (u && /\.mp4/i.test(u) && !cands.includes(u)) cands.push(u); };
      const lic = fvVal(html, 'license_code');
      pushU(kvsDecode(fvVal(html, 'video_url'), lic));
      for (let i = 1; i <= 4; i++) pushU(kvsDecode(fvVal(html, 'video_alt_url' + (i === 1 ? '' : i)), lic));
      pushU(kvsDecode(fvVal(html, 'event_reporting2'), lic));
      const textLabels = {};
      const mainTxt = fvVal(html, 'video_url_text');
      if (mainTxt) textLabels[(fvVal(html, 'video_url').match(/\/([^/]+\.mp4)/i) || [])[1] || ''] = mainTxt;
      for (let i = 1; i <= 4; i++) {
        const k = 'video_alt_url' + (i === 1 ? '' : i);
        const tx = fvVal(html, k + '_text');
        if (tx) textLabels[(fvVal(html, k).match(/\/([^/]+\.mp4)/i) || [])[1] || ''] = tx;
      }
      const rawLines = [];
      const seenFile = {};
      for (const u of cands) {
        const fn = (u.match(/\/([^/]+\.mp4)/i) || [])[1] || u;
        if (seenFile[fn]) continue;
        seenFile[fn] = true;
        const pm = u.match(/_(\d{3,4})p\.mp4/i);
        const fileH = pm ? parseInt(pm[1], 10) : 0;
        const dims = await probeTkhd(u, url);
        const h = dims ? dims.h : fileH;
        const label = dims ? tierLabelWH(dims.w, dims.h) : (h ? h + 'p' : (textLabels[fn] || '原画'));
        rawLines.push([label, u, h]);
      }
      const hi = rawLines.filter((l) => l[2] >= 720);
      const kept = hi.length ? hi : rawLines.slice().sort((a, b) => b[2] - a[2]).slice(0, 1);
      kept.sort((a, b) => b[2] - a[2]);
      for (const l of kept) lines.push([l[0], 'CGF:' + url + '@@' + l[0]]);
    } else if (!/Only active members/i.test(html)) {
      // VOE / Dood 外嵌帖（会员私有帖无访客流，线路留空）
      const elines = await resolveEmbedLines(html);
      for (const l of elines) lines.push([l.label, 'CGF:' + url + '@@' + l.label]);
    }
    list.push({
      vod_id: url,
      vod_name: name,
      vod_pic: pic,
      vod_actor: models,
      vod_class: cats,
      vod_remarks: '',
      vod_content: cats,
      vod_play_from: lines.map((l) => l[0]).join('$$$'),
      vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$'),
    });
  }
  return { list };
}


async function resolveRawLines(url) {
  const { html } = await fetchParsed(url, (h) => (h.includes('video_url') || collectEmbeds(h).length ? h : null));
  if (!html) return [];
  if (!html.includes('video_url')) {
    if (/Only active members/i.test(html)) return [];
    const elines = await resolveEmbedLines(html);
    return elines.map((l) => [l.label, l.url, l.referer]);
  }
  const cands = [];
  const pushU = (u) => { u = absUrl(u); if (u && /\.mp4/i.test(u) && !cands.includes(u)) cands.push(u); };
  const lic = fvVal(html, 'license_code');
  pushU(kvsDecode(fvVal(html, 'video_url'), lic));
  for (let i = 1; i <= 4; i++) pushU(kvsDecode(fvVal(html, 'video_alt_url' + (i === 1 ? '' : i)), lic));
  pushU(kvsDecode(fvVal(html, 'event_reporting2'), lic));
  const out = [];
  const seenFile = {};
  for (const u of cands) {
    const fn = (u.match(/\/([^/]+\.mp4)/i) || [])[1] || u;
    if (seenFile[fn]) continue;
    seenFile[fn] = true;
    const pm = u.match(/_(\d{3,4})p\.mp4/i);
    const dims = await probeTkhd(u, url);
    const h = dims ? dims.h : (pm ? parseInt(pm[1], 10) : 0);
    out.push([dims ? tierLabelWH(dims.w, dims.h) : (h ? h + 'p' : '原画'), u, h]);
  }
  const hi = out.filter((l) => l[2] >= 720);
  const kept = hi.length ? hi : out.slice().sort((a, b) => b[2] - a[2]).slice(0, 1);
  kept.sort((a, b) => b[2] - a[2]);
  return kept.map((l) => [l[0], l[1], url]);
}
async function play(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  let id = t(body.id);
  let referer = ZH + '/';
  if (id.indexOf('CGF:') === 0 || id.indexOf('KVS:') === 0) {
    const rest = id.slice(4);
    const at = rest.lastIndexOf('@@');
    const durl = at > 0 ? rest.slice(0, at) : rest;
    const want = at > 0 ? rest.slice(at + 2) : '';
    const raw = await resolveRawLines(durl);
    const hit = raw.find((p) => p[0] === want) || raw[0];
    if (hit) { id = hit[1]; referer = hit[2] || referer; }
  }
  const headers = { 'User-Agent': UA, 'Referer': referer };
  if (/\.(mp4|m3u8)/i.test(id)) {
    try {
      const r = await req.get(id, { headers: Object.assign({}, headers, { Range: 'bytes=0-1023' }), timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
      if (r && (r.status === 200 || r.status === 206)) return { parse: 0, url: id, header: headers };
    } catch (e) { /* 探活失败仍交播放器 */ }
    return { parse: 0, url: id, header: headers };
  }
  return { parse: 1, url: id, header: headers };
}

export default function createSpider() {
  return {
    meta: { key: KEY, name: NAME, type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', home);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
    },
  };
}
