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

function proxyImg(raw) {
  raw = absUrl(raw);
  if (!raw) return '';
  if (raw.indexOf(SITE + '/_img/') === 0) return raw;
  try {
    return SITE + '/_img/' + b64UrlEncode(raw);
  } catch (e) {
    return raw;
  }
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

async function apiPost(path) {
  const h = {
    'User-Agent': UA,
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    'Referer': SITE + '/',
  };
  let j = null;
  try {
    const r = await req.post(API2 + path, '{}', { headers: h, timeout: 15000 });
    if (r && r.status === 200) j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  } catch (e) {}
  if (!j) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch(API2 + path, { method: 'POST', headers: h, body: '{}', signal: ctl.signal });
      clearTimeout(t);
      if (r.ok) j = await r.json();
    } catch (e) {}
  }
  if (!j || j.errcode !== 0 || typeof j.data !== 'string') return null;
  const inner = apiDecrypt(j.data);
  if (!inner || inner.success !== true) return null;
  return inner.data || null;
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
  try {
    const { data } = await req.get(url, { headers: h, timeout: 20000 });
    if (data !== undefined && data !== null && data !== '') return String(data);
  } catch (e) {}
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(url, { headers: h, signal: ctl.signal });
    clearTimeout(t);
    if (r.ok) return await r.text();
  } catch (e) {}
  return '';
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
const RELAY = 'https://javsb-relay.li768435813.workers.dev/';
async function relayM3u8(m3u8Url) {
  if (!/\.m3u8/i.test(m3u8Url)) return '';
  try {
    const relayUrl = RELAY + 'm3u8?u=' + encodeURIComponent(m3u8Url);
    const res = await req.get(relayUrl, { headers: { 'User-Agent': UA }, timeout: 15000 });
    const d = res && res.data;
    const text = typeof d === 'string' ? d : (d == null ? '' : String(d));
    if (text.indexOf('#EXTM3U') >= 0) return relayUrl;
  } catch (e) {}
  return '';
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
  const relay = await relayM3u8(url);
  return {
    parse: 0,
    url: relay || url,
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
