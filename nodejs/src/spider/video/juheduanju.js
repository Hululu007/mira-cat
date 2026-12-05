import req from '../../util/req.js';
import crypto from 'crypto';

const KEY = 'py_juheduanju';
const NAME = '聚合短剧';
const TIMEOUT = 22000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36';

/* ---------------- 双通道请求 ---------------- */
async function httpGet(url, headers = {}) {
  try {
    const { data } = await req.get(url, { headers, timeout: TIMEOUT, responseType: 'text' });
    if (data !== undefined && data !== null && data !== '') return String(data);
  } catch (e) {}
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT);
    const r = await fetch(url, { headers, signal: ctl.signal });
    clearTimeout(t);
    if (r.ok) return await r.text();
  } catch (e) {}
  return '';
}
async function httpGetJson(url, headers = {}) {
  try {
    const { data } = await req.get(url, { headers, timeout: TIMEOUT, responseType: 'json' });
    if (data !== undefined && data !== null && data !== '') {
      if (typeof data === 'object') return data;
      try { return JSON.parse(String(data)); } catch (e) {}
    }
  } catch (e) {}
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT);
    const r = await fetch(url, { headers, signal: ctl.signal });
    clearTimeout(t);
    if (r.ok) return await r.json();
  } catch (e) {}
  return null;
}
function hasHeader(headers, name) {
  const n = name.toLowerCase();
  return Object.keys(headers || {}).some(k => k.toLowerCase() === n);
}
async function httpPostJson(url, body, headers = {}) {
  const h = { ...headers };
  if (!hasHeader(h, 'content-type')) h['Content-Type'] = 'application/json';
  try {
    const { data } = await req.post(url, body, { headers: h, timeout: TIMEOUT, responseType: 'text' });
    if (data !== undefined && data !== null && data !== '') {
      if (typeof data === 'object') return data;
      const s = String(data);
      try { return JSON.parse(s); } catch (e) { return s; }
    }
  } catch (e) {}
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT);
    const r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify(body), signal: ctl.signal });
    clearTimeout(t);
    const s = await r.text();
    try { return JSON.parse(s); } catch (e) { return s; }
  } catch (e) {}
  return null;
}
async function httpPostForm(url, formStr, headers = {}) {
  const h = { ...headers };
  if (!hasHeader(h, 'content-type')) h['Content-Type'] = 'application/x-www-form-urlencoded';
  try {
    const { data } = await req.post(url, formStr, { headers: h, timeout: TIMEOUT, responseType: 'text' });
    if (data !== undefined && data !== null && data !== '') {
      if (typeof data === 'object') return data;
      const s = String(data);
      try { return JSON.parse(s); } catch (e) { return s; }
    }
  } catch (e) {}
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT);
    const r = await fetch(url, { method: 'POST', headers: h, body: formStr, signal: ctl.signal });
    clearTimeout(t);
    const s = await r.text();
    try { return JSON.parse(s); } catch (e) { return s; }
  } catch (e) {}
  return null;
}
function clean(s) { return String(s || '').replace(/<[^>]+>/g, '').trim(); }
function pick(o, ...keys) {
  if (!o || typeof o !== 'object') return '';
  for (const k of keys) { const v = o[k]; if (v !== undefined && v !== null && String(v).trim() !== '') return String(v); }
  return '';
}
function aesEcbB64(keyStr, text) {
  const c = crypto.createCipheriv('aes-128-ecb', Buffer.from(keyStr, 'utf8'), null);
  return Buffer.concat([c.update(text, 'utf8'), c.final()]).toString('base64');
}

/* ================= 平台: 橙果 ================= */
const CG_SITE = 'https://chengguodj.com';
const CG_CATS = [
  { type_id: 'home', type_name: '首页推荐' },
  { type_id: 'rank', type_name: '排行榜' },
  { type_id: 'yuanchuang', type_name: '原创' },
  { type_id: 'mogai', type_name: '魔改' },
  { type_id: 'manju', type_name: '漫剧' },
  { type_id: 'zhenren', type_name: '真人' },
  { type_id: 'aiduanju', type_name: 'AI短剧' },
  { type_id: 'browse', type_name: '全部' },
];
function cgHeaders() { return { 'User-Agent': UA, 'Referer': CG_SITE + '/', 'Accept-Language': 'zh-CN,zh;q=0.9' }; }
// 2026-11-16：频道翻页走加密 API（独立版 chengguo.js 同款，实测）：
// POST https://api2.chengguodj.com/api/v1/channels/{code}?page={n}，空 JSON 体，
// 回包 {errcode:0, data:"<base64>"}，data 为 AES-128-CBC（key "2acf7e91e9864673"、
// iv "1c29882d3ddfcfd6"、Pkcs7）加密的 JSON，内层 {success:true,
// data:{items, pagination:{total_pages}}}。旧代码 POST 明文到 chengguodj.com
// 的 /api/v1/channels/，站方早已不认，p2+ 恒空。
const CG_API2 = 'https://api2.chengguodj.com';
const CG_API_KEY = Buffer.from('2acf7e91e9864673', 'utf8');
const CG_API_IV = Buffer.from('1c29882d3ddfcfd6', 'utf8');
function cgApiDecrypt(b64) {
  try {
    const d = crypto.createDecipheriv('aes-128-cbc', CG_API_KEY, CG_API_IV);
    d.setAutoPadding(true);
    const plain = Buffer.concat([d.update(Buffer.from(String(b64 || ''), 'base64')), d.final()]).toString('utf8');
    return JSON.parse(plain);
  } catch (e) {
    return null;
  }
}
async function cgApiPost(path) {
  let env = null;
  try {
    env = await httpPostJson(CG_API2 + path, {}, { ...cgHeaders(), 'Content-Type': 'application/json', 'Accept': 'application/json' });
  } catch (e) { return null; }
  if (typeof env === 'string') { try { env = JSON.parse(env); } catch (e) { return null; } }
  if (!env || typeof env !== 'object' || env.errcode !== 0 || typeof env.data !== 'string') return null;
  const inner = cgApiDecrypt(env.data);
  if (!inner || inner.success !== true) return null;
  return inner.data || null;
}
// 媒体 host 疑似在用户网络侧被拦（独立版橙果同因），走 javsb-relay V2 中转。
const CG_RELAY = 'https://javsb-relay.li768435813.workers.dev/';
async function cgRelayM3u8(m3u8Url) {
  if (!/\.m3u8/i.test(m3u8Url)) return '';
  try {
    const relayUrl = CG_RELAY + 'm3u8?u=' + encodeURIComponent(m3u8Url);
    const res = await req.get(relayUrl, { headers: { 'User-Agent': UA }, timeout: 10000 });
    const d = res && res.data;
    const text = typeof d === 'string' ? d : (d == null ? '' : String(d));
    if (text.indexOf('#EXTM3U') >= 0) return relayUrl;
  } catch (e) {}
  return '';
}
function cgProxyPic(u) {
  let s = String(u || '').replace(/\\u002F/g, '/').replace(/\\\//g, '/').trim();
  if (!s) return '';
  if (!s.startsWith('http')) s = CG_SITE + (s.startsWith('/') ? s : '/' + s);
  try { return CG_SITE + '/_img/' + Buffer.from(s, 'utf-8').toString('base64url'); }
  catch (e) { return s; }
}
function cgResolve(arr, v) {
  if (typeof v === 'number' && v >= 0 && v < arr.length && typeof arr[v] !== 'object') return arr[v];
  return v;
}
function cgParseList(html) {
  const vods = [];
  const seen = new Set();
  const m = html.match(/<script[^>]+id=["']__NUXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/);
  if (!m) return vods;
  try {
    const arr = JSON.parse(m[1].trim());
    for (const item of arr) {
      if (!item || typeof item !== 'object' || !('title' in item)) continue;
      const title = cgResolve(arr, item.title);
      if (!title || typeof title !== 'string') continue;
      let slug = cgResolve(arr, item.slug);
      if (!slug || typeof slug !== 'string') continue;
      if (seen.has(slug)) continue;
      seen.add(slug);
      let pic = '';
      let cov = item.cover;
      if (typeof cov === 'number') cov = arr[cov];
      if (cov && typeof cov === 'object') {
        const u = cgResolve(arr, cov.url) || cgResolve(arr, cov.fallback_url);
        if (u && typeof u === 'string') pic = cgProxyPic(u);
      }
      const eps = cgResolve(arr, item.total_episode_count || item.published_episode_count || item.latest_episode_number);
      vods.push({ vod_id: 'chengguo:' + slug, vod_name: title, vod_pic: pic, vod_remarks: eps ? (eps + '集') : '' });
    }
  } catch (e) {}
  return vods;
}
async function cgApiList(channel, page) {
  // 频道翻页：加密 API（api2），真分页，pagecount 取 total_pages。
  // browse（全部）走 /api/v1/dramas，其他频道走 channels。
  const path = channel === 'browse'
    ? '/api/v1/dramas?page=' + page
    : '/api/v1/channels/' + encodeURIComponent(channel) + '?page=' + page;
  let d = null;
  try { d = await cgApiPost(path); } catch (e) { return null; }
  if (!d || !Array.isArray(d.items) || !d.items.length) return null;
  const vods = [];
  const seen = new Set();
  for (const item of d.items) {
    if (!item || typeof item !== 'object') continue;
    const title = item.title, slug = item.slug;
    if (!title || typeof title !== 'string' || !slug || typeof slug !== 'string' || seen.has(slug)) continue;
    seen.add(slug);
    let pic = '';
    const cov = item.cover;
    if (cov) {
      const u = (typeof cov === 'object' ? (cov.url || cov.fallback_url) : cov);
      if (u && typeof u === 'string') pic = cgProxyPic(u);
    }
    const eps = item.total_episode_count || item.published_episode_count || item.latest_episode_number;
    vods.push({ vod_id: 'chengguo:' + slug, vod_name: title, vod_pic: pic, vod_remarks: eps ? (eps + '集') : '' });
  }
  if (!vods.length) return null;
  const pg = d.pagination || {};
  const totalPages = (typeof pg.total_pages === 'number' && pg.total_pages) ? pg.total_pages : (page + 1);
  return { list: vods, hasMore: page < totalPages, pagecount: totalPages };
}
const cg = {
  cats: CG_CATS,
  async list(cat, page) {
    const ch = cat || 'yuanchuang';
    // 首页推荐 / 排行榜：站方 /home、/rank 路由已 404，走 /api/v1/home（单页，无翻页）。
    if (ch === 'home' || ch === 'rank') {
      if (page > 1) return { list: [], hasMore: false, pagecount: 1 };
      const d = await cgApiPost('/api/v1/home');
      if (d) {
        const pool = [];
        if (ch === 'rank') {
          if (d.hot && Array.isArray(d.hot.items)) pool.push(...d.hot.items);
        } else {
          if (d.featured && Array.isArray(d.featured.items)) pool.push(...d.featured.items);
          if (d.freshest && Array.isArray(d.freshest.items)) pool.push(...d.freshest.items);
          if (Array.isArray(d.channel_sections)) for (const s of d.channel_sections) if (s && Array.isArray(s.items)) pool.push(...s.items);
        }
        const vods = [], seen = new Set();
        for (const item of pool) {
          if (!item || typeof item !== 'object') continue;
          const title = item.title, slug = item.slug;
          if (!title || typeof title !== 'string' || !slug || typeof slug !== 'string' || seen.has(slug)) continue;
          seen.add(slug);
          let pic = '';
          const cov = item.cover;
          if (cov) { const u = (typeof cov === 'object' ? (cov.url || cov.fallback_url) : cov); if (u && typeof u === 'string') pic = cgProxyPic(u); }
          const eps = item.total_episode_count || item.published_episode_count || item.latest_episode_number;
          vods.push({ vod_id: 'chengguo:' + slug, vod_name: title, vod_pic: pic, vod_remarks: eps ? (eps + '集') : '' });
        }
        if (vods.length) return { list: vods, hasMore: false, pagecount: 1 };
      }
      // API 不通时回落首页 HTML 解析（首页推荐与排行榜都在首页 NUXT_DATA 里）。
      const html = await httpGet(CG_SITE + '/', cgHeaders());
      const list = cgParseList(html);
      return { list, hasMore: false, pagecount: 1 };
    }
    // p1 也优先加密 API（真分页）；API 不通时 p1 回落频道 HTML 页，p2+ 回空。
    const r = await cgApiList(ch, page);
    if (r) return r;
    if (page > 1) return { list: [], hasMore: false };
    const html = await httpGet(CG_SITE + '/' + ch, cgHeaders());
    const list = cgParseList(html);
    return { list, hasMore: list.length >= 12 };
  },
  async search(wd) {
    const html = await httpGet(CG_SITE + '/search?q=' + encodeURIComponent(wd), cgHeaders());
    return cgParseList(html);
  },
  async detail(slug) {
    const html = await httpGet(CG_SITE + '/drama/' + encodeURIComponent(slug), cgHeaders());
    if (!html) return null;
    let name = '';
    const tm = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (tm) name = clean(tm[1]);
    if (!name) { const t2 = html.match(/<title>([^<]+)<\/title>/i); if (t2) name = t2[1].split('-')[0].trim(); }
    let desc = '';
    const dm = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
    if (dm) desc = dm[1].trim();
    let pic = '';
    const pm = html.match(/(?:z-image-loader-url|data-cover-fb|data-src|src)="([^"]+)"/i);
    if (pm) pic = cgProxyPic(pm[1]);
    // 2026-11-16：先从 __NUXT_DATA__ 取 total_episode_count 合成全集
    // （独立版同款；详情页 /play/ 链接可能缺失），再用页内 /play/ 链接补集名。
    let total = 0;
    const nm = html.match(/<script[^>]+id=["']__NUXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/);
    if (nm) {
      try {
        const arr = JSON.parse(nm[1].trim());
        for (const item of arr) {
          if (item && typeof item === 'object' && ('total_episode_count' in item)) {
            const v = cgResolve(arr, item.total_episode_count);
            if (typeof v === 'number' && v > 0) { total = v; break; }
          }
        }
      } catch (e) {}
    }
    const labels = {};
    const re = new RegExp('<a\\b[^>]*href="/play/' + slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/(\\d+)"[^>]*>([\\s\\S]*?)</a>', 'gi');
    let m;
    while ((m = re.exec(html))) {
      const n = parseInt(m[1], 10);
      if (n > 0 && !labels[n]) labels[n] = clean(m[2]) || ('第' + n + '集');
    }
    const keys = Object.keys(labels).map(Number).sort((a, b) => a - b);
    const maxEp = total > 0 ? total : (keys.length ? keys[keys.length - 1] : 0);
    if (!maxEp) return null;
    const eps = [];
    for (let n = 1; n <= maxEp; n++) {
      eps.push({ no: n, name: labels[n] || ('第' + n + '集'), url: 'chengguo://' + slug + '/' + n });
    }
    return { name: name || slug, pic, desc, eps };
  },
  async play(slug, no) {
    const html = await httpGet(CG_SITE + '/play/' + encodeURIComponent(slug) + '/' + no, cgHeaders());
    if (!html) return '';
    // 2026-11-16：页内 m3u8 藏在 __NUXT_DATA__ 里（JSON 转义形态），独立版
    // 同款解析；旧正则抠不到转义 URL 恒回空。
    let url = '';
    const nm = html.match(/<script[^>]+id=["']__NUXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/);
    if (nm) {
      try {
        const arr = JSON.parse(nm[1].trim());
        for (const v of arr) {
          if (typeof v === 'string' && v.indexOf('.m3u8') >= 0 && v.indexOf('http') === 0) {
            url = v.replace(/\\u002[fF]/g, '/').replace(/\\\//g, '/');
            break;
          }
        }
      } catch (e) {}
    }
    if (!url) {
      const clean = html.replace(/\\u0026/g, '&').replace(/\\u002F/g, '/').replace(/\\\//g, '/');
      const m = clean.match(/https?:\/\/[^\s"'\\]{10,300}\.m3u8[^\s"'\\]{0,200}/i);
      if (m) url = m[0];
    }
    if (!url) return '';
    // 媒体 host 疑似在用户网络侧被拦（独立版橙果同因），走 javsb-relay 中转。
    const relay = await cgRelayM3u8(url);
    return relay || url;
  },
};


/* ================= 91成人短剧（91crdjai.com，移植自独立版 91duanju.js） ================= */
const JY_HOST = 'https://91crdjai.com';
const JY_FETCH = 'https://duanju91-fetch.li768435813.workers.dev';
const JY_BAGUA = 'https://bagua-img-proxy.li768435813.workers.dev';
const JY_HG = 'https://huangguo-cover.li768435813.workers.dev';
const JY_RELAY = 'https://javsb-relay.li768435813.workers.dev/';
function jyHeaders(referer) {
  return { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9', 'Referer': referer || JY_HOST + '/' };
}
function jyProxyCover(url) {
  const u = String(url || '').trim();
  if (!u || !u.startsWith('http')) return u;
  // 2026-12-05 封面图床再迁 pic.adjykj.com（同 AES 加密），51chigua Worker 实测可解；
  // huangguo-cover 白名单无 adjykj 回 403、bagua 回 400。故 pic.* 全走 51chigua。
  if (/pic\.[a-z0-9]+\.(cn|com)/i.test(u)) return 'https://duanju91-cover.li768435813.workers.dev/img?url=' + encodeURIComponent(u);
  return JY_BAGUA + '/img?url=' + encodeURIComponent(u);
}
function jyIsRealPage(text) {
  if (!text || text.length < 100) return false;
  try {
    const j = JSON.parse(text);
    if (j && typeof j === 'object') {
      if (typeof j.type === 'string' && j.type.includes('developers.cloudflare.com')) return false;
      if (j.status != null || j.data != null || j.items != null) return true;
      return false;
    }
  } catch (e) {}
  if (text.length < 500) return false;
  if (/error code:|Just a moment/i.test(text)) return false;
  const tm = text.match(/<title>([\s\S]*?)<\/title>/i);
  if (tm && /^(Page not found|Attention Required|Error)/i.test(tm[1].trim())) return false;
  if (text.indexOf('<a ') < 0 && text.indexOf('<a>') < 0) return false;
  return true;
}
async function jyFetchHtml(url, referer) {
  if (JY_FETCH) {
    try {
      const r = await req.get(JY_FETCH + '/?u=' + encodeURIComponent(url), { headers: jyHeaders(referer), timeout: 20000 });
      const html = String((r && r.data) || '');
      if (jyIsRealPage(html)) return html;
    } catch (e) {}
  }
  try {
    const r = await req.get(url, { headers: jyHeaders(referer), timeout: 20000 });
    return String((r && r.data) || '');
  } catch (e) { return ''; }
}
async function jyPostJson(url, postHeaders) {
  if (JY_FETCH) {
    try {
      const r = await req.post(JY_FETCH + '/?u=' + encodeURIComponent(url), {}, { headers: postHeaders, timeout: 15000 });
      const raw = String((r && r.data) || '');
      if (jyIsRealPage(raw)) {
        const j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
        if (j && typeof j === 'object') return j;
      }
    } catch (e) {}
  }
  try {
    const r = await req.post(url, {}, { headers: postHeaders, timeout: 15000 });
    return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  } catch (e) { return null; }
}
function jyParseList(html) {
  const items = [];
  if (!html) return items;
  const seen = {};
  const cardRe = /<a[^>]*\bclass\s*=\s*["'][^"']*\bcard\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = cardRe.exec(html))) {
    const tag = m[0], block = m[1];
    const hm = tag.match(/href\s*=\s*["']([^"']+)["']/i);
    if (!hm) continue;
    let p = String(hm[1]).trim();
    try { p = new URL(p, JY_HOST).pathname; } catch (e) {}
    const seg = p.split('/').filter(Boolean);
    if (seg.length < 2) continue;
    const channel = seg[0], vid = seg[1];
    if (seen[vid]) continue;
    let title = '';
    for (const attr of ['data-track-item-name', 'alt', 'title']) {
      const tm = (tag + block).match(new RegExp(attr + '\\s*=\\s*["\']([^"\']*)["\']', 'i'));
      if (tm && String(tm[1]).trim()) { title = String(tm[1]).trim(); break; }
    }
    if (!title) {
      const tm = block.match(/<span[^>]*class="[^"]*p-title[^"]*"[^>]*>([\s\S]*?)<\/span>/);
      if (tm) title = String(tm[1]).replace(/<[^>]+>/g, '').trim();
    }
    if (!title) title = vid;
    let cover = '';
    for (const attr of ['data-original', 'data-src', 'data-echo', 'data-url']) {
      const im = block.match(new RegExp(attr + '\\s*=\\s*["\']([^"\']+)["\']', 'i'));
      if (im) { cover = String(im[1]).trim(); break; }
    }
    if (!cover) {
      const im = block.match(/<img[^>]*?(?<![\w-])src\s*=\s*["']([^"']+)["']/i);
      if (im) cover = String(im[1]).trim();
    }
    const low = cover.toLowerCase();
    if (['data:', 'load.gif', 'loading.gif', 'placeholder'].some((b) => low.includes(b))) cover = '';
    if (cover.startsWith('//')) cover = 'https:' + cover;
    else if (cover.startsWith('/')) cover = JY_HOST + cover;
    let remarks = '';
    const rm = block.match(/<span[^>]*class="[^"]*(?:badge|eps-flag)[^"]*"[^>]*>([\s\S]*?)<\/span>/);
    if (rm) remarks = String(rm[1]).replace(/<[^>]+>/g, '').trim();
    seen[vid] = 1;
    items.push({ vod_id: 'jiuyi:' + channel + '|' + p, vod_name: title, vod_pic: jyProxyCover(cover), vod_remarks: remarks });
  }
  return items;
}
async function jyRelayM3u8(m3u8Url) {
  if (!/\.m3u8/i.test(m3u8Url)) return '';
  try {
    const relayUrl = JY_RELAY + 'hls?url=' + encodeURIComponent(m3u8Url);
    const r = await req.get(relayUrl, { headers: jyHeaders(''), timeout: 15000 });
    if (String((r && r.data) || '').includes('#EXTM3U')) return relayUrl;
  } catch (e) {}
  return '';
}
const JY_CATS = [
  { type_id: 'duanju', type_name: '成人短剧' },
  { type_id: 'manju', type_name: '成人漫剧' },
  { type_id: 'zhenrenju', type_name: '真人剧' },
  { type_id: 'shipin', type_name: '成人视频' },
  { type_id: 'paihang', type_name: '热播榜' },
  { type_id: 'biaoqian', type_name: '标签榜' },
  { type_id: 'biaoqian/ntr', type_name: 'NTR' },
  { type_id: 'biaoqian/fancha', type_name: '反差' },
  { type_id: 'biaoqian/cabian', type_name: '擦边' },
];
const jy = {
  cats: JY_CATS,
  async list(cat, page) {
    const tid = cat || 'duanju';
    const url = page > 1 ? JY_HOST + '/' + tid + '/page/' + page + '/' : JY_HOST + '/' + tid + '/';
    const html = await jyFetchHtml(url, JY_HOST + '/');
    const list = jyParseList(html);
    let pagecount = page + (list.length ? 1 : 0);
    let mx = 1;
    const re = /\/page\/(\d+)\//g;
    let mm;
    while ((mm = re.exec(html))) { const v = parseInt(mm[1], 10); if (v > mx) mx = v; }
    if (mx > 1) pagecount = mx;
    return { list, hasMore: page < pagecount, pagecount };
  },
  async search(wd) {
    if (!wd) return [];
    const html = await jyFetchHtml(JY_HOST + '/search/?q=' + encodeURIComponent(wd));
    return jyParseList(html);
  },
  async detail(vid) {
    // vid 形如 duanju|/duanju/123-title/
    let path = String(vid || '');
    const bar = path.indexOf('|');
    if (bar >= 0) path = path.slice(bar + 1);
    const url = path.startsWith('http') ? path : JY_HOST + path;
    const html = await jyFetchHtml(url, JY_HOST + '/');
    if (!html) return null;
    let title = '';
    let tm = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    if (tm) title = String(tm[1]).replace(/<[^>]+>/g, '').trim();
    if (!title) { tm = html.match(/<title>([\s\S]*?)<\/title>/); if (tm) title = String(tm[1]).split(/[-_|]/)[0].trim(); }
    let pic = '';
    for (const attr of ['data-original', 'data-src', 'data-echo', 'data-url']) {
      const pm = html.match(new RegExp(attr + '\\s*=\\s*["\']([^"\']+\\.(?:jpg|jpeg|png|webp)[^"\']*)["\']', 'i'));
      if (pm) { pic = String(pm[1]).trim(); break; }
    }
    if (!pic) { const pm = html.match(/<meta[^>]+og:image[^>]+content=["']([^"']+)["']/i); if (pm) pic = String(pm[1]).trim(); }
    if (pic.startsWith('//')) pic = 'https:' + pic;
    else if (pic.startsWith('/')) pic = JY_HOST + pic;
    let intro = '';
    for (const pat of [/<meta[^>]+og:description[^>]+content=["']([^"']*)["']/i, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i]) {
      const im = html.match(pat);
      if (im && String(im[1]).trim()) { intro = String(im[1]).trim(); break; }
    }
    const eps = [];
    const seen = {};
    const basePath = path.replace(/\/$/, '');
    const epRe = /href=["']([^"']+)["'][^>]*>\s*(\d+)\s*</g;
    let em;
    while ((em = epRe.exec(html))) {
      let href = String(em[1]).trim();
      const epNo = String(em[2]).trim();
      if (basePath && href.includes(basePath)) {
        if (href.startsWith('/')) href = JY_HOST + href;
        if (seen[href]) continue;
        seen[href] = 1;
        eps.push({ no: parseInt(epNo, 10) || eps.length + 1, name: '第' + epNo + '集', url: 'jiuyi://' + href.replace(/^https?:\/\/[^/]+/, '') });
      }
    }
    if (!eps.length) {
      const pmRe = /href=["']([^"']*(?:\/play\/|-\d+-\d+\.html)[^"']*)["']/g;
      while ((em = pmRe.exec(html))) {
        let href = String(em[1]).trim();
        if (href.startsWith('/')) href = JY_HOST + href;
        else if (!href.startsWith('http')) continue;
        if (seen[href]) continue;
        seen[href] = 1;
        eps.push({ no: eps.length + 1, name: '播放', url: 'jiuyi://' + href.replace(/^https?:\/\/[^/]+/, '') });
      }
    }
    if (!eps.length) return null;
    return { name: title || vid, pic: jyProxyCover(pic), desc: intro, eps };
  },
  async play(vid, no) {
    // vid 是剧页面路径（parseEpToken 已把末段集号拆成 no），如 /duanju/123-title，
    // 集号须拼回去：/duanju/123-title/1/，否则 playback 正则认不出 series/ep。
    let raw = String(vid || '');
    if (!raw.startsWith('http')) raw = JY_HOST + (raw.startsWith('/') ? raw : '/' + raw);
    if (no && !/\/\d+\/?$/.test(raw)) raw = raw.replace(/\/$/, '') + '/' + no + '/';
    if (/\.(m3u8|mp4|flv|ts)(\?|$)/i.test(raw)) {
      if (/\.m3u8/i.test(raw) && JY_FETCH) return JY_FETCH + '/playlist.m3u8?u=' + encodeURIComponent(raw);
      const relay = await jyRelayM3u8(raw);
      return relay || raw;
    }
    const apiM = raw.match(/\/[^/]+\/(\d+)-[^/]+\/(\d+)\/?/);
    if (apiM && JY_FETCH) return JY_FETCH + '/play.m3u8?series=' + apiM[1] + '&ep=' + apiM[2];
    if (apiM) {
      const apiUrl = JY_HOST + '/api/videos/' + apiM[1] + '/episodes/' + apiM[2] + '/playback';
      const j = await jyPostJson(apiUrl, { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA, Referer: raw });
      const main = j && j.status === 1 && j.data && j.data.streams && j.data.streams.main;
      if (main) {
        let m3u8Url = String(main).replace(/\\u0026/g, '&');
        if (m3u8Url.startsWith('//')) m3u8Url = 'https:' + m3u8Url;
        if (/\.m3u8/i.test(m3u8Url) && JY_FETCH) return JY_FETCH + '/playlist.m3u8?u=' + encodeURIComponent(m3u8Url);
        const relay = await jyRelayM3u8(m3u8Url);
        return relay || m3u8Url;
      }
    }
    const html = await jyFetchHtml(raw, JY_HOST + '/');
    if (!html) return '';
    let m3u8Url = '';
    let m = html.match(/"current"\s*:\s*\{[^{}]*"src"\s*:\s*"([^"]+)"/);
    if (m) m3u8Url = m[1].replace(/\\\//g, '/').replace(/\\u0026/g, '&');
    if (!m3u8Url) {
      const um = html.match(/(https?:\/\/[^\s"'<>\\]+?\.(?:m3u8|mp4)[^\s"'<>\\]*)/);
      if (um) m3u8Url = um[1];
    }
    if (!m3u8Url) return '';
    if (m3u8Url.startsWith('//')) m3u8Url = 'https:' + m3u8Url;
    else if (m3u8Url.startsWith('/')) m3u8Url = JY_HOST + m3u8Url;
    if (/\.m3u8/i.test(m3u8Url) && JY_FETCH) return JY_FETCH + '/playlist.m3u8?u=' + encodeURIComponent(m3u8Url);
    const relay = await jyRelayM3u8(m3u8Url);
    return relay || m3u8Url;
  },
};


/* ================= 黄果短剧（huangguoai.com，移植自独立版 huangguo.js） ================= */
const HG_HOST = 'https://huangguoai.com';
const HG_IMG = 'https://51chigua.li768435813.workers.dev/img?url=';
const HG_RELAY = 'https://duanju91-fetch.li768435813.workers.dev/';
function hgHeaders(referer) {
  return { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9', 'Referer': referer || HG_HOST + '/' };
}
function hgAbsUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (u.startsWith('//')) return 'https:' + u;
  if (u.startsWith('/')) return HG_HOST + u;
  return u;
}
function hgProxyCover(u) {
  const abs = hgAbsUrl(u);
  if (!abs) return '';
  if (/workers\.dev/i.test(abs)) return abs;
  if (/pic\.[a-z0-9]+\.(cn|com)/i.test(abs)) return HG_IMG + encodeURIComponent(abs);
  return abs;
}
function hgStripTags(v) { return String(v || '').replace(/<[^>]*>/g, '').trim(); }
function hgDecodeEnt(v) {
  return String(v || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
}
async function hgGetHtml(url, referer) {
  try {
    const r = await req.get(url, { headers: hgHeaders(referer), timeout: 20000 });
    const d = r && r.data;
    if (typeof d === 'string') return d;
    if (d == null) return '';
    return String(d);
  } catch (e) { return ''; }
}
async function hgGetJson(url) {
  try {
    const r = await req.get(url, { headers: { ...hgHeaders(), Accept: 'application/json, text/plain, */*' }, timeout: 20000 });
    const d = r && r.data;
    if (d == null) return null;
    if (typeof d === 'object') return d;
    try { return JSON.parse(String(d)); } catch (e) { return null; }
  } catch (e) { return null; }
}
function hgMetaContent(html, name) {
  if (!html) return '';
  let m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + name + '["\'][^>]*content=["\']([^"\']*)["\']', 'i'));
  if (m) return hgDecodeEnt(m[1]).trim();
  m = html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']', 'i'));
  return m ? hgDecodeEnt(m[1]).trim() : '';
}
function hgParseInitialData(html) {
  if (!html) return null;
  const m = html.match(/id="videoInitialData"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
}
function hgExtractTrackId(block) {
  let m = block.match(/data-track-id="(\d+)"/);
  if (m) return m[1];
  m = block.match(/href="[^"]*\/(?:video|detail)\/(\d+)\/?"/);
  return m ? m[1] : '';
}
function hgCleanTitle(v) { return hgStripTags(String(v || '').replace(/<span\b[^>]*\bsr-only\b[^>]*>[\s\S]*?<\/span>/gi, '')); }
function hgExtractCardTitle(block) {
  let m = block.match(/data-track-title="([^"]*)"/);
  if (m) return hgDecodeEnt(m[1]).trim();
  m = block.match(/hg-(?:drama-card|rank-item)__title[^>]*>([\s\S]*?)<\/(?:a|h2)>/);
  if (m) { const t = hgCleanTitle(m[1]); if (t) return t; }
  m = block.match(/<a[^>]+href="[^"]*\/(?:video|detail)\/\d+\/?"[^>]*>([\s\S]*?)<\/a>/);
  return m ? hgCleanTitle(m[1]) : '';
}
function hgParseCardBlock(block) {
  const id = hgExtractTrackId(block);
  if (!id) return null;
  const imgM = block.match(/data-src="([^"]+)"/) || block.match(/src="([^"]+)"/);
  const title = hgExtractCardTitle(block);
  if (!title) return null;
  const epBaseM = block.match(/data-ep-base="([^"]*)"/);
  const epSpanM = block.match(/hg-drama-card__episode[^>]*>([\s\S]*?)<\/span>/);
  const scoreSpanM = block.match(/hg-drama-card__score[^>]*>([\s\S]*?)<\/span>/);
  const epBase = epBaseM ? hgDecodeEnt(epBaseM[1]).trim() : (epSpanM ? hgStripTags(epSpanM[1]) : '');
  const score = scoreSpanM ? hgStripTags(scoreSpanM[1]) : '';
  const remarks = epBase && score ? epBase + ' · ' + score : (epBase || score);
  return { vod_id: 'huangguo:' + id, vod_name: title, vod_pic: hgProxyCover(imgM ? imgM[1] : ''), vod_remarks: remarks };
}
function hgParseCards(html, parseAll) {
  const out = [];
  const seen = new Set();
  if (!html) return out;
  const gridRe = /<div\s+class="[^"]*\bhg-card-grid\b[^"]*"[^>]*>/g;
  const starts = [];
  let m;
  while ((m = gridRe.exec(html)) !== null) starts.push(m.index + m[0].length);
  if (!starts.length) return out;
  const n = parseAll ? starts.length : Math.min(1, starts.length);
  for (let i = 0; i < n; i++) {
    const segEnd = i + 1 < starts.length ? starts[i + 1] : html.length;
    const seg = html.slice(starts[i], segEnd);
    const cardRe = /<div\s+class="[^"]*\bhg-drama-card\b[^"]*"[^>]*>/g;
    const cstarts = [];
    let cm;
    while ((cm = cardRe.exec(seg)) !== null) cstarts.push(cm.index);
    for (let j = 0; j < cstarts.length; j++) {
      const cEnd = j + 1 < cstarts.length ? cstarts[j + 1] : seg.length;
      try {
        const card = hgParseCardBlock(seg.slice(cstarts[j], cEnd));
        if (!card || seen.has(card.vod_id)) continue;
        seen.add(card.vod_id);
        out.push(card);
      } catch (e) {}
    }
  }
  return out;
}
function hgParseRankList(html) {
  const out = [];
  const seen = new Set();
  if (!html) return out;
  const listM = html.match(/<div\s+class="[^"]*\bhg-rank-list\b[^"]*"[^>]*>/);
  const body = html.slice(listM ? listM.index + listM[0].length : 0);
  const itemRe = /<div\s+class="[^"]*\bhg-rank-item\b[^"]*"[^>]*>/g;
  const starts = [];
  let m;
  while ((m = itemRe.exec(body)) !== null) starts.push(m.index);
  for (let i = 0; i < starts.length; i++) {
    const seg = body.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : body.length);
    try {
      const id = hgExtractTrackId(seg);
      if (!id || seen.has(id)) continue;
      const imgM = seg.match(/data-src="([^"]+)"/) || seg.match(/src="([^"]+)"/);
      const title = hgExtractCardTitle(seg);
      if (!title) continue;
      seen.add(id);
      const tagsM = seg.match(/hg-rank-item__tags[^>]*>([\s\S]*?)<\/div>/);
      out.push({ vod_id: 'huangguo:' + id, vod_name: title, vod_pic: hgProxyCover(imgM ? imgM[1] : ''), vod_remarks: tagsM ? hgStripTags(tagsM[1]) : '' });
    } catch (e) {}
  }
  return out;
}
function hgParseApiItem(item) {
  if (!item || !item.id) return null;
  const parts = [];
  const epCount = parseInt(item.episode_count, 10) || parseInt(item.total_episodes, 10) || 0;
  if (epCount > 0) parts.push((item.is_finished ? '全' : '更新至') + epCount + '集');
  if (item.score) parts.push(String(item.score) + '分');
  if (Array.isArray(item.tags) && item.tags.length) parts.push(item.tags.join('·'));
  return { vod_id: 'huangguo:' + String(item.id), vod_name: String(item.title || ''), vod_pic: hgProxyCover(item.cover || ''), vod_remarks: parts.join(' · ') };
}
async function hgRelayM3u8(m3u8Url) {
  if (!/\.m3u8/i.test(m3u8Url)) return '';
  try {
    const relayUrl = HG_RELAY + 'playlist.m3u8?u=' + encodeURIComponent(m3u8Url);
    const r = await req.get(relayUrl, { headers: { 'User-Agent': UA }, timeout: 15000 });
    const d = r && r.data;
    const text = typeof d === 'string' ? d : (d == null ? '' : String(d));
    if (text.includes('#EXTM3U')) return relayUrl;
  } catch (e) {}
  return '';
}
const HG_CATS = [
  { type_id: 'home', type_name: '首页' },
  { type_id: 'ai-duanju', type_name: 'AI成人短剧' },
  { type_id: 'ai-manju', type_name: 'AI成人漫剧' },
  { type_id: 'ranks/hot', type_name: '排行榜' },
  { type_id: 'topic:huangguoduanjuyuanchuang', type_name: '黄果原创爆款' },
  { type_id: 'topic:hot-aiduanju', type_name: '精品高分AI短剧' },
  { type_id: 'topic:luanlun-aiduanju', type_name: '家庭伦理AI短剧' },
  { type_id: 'topic:paranormal-aiduanju', type_name: '灵异诡事AI短剧' },
  { type_id: 'topic:xiaoyuan-qingcun', type_name: '校园青春AI短剧' },
  { type_id: 'topic:aimori-chongsheng', type_name: '末世重生AI短剧' },
  { type_id: 'topic:baihe-nvtong', type_name: '百合女同AI短剧' },
  { type_id: 'topic:xiangcun-aichengren', type_name: '田园乡村AI短剧' },
  { type_id: 'topic:gufen-wuxiachuanyue', type_name: '古风穿越AI短剧' },
  { type_id: 'topic:xianxia-qihuanyaoxiai', type_name: '仙侠奇幻AI短剧' },
  { type_id: 'topic:tiancai-nantong', type_name: '天菜男同AI短剧' },
  { type_id: 'topic:oumei-duanju', type_name: '欧美精选AI短剧' },
];
const hg = {
  cats: HG_CATS,
  async list(cat, page) {
    const tid = String(cat || 'home').replace(/^\//, '');
    if (tid === 'home') {
      if (page === 1) {
        const html = await hgGetHtml(HG_HOST + '/');
        const list = hgParseCards(html, true);
        return { list, hasMore: true, pagecount: 99 };
      }
      const hj = await hgGetJson(HG_HOST + '/api/videos/category/ai-duanju?page=' + (page - 1));
      if (hj && hj.data && Array.isArray(hj.data.items)) {
        const list = hj.data.items.map(d => hgParseApiItem(d)).filter(Boolean);
        const pages = parseInt(hj.data.pagination && hj.data.pagination.pages, 10);
        return { list, hasMore: page < (pages > 0 ? pages + 1 : page + 1), pagecount: pages > 0 ? pages + 1 : page + 1 };
      }
      return { list: [], hasMore: false, pagecount: page };
    }
    if (tid.indexOf('rank') !== -1) {
      const html = await hgGetHtml(HG_HOST + '/' + tid + '/');
      const list = hgParseRankList(html);
      return { list, hasMore: false, pagecount: 1 };
    }
    if (tid.indexOf('topic:') === 0) {
      const slug = tid.slice(6);
      const tj = await hgGetJson(HG_HOST + '/api/topics/' + slug + '?page=' + page);
      const vids = tj && tj.data && tj.data.videos;
      if (vids && Array.isArray(vids.items)) {
        const list = vids.items.map(d => hgParseApiItem(d)).filter(Boolean);
        const pages = parseInt(vids.pagination && vids.pagination.pages, 10);
        return { list, hasMore: page < (pages > 0 ? pages : page + 1), pagecount: pages > 0 ? pages : page + 1 };
      }
      return { list: [], hasMore: false, pagecount: 1 };
    }
    const json = await hgGetJson(HG_HOST + '/api/videos/category/' + tid + '?page=' + page);
    if (json && json.data && Array.isArray(json.data.items)) {
      const list = json.data.items.map(d => hgParseApiItem(d)).filter(Boolean);
      const pages = parseInt(json.data.pagination && json.data.pagination.pages, 10);
      return { list, hasMore: page < (pages > 0 ? pages : page + 1), pagecount: pages > 0 ? pages : page + 1 };
    }
    const html = await hgGetHtml(HG_HOST + '/' + tid + '/' + (page > 1 ? page + '/' : ''));
    const list = hgParseCards(html, false);
    return { list, hasMore: list.length >= 30, pagecount: list.length < 30 ? page : page + 1 };
  },
  async search(wd) {
    if (!wd) return [];
    const html = await hgGetHtml(HG_HOST + '/search/video/' + encodeURIComponent(wd) + '/');
    return hgParseCards(html, false);
  },
  async detail(vid) {
    let id = String(vid || '').trim();
    const bar = id.indexOf(':');
    if (bar >= 0) id = id.slice(bar + 1);
    if (!id) return null;
    const pageUrl = HG_HOST + '/video/' + id + '/';
    const html = await hgGetHtml(pageUrl);
    if (!html) return null;
    const j = hgParseInitialData(html);
    let title = j && j.title ? String(j.title).trim() : '';
    if (!title) title = hgMetaContent(html, 'og:title').replace(/\s*-\s*黄果短剧\s*$/, '');
    let pic = (j && (j.coverSrc || j.posterSrc)) || '';
    if (!pic) pic = hgMetaContent(html, 'og:image');
    const content = (j && j.description) || hgMetaContent(html, 'og:description');
    const epMap = new Map();
    const aRe = /<a\b[^>]*class="[^"]*\bhg-web-play__ep\b[^"]*"[^>]*>/g;
    let am;
    while ((am = aRe.exec(html)) !== null) {
      const tag = am[0];
      const hrefM = tag.match(/href="([^"]+)"/);
      const epM = tag.match(/data-ep-id="(\d+)"/);
      if (!hrefM || !epM) continue;
      epMap.set(parseInt(epM[1], 10), hgAbsUrl(hrefM[1]));
    }
    let maxEp = 0;
    for (const n of epMap.keys()) if (n > maxEp) maxEp = n;
    const srcKeys = j && j.epPlaySrcs ? Object.keys(j.epPlaySrcs) : [];
    for (const k of srcKeys) { const n = parseInt(k, 10); if (n > maxEp) maxEp = n; }
    const trackKeys = j && j.trackingEpisodes ? Object.keys(j.trackingEpisodes) : [];
    for (const k of trackKeys) { const n = parseInt(k, 10); if (n > maxEp) maxEp = n; }
    if (maxEp < 1) maxEp = 1;
    if (!epMap.has(1)) epMap.set(1, pageUrl);
    for (let n = 2; n <= maxEp; n++) {
      if (!epMap.has(n)) epMap.set(n, HG_HOST + '/video/' + id + '/ep-' + n + '/');
    }
    const eps = [...epMap.entries()].sort((a, b) => a[0] - b[0]);
    return { name: title || ('黄果短剧 ' + id), pic: hgProxyCover(pic), desc: content, eps: eps.map(([n, u]) => ({ no: n, name: '第' + n + '集', url: 'huangguo://' + u.replace(/^https?:\/\/[^/]+/, '') })) };
  },
  async play(vid, no) {
    // vid 是集页面路径，如 /video/123/ 或 /video/123/ep-2/
    let raw = String(vid || '');
    if (!raw.startsWith('http')) raw = HG_HOST + (raw.startsWith('/') ? raw : '/' + raw);
    if (no && !/\/ep-\d+\/?$/.test(raw) && !/\/video\/\d+\/ep-/.test(raw)) {
      const m0 = raw.match(/\/video\/(\d+)\/?$/);
      if (m0 && no > 1) raw = HG_HOST + '/video/' + m0[1] + '/ep-' + no + '/';
    }
    // 第 1 集路径是 /video/<id>/，playback 正则要求尾斜杠；parseEpToken 去尾斜杠后
    // raw 丢了尾斜杠，在此补回，否则正则认不出、播放接口走不到。
    if (/\/video\/\d+$/.test(raw)) raw += '/';
    const pageUrl = raw;
    let url = '';
    try {
      const m = pageUrl.match(/\/video\/(\d+)\/(?:ep-(\d+)\/)?/);
      if (m) {
        const v = m[1];
        const ep = m[2] ? parseInt(m[2], 10) : 1;
        const apiUrl = HG_HOST + '/api/videos/' + v + '/episodes/' + ep + '/playback';
        const res = await req.post(apiUrl, '{}', {
          headers: { ...hgHeaders(), 'Content-Type': 'application/json', Accept: 'application/json, text/plain, */*', Referer: HG_HOST + '/video/' + v + '/' },
          timeout: 15000,
        });
        let d = res && res.data;
        if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = null; } }
        const main = d && d.data && d.data.streams && d.data.streams.main;
        if (typeof main === 'string' && main) url = main.replace(/\\u0026/g, '&').replace(/\\\//g, '/').trim();
      }
    } catch (e) {}
    if (!url) {
      try {
        const html = await hgGetHtml(pageUrl, HG_HOST + '/');
        const j = hgParseInitialData(html);
        if (j) url = j.videoSrc || (j.epPlaySrcs && j.ep ? j.epPlaySrcs[String(j.ep)] : '') || j.previewSrc || j.videoSrcHevc || '';
        if (!url) { const m2 = html.match(/"videoSrc"\s*:\s*"([^"]+)"/); if (m2) url = m2[1]; }
        url = String(url || '').replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/&amp;/g, '&').trim();
      } catch (e) {}
    }
    if (!/^https?:\/\//i.test(url)) return '';
    const relay = await hgRelayM3u8(url);
    return relay || url;
  },
};


/* ================= 禁果短剧（jinguoduanju.app，移植自独立版 jinguo.js） ================= */
const JG_API = 'https://jinguoduanju.app';
const JG_FETCH = 'https://jinguo-fetch.li768435813.workers.dev';
const JG_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
let jgToken = '';
let jgDeviceId = '';
function jgT(v) { return String(v == null ? '' : v).trim(); }
function jgRandDevice() {
  const hex = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 32; i++) s += hex[(Math.random() * 16) | 0];
  return s;
}
function jgParseJsonBody(d) {
  if (d == null) return null;
  if (typeof d === 'object') return d;
  try { return JSON.parse(String(d)); } catch (e) { return null; }
}
async function jgRaceOk(jobs) {
  return new Promise((resolve) => {
    let pending = jobs.length;
    let done = false;
    if (!pending) { resolve(null); return; }
    jobs.forEach((pr) => {
      Promise.resolve(pr).then((v) => {
        if (done) return;
        if (v !== null && v !== undefined) { done = true; resolve(v); return; }
        pending -= 1;
        if (pending <= 0) resolve(null);
      }).catch(() => {
        if (done) return;
        pending -= 1;
        if (pending <= 0) resolve(null);
      });
    });
  });
}
async function jgPostVia(leg, path, body) {
  const base = leg === 1 ? JG_FETCH : JG_API;
  const headers = { 'Accept': 'application/json', 'Content-Type': 'application/json', 'User-Agent': JG_UA, 'Referer': JG_API + '/', 'Origin': JG_API };
  try {
    const r = await req.post(base + '/api/v1' + path, body, { headers, timeout: leg === 1 ? 12000 : 8000 });
    if (!r || r.status < 200 || r.status >= 300) return null;
    return jgParseJsonBody(r.data);
  } catch (e) { return null; }
}
async function jgGetVia(leg, path, query, token) {
  const base = leg === 1 ? JG_FETCH : JG_API;
  let url = base + '/api/v1' + path;
  const qs = Object.keys(query || {}).filter(k => query[k] != null && query[k] !== '').map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(query[k]))).join('&');
  if (qs) url += '?' + qs;
  const headers = { 'Accept': 'application/json', 'User-Agent': JG_UA, 'Referer': JG_API + '/', 'Origin': JG_API, 'Authorization': 'Bearer ' + token };
  try {
    const r = await req.get(url, { headers, timeout: leg === 1 ? 12000 : 8000 });
    if (!r) return null;
    if (r.status === 401) return '__HTTP401__';
    if (r.status < 200 || r.status >= 300) return null;
    return jgParseJsonBody(r.data);
  } catch (e) { return null; }
}
async function jgEnsureToken() {
  if (jgToken) return jgToken;
  if (!jgDeviceId) jgDeviceId = jgRandDevice();
  const body = { deviceId: 'h5:' + jgDeviceId, channelCode: '', attributionToken: '' };
  const d = await jgRaceOk([jgPostVia(0, '/auth/device', body), jgPostVia(1, '/auth/device', body)]);
  jgToken = d && d.token ? String(d.token) : '';
  if (!jgToken) throw new Error('设备登录失败');
  return jgToken;
}
async function jgApiGet(path, query) {
  await jgEnsureToken();
  const d = await jgRaceOk([jgGetVia(0, path, query, jgToken), jgGetVia(1, path, query, jgToken)]);
  if (d === '__HTTP401__' || (d && d.status === 401)) {
    jgToken = '';
    return jgApiGet(path, query);
  }
  return d;
}
const JG_CATS = [
  { type_id: 'heat', type_name: '热度' },
  { type_id: 'latest', type_name: '最新' },
  { type_id: 'landing', type_name: '首页推荐' },
  { type_id: 'nav_all', type_name: '全部' },
  { type_id: 'nav_original', type_name: '原创精品' },
  { type_id: 'nav_single', type_name: '单体作品' },
  { type_id: 'nav_anime', type_name: '动漫改编' },
  { type_id: 'nav_movie', type_name: '影视改编' },
  { type_id: 'len_multi', type_name: '多集' },
  { type_id: 'len_single', type_name: '单集' },
  { type_id: 'tag_mogai', type_name: '魔改' },
  { type_id: 'tag_dushi', type_name: '都市' },
  { type_id: 'tag_zhichang', type_name: '职场' },
  { type_id: 'tag_qihuan', type_name: '奇幻' },
  { type_id: 'tag_guzhuang', type_name: '古装' },
  { type_id: 'tag_dongman', type_name: '动漫' },
  { type_id: 'tag_tianchong', type_name: '甜宠' },
  { type_id: 'tag_nuelian', type_name: '虐恋' },
  { type_id: 'tag_chuanyue', type_name: '穿越' },
];
const JG_CAT_QUERY = {
  heat: { sort: 'heat' },
  latest: { sort: 'latest' },
  landing: null,
  nav_all: { sort: 'latest', navigationId: 2 },
  nav_original: { sort: 'latest', navigationId: 7 },
  nav_single: { sort: 'latest', navigationId: 3 },
  nav_anime: { sort: 'latest', navigationId: 6 },
  nav_movie: { sort: 'latest', navigationId: 5 },
  len_multi: { sort: 'latest', length: 'multi' },
  len_single: { sort: 'latest', length: 'single' },
  tag_mogai: { sort: 'latest', _tagFilter: '魔改' },
  tag_dushi: { sort: 'latest', _tagFilter: '都市' },
  tag_zhichang: { sort: 'latest', _tagFilter: '职场' },
  tag_qihuan: { sort: 'latest', _tagFilter: '奇幻' },
  tag_guzhuang: { sort: 'latest', _tagFilter: '古装' },
  tag_dongman: { sort: 'latest', _tagFilter: '动漫' },
  tag_tianchong: { sort: 'latest', _tagFilter: '甜宠' },
  tag_nuelian: { sort: 'latest', _tagFilter: '虐恋' },
  tag_chuanyue: { sort: 'latest', _tagFilter: '穿越' },
};
function jgToVod(it) {
  if (!it || !it.id) return null;
  let cover = it.coverUrl || it.cover || '';
  if (cover && !/^https?:\/\//i.test(cover)) cover = JG_API + (cover.startsWith('/') ? cover : '/' + cover);
  const ep = it.episodeCount || '';
  let remark = ep ? '全' + ep + '集' : '';
  const tags = Array.isArray(it.tags) ? it.tags.join(' · ') : '';
  if (tags) remark = remark ? remark + ' · ' + tags : tags;
  return { vod_id: 'jinguo:' + it.id, vod_name: jgT(it.title) || String(it.id), vod_pic: cover, vod_remarks: remark };
}
const jg = {
  cats: JG_CATS,
  async list(cat, page) {
    const tid = cat || 'latest';
    page = Math.max(1, parseInt(page, 10) || 1);
    if (tid === 'landing') {
      const data = await jgApiGet('/landing', {});
      const list = (data && data.dramas) || [];
      const PS = 24;
      const sliced = list.slice((page - 1) * PS, page * PS);
      return { list: sliced.map(jgToVod).filter(Boolean), hasMore: list.length > page * PS, pagecount: page };
    }
    const q = Object.assign({ sort: 'latest' }, JG_CAT_QUERY[tid] || { sort: 'latest' });
    const tagFilter = q._tagFilter || '';
    delete q._tagFilter;
    let list = await jgApiGet('/dramas', q);
    if (!Array.isArray(list)) list = [];
    if (tagFilter) list = list.filter(it => Array.isArray(it.tags) && it.tags.some(x => String(x) === tagFilter));
    const PS = 24;
    const sliced = list.slice((page - 1) * PS, page * PS);
    return { list: sliced.map(jgToVod).filter(Boolean), hasMore: list.length > page * PS, pagecount: list.length > page * PS ? page + 1 : page };
  },
  async search(wd) {
    if (!wd) return [];
    let list = await jgApiGet('/dramas', { sort: 'latest', q: wd });
    if (!Array.isArray(list)) list = [];
    return list.slice(0, 24).map(jgToVod).filter(Boolean);
  },
  async detail(vid) {
    let id = String(vid || '').trim();
    const bar = id.indexOf(':');
    if (bar >= 0) id = id.slice(bar + 1);
    if (!id) return null;
    const data = await jgApiGet('/dramas/' + encodeURIComponent(id), {});
    const drama = (data && data.drama) || {};
    const eps = (data && data.episodes) || [];
    let cover = drama.coverUrl || '';
    if (cover && !/^https?:\/\//i.test(cover)) cover = JG_API + (cover.startsWith('/') ? cover : '/' + cover);
    const tags = Array.isArray(drama.tags) ? drama.tags.join(' · ') : '';
    // 集链接用 jinguo://<dramaId>/<集号>@<episodeId>，parseEpToken 拆出 vid/no/clarity。
    const out = eps.map((ep, i) => {
      const n = ep.number || i + 1;
      const epId = ep.id || '';
      const title = jgT(ep.title || '第' + n + '集');
      return { no: n, name: title, url: 'jinguo://' + id + '/' + n + '@' + epId };
    });
    if (!out.length) out.push({ no: 1, name: '第1集', url: 'jinguo://' + id + '/1@' });
    return { name: jgT(drama.title) || id, pic: cover, desc: tags, eps: out };
  },
  async play(vid, no, clarity) {
    // vid=dramaId，no=集号，clarity=episodeId（@ 后段）。
    let episodeId = jgT(clarity);
    if (!episodeId) {
      const data = await jgApiGet('/dramas/' + encodeURIComponent(vid), {});
      const eps = (data && data.episodes) || [];
      for (const ep of eps) {
        if (String(ep.number) === String(no) || String(ep.id) === String(no)) { episodeId = jgT(ep.id); break; }
      }
      if (!episodeId && eps.length) episodeId = jgT(eps[0].id);
    }
    if (!episodeId) return '';
    const playData = await jgApiGet('/episodes/' + encodeURIComponent(episodeId) + '/play', {});
    return jgT(playData && playData.videoUrl);
  },
};


/* ================= 野果短剧（yeguodj.com，移植自独立版 yeguo.js） ================= */
const YG_API = 'https://yeguodj.com/api.php';
const YG_FETCH = 'https://yeguo-fetch.li768435813.workers.dev/api.php';
const YG_SITE = 'https://yeguodj.com';
const YG_BAGUA = 'https://bagua-img-proxy.li768435813.workers.dev';
const YG_51 = 'https://51chigua.li768435813.workers.dev';
const YG_RELAY = 'https://javsb-relay.li768435813.workers.dev/m3u8?u=';
function ygT(v) { return String(v == null ? '' : v).trim(); }
function ygAesDecrypt(b64) {
  const decipher = crypto.createDecipheriv('aes-128-cbc', Buffer.from('2acf7e91e9864673', 'utf8'), Buffer.from('1c29882d3ddfcfd6', 'utf8'));
  decipher.setAutoPadding(true);
  let plain = decipher.update(b64, 'base64', 'utf8');
  plain += decipher.final('utf8');
  return plain;
}
async function ygApiPostOnce(base, path, body) {
  const url = base + path;
  const r = await req.post(url, body || {}, {
    headers: { 'Accept': 'application/json, text/plain, */*', 'Content-Type': 'application/json', 'User-Agent': UA, 'Referer': YG_SITE + '/', 'Origin': YG_SITE },
    timeout: 20000,
  });
  let d = r && r.data;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) {} }
  if (!d || typeof d !== 'object') throw new Error('空响应: ' + path);
  if (typeof d.data === 'string' && d.data.length > 20) d.data = JSON.parse(ygAesDecrypt(d.data));
  return d;
}
async function ygApiPost(path, body) {
  // 直连优先，Worker 垫底（yeguo-fetch 站方拦 CF 出口，POST 一律 403）。
  const bases = [YG_API, YG_FETCH];
  let lastErr = null;
  for (const base of bases) {
    try { return await ygApiPostOnce(base, path, body); }
    catch (e) { lastErr = e; if (e && /解密失败/.test(String(e.message || ''))) throw e; }
  }
  throw lastErr || new Error('请求失败: ' + path);
}
function ygUnwrap(d) {
  if (!d) return {};
  const x = d.data != null ? d.data : d;
  if (x && x.data != null && typeof x.data === 'object') return x.data;
  return x;
}
function ygShrinkCover(u) {
  if (!u) return '';
  return 'https://images.weserv.nl/?url=' + encodeURIComponent(u) + '&w=400&q=75&output=jpg';
}
function ygProxiedCover(url) {
  url = ygT(url);
  if (!url) return '';
  if (/pic\.sugfew\.cn|pic\.jtzatly\.cn/i.test(url)) return ygShrinkCover(YG_BAGUA + '/img?url=' + encodeURIComponent(url));
  if (/pic\.nihmcl\.cn|pic\.hdhwqx\.cn|pic\.biacea\.cn|pic\.vojggi\.cn/i.test(url)) return ygShrinkCover(YG_51 + '/img?url=' + encodeURIComponent(url));
  return url;
}
function ygToVod(it) {
  if (!it) return null;
  const id = ygT(it.video_id != null ? it.video_id : it.id);
  if (!id || !/^\d+$/.test(id)) return null;
  const title = ygT(it.title || it.video_title || it.name);
  if (!title) return null;
  const ep = it.episode_count || it.episodes || '';
  const remark = ep ? '更新至' + ep + '集' : ygT(it.update_status || '');
  return { vod_id: 'yeguo:' + id, vod_name: title, vod_pic: ygProxiedCover(ygT(it.cover || it.cover_img || it.pic || '')), vod_remarks: remark };
}
function ygListFrom(data) {
  const inner = ygUnwrap({ data });
  const arr = (inner && inner.list) || (inner && inner.top_list) || (Array.isArray(inner) ? inner : []);
  const out = [];
  const seen = {};
  for (const it of arr) {
    const v = ygToVod(it);
    if (!v || seen[v.vod_id]) continue;
    seen[v.vod_id] = 1;
    out.push(v);
  }
  return out;
}
const YG_CATS = [
  { type_id: 'home', type_name: '首页推荐' },
  { type_id: 'rank', type_name: '排行榜' },
  { type_id: 'yuanchuang', type_name: '野果原创' },
  { type_id: 'zhenren', type_name: '真人短剧' },
  { type_id: 'mogai', type_name: '魔改漫剧' },
  { type_id: 'manju', type_name: '漫剧' },
  { type_id: 'aiduanju', type_name: 'AI短剧' },
  { type_id: 'wanghong', type_name: '网红改编' },
  { type_id: 'jinji', type_name: '禁忌伦理' },
  { type_id: 'zhichang', type_name: '职场反差' },
];
const yg = {
  cats: YG_CATS,
  async list(cat, page) {
    const id = cat || 'home';
    page = Math.max(1, parseInt(page, 10) || 1);
    let d;
    if (id === 'home') {
      if (page > 1) {
        d = await ygApiPost('/api/theater/exploreList', { page: page - 1, limit: 24 });
        const list = ygListFrom(d.data);
        return { list, hasMore: list.length >= 24, pagecount: list.length ? page + 1 : page };
      }
      d = await ygApiPost('/api/home/homePage', {});
      const inner = ygUnwrap(d);
      let list = (inner && inner.top_list) || [];
      const mods = (inner && inner.modules && inner.modules.list) || [];
      for (const m of mods) {
        if (m && Array.isArray(m.list)) list = list.concat(m.list);
        else if (m && (m.video_id || m.id)) list.push(m);
      }
      return { list: ygListFrom({ list }), hasMore: true, pagecount: page + 1 };
    } else if (id === 'rank') {
      d = await ygApiPost('/api/theater/videoRank', { page, limit: 24 });
    } else if (id === 'yuanchuang') {
      d = await ygApiPost('/api/theater/exploreList', { page, limit: 24, theme: 7 });
    } else if (id === 'zhenren') {
      d = await ygApiPost('/api/theater/exploreList', { page, limit: 24, theme: 8 });
    } else if (id === 'mogai') {
      d = await ygApiPost('/api/theater/exploreList', { page, limit: 24, theme: 9 });
    } else if (id === 'wanghong') {
      d = await ygApiPost('/api/theater/exploreList', { page, limit: 24, theme: 10 });
    } else if (id === 'jinji') {
      d = await ygApiPost('/api/theater/exploreList', { page, limit: 24, setting: 23 });
    } else if (id === 'zhichang') {
      d = await ygApiPost('/api/theater/exploreList', { page, limit: 24, setting: 24 });
    } else {
      d = await ygApiPost('/api/theater/exploreList', { page, limit: 24 });
    }
    const list = ygListFrom(d.data);
    return { list, hasMore: list.length >= 24, pagecount: list.length ? page + 1 : page };
  },
  async search(wd) {
    if (!wd) return [];
    const d = await ygApiPost('/api/search/result', { keyword: wd, page: 1, tab: 'video' });
    return ygListFrom(d.data);
  },
  async detail(vid) {
    let id = String(vid || '').trim();
    const bar = id.indexOf(':');
    if (bar >= 0) id = id.slice(bar + 1);
    id = id.split('||')[0].split(':')[0];
    if (!id || !/^\d+$/.test(id)) return null;
    const d = await ygApiPost('/api/playlet/detail', { video_id: Number(id), id: Number(id), episode_id: '0', related_limit: '0' });
    let info = ygUnwrap(d);
    if (info.video_id == null && info.data) info = info.data;
    const title = ygT(info.title || id);
    const cover = ygProxiedCover(ygT(info.cover || info.cover_img || ''));
    const eps = Array.isArray(info.episodes) ? info.episodes : [];
    const seen = {};
    const epItems = [];
    for (const ep of eps) {
      if (!ep) continue;
      const eid = ygT(ep.id || ep.episode_id || '');
      const n = Number(ep.sort || ep.episode || 0) || 0;
      if (!eid || !/^\d+$/.test(eid) || n < 1 || seen[eid]) continue;
      seen[eid] = 1;
      epItems.push({ n, eid, title: ygT(ep.title || '第' + n + '集') });
    }
    epItems.sort((a, b) => a.n - b.n);
    if (!epItems.length) return null;
    // 集链接用 yeguo://<videoId>/<集号>@<episodeId>，parseEpToken 拆出 vid/no/clarity。
    return { name: title, pic: cover, desc: ygT(info.description || info.intro || ''), eps: epItems.map(e => ({ no: e.n, name: e.title, url: 'yeguo://' + id + '/' + e.n + '@' + e.eid })) };
  },
  async play(vid, no, clarity) {
    // vid=videoId，no=集号，clarity=episodeId（@ 后段）。走中转线（独立版中转集同款）。
    let episodeId = ygT(clarity);
    if (!episodeId) {
      const d = await ygApiPost('/api/playlet/detail', { video_id: Number(vid), id: Number(vid), episode_id: '0', related_limit: '0' });
      let info = ygUnwrap(d);
      if (info.video_id == null && info.data) info = info.data;
      const eps = Array.isArray(info.episodes) ? info.episodes : [];
      for (const ep of eps) {
        const n = Number(ep.sort || ep.episode || 0) || 0;
        if (n === Number(no)) { episodeId = ygT(ep.id || ep.episode_id || ''); break; }
      }
      if (!episodeId && eps.length) episodeId = ygT(eps[0].id || eps[0].episode_id || '');
    }
    if (!episodeId) return '';
    const d = await ygApiPost('/api/playlet/play', { video_id: Number(vid) || vid, playlet_id: Number(vid) || vid, episode_id: Number(episodeId) || episodeId });
    let info = ygUnwrap(d);
    if (info.video_url == null && info.data) info = info.data;
    const url = ygT(info.video_url || info.video_url_h265 || '');
    if (!url) return '';
    return /\.m3u8/i.test(url) ? YG_RELAY + encodeURIComponent(url) : url;
  },
};

/* ================= 路由 ================= */

/* ================= 黄瓜短剧（hguadj.com，Nuxt + c-api） ================= */
const HGU_API = 'https://www.hguadj.com/c-api';
const HGU_SITE = 'https://www.hguadj.com';
function hguT(v) { return String(v == null ? '' : v).trim(); }
async function hguGet(path) {
  const d = await httpGetJson(HGU_API + path, { 'Accept': 'application/json', 'Referer': HGU_SITE + '/', 'User-Agent': UA });
  if (!d || d.code !== 0) throw new Error('黄瓜接口失败: ' + path + ' code=' + (d && d.code));
  return d.data;
}
async function hguPost(path, body) {
  const d = await httpPostJson(HGU_API + path, body || {}, { 'Accept': 'application/json', 'Referer': HGU_SITE + '/', 'User-Agent': UA });
  if (!d || d.code !== 0) throw new Error('黄瓜接口失败: ' + path + ' code=' + (d && d.code));
  return d.data;
}
function hguCover(u) {
  u = hguT(u);
  if (!u) return '';
  if (u.startsWith('/')) return HGU_SITE + u;
  return u;
}
function hguToVod(it) {
  if (!it) return null;
  const card = it.card || it;
  const id = card.contentId != null ? String(card.contentId) : String(it.contentId || '');
  if (!id || !/^\d+$/.test(id)) return null;
  const title = hguT(card.title);
  if (!title) return null;
  const ep = card.episodeCount || '';
  const remark = ep ? '更新至' + ep + '集' : hguT(card.updateStatus || '');
  return { vod_id: 'huanggua:' + id, vod_name: title, vod_pic: hguCover(hguT(card.coverUrl || '')), vod_remarks: remark };
}
function hguListFrom(items) {
  const out = [];
  const seen = {};
  for (const it of (items || [])) {
    const v = hguToVod(it);
    if (!v || seen[v.vod_id]) continue;
    seen[v.vod_id] = 1;
    out.push(v);
  }
  return out;
}
const HGU_CATS = [
  { type_id: 'home', type_name: '首页推荐' },
  { type_id: 'yuanchuang', type_name: '黄瓜原创' },
  { type_id: 'ai-duanju', type_name: 'AI成人短剧' },
  { type_id: 'ai-manju', type_name: 'AI成人漫剧' },
  { type_id: 'mogai', type_name: '魔改短剧' },
  { type_id: 'jingxuan', type_name: '精选好剧' },
  { type_id: 'zhichang', type_name: '职场潜规则' },
  { type_id: 'gufeng', type_name: '古风情事' },
  { type_id: 'dushi', type_name: '都市深夜' },
  { type_id: 'heidao', type_name: '黑道风云' },
  { type_id: 'jinji', type_name: '禁忌之恋' },
  { type_id: 'xiaoyuan', type_name: '校园青春' },
  { type_id: 'chongsheng', type_name: '重生归来' },
  { type_id: 'badong', type_name: '霸道总裁' },
  { type_id: 'jinji-youxi', type_name: '禁忌游戏' },
  { type_id: 'moshi', type_name: '末世降临' },
  { type_id: 'luma', type_name: '绿帽NTR' },
  { type_id: 'naodong', type_name: '脑洞魔改' },
  { type_id: 'qianren', type_name: '前任来袭' },
  { type_id: 'youmo', type_name: '幽默搞笑' },
  { type_id: 'aiqing', type_name: '爱情三角恋' },
  { type_id: 'xiuxian', type_name: '成人修仙' },
  { type_id: 'jiedi', type_name: '姐弟恋情' },
  { type_id: 'rengui', type_name: '人鬼情缘' },
];
const HGU_COLLS = {
  yuanchuang: [50, 286], 'ai-duanju': [44, 348], 'ai-manju': [45, 349], mogai: [48, 321],
  jingxuan: [41, 173], zhichang: [41, 251], gufeng: [41, 318], dushi: [41, 319],
  heidao: [41, 320], jinji: [41, 333], xiaoyuan: [41, 334], chongsheng: [41, 335],
  badong: [41, 336], 'jinji-youxi': [41, 337], moshi: [41, 338], luma: [41, 340],
  naodong: [41, 341], qianren: [41, 342], youmo: [41, 343], aiqing: [41, 344],
  xiuxian: [41, 345], jiedi: [41, 346], rengui: [41, 347],
};
const hgu = {
  cats: HGU_CATS,
  list: async function (cat, page) {
    const id = cat || 'home';
    page = Math.max(1, parseInt(page, 10) || 1);
    if (id === 'home') {
      const d = await hguPost('/home/category', { category_id: 'all', page: page, page_size: 24 });
      const list = hguListFrom(d.items || []);
      return { list, hasMore: d.hasMore === true, pagecount: list.length ? page + 1 : page };
    }
    const coll = HGU_COLLS[id];
    if (!coll) return { list: [], hasMore: false, pagecount: page };
    if (page > 1) return { list: [], hasMore: false, pagecount: page };
    const d = await hguPost('/v1/page-config/list', { pageKey: 'home', menuId: coll[0], collectionId: coll[1], sort: 'hot', cursor: '', pageSize: 24 });
    const list = hguListFrom(d.items || []);
    return { list, hasMore: false, pagecount: 1 };
  },
  search: async function (wd) {
    // 站方无公开搜索 API，聚合搜索不含黄瓜。
    return [];
  },
  detail: async function (vid) {
    const id = String(vid || '').trim().split(':').pop().split('||')[0].split(':')[0];
    if (!id || !/^\d+$/.test(id)) return null;
    const d = await hguGet('/v1/videos/' + id);
    const detail = d.detail || {};
    const title = hguT(detail.title || id);
    const cover = hguCover(hguT(detail.coverUrl || ''));
    const eps = Array.isArray(d.episodes) ? d.episodes : [];
    const seen = {};
    const epItems = [];
    for (const ep of eps) {
      if (!ep) continue;
      const eid = hguT(ep.episodeId || '');
      const n = Number(ep.index || 0) || 0;
      if (!eid || !/^\d+$/.test(eid) || n < 1 || seen[eid]) continue;
      seen[eid] = 1;
      epItems.push({ n, eid, title: hguT(ep.title || ('第' + n + '集')) });
    }
    epItems.sort((a, b) => a.n - b.n);
    if (!epItems.length) return null;
    return { name: title, pic: cover, desc: hguT(detail.description || ''), eps: epItems.map(e => ({ no: e.n, name: e.title, url: 'huanggua://' + id + '/' + e.n + '@' + e.eid })) };
  },
  play: async function (vid, no, clarity) {
    let episodeId = hguT(clarity);
    if (!episodeId) {
      const d = await hguGet('/v1/videos/' + vid);
      const eps = Array.isArray(d.episodes) ? d.episodes : [];
      for (const ep of eps) {
        if (Number(ep.index || 0) === Number(no)) { episodeId = hguT(ep.episodeId || ''); break; }
      }
      if (!episodeId && eps.length) episodeId = hguT(eps[0].episodeId || '');
    }
    if (!episodeId) return '';
    const d2 = await hguGet('/v1/videos/' + vid + '/play?episodeId=' + episodeId);
    const url = hguT(d2.playUrl || d2.url || '');
    return url;
  }
};


/* ================= 爱果短剧（aigo.me，Next.js + /api/ui） ================= */
// 列表/详情/集全通（VM 实测）；播放 POST /api/ui/episodes/{id}/playback 在 VM 回 400，
// 但云浏览器实测第 1 集可播（2 分钟试看，未登录）。完整集数须登录，见 play 注释。
const AG_API = 'https://aigo.me/api/ui';
const AG_SITE = 'https://aigo.me';
function agT(v) { return String(v == null ? '' : v).trim(); }
async function agGet(path) {
  const d = await httpGetJson(AG_API + path, { 'Accept': 'application/json', 'Referer': AG_SITE + '/', 'User-Agent': UA });
  return d;
}
async function agPost(path, body) {
  const d = await httpPostJson(AG_API + path, body || {}, { 'Accept': 'application/json', 'Referer': AG_SITE + '/', 'User-Agent': UA });
  return d;
}
function agToVod(it) {
  if (!it) return null;
  const id = agT(it.id || '');
  if (!id) return null;
  const title = agT(it.title);
  if (!title) return null;
  const ep = it.episodeCount || it.publishedEpisodeCount || '';
  const remark = ep ? '更新至' + ep + '集' : '';
  return { vod_id: 'aiguo:' + id, vod_name: title, vod_pic: agT(it.coverUrl || it.coverThumbUrl || ''), vod_remarks: remark };
}
function agListFrom(items) {
  const out = [];
  const seen = {};
  for (const it of (items || [])) {
    const v = agToVod(it);
    if (!v || seen[v.vod_id]) continue;
    seen[v.vod_id] = 1;
    out.push(v);
  }
  return out;
}
const AG_CATS = [
  { type_id: 'all', type_name: '全部' },
  { type_id: '2fabdc14-040d-4521-a384-01ff6739f263', type_name: '黄果短剧' },
  { type_id: '550d33e8-fc22-4d3e-9548-80426fa68718', type_name: '爱果原创' },
  { type_id: '6d650047-4b52-4099-8f32-3edac58526ee', type_name: '魔改短剧' },
];
const ag = {
  cats: AG_CATS,
  list: async function (cat, page) {
    const id = cat || 'all';
    page = Math.max(1, parseInt(page, 10) || 1);
    const q = id === 'all' ? '' : '&categoryId=' + encodeURIComponent(id);
    const d = await agGet('/catalog/dramas?page=' + page + '&limit=24' + q);
    const items = Array.isArray(d) ? d : (d && Array.isArray(d.data) ? d.data : []);
    const list = agListFrom(items);
    return { list, hasMore: list.length >= 24, pagecount: list.length ? page + 1 : page };
  },
  search: async function (wd) {
    // 站方搜索走 /catalog/dramas?keyword=，VM 实测未验，先用列表接口兜底。
    const d = await agGet('/catalog/dramas?page=1&limit=24&keyword=' + encodeURIComponent(wd || ''));
    const items = Array.isArray(d) ? d : (d && Array.isArray(d.data) ? d.data : []);
    return agListFrom(items).slice(0, 20);
  },
  detail: async function (vid) {
    const id = String(vid || '').trim().split(':').pop();
    if (!id) return null;
    const d = await agGet('/catalog/dramas/' + encodeURIComponent(id));
    const info = (d && d.data) || d || {};
    const title = agT(info.title || id);
    const cover = agT(info.coverUrl || info.coverThumbUrl || '');
    const eps = await agGet('/catalog/dramas/' + encodeURIComponent(id) + '/episodes');
    const epList = Array.isArray(eps) ? eps : (eps && Array.isArray(eps.data) ? eps.data : []);
    const seen = {};
    const epItems = [];
    for (const ep of epList) {
      if (!ep) continue;
      const eid = agT(ep.id || '');
      const n = Number(ep.episodeNumber || 0) || 0;
      if (!eid || n < 1 || seen[eid]) continue;
      seen[eid] = 1;
      epItems.push({ n, eid, title: agT(ep.title || ('第' + n + '集')) });
    }
    epItems.sort((a, b) => a.n - b.n);
    if (!epItems.length) return null;
    return { name: title, pic: cover, desc: agT(info.description || ''), eps: epItems.map(e => ({ no: e.n, name: e.title, url: 'aiguo://' + id + '/' + e.n + '@' + e.eid })) };
  },
  play: async function (vid, no, clarity) {
    let episodeId = agT(clarity);
    if (!episodeId) {
      const eps = await agGet('/catalog/dramas/' + encodeURIComponent(vid) + '/episodes');
      const epList = Array.isArray(eps) ? eps : (eps && Array.isArray(eps.data) ? eps.data : []);
      for (const ep of epList) {
        if (Number(ep.episodeNumber || 0) === Number(no)) { episodeId = agT(ep.id || ''); break; }
      }
      if (!episodeId && epList.length) episodeId = agT(epList[0].id || '');
    }
    if (!episodeId) return '';
    // 未登录仅 2 分钟试看；完整集数须登录（用户 cookie 待接）。
    const key = 'ag-' + Date.now() + '-' + Math.floor(Math.random() * 100000);
    const d = await httpPostJson(AG_API + '/episodes/' + encodeURIComponent(episodeId) + '/playback', {}, { 'Accept': 'application/json', 'Content-Type': 'application/json', 'Referer': AG_SITE + '/', 'User-Agent': UA, 'Idempotency-Key': key });
    const info = (d && d.data) || d || {};
    // 播放会话回包形态：playUrl / url / playbackUrl，取其一。
    const url = agT(info.playUrl || info.url || info.playbackUrl || info.videoUrl || '');
    return url;
  }
};

/* ================= 黑桃短剧（heitaodj.com，MacCMS） ================= */
// 播放器页 /index.php/vod/player/id/{id}/nid/{n}/sid/1.html 带年龄 cookie
// heitao_age_confirmed=1 后回 player_aaaa JSON，url 字段即 play.djqiepian.app 的 m3u8。
// 会员剧播放器页不回 player_aaaa（只有年龄门），play 回空，列表/详情仍可加。
// m3u8 为 AES-128 加密（key.key 相对路径），播放器直接播 m3u8 即可。
const HT_SITE = 'https://heitaodj.com';
const HT_HEADERS = { 'Referer': HT_SITE + '/', 'User-Agent': UA, 'Cookie': 'heitao_age_confirmed=1' };
function htT(v) { return String(v == null ? '' : v).trim(); }
function htListFrom(html) {
  const out = [];
  const seen = {};
  const re = /<a class="thumb" href="\/index\.php\/vod\/detail\/id\/(\d+)\.html" title="([^"]+)"[^>]*>\s*<img[^>]+src="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (seen[id]) continue;
    seen[id] = 1;
    out.push({ vod_id: 'heitao:' + id, vod_name: htT(m[2]), vod_pic: htT(m[3]), vod_remarks: '' });
  }
  return out;
}
const HT_CATS = [
  { type_id: 'free', type_name: '免费专区' },
  { type_id: '1', type_name: '现代都市' },
  { type_id: '2', type_name: '古装传奇' },
  { type_id: '3', type_name: '仙侠玄幻' },
  { type_id: '4', type_name: '科幻脑洞' },
  { type_id: '5', type_name: '灵异悬疑' },
  { type_id: '6', type_name: '其他短剧' },
];
const ht = {
  cats: HT_CATS,
  list: async function (cat, page) {
    const id = cat || 'free';
    page = Math.max(1, parseInt(page, 10) || 1);
    // 免费专区走 /index.php/vod/free.html（站方免费剧都在这里，其余分类多为会员剧）。
    let url;
    if (id === 'free') {
      url = page <= 1 ? HT_SITE + '/index.php/vod/free.html' : HT_SITE + '/index.php/vod/free/page/' + page + '.html';
    } else {
      url = page <= 1
        ? HT_SITE + '/index.php/vod/type/id/' + id + '.html'
        : HT_SITE + '/index.php/vod/type/id/' + id + '/page/' + page + '.html';
    }
    const html = await httpGet(url, HT_HEADERS);
    const list = htListFrom(html || '');
    return { list, hasMore: list.length >= 20, pagecount: list.length ? page + 1 : page };
  },
  search: async function (wd) {
    const html = await httpGet(HT_SITE + '/index.php/vod/search.html?wd=' + encodeURIComponent(wd || ''), HT_HEADERS);
    return htListFrom(html || '').slice(0, 20);
  },
  detail: async function (vid) {
    const id = String(vid || '').trim().split(':').pop();
    if (!id) return null;
    const html = await httpGet(HT_SITE + '/index.php/vod/detail/id/' + id + '.html', HT_HEADERS);
    if (!html) return null;
    let title = '';
    const tm = html.match(/<title>([^<]*)<\/title>/i);
    if (tm) title = htT(tm[1]).replace(/\s*-\s*黑桃短剧\s*$/i, '').split(' - ')[0];
    if (!title) title = id;
    let cover = '';
    const cm = html.match(/og:image[^>]+content="([^"]+)"/i);
    if (cm) cover = htT(cm[1]);
    const seen = {};
    const epItems = [];
    const re = /\/index\.php\/vod\/play\/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)\.html/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const nid = parseInt(m[3], 10) || 0;
      if (nid < 1 || seen[nid]) continue;
      seen[nid] = 1;
      epItems.push({ n: nid, sid: m[2] });
    }
    epItems.sort((a, b) => a.n - b.n);
    if (!epItems.length) return null;
    return { name: title, pic: cover, desc: '', eps: epItems.map(e => ({ no: e.n, name: '第' + e.n + '集', url: 'heitao://' + id + '/' + e.n })) };
  },
  play: async function (vid, no, clarity) {
    const id = String(vid || '').trim().split(':').pop();
    const nid = Math.max(1, parseInt(no, 10) || 1);
    if (!id) return '';
    const html = await httpGet(HT_SITE + '/index.php/vod/player/id/' + id + '/nid/' + nid + '/sid/1.html', HT_HEADERS);
    if (!html) return '';
    // player_aaaa 里的 URL 是 JSON 转义过的 https:\/\/play.djqiepian.app\/...，须先去转义。
    const m = html.match(/"url"\s*:\s*"(https?:[^"]+)"/);
    if (!m) return '';
    return htT(m[1]).replace(/\\\//g, '/');
  }
};


/* ================= 平台: 柚子短剧 ================= */
// youzidj.com SSR；播放走 youzidj-fetch Worker（同独立源 youzidj.js）。
const YZ_SITE = 'https://youzidj.com';
const YZ_FETCH = 'https://youzidj-fetch.li768435813.workers.dev';
const YZ_GENRES = [['cultivation','修仙'],['wealthy-family','豪门'],['urban','都市'],['costume','古装'],['family-ethics','家庭伦理'],['martial-arts','武侠'],['campus','校园']];
const YZ_TAGS = [['romance','情感'],['yu-jie','御姐'],['ni-xi','逆袭'],['tiao-jiao','调教'],['shu-nu','熟女'],['ren-qi','人妻'],['hou-gong','后宫'],['tou-qing','偷情'],['qi-huan','奇幻'],['xi-tong','系统'],['nu-pu','女仆'],['luo-li','萝莉'],['lu-mao','绿帽'],['xuan-yi','悬疑'],['mu-zi','母子'],['jiao-shi','教师'],['apocalypse','末日'],['chong-sheng','重生'],['chuan-yue','穿越'],['fu-nu','父女'],['jie-di','姐弟']];
function yzParseCards(html) {
  const list = []; const seen = new Set();
  const re = /\/dramas\/([a-z0-9-]+)\//g; let m;
  while ((m = re.exec(html || '')) !== null) {
    const slug = m[1];
    if (seen.has(slug)) continue;
    const seg = html.slice(Math.max(0, m.index - 1200), m.index + 1200);
    if (seg.indexOf('drama-card') < 0) continue;
    const imgM = seg.match(/<img[^>]+src="([^"]+)"/);
    const altM = seg.match(/alt="([^"]+)"/);
    const titleM = seg.match(/class="[^"]*title[^"]*"[^>]*>([^<]+)</);
    const epM = seg.match(/更新至\s*\d+\s*集|全\s*\d+\s*集/);
    seen.add(slug);
    list.push({ vod_id: 'youzi:' + slug, vod_name: clean(altM ? altM[1] : (titleM ? titleM[1] : m[1])), vod_pic: imgM ? (imgM[1].startsWith('http') ? imgM[1] : YZ_SITE + imgM[1]) : '', vod_remarks: epM ? epM[0] : '' });
    if (list.length >= 24) break;
  }
  return list;
}
const yz = {
  cats: [{ type_id: 'all', type_name: '全部短剧' }]
    .concat(YZ_GENRES.map(g => ({ type_id: 'g_' + g[0], type_name: g[1] })))
    .concat(YZ_TAGS.map(g => ({ type_id: 't_' + g[0], type_name: g[1] }))),
  list: async function (cat, page) {
    let base = '/dramas/';
    if (cat && cat.startsWith('g_')) base = '/dramas/category/' + cat.slice(2) + '/';
    else if (cat && cat.startsWith('t_')) base = '/tags/' + cat.slice(2) + '/';
    const html = await httpGet(YZ_SITE + base + (page > 1 ? 'page/' + page + '/' : ''), { 'User-Agent': UA, 'Referer': YZ_SITE + '/' });
    const list = yzParseCards(html);
    return { list, hasMore: list.length >= 24 };
  },
  search: async function (wd) {
    const html = await httpGet(YZ_SITE + '/search/?q=' + encodeURIComponent(wd), { 'User-Agent': UA, 'Referer': YZ_SITE + '/' });
    return yzParseCards(html);
  },
  detail: async function (vid) {
    const slug = String(vid || '').trim();
    const html = await httpGet(YZ_SITE + '/dramas/' + slug + '/', { 'User-Agent': UA, 'Referer': YZ_SITE + '/' });
    if (!html) return null;
    let name = '', pic = '', desc = ''; const eps = [];
    const ldRe = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g; let lm;
    while ((lm = ldRe.exec(html)) !== null) {
      try {
        const d = JSON.parse(lm[1]);
        const items = Array.isArray(d) ? d : [d];
        for (const it of items) {
          if (it && (it['@type'] === 'TVSeason' || it.episode)) {
            name = it.name || name; desc = it.description || desc;
            pic = (typeof it.image === 'string' ? it.image : (it.image && it.image.url)) || pic;
            for (const e of (it.episode || [])) {
              const no = parseInt(e.episodeNumber, 10) || (eps.length + 1);
              eps.push({ no, name: '第' + no + '集', url: 'youzi://' + slug + '/' + no });
            }
          }
        }
      } catch (e) {}
    }
    if (!eps.length) {
      const epRe = /\/episode-(\d+)\//g; const epSet = new Set(); let em2;
      while ((em2 = epRe.exec(html)) !== null) epSet.add(parseInt(em2[1], 10));
      const sorted = Array.from(epSet).sort((a, b) => a - b);
      for (const n of sorted) eps.push({ no: n, name: '第' + n + '集', url: 'youzi://' + slug + '/' + n });
    }
    if (!eps.length) {
      const totalM = html.match(/共\s*(\d+)\s*集|更新至\s*(\d+)\s*集/);
      const total = totalM ? parseInt(totalM[1] || totalM[2], 10) : 1;
      for (let i = 1; i <= total; i++) eps.push({ no: i, name: '第' + i + '集', url: 'youzi://' + slug + '/' + i });
    }
    if (!name) { const t = html.match(/<title>([^<]+)<\/title>/); name = t ? clean(t[1]).replace(/\s*[-|].*$/, '') : slug; }
    if (pic && !pic.startsWith('http')) pic = YZ_SITE + pic;
    return { name, pic, desc, eps };
  },
  play: async function (vid, no) {
    const slug = String(vid || '').trim();
    const html = await httpGet(YZ_SITE + '/dramas/' + slug + '/', { 'User-Agent': UA, 'Referer': YZ_SITE + '/' });
    // 集页链接在 JSON-LD episode url 里；取第 no 集的 data-video 需进集页。
    let epUrl = '';
    const ldRe = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g; let lm;
    while ((lm = ldRe.exec(html || '')) !== null && !epUrl) {
      try {
        const d = JSON.parse(lm[1]);
        const items = Array.isArray(d) ? d : [d];
        for (const it of items) for (const e of ((it && it.episode) || [])) {
          if ((parseInt(e.episodeNumber, 10) || 0) === no && e.url) epUrl = e.url;
        }
      } catch (e) {}
    }
    if (!epUrl) epUrl = YZ_SITE + '/dramas/' + slug + '/season-1/episode-' + no + '/';
    if (!epUrl.startsWith('http')) epUrl = YZ_SITE + epUrl;
    const epHtml = await httpGet(epUrl, { 'User-Agent': UA, 'Referer': YZ_SITE + '/dramas/' + slug + '/' });
    const vm = (epHtml || '').match(/data-video="([^"]+)"/);
    if (!vm) return '';
    return YZ_FETCH + '/play?vid=' + encodeURIComponent(vm[1]);
  }
};

/* ================= 平台: 黄桃短剧 (aihuangdou) ================= */
// 列表 /ai-duanju/ 等，详情 /drama/<id>/，选集 /video/<id>/<ep>/；
// 播放 POST /api/edge/request 桥接 /api/videos/<id>/episodes/<ep>/playback，
// 回 streams.main m3u8（2026-12-05 实测）。
const HD_SITE = 'https://aihuangdou.com';
function hdParseCards(html) {
  const list = []; const seen = new Set();
  const re = /\/drama\/(\d+)\//g; let m;
  while ((m = re.exec(html || '')) !== null) {
    if (seen.has(m[1])) continue;
    const seg = html.slice(Math.max(0, m.index - 1500), m.index + 1500);
    if (seg.indexOf('drama-card') < 0 && seg.indexOf('<article') < 0 && seg.indexOf('card') < 0) continue;
    const imgM = seg.match(/<img[^>]+(?:data-src|src)="([^"]+)"/);
    const altM = seg.match(/alt="([^"]+)"/);
    const epM = seg.match(/更新至\s*\d+\s*集|全\s*\d+\s*集|共\s*\d+\s*集/);
    seen.add(m[1]);
    let pic = imgM ? imgM[1] : '';
    if (pic && pic.indexOf('pic.elcvgx.com') >= 0) pic = 'https://51chigua.li768435813.workers.dev/img?url=' + encodeURIComponent(pic);
    list.push({ vod_id: 'huangtao:' + m[1], vod_name: clean(altM ? altM[1] : m[1]), vod_pic: pic, vod_remarks: epM ? epM[0] : '' });
    if (list.length >= 24) break;
  }
  return list;
}
const hd = {
  cats: [
    { type_id: 'ai-duanju', type_name: 'AI短剧' },
    { type_id: 'ai-manju', type_name: 'AI漫剧' },
    { type_id: 'ai-mogai', type_name: 'AI魔改' },
    { type_id: 'ai-meinv', type_name: 'AI美女' },
  ],
  list: async function (cat, page) {
    const html = await httpGet(HD_SITE + '/' + cat + '/' + (page > 1 ? 'page/' + page + '/' : ''), { 'User-Agent': UA, 'Referer': HD_SITE + '/' });
    const list = hdParseCards(html);
    return { list, hasMore: list.length >= 12 };
  },
  search: async function (wd) {
    const html = await httpGet(HD_SITE + '/search/?q=' + encodeURIComponent(wd), { 'User-Agent': UA, 'Referer': HD_SITE + '/' });
    return hdParseCards(html);
  },
  detail: async function (vid) {
    const id = String(vid || '').trim().split(':').pop();
    const html = await httpGet(HD_SITE + '/drama/' + id + '/', { 'User-Agent': UA, 'Referer': HD_SITE + '/' });
    if (!html) return null;
    const t = html.match(/<title>([^<]+)<\/title>/);
    const name = t ? clean(t[1]).replace(/\s*[-|].*$/, '') : id;
    const coverM = html.match(/property="og:image" content="([^"]+)"/);
    let pic = coverM ? coverM[1] : '';
    if (pic && pic.indexOf('pic.elcvgx.com') >= 0) pic = 'https://51chigua.li768435813.workers.dev/img?url=' + encodeURIComponent(pic);
    const totalM = html.match(/data-total="(\d+)"/) || html.match(/共\s*(\d+)\s*集/);
    const total = totalM ? parseInt(totalM[1], 10) : 1;
    const eps = [];
    for (let i = 1; i <= total; i++) eps.push({ no: i, name: '第' + i + '集', url: 'huangtao://' + id + '/' + i });
    return { name, pic, desc: '', eps };
  },
  play: async function (vid, no) {
    const id = String(vid || '').trim().split(':').pop();
    const inner = JSON.stringify({});
    const body = { method: 'POST', path: '/api/videos/' + id + '/episodes/' + no + '/playback', body: Buffer.from(inner, 'utf8').toString('base64'), content_type: 'application/json' };
    const r = await httpPostJson(HD_SITE + '/api/edge/request', body, { 'User-Agent': UA, 'Referer': HD_SITE + '/video/' + id + '/' });
    const d = r && r.data ? r.data : r;
    const streams = d && d.streams;
    return streams ? (streams.main || streams.preview || '') : '';
  }
};

/* ================= 平台: MacCMS 黄果模板四站 ================= */
// aipornx / aiyinhangko / giceicehit / aihi 同模板：
// 列表卡 article，详情 /detail/<id>/（aihi 为 /voddetail/），集 /play/<id>-1-<ep>/（aihi /vodplay/）；
// 播放页 player_data.url = "<hgId>|<ep>"，带播放页 Cookie + huangguo.html Referer
// 调 /huangguo.php?ac=play&id=&ep= 回 /huangguo.php?ac=media&t= 代理 m3u8（token 自包含）。
function hgPlat(cfg) {
  function parseCards(html) {
    const list = []; const seen = new Set();
    const re = new RegExp(cfg.detailRe, 'g'); let m;
    while ((m = re.exec(html || '')) !== null) {
      if (seen.has(m[1])) continue;
      const seg = html.slice(Math.max(0, m.index - 900), m.index + 900);
      const imgM = seg.match(/<img[^>]+(?:data-src|src)="([^"]+)"/);
      const altM = seg.match(/alt="([^"]+)"/);
      const epM = seg.match(/更新至\s*\d+\s*集|全\s*\d+\s*集/);
      seen.add(m[1]);
      list.push({ vod_id: cfg.key + ':' + m[1], vod_name: clean(altM ? altM[1] : m[1]), vod_pic: imgM ? imgM[1] : '', vod_remarks: epM ? epM[0] : '' });
      if (list.length >= 36) break;
    }
    return list;
  }
  return {
    cats: cfg.cats,
    list: async function (cat, page) {
      const html = await httpGet(cfg.site + cat + (page > 1 ? 'page/' + page + '/' : ''), { 'User-Agent': UA, 'Referer': cfg.site + '/' });
      const list = parseCards(html);
      return { list, hasMore: list.length >= 24 };
    },
    search: async function (wd) {
      const html = await httpGet(cfg.site + cfg.searchPath + encodeURIComponent(wd) + '/', { 'User-Agent': UA, 'Referer': cfg.site + '/' });
      return parseCards(html);
    },
    detail: async function (vid) {
      const id = String(vid || '').trim().split(':').pop();
      const html = await httpGet(cfg.site + cfg.detailPath + id + '/', { 'User-Agent': UA, 'Referer': cfg.site + '/' });
      if (!html) return null;
      const t = html.match(/<title>([^<]+)<\/title>/);
      const name = t ? clean(t[1]).replace(/\s*[-|].*$/, '').replace(/在线观看.*$/, '') : id;
      const coverM = html.match(/property="og:image" content="([^"]+)"/) || html.match(/<img[^>]+src="([^"]+upload[^"]+)"/);
      const epRe = new RegExp(cfg.playRe, 'g'); const epSet = new Set(); let em;
      while ((em = epRe.exec(html)) !== null) epSet.add(parseInt(em[2], 10));
      let total = epSet.size ? Math.max.apply(null, Array.from(epSet)) : 1;
      const eps = [];
      for (let i = 1; i <= total; i++) eps.push({ no: i, name: '第' + i + '集', url: cfg.key + '://' + id + '/' + i });
      return { name, pic: coverM ? coverM[1] : '', desc: '', eps };
    },
    play: async function (vid, no) {
      const id = String(vid || '').trim().split(':').pop();
      const playPage = cfg.site + cfg.playPath + id + '-1-' + no + '/';
      // 先取播放页拿 server_session Cookie（fetch 通道，axios 到这几站会 socket hang up）
      let cookie = '';
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), TIMEOUT);
      const r = await fetch(playPage, { headers: { 'User-Agent': UA, 'Referer': cfg.site + cfg.detailPath + id + '/' }, signal: ctl.signal });
      clearTimeout(timer);
      const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
      cookie = sc.map(s => String(s).split(';')[0]).join('; ');
      const html = await r.text();
      const pd = html.match(/player_data\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/);
      if (!pd) return '';
      const pj = JSON.parse(pd[1]);
      const parts = String(pj.url || '').split('|');
      if (!parts[0]) return '';
      const api = cfg.site + '/huangguo.php?ac=play&id=' + encodeURIComponent(parts[0]) + '&ep=' + encodeURIComponent(parts[1] || no);
      const headers = { 'User-Agent': UA, 'Referer': cfg.site + '/static/player/huangguo.html?url=' + encodeURIComponent(pj.url), 'X-Requested-With': 'XMLHttpRequest' };
      if (cookie) headers['Cookie'] = cookie;
      const ctl2 = new AbortController();
      const timer2 = setTimeout(() => ctl2.abort(), TIMEOUT);
      const ar = await fetch(api, { headers, signal: ctl2.signal });
      clearTimeout(timer2);
      const d = await ar.json().catch(() => null);
      if (d && d.code == 1 && d.url) return d.url.startsWith('http') ? d.url : cfg.site + d.url;
      return '';
    }
  };
}
const apx = hgPlat({
  key: 'aipornx', site: 'https://www.aipornx.cc',
  cats: [
    { type_id: '/aidj/anthurium/', type_name: 'AI成人短剧' },
    { type_id: '/aidj/camelia/', type_name: 'AI成人漫剧' },
    { type_id: '/aidj/daisy/', type_name: 'AI换脸' },
    { type_id: '/aidj/frangipani/', type_name: 'AI魔改' },
  ],
  detailRe: '/detail/(\\d+)/', detailPath: '/detail/', playPath: '/play/', playRe: '/play/(\\d+)-1-(\\d+)/', searchPath: '/search/',
});
const yhk = hgPlat({
  key: 'aiyinhang', site: 'https://www.aiyinhangko.buzz',
  cats: [
    { type_id: '/aidj/AIcrdj/', type_name: 'AI成人短剧' },
    { type_id: '/aidj/AIcrmj/', type_name: 'AI成人漫剧' },
    { type_id: '/aidj/AIhl/', type_name: 'AI换脸' },
    { type_id: '/aidj/AImg/', type_name: 'AI魔改' },
  ],
  detailRe: '/detail/(\\d+)/', detailPath: '/detail/', playPath: '/play/', playRe: '/play/(\\d+)-1-(\\d+)/', searchPath: '/search/',
});
const gic = hgPlat({
  key: 'gice', site: 'https://giceicehit.aisxp.buzz',
  cats: [
    { type_id: '/aidj/AIchengrenduanju/', type_name: 'AI成人短剧' },
    { type_id: '/aidj/AIchengrenmanju/', type_name: 'AI成人漫剧' },
  ],
  detailRe: '/detail/(\\d+)/', detailPath: '/detail/', playPath: '/play/', playRe: '/play/(\\d+)-1-(\\d+)/', searchPath: '/search/',
});
const aih = hgPlat({
  key: 'aihi', site: 'https://aihi.cc',
  cats: [
    { type_id: '/vodtype/1/', type_name: 'AI成人短剧' },
    { type_id: '/vodtype/2/', type_name: 'AI成人漫剧' },
  ],
  detailRe: '/voddetail/(\\d+)/', detailPath: '/voddetail/', playPath: '/vodplay/', playRe: '/vodplay/(\\d+)-1-(\\d+)/', searchPath: '/vodsearch/',
});


const PLATS = { chengguo: cg, jiuyi: jy, huangguo: hg, jinguo: jg, yeguo: yg, huanggua: hgu, aiguo: ag, heitao: ht, youzi: yz, huangtao: hd, aipornx: apx, aiyinhang: yhk, gice: gic, aihi: aih };
const PLAT_LIST = [
  { key: 'chengguo', name: '橙果' },
  { key: 'jiuyi', name: '91成人短剧' },
  { key: 'huangguo', name: '黄果短剧' },
  { key: 'jinguo', name: '禁果短剧' },
  { key: 'yeguo', name: '野果短剧' },
  { key: 'huanggua', name: '黄瓜短剧' },
  { key: 'aiguo', name: '爱果短剧' },
  { key: 'heitao', name: '黑桃短剧' },
  { key: 'youzi', name: '柚子短剧' },
  { key: 'huangtao', name: '黄桃短剧' },
  { key: 'aipornx', name: 'AiPorn' },
  { key: 'aiyinhang', name: 'AI淫航' },
  { key: 'gice', name: 'AI小视频' },
  { key: 'aihi', name: 'AIHI' },
];
function platCats(key) { return PLATS[key].cats.map(c => ({ type_id: c.type_id, type_name: c.type_name })); }
function splitId(id) {
  const s = String(id || '');
  const i = s.indexOf(':');
  if (i > 0 && PLATS[s.slice(0, i)]) return [s.slice(0, i), s.slice(i + 1)];
  return ['chengguo', s];
}
function parseEpToken(tok) {
  // 形如 chengguo://<slug>/1；91 的集链接带尾斜杠（jiuyi:///duanju/123-x/1/），
  // 尾斜杠会让末段为空、集号 parseInt 得 NaN，先去掉。
  const m = String(tok || '').replace(/\/+$/, '').match(/^([a-z0-9_]+):\/\/(.+)$/);
  if (!m || !PLATS[m[1]]) return null;
  const rest = m[2];
  // 黄果例外：集页路径是 /video/<id>/（第1集）或 /video/<id>/ep-<n>/（第n集），
  // 末段是番号不是集号，不能按通用规则拆。整段作 vid，集号从 /ep-<n>/ 取、缺省 1。
  if (m[1] === 'huangguo') {
    const em = rest.match(/\/ep-(\d+)\/?$/);
    return { plat: m[1], vid: rest, no: em ? parseInt(em[1], 10) : 1, clarity: '' };
  }
  const cut = rest.lastIndexOf('/');
  if (cut <= 0) return null;
  const seg = rest.slice(cut + 1);
  const at = seg.indexOf('@');
  const no = parseInt(at >= 0 ? seg.slice(0, at) : seg, 10);
  if (!no) return null;
  let clarity = '';
  if (at >= 0) { try { clarity = decodeURIComponent(seg.slice(at + 1)); } catch (e) { clarity = seg.slice(at + 1); } }
  return { plat: m[1], vid: rest.slice(0, cut), no, clarity };
}
const PLAY_UA_HEADERS = {
  chengguo: { 'Referer': CG_SITE + '/', 'User-Agent': UA },
  jiuyi: { 'Referer': JY_HOST + '/', 'User-Agent': UA },
  huangguo: { 'Referer': HG_HOST + '/', 'User-Agent': UA },
  jinguo: { 'Referer': JG_API + '/', 'User-Agent': JG_UA },
  yeguo: { 'Referer': YG_SITE + '/', 'User-Agent': UA },
  huanggua: { 'Referer': HGU_SITE + '/', 'User-Agent': UA },
  aiguo: { 'Referer': AG_SITE + '/', 'User-Agent': UA },
  heitao: { 'Referer': HT_SITE + '/', 'User-Agent': UA },
  youzi: { 'Referer': YZ_SITE + '/', 'User-Agent': UA },
  huangtao: { 'Referer': HD_SITE + '/', 'User-Agent': UA },
  aipornx: { 'Referer': 'https://www.aipornx.cc/', 'User-Agent': UA },
  aiyinhang: { 'Referer': 'https://www.aiyinhangko.buzz/', 'User-Agent': UA },
  gice: { 'Referer': 'https://giceicehit.aisxp.buzz/', 'User-Agent': UA },
  aihi: { 'Referer': 'https://aihi.cc/', 'User-Agent': UA },
};

/* ================= 接口 ================= */
async function init() { return {}; }

async function home() {
  const filters = {};
  for (const p of PLAT_LIST) {
    const cats = platCats(p.key);
    if (cats.length > 1) {
      filters[p.key] = [{ key: 'class', name: '分类', value: cats.map(c => ({ n: c.type_name, v: c.type_id })) }];
    }
  }
  return {
    class: PLAT_LIST.map(p => ({ type_id: p.key, type_name: p.name })),
    filters,
  };
}

async function homeVod() {
  try {
    const r = await cg.list('yuanchuang', 1);
    const list = (r && r.list) || [];
    return { list: list.slice(0, 12) };
  } catch (e) { return { list: [] }; }
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = String(body.tid || body.id || 'chengguo');
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const plat = PLATS[tid] || cg;
  const pkey = PLATS[tid] ? tid : 'chengguo';
  const cats = platCats(pkey);
  const ext = body.filters || body.extend || {};
  const sub = String(ext.class || body.class || cats[0].type_id);
  const valid = cats.some(c => c.type_id === sub) ? sub : cats[0].type_id;
  let list = [], hasMore = false, rPagecount = 0, rTotal = 0;
  try {
    const r = await plat.list(valid, page);
    if (r && typeof r === 'object' && !Array.isArray(r)) { list = r.list || []; hasMore = !!r.hasMore; if (r.pagecount) rPagecount = r.pagecount; if (r.total) rTotal = r.total; }
    else if (Array.isArray(r)) { list = r; hasMore = list.length >= 12; }
  } catch (e) {}
  return { page, pagecount: rPagecount || (hasMore ? page + 1 : page), limit: list.length, total: rTotal || 9999, list };
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  const [pkey, vid] = splitId(body.id);
  if (!vid) return { list: [] };
  let d = null;
  try { d = await PLATS[pkey].detail(vid); } catch (e) {}
  if (!d || !d.eps || !d.eps.length) return { list: [] };
  return {
    list: [{
      vod_id: pkey + ':' + vid,
      vod_name: d.name,
      vod_pic: d.pic || '',
      vod_content: d.desc || '',
      vod_remarks: '共' + (d.epCount || d.eps.length) + '集',
      vod_play_from: (PLAT_LIST.find(p => p.key === pkey) || {}).name || NAME,
      vod_play_url: d.eps.map(e => e.name + '$' + e.url).join('#'),
    }],
  };
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = String(body.id || '').trim();
  if (id.includes('$')) id = id.split('$').pop().trim();
  const ep = parseEpToken(id);
  if (!ep) {
    // 兜底: 直接 http 媒体
    if (/^https?:\/\//i.test(id)) return { parse: 0, url: id, header: { 'User-Agent': UA } };
    return { parse: 1, url: '', header: {} };
  }
  let url = '';
  try { url = await PLATS[ep.plat].play(ep.vid, ep.no, ep.clarity); } catch (e) {}
  if (!url || !/^https?:\/\//i.test(url)) return { parse: 1, url: '', header: {} };
  return { parse: 0, url, header: PLAY_UA_HEADERS[ep.plat] || { 'User-Agent': UA } };
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = String(body.wd || '').trim();
  if (!wd) return { page: 1, pagecount: 1, limit: 0, total: 0, list: [] };
  const out = [];
  const seen = new Set();
  const jobs = ['chengguo', 'jiuyi', 'huangguo', 'jinguo', 'yeguo', 'huanggua', 'aiguo', 'heitao', 'youzi', 'huangtao', 'aipornx', 'aiyinhang', 'gice', 'aihi'].map(async (k) => {
    try {
      const r = await PLATS[k].search(wd);
      return (r || []).slice(0, 10);
    } catch (e) { return []; }
  });
  const results = await Promise.all(jobs);
  for (const arr of results) for (const c of arr) {
    if (c && !seen.has(c.vod_id)) { seen.add(c.vod_id); out.push(c); }
  }
  return { page: 1, pagecount: 1, limit: out.length, total: out.length, list: out.slice(0, 60) };
}

export default function createSpider() {
  return {
    meta: { key: KEY, name: NAME, type: 3 },
    api: async (fastify) => {
      fastify.post('/init', init);
      fastify.post('/home', home);
      fastify.post('/homeVod', homeVod);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
    },
  };
}
