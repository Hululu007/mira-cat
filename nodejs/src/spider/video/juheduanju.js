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

/* ================= 平台: 狂飙 ================= */
const KB_SITE = 'https://ai.dramarush.tv';
const KB_UA = 'Mozilla/5.0 (Linux; Android 12; Mobile) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const KB_PLAY_PREFIX = 'https://raw.shorttv.online/uploads/direct/';
const KB_CATS = [
  { type_id: 't-5jxcit', type_name: '短剧', q: { categorySlug: 't-5jxcit' }, mode: 'all', rounds: 1 },
  { type_id: 'normal_short', type_name: '正规短剧', q: { contentKind: 'SHORT_DRAMA' }, mode: 'normal', rounds: 6 },
  { type_id: 'adult_short', type_name: '成人短剧', q: { tagSlug: 'adult' }, mode: 'adult', rounds: 6 },
];
const KB_PAGE = 12, KB_MAX_EP = 80;
function kbH() { return { 'User-Agent': KB_UA, 'Referer': KB_SITE + '/zh/', 'Accept': 'application/json, text/plain, */*' }; }
async function kbTrpc(name, payload) {
  let target = KB_SITE + '/api/trpc/' + name;
  if (payload) target += '?input=' + encodeURIComponent(JSON.stringify({ json: payload })).replace(/%20/g, '+');
  const j = await httpGetJson(target, kbH());
  const out = j && j.result && j.result.data && j.result.data.json;
  return (out && typeof out === 'object') ? out : {};
}
function kbDrama(item) { return (item && item.drama && typeof item.drama === 'object') ? item.drama : (item || {}); }
function kbIsAdult(item) {
  const drama = kbDrama(item);
  const tags = Array.isArray(drama.tags) ? drama.tags : [];
  return tags.some(t => { const n = String((t && t.name) || ''); return n.startsWith('adult-') || n.includes('不伦') || n.includes('偷情'); });
}
function kbCover(drama) {
  for (const k of ['cover', 'poster']) {
    let raw = String(drama[k] || '');
    if (!raw || raw.includes('dc/img/828ed491f008e85d9caef01a.jpg')) continue;
    raw = raw.replace('https://cdn.shorttv.online/lsj/', 'https://raw.shorttv.online/lsj/');
    if (raw.includes('_minimize.')) return raw;
    const qi = raw.indexOf('?');
    let path = raw, q = '';
    if (qi >= 0) { path = raw.slice(0, qi); q = raw.slice(qi); }
    if (path.lastIndexOf('.') > path.lastIndexOf('/')) raw = path.slice(0, path.lastIndexOf('.')) + '_minimize.webp' + q;
    return raw;
  }
  return '';
}
function kbCard(item, catName) {
  const drama = kbDrama(item);
  const vid = String(drama.id || '').trim();
  const name = clean(drama.title);
  if (!vid || !name) return null;
  const total = parseInt(drama.totalEpisodes, 10) || 0;
  return {
    vod_id: 'kuangbiao:' + vid, vod_name: name, vod_pic: kbCover(drama),
    vod_remarks: total > 0 ? (total + '集') : '', vod_class: catName,
    vod_content: clean(drama.description).slice(0, 200),
  };
}
async function kbBrowsePage(spec, page) {
  let cursor = '', target = [], targetNext = '';
  for (let i = 1; i <= page; i++) {
    const data = { limit: KB_PAGE, ...spec.q };
    if (cursor) data.cursor = cursor;
    let out = [], seen = new Set(), next = '';
    for (let r = 0; r < spec.rounds; r++) {
      if (cursor) data.cursor = cursor;
      const body = await kbTrpc('feed.browse', data);
      if (!body) break;
      for (const raw of (Array.isArray(body.items) ? body.items : [])) {
        if (spec.mode === 'adult' && !kbIsAdult(raw)) continue;
        if (spec.mode === 'normal' && kbIsAdult(raw)) continue;
        const drama = kbDrama(raw);
        const k = String(drama.id || '').trim() || clean(drama.title);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        out.push(raw);
      }
      next = String(body.nextCursor || '').trim();
      if (out.length >= KB_PAGE || !next) break;
      cursor = next;
    }
    if (i === page) { target = out; targetNext = next; }
    cursor = next;
    if (!next) break;
  }
  return { items: target, hasMore: !!targetNext };
}
async function kbEpTable(dramaId, no) {
  const body = await kbTrpc('episode.watch', { dramaId, episodeNumber: no });
  const table = {};
  for (const ep of (Array.isArray(body.episodes) ? body.episodes : [])) {
    const idx = parseInt(ep && ep.index, 10);
    const id = String((ep && ep.id) || '').trim();
    if (idx > 0 && id) table[idx] = id;
  }
  return { body, table };
}
const kuangbiao = {
  cats: KB_CATS,
  async list(cat, page) {
    const spec = KB_CATS.find(x => x.type_id === String(cat)) || KB_CATS[0];
    const { items, hasMore } = await kbBrowsePage(spec, page);
    const list = items.map(it => kbCard(it, spec.type_name)).filter(Boolean);
    return { list, hasMore: list.length > 0 && hasMore };
  },
  async search(wd) {
    const items = await kbBrowsePage(KB_CATS[0], 1);
    return items.map(it => kbCard(it, '搜索')).filter(Boolean).filter(c => c.vod_name.includes(wd)).slice(0, 20);
  },
  async detail(vid) {
    const { body, table } = await kbEpTable(vid, 1);
    const drama = (body && body.drama && typeof body.drama === 'object') ? body.drama : {};
    let total = parseInt(drama.totalEpisodes, 10) || 0;
    if (total < Object.keys(table).length) total = Object.keys(table).length;
    if (total < 1) total = 1;
    if (total > KB_MAX_EP) total = KB_MAX_EP;
    const eps = [];
    for (let i = 1; i <= total; i++) eps.push({ no: i, name: '第' + i + '集', url: 'kuangbiao://' + vid + '/' + i });
    return { name: clean(drama.title) || vid, pic: kbCover(drama), desc: clean(drama.description).slice(0, 400), eps };
  },
  async play(vid, no) {
    const { table } = await kbEpTable(vid, no);
    const epId = table[no];
    if (epId) return KB_PLAY_PREFIX + epId + '/video.mp4';
    // 兜底: 抓 watch 页面
    const url = KB_SITE + '/zh/watch/' + encodeURIComponent(vid) + '/' + no;
    const html = await httpGet(url, { 'User-Agent': KB_UA, 'Referer': url });
    const m = html && html.match(/https?:\/\/[^\s"'\\]+\.(?:m3u8|mp4)[^\s"'\\]*/i);
    return m ? m[0] : '';
  },
};

/* ================= 路由 ================= */
const PLATS = { chengguo: cg, kuangbiao };
const PLAT_LIST = [
  { key: 'chengguo', name: '橙果' },
  { key: 'kuangbiao', name: '狂飙' },
];
function platCats(key) { return PLATS[key].cats.map(c => ({ type_id: c.type_id, type_name: c.type_name })); }
function splitId(id) {
  const s = String(id || '');
  const i = s.indexOf(':');
  if (i > 0 && PLATS[s.slice(0, i)]) return [s.slice(0, i), s.slice(i + 1)];
  return ['chengguo', s];
}
function parseEpToken(tok) {
  // 形如 chengguo://<slug>/1 或 kuangbiao://<vid>/3
  const m = String(tok || '').match(/^([a-z0-9_]+):\/\/(.+)$/);
  if (!m || !PLATS[m[1]]) return null;
  const rest = m[2];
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
  kuangbiao: { 'User-Agent': KB_UA, 'Referer': KB_SITE + '/zh/' },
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
  const sub = String((body.extend && body.extend.class) || body.class || cats[0].type_id);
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
  const jobs = ['chengguo', 'kuangbiao'].map(async (k) => {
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
