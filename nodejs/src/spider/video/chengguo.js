// 橙果短剧 - CatPawOpen 格式
// 转换自 REX forward.chengguo.tut，站点 https://chengguodj.com (Nuxt.js)
import req from '../../util/req.js';
import crypto from 'crypto';

const KEY = 'py_chengguo';
const NAME = '橙果短剧';
const SITE = 'https://chengguodj.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';

// 2026-11-10：首页推荐、排行榜置顶（用户令）。
const CATS = [
  { type_id: 'home', type_name: '首页推荐' },
  { type_id: 'rank', type_name: '排行榜' },
  { type_id: 'yuanchuang', type_name: '原创短剧' },
  { type_id: 'mogai', type_name: '魔改短剧' },
  { type_id: 'manju', type_name: '漫剧' },
  { type_id: 'zhenren', type_name: '真人短剧' },
  { type_id: 'aiduanju', type_name: 'AI短剧' },
  { type_id: 'browse', type_name: '片库索引' },
];

// 2026-11-10：分类改走站方加密 API（api2.chengguodj.com）。
// 旧取法已死：/rank 与 /home 路由站方已删（404）、/xxx/page-N 也 404，
// ?page=N 被服务端忽略（永远回第 1 页内容）；原创短剧全站仅 16 部，
// 旧代码 pagecount 恒报 page+1，App 翻到第 2 页必空。
// API：POST /api/v1/channels/{code}?page={n}、/api/v1/dramas?page={n}、
// /api/v1/home；回包 {errcode:0, data:"<base64>"}，data 为 AES-128-CBC
// （key "2acf7e91e9864673"、iv "1c29882d3ddfcfd6"、Pkcs7）加密的 JSON，
// 内层 {success:true, data:{items, pagination:{total_pages}}}。
// home 取 /api/v1/home 的 hot（排行榜）、featured+freshest+各频道（首页推荐）。
const API2 = 'https://api2.chengguodj.com';
const API_KEY = Buffer.from('2acf7e91e9864673', 'utf8');
const API_IV = Buffer.from('1c29882d3ddfcfd6', 'utf8');
const CHANNELS = ['yuanchuang', 'mogai', 'manju', 'zhenren', 'aiduanju'];

function t(v) {
  return String(v == null ? '' : v).trim();
}

function absUrl(u) {
  u = t(u).replace(/\\u002[fF]/g, '/').replace(/\\\//g, '/').replace(/\\/g, '');
  if (!u) return '';
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (u.indexOf('http') === 0) return u;
  if (u.charAt(0) === '/') return SITE + u;
  return SITE + '/' + u;
}

function b64UrlEncode(str) {
  return Buffer.from(str, 'utf8').toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

// 封面（2026-12-08）：pic.*.cn 是 AES 加密图床，站方 /_img/ 能解但回大 PNG
// （数百 KB/张），一屏多张手机加载不全（有的出有的不出）。改走 51chigua
// 解密 + weserv 缩 400px（野果同款，实测回真 PNG 缩图）。
function shrinkCover(u) {
  if (!u) return '';
  return 'https://images.weserv.nl/?url=' + encodeURIComponent(u) + '&w=400&q=75&output=jpg';
}
function proxyImg(raw) {
  raw = absUrl(raw);
  if (!raw) return '';
  if (raw.indexOf(SITE + '/_img/') === 0) {
    try { raw = Buffer.from(raw.slice((SITE + '/_img/').length), 'base64').toString('utf8'); } catch (e) {}
  }
  if (/pic\.[a-z0-9-]+\.cn/i.test(raw)) {
    return shrinkCover('https://51chigua.li768435813.workers.dev/img?url=' + encodeURIComponent(raw));
  }
  return shrinkCover(raw);
}

function apiDecrypt(b64) {
  try {
    const d = crypto.createDecipheriv('aes-128-cbc', API_KEY, API_IV);
    d.setAutoPadding(true);
    const plain = Buffer.concat([d.update(Buffer.from(String(b64 || ''), 'base64')), d.final()]).toString('utf8');
    return JSON.parse(plain);
  } catch (e) {
    return null;
  }
}

const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';
function firstOk(fns) {
  return new Promise((res, rej) => {
    let n = fns.length; let last = null; let done = false;
    fns.forEach((f) => { f().then((v) => { if (!done) { done = true; res(v); } }).catch((e) => { last = e; if (--n === 0 && !done) rej(last); }); });
  });
}
async function apiPost(path) {
  const h = {
    'User-Agent': UA,
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    'Referer': SITE + '/',
  };
  const leg = async (u) => {
    const r = await req.post(u, '{}', { headers: h, timeout: 12000 });
    if (!r || r.status !== 200) throw new Error('api ' + (r && r.status));
    const j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    if (!j || j.errcode !== 0 || typeof j.data !== 'string') throw new Error('api bad');
    const inner = apiDecrypt(j.data);
    if (!inner || inner.success !== true) throw new Error('api decrypt');
    return inner.data || null;
  };
  try {
    return await firstOk([() => leg(API2 + path), () => leg(DFETCH + encodeURIComponent(API2 + path))]);
  } catch (e) { return null; }
}

function apiItemsToList(items) {
  const out = [];
  const seen = {};
  for (const it of items || []) {
    if (!it || typeof it !== 'object') continue;
    const title = t(it.title);
    if (!title) continue;
    const route = t(it.detail_route) || (t(it.slug) ? '/drama/' + t(it.slug) : '');
    if (!route) continue;
    const vid = 'cg:' + route;
    if (seen[vid]) continue;
    seen[vid] = 1;
    let pic = '';
    const cover = it.cover;
    if (cover && typeof cover === 'object') pic = t(cover.url) || t(cover.fallback_url);
    else if (typeof cover === 'string') pic = cover;
    const tot = it.total_episode_count;
    const pub = it.published_episode_count;
    const remarks = (typeof tot === 'number' && tot) ? '全' + tot + '集'
      : (typeof pub === 'number' && pub) ? '已更' + pub + '集' : '';
    out.push({ vod_id: vid, vod_name: title, vod_pic: proxyImg(pic), vod_remarks: remarks });
  }
  return out;
}

async function fetchHtml(url) {
  const h = {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    'Referer': SITE + '/',
  };
  const leg = async (u) => {
    const { data, status } = await req.get(u, { headers: h, timeout: 12000 });
    const text = data == null ? '' : String(data);
    if (status === 200 && text.length > 1000) return text;
    throw new Error('html ' + status);
  };
  try {
    return await firstOk([() => leg(url), () => leg(DFETCH + encodeURIComponent(url))]);
  } catch (e) { return ''; }
}

function parseNuxtArr(html) {
  const m = html.match(/<script[^>]+id=["']__NUXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  try { return JSON.parse(t(m[1])); } catch (e) { return null; }
}

function nuxtVal(arr, idx) {
  if (typeof idx === 'number' && idx >= 0 && idx < arr.length) return arr[idx];
  return idx;
}

function extractList(html) {
  const arr = parseNuxtArr(html);
  if (!arr || !arr.length) return [];
  const items = [];
  const seen = {};
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    if (!('title' in item)) continue;
    if (!('slug' in item) && !('detail_route' in item)) continue;
    let title = nuxtVal(arr, item.title);
    if (!title || typeof title !== 'string') continue;
    title = t(title);
    if (!title) continue;
    let dramaPath = nuxtVal(arr, item.detail_route);
    if (!dramaPath || typeof dramaPath !== 'string') {
      const slug = nuxtVal(arr, item.slug);
      if (slug && typeof slug === 'string') dramaPath = '/drama/' + slug;
    }
    if (!dramaPath || typeof dramaPath !== 'string') continue;
    dramaPath = t(dramaPath);
    if (seen[dramaPath]) continue;
    seen[dramaPath] = 1;
    let pic = '';
    const coverObj = nuxtVal(arr, item.cover);
    if (coverObj && typeof coverObj === 'object') {
      const rawU = nuxtVal(arr, coverObj.url);
      if (rawU && typeof rawU === 'string') pic = rawU;
    }
    const eps = nuxtVal(arr, item.total_episode_count) || nuxtVal(arr, item.published_episode_count);
    const remarks = (typeof eps === 'number' && eps) ? '全' + eps + '集' : '';
    items.push({
      vod_id: 'cg:' + dramaPath,
      vod_name: title,
      vod_pic: proxyImg(pic),
      vod_remarks: remarks,
    });
  }
  return items;
}

// SSR 兜底：API 不通时用服务端直出页（仅第 1 页有内容，page-N 路由已死）。
function catUrl(tid, page) {
  page = parseInt(page, 10) || 1;
  if (tid === 'home') return SITE + '/';
  if (page <= 1) return SITE + '/' + tid;
  return SITE + '/' + tid + '/page-' + page;
}

async function home() {
  return { class: CATS };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const id = String(Array.isArray(body.id) ? body.id[0] : body.id || 'yuanchuang');
  const page = Math.max(1, parseInt(body.page) || 1);

  // 首页推荐：home API 的 featured + freshest + 各频道 section（去重）。
  if (id === 'home') {
    const d = await apiPost('/api/v1/home');
    if (d) {
      const pool = [];
      if (d.featured && d.featured.items) pool.push(...d.featured.items);
      if (d.freshest && d.freshest.items) pool.push(...d.freshest.items);
      if (Array.isArray(d.channel_sections)) {
        for (const s of d.channel_sections) {
          if (s && s.items) pool.push(...s.items);
        }
      }
      const list = apiItemsToList(pool);
      if (list.length) return { page: 1, pagecount: 1, list };
    }
    const html = await fetchHtml(SITE + '/');
    const list = extractList(html);
    return { page: 1, pagecount: 1, list };
  }

  // 排行榜：home API 的 hot（热播榜，按 7 日热度排）。
  if (id === 'rank') {
    const d = await apiPost('/api/v1/home');
    if (d && d.hot && d.hot.items) {
      const list = apiItemsToList(d.hot.items);
      if (list.length) return { page: 1, pagecount: 1, list };
    }
    const html = await fetchHtml(SITE + '/');
    const list = extractList(html);
    return { page: 1, pagecount: 1, list };
  }

  // 频道分类：channels API（真分页，pagecount 取 total_pages）。
  if (CHANNELS.indexOf(id) >= 0) {
    const d = await apiPost('/api/v1/channels/' + id + '?page=' + page);
    if (d && d.items) {
      const list = apiItemsToList(d.items);
      const pg = d.pagination || {};
      const totalPages = (typeof pg.total_pages === 'number' && pg.total_pages) ? pg.total_pages : (list.length ? page + 1 : page);
      return { page, pagecount: totalPages, list };
    }
    const html = await fetchHtml(catUrl(id, page));
    const list = extractList(html);
    return { page, pagecount: list.length ? page + 1 : page, list };
  }

  // 片库索引：dramas API（真分页）。
  if (id === 'browse') {
    const d = await apiPost('/api/v1/dramas?page=' + page);
    if (d && d.items) {
      const list = apiItemsToList(d.items);
      const pg = d.pagination || {};
      const totalPages = (typeof pg.total_pages === 'number' && pg.total_pages) ? pg.total_pages : (list.length ? page + 1 : page);
      return { page, pagecount: totalPages, list };
    }
    const html = await fetchHtml(catUrl(id, page));
    const list = extractList(html);
    return { page, pagecount: list.length ? page + 1 : page, list };
  }

  const html = await fetchHtml(catUrl(id, page));
  const list = extractList(html);
  return { page, pagecount: list.length ? page + 1 : page, list };
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const kw = t(body.wd);
  const page = Math.max(1, parseInt(body.page) || 1);
  if (!kw) return { list: [] };
  const url = SITE + '/search?keyword=' + encodeURIComponent(kw) + (page > 1 ? '&page=' + page : '');
  const html = await fetchHtml(url);
  return { page, pagecount: page, list: extractList(html) };
}

async function resolvePlay(playPath) {
  const url = absUrl(playPath);
  const html = await fetchHtml(url);
  const arr = parseNuxtArr(html);
  if (arr) {
    for (const v of arr) {
      if (typeof v === 'string' && v.indexOf('.m3u8') >= 0 && v.indexOf('http') === 0) {
        return v.replace(/\\u002[fF]/g, '/').replace(/\\\//g, '/');
      }
    }
  }
  const m = html.match(/["'](https?:\/\/[^"'\s<>\\]+\.m3u8[^"'\s<>\\]*)["']/i);
  if (m) return m[1].replace(/\\u002[fF]/g, '/').replace(/\\\//g, '/');
  return '';
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '');
  id = id.replace(/^cg:/, '');
  if (!id) return { list: [] };
  const detailUrl = absUrl(id);
  const html = await fetchHtml(detailUrl);
  let title = '';
  const tm = html.match(/<title>([^<]+)<\/title>/i);
  if (tm) title = t(tm[1].split('-')[0]).replace(/在线观看/g, '').trim();
  if (!title) title = id;
  const slug = id.replace(/\/+$/, '').split('/').pop();
  // 解析分集
  const episodes = [];
  const arr = parseNuxtArr(html);
  if (arr) {
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      if (!('total_episode_count' in item)) continue;
      const tot = nuxtVal(arr, item.total_episode_count);
      if (typeof tot === 'number' && tot > 0) {
        for (let ep = 1; ep <= tot; ep++) {
          episodes.push({ name: '第' + ep + '集', path: '/play/' + slug + '/' + ep });
        }
        break;
      }
    }
  }
  if (!episodes.length) {
    const links = html.match(/href=["'](\/play\/[^"']+)["']/gi) || [];
    const seen = {};
    for (const l of links) {
      const hm = l.match(/href=["'](\/play\/[^"']+)["']/i);
      if (!hm || seen[hm[1]]) continue;
      seen[hm[1]] = 1;
      const num = hm[1].split('/').pop();
      episodes.push({ name: /^\d+$/.test(num) ? '第' + num + '集' : num, path: hm[1] });
    }
  }
  const playFrom = [];
  const playUrls = [];
  if (episodes.length) {
    playFrom.push('橙果');
    playUrls.push(episodes.map(ep => ep.name + '$' + JSON.stringify({ path: ep.path })).join('#'));
  }
  return {
    list: [{
      vod_id: 'cg:' + id,
      vod_name: title,
      vod_pic: '',
      vod_play_from: playFrom.join('$$$'),
      vod_play_url: playUrls.join('$$$'),
    }],
  };
}

// 2026-11-16：媒体 host hls.ohjzmm.cn 直链 VM 侧全通（m3u8/分片/密钥均 200），
// 用户点开仍“直接视频加载失败”——疑似该 host 在用户网络侧被拦（与黄果旧注记的
// CDN 地区拦同类）。播放走 javsb-relay V2（/m3u8?u=，已实测回改写版清单）
// 中转版，验 #EXTM3U 后才用；中转不可用回落直连。
// 2026-12-08：javsb-relay 对 hls.ohjzmm.cn 连接被关（主单都取不到），
// 中转改 f4 /api/hls（实测主单/密钥/分片全通）。先探直连（主单+首分片），
// 通走直连，不通走中转。
const RELAY = 'https://f4-sess-acme-a76e1.vercel.app/api/hls?u=';
async function probeDirect(m3u8Url) {
  try {
    const header = { 'User-Agent': UA, 'Referer': SITE + '/' };
    const r = await req.get(m3u8Url, { headers: { ...header, Range: 'bytes=0-4095' }, timeout: 5000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const text = typeof r.data === 'string' ? r.data : '';
    if (!((r.status === 200 || r.status === 206) && text.includes('#EXTM3U'))) return false;
    const segLine = text.split('\n').map((x) => x.trim()).find((x) => x && x[0] !== '#');
    if (!segLine) return true;
    const segUrl = /^https?:\/\//i.test(segLine) ? segLine : new URL(segLine, m3u8Url).href;
    const sr = await req.get(segUrl, { headers: { ...header, Range: 'bytes=0-1023' }, timeout: 5000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    return sr.status === 200 || sr.status === 206;
  } catch (e) { return false; }
}
async function relayM3u8(m3u8Url) {
  if (!/\.m3u8/i.test(m3u8Url)) return '';
  return RELAY + encodeURIComponent(m3u8Url) + '&r=' + encodeURIComponent(SITE + '/');
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '');
  // 2026-11-10 修“无法播放”：App 有时会把 "第N集${...}" 整段传回，裸 JSON.parse
  // 会抛错导致返回空地址；先剥掉集名前缀再解析，解析失败再用正则抠 path
  const dollar = id.indexOf('$');
  const jsonPart = dollar >= 0 ? id.slice(dollar + 1) : id;
  let payload = null;
  try { payload = JSON.parse(jsonPart); } catch (e) {
    const m = id.match(/\{[^}]*"path"\s*:\s*"[^"]+"/);
    if (m) { try { payload = JSON.parse(m[0] + '}'); } catch (e2) {} }
  }
  if (!payload || !payload.path) return { parse: 0, url: '' };
  const url = await resolvePlay(payload.path);
  if (!url) return { parse: 0, url: '' };
  const directOk = await probeDirect(url);
  return {
    parse: 0,
    url: directOk ? url : await relayM3u8(url),
    header: { 'User-Agent': UA, 'Referer': SITE + '/' },
  };
}

export default function spider() {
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
