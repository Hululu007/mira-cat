// JavDock — www.javdock.com/zh（WordPress dock 主题，与 javxxx 同族）
// 播放链（2026-12-07 逆向 cast.js 0.3.1 + 播放器 main.js 坐实）：
//   详情页 #player-wrapper[data-ts-live][data-ts-id]；
//   sources = fme(tsId, tsLive, true)（RC4，密钥 reverse(btoa(tsId+"_0x48107a"))，
//   解后是 base64 再 atob 一次）；POST /api/play/ {sources, ep, ver:'2'}；
//   响应 data 用 fme(tsId, data, false)（后缀 'undefined'）得
//   //video.javdock.com/p/<code>?t=&s= 播放页；播放页 data-config 用
//   configDecrypt（key=btoa(path+search).slice(6,22)，RC4 密钥
//   reverse(btoa(key+"_0x59a0e4"))）得 {src,img,vtt}；src 是 base64 的
//   [{file,type,label}]（Streamtape get_video）；get_video 手动跟 302 到
//   tapecontent mp4（最终链不绑 IP）。reserve 为备用播放页（同法解密）。
// 取数：手机直连优先，失败走 f4-sess dfetch 中转（javdock 已入白名单且支持
//   POST 透传），列表再兜 jina。链路尽量同出口（直连链/中转链二选一整链跑）。
// 分类：v 号动态解析（首页 /zh/ 链接），type_id 只用 slug。
// 站内无 LTX 内容（搜索 LTX=0）；无码破解（decensored）为对应档位。
// 有番号的片接字幕聚合（照 supjav 字幕芯，含 subHttp/SUB_UA/subCleanText）。
import req from '../../util/req.js';

const KEY = 'py_javdock';
const NAME = 'JavDock';
const HOST = 'https://www.javdock.com';
const ZH = HOST + '/zh';
const JINA = 'https://r.jina.ai/';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';
const JDPLAY = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?x=1';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const CLASSES = [
  { type_id: 'uncensored-leaked', type_name: '无码流出' },
  { type_id: 'decensored', type_name: '无码破解' },
  { type_id: 'uncensored', type_name: '无码' },
  { type_id: 'chinese-subtitle', type_name: '中文字幕' },
  { type_id: 'tag-big-asses', type_name: '巨尻' },
  { type_id: 'tag-huge-butt', type_name: '大屁股' },
  { type_id: 'tag-big-breasts', type_name: '巨乳' },
  { type_id: 'censored', type_name: '有码' },
  { type_id: 'amateur', type_name: '素人' },
  { type_id: 'tags', type_name: '标签' },
  { type_id: 'studios', type_name: '片商' },
  { type_id: 'actress', type_name: '女优' },
];

const FILTERS = {
  decensored: [
    { key: 'sub', name: '子分类', value: [
      { n: '无码流出', v: 'uncensored-leaked' },
    ] },
  ],
  uncensored: [
    { key: 'sub', name: '子分类', value: [
      { n: 'FC2 PPV', v: 'fc2-ppv' },
      { n: '東京熱', v: 'tokyo-hot' },
    ] },
  ],
  censored: [
    { key: 'sub', name: '子分类', value: [
      { n: '中文字幕', v: 'chinese-subtitle' },
      { n: '英文字幕', v: 'english-subtitle' },
      { n: '印尼字幕', v: 'subtitle-indonesia' },
    ] },
  ],
};

// 子分类的父分类路径（站方真实 URL 结构）
const SUB_PARENT = {
  'uncensored-leaked': 'decensored',
  'fc2-ppv': 'uncensored',
  'tokyo-hot': 'uncensored',
  'chinese-subtitle': 'censored',
  'english-subtitle': 'censored',
  'subtitle-indonesia': '',
};

const V_DEFAULT = {
  'censored': 'v10',
  'uncensored': '',
  'amateur': 'v21',
  'decensored': 'v11',
  'chinese-subtitle': 'v13',
  'fc2-ppv': 'v9',
  'english-subtitle': 'v9',
  'subtitle-indonesia': 'v1',
  'uncensored-leaked': '',
  'tokyo-hot': '',
};

let vMapCache = null;

function clean(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}
function absUrl(u, base) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('//')) return 'https:' + u;
  const b = base || HOST;
  return b + (u.startsWith('/') ? u : '/' + u);
}
function isRealHtml(t) {
  if (!t || typeof t !== 'string') return false;
  if (/Just a moment|Attention Required|challenges\.cloudflare/i.test(t)) return false;
  return t.length >= 800;
}

// ---------- base64 / RC4 ----------
function b64ToBytes(b64) {
  const bin = atob(String(b64 || '').replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function strToBytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}
function bytesToStr(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}
function rc4(keyBytes, dataBytes) {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + keyBytes[i % keyBytes.length]) & 0xff;
    const t = S[i]; S[i] = S[j]; S[j] = t;
  }
  let a = 0; j = 0;
  const out = new Uint8Array(dataBytes.length);
  for (let n = 0; n < dataBytes.length; n++) {
    a = (a + 1) & 0xff;
    j = (j + S[a]) & 0xff;
    const t = S[a]; S[a] = S[j]; S[j] = t;
    out[n] = dataBytes[n] ^ S[(S[a] + S[j]) & 0xff];
  }
  return out;
}
// cast.js fme：RC4(atob(data)) 后再 atob 一次
function fme(tsId, encB64, isFirst) {
  try {
    const suffix = isFirst ? '_0x48107a' : 'undefined';
    const keyB64 = bytesToB64(strToBytes('' + tsId + suffix));
    const keyBytes = strToBytes(keyB64.split('').reverse().join(''));
    const plain = b64ToBytes(bytesToStr(rc4(keyBytes, b64ToBytes(encB64))));
    return bytesToStr(plain);
  } catch (e) { return ''; }
}
// 播放器 data-config 解密（与 javxxx 同款）
function configDecrypt(blob, playerAbs) {
  try {
    const m = String(playerAbs || '').match(/^https?:\/\/[^/]+([^?#]*)(\?[^#]*)?/);
    const pathSearch = (m ? m[1] : '') + (m && m[2] ? m[2] : '');
    const keyStr = bytesToB64(strToBytes(pathSearch)).substring(6, 22);
    const keyB64 = bytesToB64(strToBytes(keyStr + '_0x59a0e4'));
    const keyBytes = strToBytes(keyB64.split('').reverse().join(''));
    const cipher = b64ToBytes(blob);
    if (!cipher.length || !keyBytes.length) return null;
    const plain = b64ToBytes(bytesToStr(rc4(keyBytes, cipher)));
    if (!plain.length) return null;
    return JSON.parse(bytesToStr(plain));
  } catch (e) { return null; }
}

// ---------- 取页 ----------
async function reqText(url, referer, timeout) {
  try {
    const r = await req.get(url, {
      headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9', 'Referer': referer || ZH + '/' },
      timeout: timeout || 20000, responseType: 'text',
    });
    return typeof r.data === 'string' ? r.data : '';
  } catch (e) { return ''; }
}
async function dfetchText(url) {
  try {
    const r = await req.get(DFETCH + encodeURIComponent(url), { headers: { 'User-Agent': UA }, timeout: 25000, responseType: 'text' });
    return typeof r.data === 'string' ? r.data : '';
  } catch (e) { return ''; }
}
async function getText(url, referer) {
  let t = await reqText(url, referer);
  if (isRealHtml(t)) return t;
  t = await dfetchText(url);
  if (isRealHtml(t)) return t;
  return '';
}
async function getListText(url, referer) {
  let t = await getText(url, referer);
  if (t) return t;
  try {
    const r = await req.get(JINA + url, { headers: { 'User-Agent': UA, 'x-respond-with': 'html' }, timeout: 30000, responseType: 'text' });
    t = typeof r.data === 'string' ? r.data : '';
    if (isRealHtml(t)) return t;
  } catch (e) {}
  return '';
}

// ---------- v 号动态解析 ----------
function parseVMap(html) {
  const m = {};
  const re = /\/zh\/(v\d+)\/(?:category|tag)\/([a-z0-9\-]+)\//gi;
  let mm;
  while ((mm = re.exec(html || '')) !== null) {
    const slug = mm[2].toLowerCase();
    if (!m[slug]) m[slug] = mm[1];
  }
  return m;
}
async function getVMap(force) {
  if (vMapCache && !force) return vMapCache;
  const html = await getText(ZH + '/', ZH + '/');
  const m = parseVMap(html);
  if (Object.keys(m).length) vMapCache = m;
  return vMapCache || {};
}
function vFor(slug, vmap) {
  const s = String(slug || '').toLowerCase();
  if (vmap && vmap[s]) return vmap[s];
  return V_DEFAULT[s] || '';
}
function catUrl(slug, page, vmap) {
  const parent = SUB_PARENT[slug];
  const v = vFor(slug, vmap);
  let path;
  if (parent) path = '/zh/' + (v ? v + '/' : '') + 'category/' + parent + '/' + slug + '/';
  else if (slug === 'subtitle-indonesia') path = '/zh/' + (v ? v + '/' : '') + 'category/' + slug + '/';
  else path = '/zh/' + (v ? v + '/' : '') + 'category/' + slug + '/';
  return HOST + path + (page > 1 ? 'page/' + page + '/' : '');
}
function tagUrl(slug, page, vmap) {
  const v = vFor(slug, vmap);
  return HOST + '/zh/' + (v ? v + '/' : '') + 'tag/' + slug + '/' + (page > 1 ? 'page/' + page + '/' : '');
}

// ---------- 列表解析 ----------
function parseCards(html) {
  const items = [];
  const seen = new Set();
  const re = /<a[^>]+href="(https?:\/\/www\.javdock\.com\/zh\/video\/([^"/]+)\/)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html || '')) !== null) {
    const slug = m[2];
    if (seen.has(slug)) continue;
    const inner = m[3];
    const img = (inner.match(/<img[^>]+(?:src|data-src|data-lazy-src)="([^"]+)"/i) || [])[1] || '';
    const alt = (inner.match(/<img[^>]+alt="([^"]*)"/i) || [])[1] || '';
    const titleM = inner.match(/title="([^"]+)"/i);
    let name = clean(alt || (titleM ? titleM[1] : ''));
    if (!name) {
      const txt = clean(inner);
      name = txt.length > 3 ? txt : slug.toUpperCase();
    }
    if (!img && name === slug.toUpperCase()) continue;
    seen.add(slug);
    items.push({
      vod_id: HOST + '/zh/video/' + slug + '/',
      vod_name: name,
      vod_pic: absUrl(img),
      vod_remarks: '',
    });
  }
  return items;
}
function parsePagecount(html, page) {
  let max = page;
  const re = /\/page\/(\d+)\//g;
  let m;
  while ((m = re.exec(html || '')) !== null) {
    const n = parseInt(m[1], 10);
    if (n > max) max = n;
  }
  return max;
}

// ---------- 播放链 ----------
async function postPlay(sources, ep, via) {
  const body = 'sources=' + encodeURIComponent(sources) + '&ep=' + ep + '&ver=2';
  const headers = {
    'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'Accept': 'application/json, text/javascript, */*; q=0.01',
    'X-Requested-With': 'XMLHttpRequest', 'Origin': HOST, 'Referer': ZH + '/',
  };
  try {
    if (via === 'dfetch') {
      const r = await req.post(DFETCH + encodeURIComponent(HOST + '/api/play/'), body, { headers, timeout: 25000, responseType: 'text' });
      const t = typeof r.data === 'string' ? r.data : JSON.stringify(r.data || {});
      return JSON.parse(t);
    }
    const r = await req.post(HOST + '/api/play/', body, { headers, timeout: 20000, responseType: 'text' });
    const t = typeof r.data === 'string' ? r.data : JSON.stringify(r.data || {});
    return JSON.parse(t);
  } catch (e) { return null; }
}
async function resolveStreamtape(file, via) {
  if (!/streamtape\.com\/get_video/i.test(file)) return file;
  if (via === 'dfetch') {
    // 中转链：get_video 令牌绑铸造出口，须同出口跟跳；dfetch 回 X-Final-Url
    try {
      const r = await req.get(DFETCH + encodeURIComponent(file), {
        headers: { 'User-Agent': UA }, timeout: 25000, responseType: 'text', validateStatus: () => true,
      });
      const fin = r.headers && (r.headers['x-final-url'] || r.headers['X-Final-Url']);
      if (fin && /tapecontent\.net/i.test(fin)) return fin;
    } catch (e) {}
  }
  try {
    const r = await req.get(file, {
      headers: { 'User-Agent': UA, 'Referer': 'https://streamtape.com/' },
      timeout: 15000, maxRedirects: 0, validateStatus: () => true,
    });
    const loc = r.headers && (r.headers.location || r.headers.Location);
    if (loc && /^https?:\/\//i.test(loc)) return loc;
  } catch (e) {}
  return file;
}
async function linesFromPlayer(playerUrl, via) {
  const html = via === 'dfetch' ? await dfetchText(playerUrl) : await reqText(playerUrl, ZH + '/');
  const blob = ((html || '').match(/data-config="([^"]+)"/) || [])[1] || '';
  if (!blob) return [];
  const cfg = configDecrypt(blob, playerUrl);
  if (!cfg || !cfg.src) return [];
  let sources = [];
  try { sources = JSON.parse(bytesToStr(b64ToBytes(String(cfg.src)))); } catch (e) { return []; }
  const lines = [];
  for (const s of sources) {
    let file = String(s.file || '').replace(/\\\//g, '/');
    if (!file) continue;
    file = await resolveStreamtape(file, via);
    const label = String(s.label || '').trim();
    const h = (label.match(/(\d{3,4})p/i) || [])[1];
    lines.push({ name: h ? h + 'p' : (label && label !== 'auto' ? label : 'MP4'), url: file, type: /\.m3u8(\?|$)/i.test(file) ? 'hls' : 'mp4' });
  }
  return lines;
}
// reserve 展开：站方 reserve 已从单个 fme 密文改成 JSON 数组
// [{data, lo:"mp"|"de"|"nl"|...}]（多镜像播放页）；旧版当单个密文解全灭。
function reserveCandidates(resp) {
  const out = [];
  if (resp && resp.data) out.push(resp.data);
  const rv = resp && resp.reserve;
  if (!rv) return out;
  const s = String(rv).trim();
  if (s.charAt(0) === '[') {
    try { for (const it of JSON.parse(s)) if (it && it.data) out.push(it.data); return out; } catch (e) { /* 落单密文 */ }
  }
  out.push(rv);
  return out;
}

async function resolveChain(tsLive, tsId, ep, via) {
  const sources = fme(tsId, tsLive, true);
  if (!sources) return [];
  const resp = await postPlay(sources, ep, via);
  if (!resp || !resp.status) return [];
  const candidates = reserveCandidates(resp);
  for (const enc of candidates) {
    const purl = fme(tsId, enc, false);
    if (!purl) continue;
    const abs = absUrl(purl);
    if (!/video\.javdock\.com/i.test(abs)) continue;
    const lines = await linesFromPlayer(abs, via);
    if (lines.length) return lines;
  }
  return [];
}
async function resolveEpisodes(tsLive, tsId, epCount) {
  // 整链同出口：直连链先行，失败整链走中转
  for (const via of ['direct', 'dfetch']) {
    const eps = [];
    let ok = true;
    for (let ep = 1; ep <= epCount; ep++) {
      const lines = await resolveChain(tsLive, tsId, ep, via);
      if (!lines.length) { ok = false; break; }
      for (const ln of lines) {
        const nm = epCount > 1 ? ('第' + ep + '集' + (lines.length > 1 ? '·' + ln.name : '')) : ln.name;
        eps.push(nm.replace(/[#\$]/g, ' ') + '$' + ln.url);
      }
    }
    if (ok && eps.length) return eps;
  }
  return [];
}

// ---------- 接口 ----------
async function init() { return {}; }

async function home() {
  const filters = JSON.parse(JSON.stringify(FILTERS));
  // 标签/片商/女优：站内索引现取做筛选卡片（扁平维度挂各自顶级分类）
  try {
    const th = await getText(ZH + '/tags/', ZH + '/');
    const tags = [];
    const seen = new Set();
    const re = /\/zh\/(?:v\d+\/)?tag\/([a-z0-9\-]+)\/"[^>]*>([^<]{1,24})</gi;
    let m;
    while ((m = re.exec(th || '')) !== null && tags.length < 120) {
      const slug = m[1].toLowerCase();
      const nm = clean(m[2]);
      if (!nm || /videos$/i.test(nm) || seen.has(slug)) continue;
      seen.add(slug);
      tags.push({ n: nm, v: slug });
    }
    if (tags.length) filters.tags = [{ key: 'tag', name: '标签', value: tags }];
  } catch (e) {}
  try {
    const sh = await getText(ZH + '/studios/', ZH + '/');
    const studios = [];
    const seen = new Set();
    const re = /\/zh\/studio\/([a-z0-9\-]+)\/"[^>]*>([^<]{1,40})</gi;
    let m;
    while ((m = re.exec(sh || '')) !== null && studios.length < 120) {
      const slug = m[1].toLowerCase();
      const nm = clean(m[2]);
      if (!nm || /videos$/i.test(nm) || seen.has(slug)) continue;
      seen.add(slug);
      studios.push({ n: nm, v: slug });
    }
    if (studios.length) filters.studios = [{ key: 'studio', name: '片商', value: studios }];
  } catch (e) {}
  try {
    const ah = await getText(ZH + '/pornstars/', ZH + '/');
    const stars = [];
    const seen = new Set();
    const re = /\/zh\/pornstar\/([a-z0-9\-]+)\/"[^>]*>([\s\S]{0,600}?)<\/a>/gi;
    let m;
    while ((m = re.exec(ah || '')) !== null && stars.length < 120) {
      const slug = m[1].toLowerCase();
      const alt = (m[2].match(/alt="([^"]+)"/i) || [])[1] || '';
      const nm = clean(alt) || clean(m[2]);
      if (!nm || /videos$/i.test(nm) || seen.has(slug)) continue;
      seen.add(slug);
      stars.push({ n: nm, v: slug });
    }
    if (stars.length) filters.actress = [{ key: 'star', name: '女优', value: stars }];
  } catch (e) {}
  return { class: CLASSES, filters };
}

async function homeVod() {
  const html = await getListText(ZH + '/', ZH + '/');
  return { list: parseCards(html).slice(0, 24) };
}

async function category(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const tid = String(body.type_id || body.id || '');
  const page = Math.max(1, parseInt(body.page || body.pg || '1', 10) || 1);
  const extend = body.filters || body.extend || {};
  const vmap = await getVMap(false);
  let url = '';
  if (tid === 'tags') {
    url = tagUrl(String(extend.tag || 'creampie'), page, vmap);
  } else if (tid === 'studios') {
    url = ZH + '/studio/' + String(extend.studio || 's1-no-1-style') + '/' + (page > 1 ? 'page/' + page + '/' : '');
  } else if (tid === 'actress') {
    url = ZH + '/pornstar/' + String(extend.star || 'aoi-tsukasa') + '/' + (page > 1 ? 'page/' + page + '/' : '');
  } else if (tid.startsWith('tag-')) {
    url = tagUrl(tid.slice(4), page, vmap);
  } else {
    const sub = String(extend.sub || '');
    url = catUrl(sub || tid, page, vmap);
  }
  const html = await getListText(url, ZH + '/');
  const list = parseCards(html);
  return { page, pagecount: parsePagecount(html, page), limit: 24, total: 0, list };
}

async function detail(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const durl = String(body.id || '');
  const html = await getText(durl, ZH + '/');
  const slug = (durl.match(/\/video\/([^/]+)\//) || [])[1] || '';
  const title = clean(((html || '').match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || slug.toUpperCase());
  const pic = absUrl(((html || '').match(/og:image"\s+content="([^"]+)"/i) || [])[1] || '');
  const code = clean(((html || '').match(/Code:<\/span>\s*<span[^>]*>([^<]+)<\/span>/i) || [])[1] || '');
  const date = clean(((html || '').match(/日期:<\/span>\s*([0-9\-]+)/i) || [])[1] || '');
  const actors = [];
  const acRe = /\/zh\/pornstar\/[a-z0-9\-]+\/"[^>]*>([^<]+)</gi;
  let am;
  const seenA = new Set();
  while ((am = acRe.exec(html || '')) !== null) {
    const nm = clean(am[1]);
    if (nm && !seenA.has(nm)) { seenA.add(nm); actors.push(nm); }
  }
  const studio = clean(((html || '').match(/片商:<\/span>\s*<a[^>]*>([^<]+)<\/a>/i) || [])[1] || '');
  const tagNames = [];
  const tgRe = /\/zh\/(?:v\d+\/)?(?:tag|category)\/[a-z0-9\-\/]+\/"[^>]*title="([^"]+)"/gi;
  let tm;
  while ((tm = tgRe.exec(html || '')) !== null) {
    const nm = clean(tm[1]);
    if (nm && !tagNames.includes(nm)) tagNames.push(nm);
  }
  const tsLive = ((html || '').match(/data-ts-live="([^"]+)"/) || [])[1] || '';
  const tsId = ((html || '').match(/data-ts-id="([^"]+)"/) || [])[1] || '';
  let eps = [];
  // 2026-12-10：playFrom/playUrl 必须在 detail 内声明（此前错放在 resolveEpisodes 内，
  // detail 赋值成隐式全局、严格模式下 ReferenceError，且跨请求泄漏）。
  let playFrom = '';
  let playUrl = '';
  if (tsLive && tsId && slug) {
    // 只探集数；集 id 用 slug|ep，播放时现铸（tapecontent 直链绑取播放页的出口 IP，
    // 详情时铸的直链到播放时可能已失效/绑错出口——2026-12-08 真机「解析出 mp4 但播不了」根因）
    // 集数+判型+档位走中转 jdinfo（240 秒缓存，详情不手机 POST 避限流）；
    // jdinfo 失败重试一次；HLS 档位中转取不到时手机现铸取 master 档位（铸造缓存与播放共用）
    let epCount = 1;
    let kind = '';
    let vars = [];
    // 2026-12-11：详情与 jdinfo 并行起跨源全档位解析（12 秒封顶，不等它）——
    // 点播时现解 16 秒致手机转圈的根因：详情只给懒 id、播放时才现铸。
    // 详情直接给直链则点开即播；超时/失败则回落懒 id 老路。
    const crossP = Promise.race([
      crossAllMissavTracks(code).catch(() => []),
      new Promise((resolve) => setTimeout(() => resolve([]), 15000)),
    ]);
    for (let attempt = 0; attempt < 2 && !kind; attempt++) {
      try {
        const ir = await req.get(JDPLAY + '&mode=jdinfo&slug=' + encodeURIComponent(slug) + '&ep=1', { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text' });
        const info = JSON.parse(typeof ir === 'string' ? ir : String((ir && ir.data) || ''));
        if (info && info.ok) {
          epCount = Math.min(12, Math.max(1, parseInt(info.eps, 10) || 1));
          kind = info.kind || '';
          vars = Array.isArray(info.vars) ? info.vars : [];
        }
      } catch (e) { /* 重试 */ }
    }
    // 2026-12-10：eps 不可直接当集数——站方 /api/play/ 对不存在的集回 POST_FAIL
    // （waaa-682 eps=2 但第 2 集不存在，旧版凭空造出永远播不了的第 2 集）。
    // ep>1 逐集 jdinfo 验存在，失败即截断。
    if (kind && epCount > 1) {
      for (let ep = 2; ep <= epCount; ep++) {
        let okEp = false;
        try {
          const er = await req.get(JDPLAY + '&mode=jdinfo&slug=' + encodeURIComponent(slug) + '&ep=' + ep, { headers: { 'User-Agent': UA }, timeout: 15000, responseType: 'text' });
          const einfo = JSON.parse(typeof er === 'string' ? er : String((er && er.data) || ''));
          okEp = !!(einfo && einfo.ok);
        } catch (e) { okEp = false; }
        if (!okEp) { epCount = ep - 1; break; }
      }
    }
    // 2026-12-11：单集优先出直链线——跨源档位直链 + MP4 中转直链，点开即播；
    // 多集仍走懒 id（跨源只解本集）。直链无一可用时回落懒 id 老路。
    const crossTracks = epCount === 1 ? await crossP.catch(() => []) : [];
    let directLines = [];
    if (epCount === 1) {
      for (const t of (crossTracks || [])) {
        if (t && t.url) directLines.push({ name: (t.h ? t.h + 'p' : 'HLS'), url: String(t.url) });
      }
      if (kind === 'mp4') {
        const relayUrl = JDPLAY + '&mode=jdplay&slug=' + encodeURIComponent(slug) + '&ep=1';
        try {
          const rp = await req.get(relayUrl, { headers: { 'User-Agent': UA, 'Range': 'bytes=0-1023' }, timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
          const rbuf = rp && rp.data ? Buffer.from(rp.data) : null;
          const rct = String((rp && rp.headers && (rp.headers['content-type'] || rp.headers['Content-Type'])) || '');
          if (rp && rp.status >= 200 && rp.status < 300 && rbuf && rbuf.length > 0 && (/video\/mp4|video\/mp2t|application\/octet-stream/i.test(rct) || rbuf.slice(4, 8).toString('latin1') === 'ftyp')) {
            directLines.unshift({ name: 'MP4', url: relayUrl });
          }
        } catch (e) { /* 无 MP4 直链 */ }
      }
    }
    if (directLines.length) {
      playFrom = directLines.map((l) => l.name).join('$$$');
      playUrl = directLines.map((l) => l.name + '$' + l.url).join('$$$');
      if (kind === 'hls') crossCached(slug, 0); // 后台仍预热点播兜底
    } else {
    if (kind === 'hls') crossCached(slug, 0); // 详情时后台预热跨源现解，点播直接用缓存
    // 2026-12-10：jdinfo vars 为空时不再详情内阻塞等 mintPhone（现铸+取 master 极慢，
    // paioh-001 实测详情 28 秒致手机超时转圈）；档位由点播时跨源现解给，详情只出单条 HLS 线。
    // lineDefs 在 vars 为空时本就回单条 HLS 线。
    if (!kind) {
      const sources = fme(tsId, tsLive, true);
      let resp0 = null;
      if (sources) {
        resp0 = await postPlay(sources, 1, 'direct') || await postPlay(sources, 1, 'dfetch');
        if (resp0 && resp0.eps) epCount = Math.min(12, Math.max(1, parseInt(resp0.eps, 10) || 1));
      }
      try {
        if (resp0 && resp0.data) {
          const purl1 = absUrl(fme(tsId, resp0.data, false));
          if (/video\d*\.javdock\.com/i.test(purl1)) {
            const ph1 = await dfetchText(purl1);
            const blob1 = ((ph1 || '').match(/data-config="([^"]+)"/) || [])[1] || '';
            const cfg1 = blob1 ? configDecrypt(blob1, purl1) : null;
            if (cfg1 && cfg1.src) {
              const srcs1 = JSON.parse(bytesToStr(b64ToBytes(String(cfg1.src))));
              if (srcs1.length) kind = /\.m3u8(\?|$)/i.test(String(srcs1[0].file || '')) ? 'hls' : 'mp4';
            }
          }
        }
      } catch (e) { /* 判型失败 */ }
    }
    // 分线：HLS 按真实档位分线，只留 720p 及以上（无 720+ 时留最高一档单线）；MP4 站方只有一条流
    const lineDefs = [];
    if (kind === 'hls') {
      const hs = vars.map((v) => parseInt(v.h, 10) || 0).filter((h) => h > 0).sort((a, b) => b - a);
      const keep = hs.filter((h) => h >= 720);
      if (keep.length) for (const h of keep) lineDefs.push({ name: h + 'p', h });
      else lineDefs.push({ name: 'HLS', h: 0 });
    } else if (kind === 'mp4') {
      lineDefs.push({ name: 'MP4', h: 0 });
    } else {
      lineDefs.push({ name: '播放', h: 0 });
    }
    const fromParts = [];
    const urlParts = [];
    // 2026-12-10：集 id 末尾带判型（h=hls/m=mp4），点播直接按型走，省掉 jdinfo
    // 那次 Vercel 往返（VM 实测 5 秒），也避 jdinfo 偶发失败落慢腿。
    const kindTag = kind === 'hls' ? 'h' : kind === 'mp4' ? 'm' : '';
    for (const ld of lineDefs) {
      fromParts.push(ld.name);
      const epsForLine = [];
      for (let ep = 1; ep <= epCount; ep++) {
        epsForLine.push((epCount > 1 ? '第' + ep + '集' : ld.name) + '$jd:' + slug + '@@' + ep + '@@' + ld.h + (kindTag ? '@@' + kindTag : ''));
      }
      urlParts.push(epsForLine.join('#'));
    }
    playFrom = fromParts.join('$$$');
    playUrl = urlParts.join('$$$');
    }
  }
  if (!eps.length) eps = ['正片$' + durl];
  const vod = {
    vod_id: durl,
    vod_name: title,
    vod_pic: pic,
    vod_remarks: code,
    vod_year: (date.match(/(\d{4})/) || [])[1] || '',
    vod_class: tagNames.join(' / '),
    vod_actor: actors.join(' '),
    vod_director: studio,
    vod_content: title,
    vod_play_from: playFrom || 'JavDock',
    vod_play_url: playUrl || eps.join('#'),
  };
  subRegister([code, slug, durl], vod);
  return { list: [vod] };
}

// 手机出口现铸：播放页必须手机直连取（get_video 的 ip= 绑取播放页的出口），
// 直链探活通才用直链；任一步失败落 jdplay 中转流（服务端同出口铸造+回媒体字节）
// 手机现铸（缓存 120 秒：详情判档与播放共用一次 POST，避站方 60 秒限流）
const mintCache = new Map();
async function mintPhone(slug, ep) {
  const key = slug + '@@' + ep;
  const hit = mintCache.get(key);
  if (hit && Date.now() - hit.ts < 120000) return hit.m;
  const m = await mintPhoneRaw(slug, ep);
  if (m) mintCache.set(key, { ts: Date.now(), m });
  return m;
}
async function jdpostMint(slug, ep) {
  try {
    const r = await req.get(JDPLAY + '&mode=jdpost&slug=' + encodeURIComponent(slug) + '&ep=' + ep, { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text' });
    const info = JSON.parse(typeof r === 'string' ? r : String((r && r.data) || ''));
    if (info && info.ok && info.tsId) return info;
  } catch (e) { /* 落直铸 */ }
  return null;
}

async function playerToBest(purl, viaRelayFirst) {
  const purlS = purl.replace(/(\/p\/[A-Za-z0-9]+)(\?)/, '$1/$2');
  const tries = viaRelayFirst
    ? [['relay', purl], ['direct', purl], ['directS', purlS]]
    : [['direct', purl], ['directS', purlS], ['relay', purl]];
  for (const [via, u] of tries) {
    let phtml = '';
    try {
      if (via === 'relay') phtml = await dfetchText(u);
      else {
        const r = await req.get(u, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9', 'Referer': 'https://video.javdock.com/' }, timeout: 15000, responseType: 'text', validateStatus: () => true });
        phtml = String((r && r.data) || '');
      }
    } catch (e) { phtml = ''; }
    const blob = ((phtml || '').match(/data-config="([^"]+)"/) || [])[1] || '';
    if (!blob) continue;
    const cfg = configDecrypt(blob, purl);
    if (!cfg || !cfg.src) continue;
    let srcs = [];
    try { srcs = JSON.parse(bytesToStr(b64ToBytes(String(cfg.src)))); } catch (e) { continue; }
    let best = null;
    for (const s of srcs) {
      const file = String(s.file || '').replace(/\\\//g, '/');
      if (!file) continue;
      const h = parseInt(((String(s.label || '').match(/(\d{3,4})p/i) || [])[1] || '0'), 10);
      if (!best || h > best.h) best = { file, h };
    }
    if (best) return { best, viaRelay: via === 'relay', purlS };
  }
  return null;
}

async function hlsVarsOf(final, purl) {
  const vars = [];
  try {
    const mr = await req.get(final, { headers: { 'User-Agent': UA, 'Referer': purl, 'Origin': 'https://video.javdock.com' }, timeout: 8000, responseType: 'text', validateStatus: () => true });
    const mt = String((mr && mr.data) || '');
    if (mr && mr.status === 200 && mt.indexOf('#EXTM3U') >= 0) {
      const lines = mt.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const mm = lines[i].match(/RESOLUTION=(\d+)x(\d+)/i);
        if (mm) {
          const nl = (lines[i + 1] || '').trim();
          if (nl && nl.charAt(0) !== '#') vars.push({ h: parseInt(mm[2], 10), url: new URL(nl, final).href });
        }
      }
    }
  } catch (e) { /* vars 空，播放时深探 */ }
  return vars;
}

async function mintPhoneRaw(slug, ep) {
  // 路 A（javxxx 同款分工）：POST 走中转 jdpost（同调用带 cookie 铸，手机直 POST 被 CF 拦、
  // dfetch 通用 POST 无 cookie 恒失败）；播放页与流全走手机直连（令牌绑播放页取数出口=手机）
  const jp = await jdpostMint(slug, ep);
  if (jp) {
    const candidates = reserveCandidates(jp);
    for (const enc of candidates) {
      const purl = absUrl(fme(jp.tsId, enc, false));
      if (!/video\d*\.javdock\.com/i.test(purl)) continue;
      const pb = await playerToBest(purl, false);
      if (!pb) continue;
      const isHlsFile = /\.m3u8(\?|$)/i.test(pb.best.file);
      if (isHlsFile && pb.viaRelay) {
        // 播放页只能中转取到：令牌绑中转出口，手机取流大概率 403；仍交手机深探定生死，
        // 深探不过落站内播放（PURL）
        const vars = await hlsVarsOf(pb.best.file, purl);
        return { purl, purlS: pb.purlS, final: pb.best.file, isHls: true, vars, viaRelay: true };
      }
      const final = await resolveStreamtape(pb.best.file, 'direct');
      if (!/^https?:\/\//i.test(final)) continue;
      const isHls = /\.m3u8(\?|$)/i.test(final);
      const out = { purl, purlS: pb.purlS, final, isHls, vars: [], viaRelay: false };
      if (isHls) out.vars = await hlsVarsOf(final, purl);
      return out;
    }
  }
  // 路 B：中转全铸（jdinfo dbg final+purl），手机取流（vdcdn 若只拦机房 ASN 则通）
  try {
    const r = await req.get(JDPLAY + '&mode=jdinfo&slug=' + encodeURIComponent(slug) + '&ep=' + ep + '&dbg=1', { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text' });
    const info = JSON.parse(typeof r === 'string' ? r : String((r && r.data) || ''));
    if (info && info.ok && info.final && info.purl) {
      const isHls = /\.m3u8(\?|$)/i.test(info.final);
      const out = { purl: info.purl, purlS: info.purl.replace(/(\/p\/[A-Za-z0-9]+)(\?)/, '$1/$2'), final: info.final, isHls, vars: [], viaRelay: true };
      if (isHls) out.vars = await hlsVarsOf(info.final, info.purl);
      return out;
    }
  } catch (e) { /* 落直铸 */ }
  // 路 C：手机直铸（详情+POST 直连）
  const durl = ZH + '/video/' + slug + '/';
  let html = '';
  try { html = await reqText(durl, ZH + '/'); } catch (e) { html = ''; }
  let mTs = (html || '').match(/data-ts-id="([^"]+)"/);
  if (!mTs) {
    try { html = await dfetchText(durl); } catch (e) { html = ''; }
    mTs = (html || '').match(/data-ts-id="([^"]+)"/);
  }
  if (!mTs) return null;
  const tsId = mTs[1];
  const tsLive = ((html || '').match(/data-ts-live="([^"]+)"/) || [])[1] || '';
  const sources = fme(tsId, tsLive, true);
  if (!sources) return null;
  const resp = await postPlay(sources, ep, 'direct');
  if (!resp || !resp.status) return null;
  const candidates = reserveCandidates(resp);
  for (const enc of candidates) {
    const purl = absUrl(fme(tsId, enc, false));
    if (!/video\d*\.javdock\.com/i.test(purl)) continue;
    const pb = await playerToBest(purl, false);
    if (!pb) continue;
    const final = await resolveStreamtape(pb.best.file, 'direct');
    if (!/^https?:\/\//i.test(final)) continue;
    const isHls = /\.m3u8(\?|$)/i.test(final);
    const out = { purl, purlS: pb.purlS, final, isHls, vars: [], viaRelay: pb.viaRelay };
    if (isHls) out.vars = await hlsVarsOf(final, purl);
    return out;
  }
  return null;
}

async function probeHlsVariant(m, wantH) {
  const pheaders = { 'User-Agent': UA, 'Referer': m.purl, 'Origin': 'https://video.javdock.com' };
  let vurl = '';
  if (m.vars && m.vars.length) {
    const sorted = m.vars.slice().sort((a, b) => b.h - a.h);
    const pick = (wantH && sorted.find((v) => v.h === wantH)) || (wantH && sorted.filter((v) => v.h < wantH)[0]) || sorted[0];
    vurl = pick.url;
  }
  try {
    const getT = async (u) => {
      const r = await req.get(u, { headers: pheaders, timeout: 8000, responseType: 'text', validateStatus: () => true });
      return { status: r && r.status, text: String((r && r.data) || '') };
    };
    if (!vurl) {
      const pl0 = await getT(m.final);
      if (!pl0 || pl0.status !== 200 || pl0.text.indexOf('#EXTM3U') < 0) return '';
      if (pl0.text.indexOf('#EXT-X-STREAM-INF') >= 0) {
        const vline = pl0.text.split('\n').map((x) => x.trim()).filter((x) => x && x.charAt(0) !== '#')[0];
        if (!vline) return '';
        vurl = new URL(vline, m.final).href;
      } else vurl = m.final;
    }
    const pl = await getT(vurl);
    if (!pl || pl.status !== 200 || pl.text.indexOf('#EXTM3U') < 0) return '';
    const segLine = pl.text.split('\n').map((x) => x.trim()).filter((x) => x && x.charAt(0) !== '#')[0];
    if (!segLine) return '';
    const segUrl = new URL(segLine, vurl).href;
    const probeSeg = async (hdrs) => {
      const sr = await req.get(segUrl, { headers: hdrs, timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
      const sbuf = sr && sr.data ? Buffer.from(sr.data) : null;
      if (!sr || (sr.status !== 200 && sr.status !== 206) || !sbuf || !sbuf.length) return false;
      if (sbuf[0] === 0x47) return true;
      for (let off = 0; off + 376 < sbuf.length; off++) { if (sbuf[off] === 0x47 && sbuf[off + 188] === 0x47) return true; }
      return false;
    };
    let ok = await probeSeg(Object.assign({}, pheaders, { 'Range': 'bytes=0-1023' }));
    if (!ok) ok = await probeSeg(pheaders);
    if (!ok) return '';
    // 中段分片也探：vdcdn 有时只放行首分片，播放器播到中段被拦同样转圈
    const segLines = pl.text.split('\n').map((x) => x.trim()).filter((x) => x && x.charAt(0) !== '#');
    if (segLines.length > 4) {
      const midUrl = new URL(segLines[Math.floor(segLines.length / 2)], vurl).href;
      const mr2 = await req.get(midUrl, { headers: Object.assign({}, pheaders, { 'Range': 'bytes=0-1023' }), timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
      const mbuf = mr2 && mr2.data ? Buffer.from(mr2.data) : null;
      if (!mr2 || (mr2.status !== 200 && mr2.status !== 206) || !mbuf || !mbuf.length) return '';
      let mOk = mbuf[0] === 0x47;
      if (!mOk) { for (let off = 0; off + 376 < mbuf.length; off++) { if (mbuf[off] === 0x47 && mbuf[off + 188] === 0x47) { mOk = true; break; } } }
      if (!mOk) return '';
    }
    const keyM = pl.text.match(/URI="([^"]+)"/);
    if (keyM) {
      const kr = await req.get(new URL(keyM[1], vurl).href, { headers: pheaders, timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
      if (!kr || kr.status !== 200) return '';
    }
    return vurl;
  } catch (e) { return ''; }
}

// ---------- 跨源现解兜底（2026-12-09）----------
// vdcdn HLS 令牌绑出口，手机与中转出口都可能被拦（PAIOH-001/WAAA-682 真机转圈）。
// 本站 HLS 深探不过时，按番号去同族站现解真实档位线（SexTB 已验通路子）：
// F4 腿（javct/javplayer/pubjav 经 f4-sess 现铸嵌页 → sextb-hls /f4 出档位线）+
// MissAV 腿（fans 详情 packed 解轨 → missav 中转播单）。探活通才回。
const SESS_URL = 'https://f4-sess-acme-a76e1.vercel.app/api/sess';
const F4_WORKER = 'https://sextb-hls.li768435813.workers.dev';
const MISSAV_FETCH = 'https://missav-fetch.li768435813.workers.dev';
const MISSAV_HLS = 'https://missav-hls.li768435813.workers.dev';
const VERCEL_HLS = 'https://missav-cover-vercel-acme-a76e1.vercel.app';
async function sessEmbedFast(u) {
  try {
    const r = await req.get(SESS_URL + '?u=' + encodeURIComponent(u) + '&line=F4', { headers: { 'User-Agent': UA, 'Accept': 'application/json' }, timeout: 4000, responseType: 'text', validateStatus: () => true });
    const j = JSON.parse(typeof r === 'string' ? r : String((r && r.data) || ''));
    if (j && j.ok && j.embed) return j.embed;
  } catch (e) { /* 落空 */ }
  return '';
}
function jdCodeVariants(code) {
  const c = String(code || '').toLowerCase();
  if (!c) return [];
  const out = [c];
  if (!/-rm$/.test(c)) out.push(c + '-rm');
  return out;
}
async function probeVariantSeg(variantUrl, referer) {
  try {
    const r = await req.get(variantUrl, { headers: { 'User-Agent': UA, 'Referer': referer || '' }, timeout: 8000, responseType: 'text', validateStatus: () => true });
    const t = String((r && r.data) || '');
    if (!r || r.status !== 200 || t.indexOf('#EXTM3U') < 0) return false;
    const segLine = t.split('\n').map((x) => x.trim()).filter((x) => x && x.charAt(0) !== '#')[0];
    if (!segLine) return false;
    const sr = await req.get(new URL(segLine, variantUrl).href, { headers: { 'User-Agent': UA, 'Referer': referer || '', 'Range': 'bytes=0-1023' }, timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
    const sbuf = sr && sr.data ? Buffer.from(sr.data) : null;
    if (!sr || (sr.status !== 200 && sr.status !== 206) || !sbuf || !sbuf.length) return false;
    if (sbuf[0] === 0x47) return true;
    for (let off = 0; off + 376 < sbuf.length; off++) { if (sbuf[off] === 0x47 && sbuf[off + 188] === 0x47) return true; }
    return false;
  } catch (e) { return false; }
}
async function crossF4Lines(code, wantH) {
  const variants = jdCodeVariants(code);
  if (!variants.length) return null;
  const details = [];
  for (const v of variants) details.push('https://javct.net/v/' + v);
  for (const v of variants) details.push('https://javplayer.org/v/' + v);
  for (const v of variants) details.push('https://pubjav.com/play/' + v);
  let embeds = (await Promise.all(details.map((du) => sessEmbedFast(du)))).filter(Boolean);
  embeds = [...new Set(embeds)];
  for (const em of embeds.slice(0, 2)) {
    const wu = F4_WORKER + '/f4?u=' + encodeURIComponent(em) + '&r=' + encodeURIComponent(HOST + '/zh/video/' + code + '/');
    try {
      const r = await req.get(wu, { headers: { 'User-Agent': UA }, timeout: 12000, responseType: 'text', validateStatus: () => true });
      const mt = String((r && r.data) || '');
      if (!r || r.status !== 200 || mt.indexOf('#EXTM3U') < 0) continue;
      const ml = mt.split('\n');
      const vars = [];
      for (let i = 0; i < ml.length; i++) {
        const mm = ml[i].match(/RESOLUTION=(\d+)x(\d+)/i);
        const nl = (ml[i + 1] || '').trim();
        if (nl && nl.charAt(0) !== '#') vars.push({ h: mm ? parseInt(mm[2], 10) : 0, url: new URL(nl, wu).href });
      }
      if (!vars.length) continue;
      vars.sort((a, b) => b.h - a.h);
      const pick = (wantH && vars.find((v) => v.h === wantH)) || (wantH && vars.filter((v) => v.h < wantH)[0]) || vars[0];
      if (await probeVariantSeg(pick.url, wu)) return { url: pick.url, referer: wu, h: pick.h || 0 };
    } catch (e) { /* 下一嵌页 */ }
  }
  return null;
}
function unpackPackedJd(src) {
  const m = String(src || '').match(/eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)[\s\S]+?\}\s*\(\s*'([\s\S]+?)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'([\s\S]+?)'[\s\S]+?\)/);
  if (!m) return '';
  let p = m[1];
  const a = parseInt(m[2], 10);
  const c = parseInt(m[3], 10);
  const k = m[4].split('|');
  const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n = n % a) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
  for (let i = c - 1; i >= 0; i--) {
    const key = enc(i);
    if (k[i] !== undefined && k[i] !== '') p = p.split(new RegExp('\\b' + key + '\\b', 'g')).join(k[i]);
  }
  return p;
}
function missavPlayUrlFor(url) {
  const u = String(url || '');
  let host = '';
  try { host = new URL(u).hostname.toLowerCase(); } catch (e) { host = ''; }
  if (host === 'c.surrit.com' || host.endsWith('.c.surrit.com')) return VERCEL_HLS + '/api/m3u8?u=' + encodeURIComponent(u) + '&r=' + encodeURIComponent('https://missav.live/');
  if (host === 'c-surrit.mrstcdn.store' || host.endsWith('.c-surrit.mrstcdn.store')) return VERCEL_HLS + '/api/m3u8?u=' + encodeURIComponent(u) + '&r=' + encodeURIComponent('https://missav.fans/');
  return MISSAV_HLS + '/m3u8?u=' + encodeURIComponent(u);
}
async function missavTracks(code) {
  // 2026-12-11：MissAV 页解出的全档位 track（未探活），crossMissavLines
  //（点播深探单挑）与 crossAllMissavTracks（详情并行浅探全档）共用。
  const c = String(code || '').toLowerCase();
  if (!/^[a-z]{2,6}-\d{2,5}$/.test(c)) return [];
  const paths = ['/cn/' + c + '-uncensored-leak', '/cn/' + c];
  const sizeMap = { '1920x1080': 1080, '1280x720': 720, '842x480': 480, '640x360': 360, '3840x2160': 2160, '1080p': 1080, '720p': 720, '480p': 480, '360p': 360, '2160p': 2160 };
  for (const p of paths) {
    let html = '';
    // 2026-12-10：missav-fetch Worker 先行（VM/手机直连 missav.fans 常被 CF 拦，
    // 直连腿 15 秒超时拖垮整条跨源；Worker 腿已验通）。
    for (const u of [MISSAV_FETCH + '/?u=' + encodeURIComponent('https://missav.fans' + p), 'https://missav.fans' + p]) {
      try {
        const r = await req.get(u, { headers: { 'User-Agent': UA, 'Referer': 'https://missav.fans/' }, timeout: 15000, responseType: 'text', validateStatus: () => true });
        const t = String((r && r.data) || '');
        if (t && t.indexOf('p,a,c,k,e,d') >= 0) { html = t; break; }
      } catch (e) { /* 下一腿 */ }
    }
    if (!html) continue;
    const up = unpackPackedJd(html);
    if (!up) continue;
    const urls = up.match(/https?:\/\/[^\s'"<>]+\.m3u8/g) || [];
    const tracks = [];
    const seen = {};
    for (const u of urls) {
      const m = u.match(/\/(1080p|720p|480p|360p|2160p|1920x1080|1280x720|842x480|640x360|3840x2160)\/video\.m3u8$/);
      if (!m) continue;
      const h = sizeMap[m[1]] || 0;
      if (seen[h]) continue;
      seen[h] = true;
      tracks.push({ h, url: missavPlayUrlFor(u) });
    }
    if (!tracks.length) continue;
    tracks.sort((a, b) => b.h - a.h);
    return tracks;
  }
  return [];
}

async function playlistOk(url) {
  // 详情浅探：播单 200 + #EXTM3U 即算通（分片深探留给点播兜底，详情不等它）。
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, 'Referer': 'https://missav.fans/' }, timeout: 8000, responseType: 'text', validateStatus: () => true });
    const t = String((r && r.data) || '');
    return !!(r && r.status === 200 && t.indexOf('#EXTM3U') >= 0);
  } catch (e) { return false; }
}

async function crossAllMissavTracks(code) {
  // 2026-12-11：详情用——全档位并行浅探，返回通的档位 [{h, url, referer}]。
  const tracks = await missavTracks(code).catch(() => []);
  if (!tracks.length) return [];
  const ok = await Promise.all(tracks.map(async (t) => ({ h: t.h, url: t.url, referer: 'https://missav.fans/', alive: await playlistOk(t.url) })));
  return ok.filter((t) => t.alive);
}

async function crossMissavLines(code, wantH) {
  const tracks = await missavTracks(code).catch(() => []);
  if (!tracks.length) return null;
  const pick = (wantH && tracks.find((v) => v.h === wantH)) || (wantH && tracks.filter((v) => v.h < wantH)[0]) || tracks[0];
  if (await probeVariantSeg(pick.url, 'https://missav.fans/')) return { url: pick.url, referer: 'https://missav.fans/', h: pick.h || 0 };
  return null;
}
async function crossLines(code, wantH) {
  // 2026-12-10：MissAV 先行（已深验通的腿），通即回，不等 F4 六路现铸；
  // F4 只作后备。旧版 Promise.all 等最慢腿，冷启动 38 秒致手机超时转圈。
  const mv = await crossMissavLines(code, wantH).catch(() => null);
  if (mv) return mv;
  return crossF4Lines(code, wantH).catch(() => null);
}
const crossCache = new Map();
function crossCached(code, wantH) {
  const key = String(code || '').toLowerCase() + '@@' + (wantH || 0);
  const hit = crossCache.get(key);
  if (hit && Date.now() - hit.ts < 180000) return hit.p;
  const pr = crossLines(code, wantH).catch(() => null);
  crossCache.set(key, { ts: Date.now(), p: pr });
  return pr;
}
// 中转 HLS 深探：主单→变体→首分片 TS 同步（+密钥 200），全通才算中转可播
async function probeRelayHls(relayUrl) {
  try {
    const r = await req.get(relayUrl, { headers: { 'User-Agent': UA }, timeout: 12000, responseType: 'text', validateStatus: () => true });
    const t = String((r && r.data) || '');
    if (!r || r.status !== 200 || t.indexOf('#EXTM3U') < 0) return false;
    let vurl = relayUrl, vtext = t;
    if (t.indexOf('#EXT-X-STREAM-INF') >= 0) {
      const vline = t.split('\n').map((x) => x.trim()).filter((x) => x && x.charAt(0) !== '#')[0];
      if (!vline) return false;
      vurl = new URL(vline, relayUrl).href;
      const vr = await req.get(vurl, { headers: { 'User-Agent': UA }, timeout: 12000, responseType: 'text', validateStatus: () => true });
      vtext = String((vr && vr.data) || '');
      if (!vr || vr.status !== 200 || vtext.indexOf('#EXTM3U') < 0) return false;
    }
    const segLine = vtext.split('\n').map((x) => x.trim()).filter((x) => x && x.charAt(0) !== '#')[0];
    if (!segLine) return false;
    const sr = await req.get(new URL(segLine, vurl).href, { headers: { 'User-Agent': UA, 'Range': 'bytes=0-1023' }, timeout: 12000, responseType: 'arraybuffer', validateStatus: () => true });
    const sbuf = sr && sr.data ? Buffer.from(sr.data) : null;
    if (!sr || (sr.status !== 200 && sr.status !== 206) || !sbuf || !sbuf.length) return false;
    let tsOk = sbuf[0] === 0x47;
    if (!tsOk) { for (let off = 0; off + 376 < sbuf.length; off++) { if (sbuf[off] === 0x47 && sbuf[off + 188] === 0x47) { tsOk = true; break; } } }
    if (!tsOk) return false;
    const keyM = vtext.match(/URI="([^"]+)"/);
    if (keyM) {
      const kr = await req.get(new URL(keyM[1], vurl).href, { headers: { 'User-Agent': UA }, timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
      if (!kr || kr.status !== 200) return false;
    }
    return true;
  } catch (e) { return false; }
}

async function play(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const id = String(body.id || '');
  // 2026-12-11：详情直链线（MP4/1080p/720p 等）点播直通——地址本身就是
  // 探活过的真实地址（Vercel/Worker 中转播单或 jdplay MP4），不走懒解析。
  if (/^https?:\/\//i.test(id)) {
    const subsP = subSearchAll(subNormKey(id)).catch(() => []);
    return subAttach({ parse: 0, url: id, header: { 'User-Agent': UA } }, subsP);
  }
  const headers = { 'User-Agent': UA, 'Referer': 'https://streamtape.com/' };
  let url = id;
  let slug = '';
  let ep = 1;
  let wantH = 0;
  let kindK = '';
  const mJd = id.match(/^jd:([A-Za-z0-9._-]+)@@(\d+)(?:@@(\d+))?(?:@@([hm]))?$/);
  const mSlug = id.match(/^([A-Za-z0-9._-]+)\|(\d+)$/);
  const mUrl = id.match(/\/video\/([^/]+)\//);
  if (mJd) { slug = mJd[1]; ep = parseInt(mJd[2], 10) || 1; wantH = parseInt(mJd[3] || '0', 10) || 0; kindK = mJd[4] || ''; }
  else if (mSlug) { slug = mSlug[1]; ep = parseInt(mSlug[2], 10) || 1; }
  else if (mUrl) { slug = mUrl[1]; ep = 1; }
  const subKey = slug ? (HOST + '/zh/video/' + slug + '/') : subNormKey(id);
  const subsP = subSearchAll(subKey).catch(() => []);
  if (slug) {
    // 中转先行（javxxx 同款）：MP4 类先探 jdplay（Range 窗口已修），通则直接回中转；
    // HLS 类中转取不到 vdcdn master（令牌绑出口），直接走手机现铸深探
    const relayUrl = JDPLAY + '&mode=jdplay&slug=' + encodeURIComponent(slug) + '&ep=' + ep + (wantH ? '&h=' + wantH : '');
    let kind = kindK === 'h' ? 'hls' : kindK === 'm' ? 'mp4' : '';
    if (!kind) {
      try {
        const ir = await req.get(JDPLAY + '&mode=jdinfo&slug=' + encodeURIComponent(slug) + '&ep=' + ep, { headers: { 'User-Agent': UA }, timeout: 15000, responseType: 'text' });
        const info = JSON.parse(typeof ir === 'string' ? ir : String((ir && ir.data) || ''));
        if (info && info.ok) kind = info.kind || '';
      } catch (e) { kind = ''; }
    }
    if (kind === 'hls') {
      // HLS 点播（2026-12-10 六修）：跨源现解（详情已预热）优先——其分片走中转代理，
      // 播放器直取无出口绑定；本站 vdcdn 直链探活在蜘蛛侧通、播放器侧仍可能被拦，只作最后兜底
      // 且须首+中分片+密钥全通。2026-12-09 的 Promise.all 并行会等最慢的中转深探
      // （jdplay 502 时仍全程深探），改串行：跨源通即回，不通才探中转。
      const cross = await crossCached(slug, wantH).catch(() => null);
      if (cross && cross.url) {
        const res = { parse: 0, url: cross.url, header: { 'User-Agent': UA, 'Referer': cross.referer || '' } };
        return subAttach(res, subsP);
      }
      const relayOk = await probeRelayHls(relayUrl).catch(() => false);
      if (relayOk) {
        const res = { parse: 0, url: relayUrl, header: { 'User-Agent': UA } };
        return subAttach(res, subsP);
      }
      const mntH = await mintPhone(slug, ep).catch(() => null);
      if (mntH && mntH.isHls && mntH.final) {
        const vurlH = await probeHlsVariant(mntH, wantH);
        if (vurlH) {
          const res = { parse: 0, url: vurlH, header: { 'User-Agent': UA, 'Referer': mntH.purl, 'Origin': 'https://video.javdock.com' } };
          return subAttach(res, subsP);
        }
      }
      // 三路全灭：回空地址让播放器报失败，不再落站内播放/未探中转（播不了只会转圈）
      return subAttach({ parse: 0, url: '', header: { 'User-Agent': UA } }, subsP);
    }
    if (kind) {
      try {
        {
          const rp = await req.get(relayUrl, { headers: { 'User-Agent': UA, 'Range': 'bytes=0-1023' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
          const rbuf = rp && rp.data ? Buffer.from(rp.data) : null;
          const rct = String((rp && rp.headers && (rp.headers['content-type'] || rp.headers['Content-Type'])) || '');
          if (rp && rp.status >= 200 && rp.status < 300 && rbuf && rbuf.length > 0 && (/video\/mp4|video\/mp2t|application\/octet-stream/i.test(rct) || rbuf.slice(4, 8).toString('latin1') === 'ftyp')) {
            const res = { parse: 0, url: relayUrl, header: { 'User-Agent': UA } };
            return subAttach(res, subsP);
          }
        }
      } catch (e) { /* 落手机现铸 */ }
    }
    const mnt = await mintPhone(slug, ep);
    if (mnt && mnt.isHls) {
      // 跨源优先（分片走中转代理）；本站 vdcdn 直链深探全通才兜底
      const cu = await crossCached(slug, wantH);
      if (cu && cu.url) {
        url = cu.url; headers.Referer = cu.referer || headers.Referer;
      } else if (mnt.final) {
        const vurl = await probeHlsVariant(mnt, wantH);
        if (vurl) url = 'HREF:' + mnt.purl + '\x00' + vurl;
      }
    } else if (mnt && mnt.final) {
      try {
        const pr = await req.get(mnt.final, { headers: { 'User-Agent': UA, 'Referer': 'https://streamtape.com/', 'Range': 'bytes=0-1023' }, timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
        if (pr && (pr.status === 200 || pr.status === 206)) url = mnt.final;
      } catch (e) { /* 落中转 */ }
    }
    if (url && url.indexOf('HREF:') === 0) {
      const parts2 = url.slice(5).split('\x00');
      headers.Referer = parts2[0];
      headers.Origin = 'https://video.javdock.com';
      url = parts2[1] || '';
    }
    // 三路全灭/未探活：回空地址让播放器报失败，绝不回未探活的中转 URL（502 死地址只会转圈）。
    if (!url || url === id) url = '';
  } else if (/streamtape\.com\/get_video/i.test(id)) {
    url = await resolveStreamtape(id, 'direct');
  }
  const res = { parse: 0, url, header: headers };
  return subAttach(res, subsP);
}

async function search(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const wd = String(body.wd || body.keyword || '').trim();
  const page = Math.max(1, parseInt(body.page || body.pg || '1', 10) || 1);
  if (!wd) return { page, pagecount: 1, limit: 24, total: 0, list: [] };
  const url = ZH + '/search/' + encodeURIComponent(wd) + '/' + (page > 1 ? 'page/' + page + '/' : '');
  const html = await getListText(url, ZH + '/');
  const list = parseCards(html);
  return { page, pagecount: parsePagecount(html, page), limit: 24, total: 0, list };
}

// ---------------- 字幕聚合（沿用旧版 Layer A） ----------------
function subNormKey(k) {
  const s = String(k || '');
  const i = s.indexOf('$');
  if (i > 0) {
    const before = s.slice(0, i);
    if (before.length <= 30 && !/[{/]/.test(before) && !/http/i.test(before)) return s.slice(i + 1).trim();
  }
  return s.trim();
}

// detail 侧登记: 片名按 [detail 入参 id, vod_id, 每个 episode 的
// 播放 id] 多键写入 subNameCache, 并以首个 episode id 预热搜索。
function subRegister(detailIds, vod) {
  try {
    if (!vod || !vod.vod_name) return;
    const name = String(vod.vod_name);
    const keys = new Set();
    for (const i of (Array.isArray(detailIds) ? detailIds : [detailIds])) {
      if (i) keys.add(String(i));
    }
    if (vod.vod_id) keys.add(String(vod.vod_id));
    const eps = [];
  let playFrom = '';
  let playUrl = '';
    for (const grp of String(vod.vod_play_url || '').split('$$$')) {
      for (const seg of grp.split('#')) {
        const k = seg.indexOf('$');
        if (k >= 0) {
          const ep = seg.slice(k + 1);
          if (ep) { keys.add(ep); eps.push(ep); }
        }
      }
    }
    for (const k of keys) subCacheName(k, name);
    const warmKey = eps[0] || (vod.vod_id ? String(vod.vod_id) : '');
    if (warmKey) subWarm(warmKey);
  } catch (e) { /* 字幕登记失败不影响详情 */ }
}

// play 侧挂载: 仅当结果带非空 url 且字幕有命中时才加 subs 键。
// 2026-12-10：字幕搜索总预算 6 秒会拖慢点播——只等 2.5 秒，超时即无字幕回线。
async function subAttach(res, subsP) {
  try {
    const subs = await Promise.race([subsP, new Promise((resolve) => setTimeout(() => resolve([]), 2500))]);
    if (subs && subs.length && res && typeof res === 'object' && res.url) res.subs = subs;
  } catch (e) { /* 字幕挂载失败不影响播放结果 */ }
  return res;
}

// ---------------- 字幕聚合 (Layer A 重写, 2026-10-23) ----------------
// 按用户自有迅雷看看 REX 组件 (xunlei.subtitle) 的方法重写: 旧版把
// [番号, 全标题, 番号+标题] 多个键的召回合并成一池只排序不过滤,
// 全标题键的模糊召回灌进大量别片字幕 (实测 JUR-887 全标题键池
// 前排即 JUX-021 等别片), 且迅雷档位恒占满上限 10, SubtitleCat
// 永远挤不进来。新版三招 (与组件一致):
// (a) 键序逐个查、首个有结果的键即停 — 番号键命中的池小而准;
// (b) 命中后严过滤: 条目 name/langs/ext 须含番号 (宽松形亦可)
//     或片名全文, 不含的全扔, 无回退 (组件原法的回退宽松名单
//     在冷门番号上会把邻近番号的模糊池整池放行, 实测有害已删;
//     乱码单字键亦实测能召回无关字幕, 同样靠严过滤挡下);
// (c) 组件打分: cid_match 100000、含番号 +25000, 再加 oracle 自
//     带 score / fingerprintScore / 下载量, 按名+址去重取 top。
// 槽位 (用户钦定): 迅雷 (键序 [番号, 紧凑番号]) > 迅雷看看
// (组件完整键序 [番号, 紧凑番号, 番号+标题, 紧凑番号+标题,
// 全标题]) > SubtitleCat; 两迅雷槽同走同一 oracle 接口、不管
// 重不重复, 合并按 URL 去重、同条归高档位。合并序 = 档位 ->
// 语言 (简中>繁中>双语>英文>日文>其他, 沿用 subLangOf 口径)
// -> 分数; 全局上限 10、单槽软上限 8 (SubtitleCat 留位)。
// 全程 subHttp (框架 req 主栈), 迅雷系逐请求超时 3s、键序串行
// 首中即停; 总预算 6s、失败全静默; 无结果时 play 返回对象不带
// subs 键, 与未接入前逐字段一致。SubHD (下载被站方门控) 与
// 射手 (源站 522) 仍不接入。
const SUB_TTL = 10 * 60 * 1000;
const subNameCache = new Map();   // durl -> 片名 (detail 时 best-effort 写入)
const subResultCache = new Map(); // durl -> {ts, subs}
const SUB_UA = (typeof UA !== 'undefined' && UA) ? UA : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko)';

function subCleanText(s) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

// subHttp: 状态码不抛错、仅 2xx 给正文、文本恒等变换防自动 JSON 解析, 底层框架 req。
async function subHttp(url, headers, timeoutMs) {
  try {
    const r = await req.request({
      method: 'GET',
      url,
      headers: headers || {},
      timeout: timeoutMs || 10000,
      responseType: 'text',
      transformResponse: [(d) => d],
      validateStatus: () => true,
      maxRedirects: 5,
    });
    const text = typeof r.data === 'string' ? r.data : (r.data == null ? '' : String(r.data));
    const ok = r.status >= 200 && r.status < 300;
    return { status: r.status || 0, body: ok ? text : '' };
  } catch (e) {
    return { status: 0, body: '' };
  }
}

function subCacheName(durl, name) {
  if (!durl || !name) return;
  subNameCache.set(durl, String(name));
  if (subNameCache.size > 200) subNameCache.delete(subNameCache.keys().next().value);
}

function subSlugTitle(durl) {
  const slug = (String(durl || '').match(/\/video\/([^/]+)\//) || [])[1] || '';
  return slug ? subCleanText(slug.replace(/[-_]+/g, ' ')) : '';
}

// 番号抽取 (移植自迅雷看看 REX 组件 extractSearchCode 的核心档)
function subExtractCode(text) {
  const s = String(text || '').toUpperCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ');
  const pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIBBEANCOM[- ]?\d{6}[- ]?\d{3}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{2,8}[A-Z]?\b/,
  ];
  for (const re of pats) {
    const m = s.match(re);
    if (m) {
      let code = m[0].replace(/\s+/g, '-').replace(/-+/g, '-');
      // Caribbeancom 番号本体是日期码 (022009-991), 字幕源按日期码索引
      if (code.indexOf('CARIBBEANCOM-') === 0) code = code.slice('CARIBBEANCOM-'.length);
      return code;
    }
  }
  return '';
}

// 搜索上下文: 片名、番号、紧凑番号、标题部分 (去番号与噪声词)
function subCtx(durl) {
  const title = (subNameCache.get(durl) || subSlugTitle(durl) || '').trim();
  const code = subExtractCode(title) || subExtractCode(String(durl || ''));
  const compact = code ? code.replace(/[-_ ]/g, '') : '';
  let titlePart = '';
  if (code && title) {
    titlePart = title
      .replace(new RegExp(code.replace(/[-_]/g, '[-_ ]?'), 'i'), ' ')
      .replace(/\b(UNCENSORED|LEAK|OTHER|COMPLETE|FULL|HDR|WEB|BLURAY|BDRIP|WEBDL|REMUX|X264|X265|10BIT|8BIT|HEVC|AVC)\b/gi, ' ')
      .replace(/\b(?:EP|E|S|SEASON)\s*\d{1,3}\b/gi, ' ')
      .replace(/^[\s\-_:]+|[\s\-_:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (titlePart === code || titlePart === compact) titlePart = '';
  }
  return { title, code, compact, titlePart };
}

// 迅雷槽键序: 只番号两键 (锚定)
function subKeysX(ctx) {
  const keys = [];
  if (ctx.code) {
    keys.push(ctx.code);
    if (ctx.compact && ctx.compact !== ctx.code) keys.push(ctx.compact);
  }
  return keys;
}

// 迅雷看看槽键序: 组件完整键序 (番号、紧凑番号、番号+标题、
// 紧凑番号+标题、全标题), 逐个查、首中即停。
function subKeysXL(ctx) {
  const keys = subKeysX(ctx);
  if (ctx.code && ctx.titlePart) {
    keys.push(ctx.code + ' ' + ctx.titlePart);
    keys.push(ctx.compact + ' ' + ctx.titlePart);
  }
  if (ctx.title && ctx.title !== ctx.code) keys.push(ctx.title);
  return [...new Set(keys)].filter((k) => k.length >= 2);
}

// 严过滤的匹配文本 (组件口径: 片名 + 上下文, 全小写与去分隔符两形)
function subMatchOf(durl, ctx) {
  const text = ((ctx.title || '') + ' ' + String(durl || '')).trim().toLowerCase();
  const title = (ctx.title || '').toLowerCase();
  return {
    text,
    loose: text.replace(/[-_\s.]/g, ''),
    title,
    titleLoose: title.replace(/[-_\s.]/g, ''),
  };
}

// 语言判定: rank 越小越优先 (简中 > 繁中 > 双语 > 英文 > 其他)
function subLangOf(name, langs) {
  const s = (String(name || '') + ' ' + String(langs || '')).toLowerCase();
  // 尾码优先 (2026-11-07)：SubtitleCat 文件形如 "<标题>-<语码>.srt"，尾码才是文件实际语言；标题里的"简体中文"是原字幕名，不能覆盖尾码。
  const tail = String(name || '').match(/[-_.]([a-z]{2,3})\.(?:srt|vtt|ass|ssa)$/i);
  if (tail) {
    const c = tail[1].toLowerCase();
    if (c === 'zh' || c === 'chs' || c === 'cn' || c === 'hans') return { tag: '简中', rank: 0 };
    if (c === 'cht' || c === 'tw' || c === 'hant') return { tag: '繁中', rank: 1 };
    if (c === 'en' || c === 'eng') return { tag: '英文', rank: 3 };
    if (c === 'ja' || c === 'jpn' || c === 'jp') return { tag: '日文', rank: 4 };
    if (/^(fr|fre|de|ger|es|spa|it|ita|pt|por|ru|rus|nl|dut|sv|swe|da|dan|fi|fin|no|nor|pl|pol|cs|cze|sk|slo|hu|hun|ro|rum|bg|bul|uk|ukr|el|gre|tr|tur|ar|ara|he|heb|hi|hin|id|ind|ms|may|vi|vie|th|tha|km|khm|ko|kor|ak|af|afr|sq|alb|eu|baq|ca|cat|gl|glg|cy|wel|ga|gle|gd|gla|br|bre|co|cos|eo|epo|et|est|lv|lav|lt|lit|mt|mlt|sl|slv|mk|mac|sr|srp|hr|hrv|bs|bos|am|amh|so|som|sw|swa|yo|yor|ig|ibo|ha|hau|zu|zul|xh|xho|st|sot|sn|sna|ka|geo|hy|arm|az|aze|kk|kaz|uz|uzb|mn|mon|ky|kir|tg|tgk|tk|tuk|ti|tir|fa|per|ur|urd|bn|ben|ta|tam|te|tel|ml|mal|mr|mar|pa|pan|gu|guj|kn|kan|as|asm|or|ori|sa|san|ne|nep|si|sin|my|bur|lo|lao)$/.test(c)) return { tag: '', rank: 5 };
  }
  if (/简体|简中|chs|zh[-_. ]?cn|zh[-_. ]?hans/.test(s)) return { tag: '简中', rank: 0 };
  if (/繁体|繁中|cht|zh[-_. ]?tw|zh[-_. ]?hk|zh[-_. ]?hant/.test(s)) return { tag: '繁中', rank: 1 };
  if (/双语|中英|中日|bilingual/.test(s)) return { tag: '双语', rank: 2 };
  if (/英文|english|eng|(^|[-_. ])en([-_. ]|$)/.test(s)) return { tag: '英文', rank: 3 };
  if (/日文|日语|japanese|jpn|(^|[-_. ])ja([-_. ]|$)/.test(s)) return { tag: '日文', rank: 4 };
  return { tag: '', rank: 5 };
}

const SUB_TEXT_RE = /\.(srt|vtt|ass|ssa)(\?|#|$)/i;

// 文本字幕格式判定: 文件名扩展名 > 条目 ext 字段 > url 后缀;
// 压缩包一律剔除 (与组件 getExt 口径一致, 只认 srt/vtt/ass/ssa)。
function subFmtOf(name, ext, url) {
  const hay = (String(name || '') + ' ' + String(url || '')).toLowerCase();
  if (/\.(zip|rar|7z)(\?|#|$)/.test(hay)) return '';
  const fromName = String(name || '').toLowerCase().match(/\.(srt|vtt|ass|ssa)$/);
  if (fromName) return fromName[1];
  const e = String(ext || '').toLowerCase().replace(/^\./, '');
  if (/^(srt|vtt|ass|ssa)$/.test(e)) return e;
  const fromUrl = String(url || '').match(SUB_TEXT_RE);
  if (fromUrl) return fromUrl[1].toLowerCase();
  return '';
}

// 裸哈希名不可读: 显示名换成番号字幕 (匹配/过滤仍用原名)
function subDispName(nm, code) {
  const base = String(nm || '').replace(/\.(srt|vtt|ass|ssa)$/i, '');
  if (/^[0-9a-f]{24,}$/i.test(base.trim())) return code ? code + ' 字幕' : '字幕';
  return nm;
}

// oracle 单键查询 (同趟搜索内按键缓存, 两槽共用, 不重复发请求)
async function subOracle(key, ocache) {
  if (ocache.has(key)) return ocache.get(key);
  const p = (async () => {
    const r = await subHttp('https://api-shoulei-ssl.xunlei.com/oracle/subtitle?name=' + encodeURIComponent(key),
      { 'User-Agent': 'ForwardWidgets/1.0.2', Accept: '*/*' }, 3000);
    if (r.status !== 200 || !r.body) return [];
    let j;
    try { j = JSON.parse(r.body); } catch (e) { return []; }
    if (!j || Number(j.code) !== 0 || !Array.isArray(j.data)) return [];
    return j.data;
  })();
  ocache.set(key, p);
  return p;
}

// oracle 条目归一 (组件 normalizeResult 的字段口径)
function subNormItem(it) {
  const name = String(it.name || it.Name || it.title || it.Title || it.filename || it.FileName || '字幕');
  const langs = Array.isArray(it.languages) ? it.languages.join(',')
    : (Array.isArray(it.Languages) ? it.Languages.join(',') : String(it.langs || it.Langs || it.language || ''));
  return {
    name,
    langs,
    ext: String(it.ext || it.Ext || it.format || it.Format || ''),
    url: String(it.url || it.Url || ''),
    cid: Boolean(it.cid_match ?? it.CidMatch),
    down: Number(it.down_count || it.DownCount || it.downloads || it.Downloads || 0) || 0,
    score: Number(it.score || it.Score || 0) || 0,
    fp: Number(it.fingerprintf_score || it.fingerprint_score || it.FingerprintScore || it.fingerprintfScore || 0) || 0,
    duration: Number(it.duration || it.Duration || 0) || 0,
    size: Number(it.file_size || it.FileSize || it.size || it.Size || 0) || 0,
  };
}

// 严过滤 (组件口径): 条目 name/langs/ext 须含番号 (原形或宽松
// 形) 或片名全文, 否则扔掉。片名分支必须守非空: 个别蜘蛛的
// 播放 id 与 detail 登记键对不上时片名缓存会落空 (title=''),
// 空串是任何字符串的子串, 不守就会全池放行 (bigbuttshub 实测
// 教训: 假番号 EMPTY-24 搜出的 Sherlock 剧集字幕整页漏入)。
function subRelevant(it, ctx, match) {
  const text = (it.name + ' ' + it.langs + ' ' + it.ext).toLowerCase();
  const loose = text.replace(/[-_\s.]/g, '');
  if (ctx.code) {
    if (text.includes(ctx.code.toLowerCase())) return true;
    if (ctx.compact && loose.includes(ctx.compact.toLowerCase())) return true;
  }
  if (!match.text) return false;
  return text.includes(match.text) || loose.includes(match.loose)
    || (match.title ? (text.includes(match.title) || loose.includes(match.titleLoose)) : false)
    || match.text.includes(text);
}

// 组件打分 (scoreItem 的电影路径): cid_match 100000、含番号
// +25000、oracle 自带 score/fingerprintScore、下载量、时长/大小。
function subScoreItem(it, ctx, match) {
  const text = (it.name + ' ' + it.langs + ' ' + it.ext).toLowerCase();
  const loose = text.replace(/[-_\s.]/g, '');
  let s = (it.cid ? 100000 : 0) + it.down / 10000;
  if (ctx.code && (text.includes(ctx.code.toLowerCase()) || (ctx.compact && loose.includes(ctx.compact.toLowerCase())))) s += 25000;
  s += Math.max(0, it.score) + Math.max(0, it.fp);
  if (it.duration > 0) s += 50;
  if (it.size > 0) s += Math.min(it.size / 1024 / 1024, 20);
  if (match.title && (text.includes(match.title) || loose.includes(match.titleLoose))) s += 1000;
  if (ctx.code) s += 500;
  if (text.includes('sub') || text.includes('subtitle') || text.includes('字幕')) s += 300;
  return s;
}

// 迅雷系槽位 (迅雷 tier 0 / 迅雷看看 tier 1): 键序逐个查、首个
// 有结果的键即停; 命中池只过严过滤、无任何回退 — 组件原法的
// 「过滤到空回退宽松名单」在冷门番号上实测有害 (oracle 对无精
// 确字幕的番号返回邻近番号的模糊池, 回退等于整池垃圾放行:
// MOGK-006 挂上 MOGK-004/002、FC2-PPV-4991508 挂上他人番号),
// 与「宁缺毋滥」冲突, 故删除 (与 REX 版相关性闸门口径一致)。
async function subSlotOracle(keys, src, tier, ctx, match, ocache, bag) {
  let pool = null;
  for (const k of keys) {
    const list = await subOracle(k, ocache);
    if (list && list.length) { pool = list; break; }
  }
  if (!pool) return;
  const items = [];
  for (const raw of pool) {
    if (!raw) continue;
    const it = subNormItem(raw);
    if (!it.url) continue;
    const fmt = subFmtOf(it.name, it.ext, it.url);
    if (!fmt) continue;
    items.push({ name: it.name, langs: it.langs, ext: it.ext, url: it.url, fmt, norm: it });
  }
  if (!items.length) return;
  const finalItems = items.filter((it) => subRelevant(it, ctx, match));
  for (const it of finalItems) {
    const lang = subLangOf(it.name, it.langs);
    bag.push({ src, tier, name: subDispName(it.name, ctx.code), url: it.url, fmt: it.fmt, lang: lang.tag, langRank: lang.rank, score: subScoreItem(it.norm, ctx, match), dur: it.norm.duration });
  }
}

// SubtitleCat 槽 (tier 2): 沿用旧芯搜索/解析 (按番号键搜、逐页
// 取按语言分的直链), 同样过严过滤 (无回退)。
async function subFromSubtitleCat(ctx, match, bag) {
  const key = ctx.code || ctx.title;
  if (!key) return;
  const r = await subHttp('https://subtitlecat.com/index.php?search=' + encodeURIComponent(key),
    { 'User-Agent': SUB_UA, Referer: 'https://subtitlecat.com/' }, 5000);
  if (r.status !== 200 || !r.body) return;
  const pages = [];
  const seen = new Set();
  for (const m of r.body.matchAll(/href="(subs\/\d+\/[^"]+\.html)"/g)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    pages.push(m[1]);
    if (pages.length >= 3) break;
  }
  await Promise.all(pages.map(async (p) => {
    const pr = await subHttp('https://subtitlecat.com/' + p, { 'User-Agent': SUB_UA, Referer: 'https://subtitlecat.com/' }, 4000);
    if (pr.status !== 200 || !pr.body) return;
    for (const m of pr.body.matchAll(/href="(\/subs\/\d+\/[^"]+\.(?:srt|vtt|ass))"/gi)) {
      let nm = m[1].split('/').pop() || '字幕';
      try { nm = decodeURIComponent(nm); } catch (e) { /* 保持原样 */ }
      if (!subRelevant({ name: nm, langs: '', ext: '' }, ctx, match)) continue;
      const lang = subLangOf(nm, '');
      const fmt = (nm.match(/\.(srt|vtt|ass)$/i) || [])[1].toLowerCase();
      bag.push({ src: 'SubtitleCat', tier: 2, name: nm, url: 'https://subtitlecat.com' + m[1], fmt, lang: lang.tag, langRank: lang.rank, score: 0 });
    }
  }));
}

// 合并: 档位 -> 语言 -> 分数; 按 URL 去重 (同条归先到高档位);
// 全局上限 10、单槽软上限 8 (给 SubtitleCat 留位)。
// 时长后缀（2026-11-02）：oracle 给毫秒（>100000 视为毫秒除 1000），
// 秒级原值直接用；无时长不显示、不编造。
// 去重键用秒（2026-11-02 名字+时长口径）：毫秒值 >100000 除 1000；
// 无时长记 nodur（沿用名字去重）；同名同时长才算重复。
function subDurSec(v) {
  let s = Number(v) || 0;
  if (s > 100000) s = Math.floor(s / 1000);
  return s > 0 ? s : 0;
}
function subDurStr(v) {
  let s = Number(v) || 0;
  if (s > 100000) s = Math.floor(s / 1000);
  if (s <= 0) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
}
function subMerge(items) {
  const sorted = items.slice().sort((a, b) =>
    (a.tier - b.tier) || (a.langRank - b.langRank) || (b.score - a.score) || String(a.name).localeCompare(String(b.name)));
  const seenUrl = new Set();
  const seenName = new Set();
  const perTier = {};
  const out = [];
  for (const it of sorted) {
    if (out.length >= 10) break;
    if (seenUrl.has(it.url)) continue;
    const nameKey = (it.lang || '') + '|' + it.name.toLowerCase().replace(/\.(srt|vtt|ass|ssa)$/i, '') + '|' + (subDurSec(it.dur) || 'nodur');
    if (seenName.has(nameKey)) continue;
    if ((perTier[it.tier] || 0) >= 8) continue;
    seenUrl.add(it.url);
    seenName.add(nameKey);
    perTier[it.tier] = (perTier[it.tier] || 0) + 1;
    const cleanName = it.name.replace(/\.(srt|vtt|ass|ssa)$/i, '').slice(0, 60);
    const dur = subDurStr(it.dur);
    out.push({ name: it.src + '·' + (it.lang ? it.lang + '·' : '') + cleanName + (dur ? '·' + dur : ''), url: it.url, format: it.fmt });
  }
  return out;
}

const subInflight = new Map(); // durl -> Promise<subs> (detail 预热与 play 共用同一趟)

async function subSearchAll(durl) {
  const hit = subResultCache.get(durl);
  if (hit && Date.now() - hit.ts < SUB_TTL) return hit.subs;
  if (subInflight.has(durl)) return subInflight.get(durl);
  const p = (async () => {
    const ctx = subCtx(durl);
    let subs = [];
    if (ctx.code || ctx.title) {
      const match = subMatchOf(durl, ctx);
      const bag = [];
      const ocache = new Map();
      const jobs = [
        subSlotOracle(subKeysX(ctx), '迅雷', 0, ctx, match, ocache, bag),
        subSlotOracle(subKeysXL(ctx), '迅雷看看', 1, ctx, match, ocache, bag),
        subFromSubtitleCat(ctx, match, bag),
      ].map((jp) => Promise.resolve(jp).catch(() => {}));
      const all = Promise.allSettled(jobs);
      // 总预算 6s: 到点先用已入 bag 的部分合并返回; 后台源跑完
      // 后若凑出结果再迟填缓存 (慢出口下 detail 预热靠此命中)。
      // 空结果不缓存 (无字幕的片每次点播重查, 由在途去重兜底)。
      await Promise.race([all, new Promise((r) => setTimeout(r, 6000))]);
      subs = subMerge(bag);
      if (subs.length) {
        subResultCache.set(durl, { ts: Date.now(), subs });
        if (subResultCache.size > 200) subResultCache.delete(subResultCache.keys().next().value);
      } else {
        all.then(() => {
          const late = subMerge(bag);
          if (late.length) {
            subResultCache.set(durl, { ts: Date.now(), subs: late });
            if (subResultCache.size > 200) subResultCache.delete(subResultCache.keys().next().value);
          }
        }).catch(() => {});
      }
    }
    return subs;
  })();
  subInflight.set(durl, p);
  try { return await p; } finally { subInflight.delete(durl); }
}

// detail 入口即预热 (不 await): 慢出口下单趟搜索可达数秒, 让它
// 与详情页的铸造链并行跑, 用户点播时 play 直接命中缓存/在途。
function subWarm(durl) {
  subSearchAll(durl).catch(() => {});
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
