import req from '../../util/req.js';

// OnlyChicksHub (py_onlychickshub) — onlychickshub.com（community-api JSON）
// 2026-12-08 新增：最新 + 分类/模特筛选卡（API 现取）；
// 播放链：详情 server1（vidaraa.cc/v/<code>）→ POST /api/stream 现铸 HLS 主单，真实档位分线。

const SITE = 'https://onlychickshub.com';
const API = SITE + '/community-api';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) { return t(s).replace(/\s+/g, ' '); }
async function fetchJson(url) {
  const legs = [
    () => req.get(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, timeout: 20000, responseType: 'text' }),
    () => req.get(DFETCH + encodeURIComponent(url), { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text' }),
  ];
  for (const leg of legs) {
    try {
      const r = await leg();
      const j = JSON.parse(typeof r === 'string' ? r : String((r && r.data) || ''));
      if (j && j.ok) return j;
    } catch (e) { /* 下一腿 */ }
  }
  return null;
}
function toCards(videos) {
  return (videos || []).map((v) => ({
    vod_id: String(v.id),
    vod_name: clean(v.title),
    vod_pic: t(v.thumbnail),
    vod_remarks: t(v.model),
  })).filter((x) => x.vod_name);
}
// 2026-12-08 二修：筛选卡改 {n,v}（照 Pornhub 模板格式，{name,value} 在 App 里不出卡）；
// 站方 model 参数实测被忽略（total 不变），模特/标签改全量现取后本地精确过滤（全站约 179 部，8 页）；
// 新增 热门（按站方 views 降序）与 标签 分类；分类走站方 category 参数（实测有效）。
let allCache = null;
async function loadAll() {
  if (allCache && Date.now() - allCache.ts < 600000) return allCache.data;
  const first = await fetchJson(API + '/videos?page=1');
  const total = (first && first.total) || 0;
  const pages = Math.min(20, Math.max(1, Math.ceil(total / 24)));
  const jobs = [];
  for (let p = 2; p <= pages; p++) jobs.push(fetchJson(API + '/videos?page=' + p));
  const rest = await Promise.all(jobs);
  let videos = ((first && first.videos) || []).slice();
  for (const j of rest) videos = videos.concat((j && j.videos) || []);
  const seen = {};
  videos = videos.filter((v) => { const k = String(v.id); if (seen[k]) return false; seen[k] = true; return true; });
  allCache = { ts: Date.now(), data: videos };
  return videos;
}
function countCards(values, cap) {
  const counts = {};
  for (const v of values) { if (v) counts[v] = (counts[v] || 0) + 1; }
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, cap)
    .map((n) => ({ n: n + '(' + counts[n] + ')', v: n }));
}
async function loadTaxonomy() {
  const j = await fetchJson(API + '/categories');
  const cats = (j && j.categories || []).map((c) => ({ n: clean(c.name) + '(' + (c.count || 0) + ')', v: clean(c.name) }));
  const videos = await loadAll();
  const models = countCards(videos.map((v) => clean(v.model)), 200);
  const tags = countCards(videos.flatMap((v) => v.tags || []), 60);
  return { cats, models, tags };
}
function fv(x) { if (x && typeof x === 'object') return t(x.v || x.value || ''); return t(x); }
function pageSlice(list, page) {
  const start = (page - 1) * 24;
  const slice = list.slice(start, start + 24);
  return { page, pagecount: start + 24 < list.length ? page + 1 : page, limit: 24, total: list.length, list: toCards(slice) };
}
// 2026-12-08 二修播放链：站方 server1/2 混了多家嵌页（全站实测分布：luluvdo 44、lulust 29、
// playmogo 23、doodstream 23、vidaraa 16、vidara.to 16、gupload 12、vidara.so 9、luluvido 4、
// streamtape 2 等），旧版只认 vidaraa /v/ 形，其余全灭。按家族逐个解析：
// Vidara 家族 POST /api/stream；Lulu 家族嵌页解包取 file 主单；Dood 家族走 dfetch doodplay 中转流；
// Streamtape 取 get_video 经 dfetch 跟跳；gupload 嵌页取流。Lulu/gupload 封机房出口，手机直连优先。
function unpackPacker(html) {
  const m = html.match(/eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'([\s\S]*?)'\.split\('\|'\)/);
  if (!m) return '';
  let p = m[1].replace(/\\'/g, "'");
  const a = parseInt(m[2], 10), c = parseInt(m[3], 10);
  const k = m[4].split('|');
  const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n % a) > 35 ? String.fromCharCode((n % a) + 29) : (n % a).toString(36));
  for (let i = c - 1; i >= 0; i--) {
    if (k[i]) p = p.replace(new RegExp('\\b' + enc(i) + '\\b', 'g'), k[i]);
  }
  return p;
}
async function fetchHtml2(url, referer) {
  const legs = [
    () => req.get(url, { headers: { 'User-Agent': UA, Referer: referer || SITE + '/' }, timeout: 15000, responseType: 'text', validateStatus: () => true }),
    () => req.get(DFETCH + encodeURIComponent(url), { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text', validateStatus: () => true }),
  ];
  for (const leg of legs) {
    try {
      const r = await leg();
      const html = typeof r === 'string' ? r : String((r && r.data) || '');
      if (html && html.length > 500) return html;
    } catch (e) { /* 下一腿 */ }
  }
  return '';
}
async function masterVariants(master, referer) {
  const lines = [];
  try {
    const mr = await req.get(master, { headers: { 'User-Agent': UA, Referer: referer }, timeout: 10000, responseType: 'text', validateStatus: () => true });
    const mt = String((mr && mr.data) || '');
    if (mr && mr.status === 200 && mt.indexOf('#EXTM3U') >= 0) {
      const ml = mt.split('\n');
      const vars = [];
      for (let i = 0; i < ml.length; i++) {
        const mm = ml[i].match(/RESOLUTION=(\d+)x(\d+)/i);
        const nl = (ml[i + 1] || '').trim();
        if (nl && nl.charAt(0) !== '#') vars.push({ w: mm ? parseInt(mm[1], 10) : 0, h: mm ? parseInt(mm[2], 10) : 0, url: new URL(nl, master).href });
      }
      if (vars.length) {
        const hi = vars.filter((v) => v.h >= 720);
        const use = hi.length ? hi : vars.slice().sort((a, b) => b.h - a.h).slice(0, 1);
        use.sort((a, b) => b.h - a.h);
        for (const v of use) lines.push([v.w && v.h && v.w < v.h ? v.w + 'x' + v.h + '竖屏' : (v.h ? v.h + 'p' : 'HLS'), v.url]);
      } else lines.push(['HLS', master]);
    }
  } catch (e) { /* 主单探活失败 */ }
  if (!lines.length) lines.push(['HLS', master]);
  return lines;
}
async function probeMp4Label(url, referer) {
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, Referer: referer || SITE + '/', Range: 'bytes=0-262143' }, timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
    const b = new Uint8Array(r && r.data instanceof ArrayBuffer ? r.data : []);
    for (let i = 0; i + 8 < b.length; i++) {
      if (b[i] === 0x74 && b[i + 1] === 0x6b && b[i + 2] === 0x68 && b[i + 3] === 0x64) {
        const size = (b[i - 4] << 24) | (b[i - 3] << 16) | (b[i - 2] << 8) | b[i - 1];
        if (size >= 92 && i - 4 + size <= b.length) {
          const w = ((b[i - 4 + size - 8] << 24) | (b[i - 4 + size - 7] << 16) | (b[i - 4 + size - 6] << 8) | b[i - 4 + size - 5]) >>> 16;
          const hgt = ((b[i - 4 + size - 4] << 24) | (b[i - 4 + size - 3] << 16) | (b[i - 4 + size - 2] << 8) | b[i - 4 + size - 1]) >>> 16;
          if (w > 0 && hgt > 0) return w < hgt ? w + 'x' + hgt + '竖屏' : hgt + 'p';
        }
      }
    }
  } catch (e) { /* 探不到用 MP4 */ }
  return 'MP4';
}
async function mintLines(serverUrl) {
  const url = t(serverUrl);
  if (!url) return [];
  let host = '', origin = '', code = '';
  try { const u = new URL(url); host = u.hostname; origin = u.origin; code = u.pathname.split('/').filter(Boolean).pop() || ''; } catch (e) { return []; }
  // Vidara 家族
  if (/(^|\.)vidaraa\.cc$|(^|\.)vidara\.(to|so)$/.test(host)) {
    try {
      const r = await req.post(origin + '/api/stream', { filecode: code, device: 'mobile', codecs: [] }, {
        headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Referer: origin + '/e/' + code }, timeout: 15000, responseType: 'text',
      });
      const j = JSON.parse(typeof r === 'string' ? r : String((r && r.data) || ''));
      const master = t(j && j.streaming_url);
      if (master) return masterVariants(master, origin + '/');
    } catch (e) { /* 落空 */ }
    return [];
  }
  // Dood 家族（含 playmogo/dsvplay）：dfetch doodplay 中转流
  if (/(playmogo\.com|doodstream\.(com|co)|dood\.(li|pm|ws|re|watch|to|sh)|d000d\.com|ds2play\.com|vide0\.net|dsvplay\.com)$/.test(host)) {
    const streamUrl = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=doodplay&u=' + encodeURIComponent(origin + '/e/' + code);
    const label = await probeMp4Label(streamUrl, origin + '/');
    return [[label, streamUrl]];
  }
  // Streamtape
  if (/(^|\.)streamtape\.com$/.test(host)) {
    const html = await fetchHtml2(origin + '/e/' + code, SITE + '/');
    const gv = (html.match(/https?:\/\/streamtape\.com\/get_video\?[^"'\s]+/) || [])[0] || (html.match(/\/get_video\?[^"'\s]+/) || [])[0];
    if (gv) {
      const abs = gv.startsWith('http') ? gv : 'https://streamtape.com' + gv.replace(/&amp;/g, '&');
      try {
        const r = await req.get(DFETCH + encodeURIComponent(abs), { headers: { 'User-Agent': UA }, timeout: 15000, responseType: 'text', validateStatus: () => true, maxRedirects: 0 });
        const fin = (r && r.headers && (r.headers['x-final-url'] || r.headers['X-Final-Url'])) || '';
        if (fin) return [[await probeMp4Label(fin, 'https://streamtape.com/'), fin]];
      } catch (e) { /* 落空 */ }
    }
    return [];
  }
  // Lulu 家族 + gupload + 其余嵌页：取嵌页解包找流
  const embedUrl = /\/e\//.test(url) ? url : origin + '/e/' + code;
  const html = await fetchHtml2(embedUrl, SITE + '/');
  if (!html) return [];
  const unpacked = unpackPacker(html);
  const hay = unpacked || html;
  const m3u8 = (hay.match(/https?:\/\/[^\s"'\\]+\.m3u8[^\s"'\\]*/) || [])[0] || (hay.match(/file\s*:\s*"([^"]+)"/) || [])[1];
  if (m3u8 && /\.m3u8/.test(m3u8)) return masterVariants(m3u8.replace(/\\\//g, '/'), origin + '/');
  const mp4 = (hay.match(/https?:\/\/[^\s"'\\]+\.mp4[^\s"'\\]*/) || [])[0];
  if (mp4) return [[await probeMp4Label(mp4, origin + '/'), mp4]];
  return [];
}

export default function createSpider() {
  return {
    meta: { key: 'py_onlychickshub', name: 'OnlyChicksHub', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const tax = await loadTaxonomy();
        return {
          class: [
            { type_id: 'latest', type_name: '最新' },
            { type_id: 'hot', type_name: '热门' },
            { type_id: 'cats', type_name: '分类' },
            { type_id: 'models', type_name: '模特' },
            { type_id: 'tags', type_name: '标签' },
          ],
          filters: {
            cats: [{ key: 'cat', name: '分类', value: tax.cats.length ? tax.cats : [{ n: 'Amateur', v: 'Amateur' }] }],
            models: [{ key: 'model', name: '模特', value: tax.models.length ? tax.models : [{ n: 'IvyFlash', v: 'IvyFlash' }] }],
            tags: [{ key: 'tag', name: '标签', value: tax.tags.length ? tax.tags : [{ n: 'webcam', v: 'webcam' }] }],
          },
        };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const filters = body.filters || body.extend || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (id === 'hot') {
          const all = (await loadAll()).slice().sort((a, b) => (b.views || 0) - (a.views || 0));
          return pageSlice(all, page);
        }
        if (id === 'models') {
          const model = fv(filters.model) || 'IvyFlash';
          const all = (await loadAll()).filter((v) => clean(v.model) === model);
          return pageSlice(all, page);
        }
        if (id === 'tags') {
          const tag = fv(filters.tag) || 'webcam';
          const all = (await loadAll()).filter((v) => (v.tags || []).includes(tag));
          return pageSlice(all, page);
        }
        let url = API + '/videos?page=' + page;
        if (id === 'cats' && fv(filters.cat)) url += '&category=' + encodeURIComponent(fv(filters.cat));
        const j = await fetchJson(url);
        const list = toCards(j && j.videos);
        return { page, pagecount: list.length ? page + 1 : page, limit: 24, total: (j && j.total) || 24, list };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const vid = String(body.id || '');
        const j = await fetchJson(API + '/videos/' + encodeURIComponent(vid));
        const v = j && j.video;
        if (!v) {
          return { list: [{ vod_id: vid, vod_name: 'OnlyChicksHub', vod_play_from: '', vod_play_url: '' }] };
        }
        let lines = await mintLines(v.server1);
        if (!lines.length && v.server2) lines = await mintLines(v.server2);

        return {
          list: [{
            vod_id: vid,
            vod_name: clean(v.title),
            vod_pic: t(v.thumbnail),
            vod_play_from: lines.map((l) => l[0]).join('$$$'),
            vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$'),
          }],
        };
      });
      fastify.post('/play', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || '');
        const header = { 'User-Agent': UA, Referer: 'https://vidaraa.cc/' };
        if (/\.m3u8|\.mp4/.test(id)) return { parse: 0, url: id, header };
        if (/^\d+$/.test(id)) {
          const j = await fetchJson(API + '/videos/' + encodeURIComponent(id));
          const v = j && j.video;
          if (v) {
            let lines = await mintLines(v.server1);
            if (!lines.length && v.server2) lines = await mintLines(v.server2);
            if (lines.length) return { parse: 0, url: lines[0][1], header };
          }
        }
        return { parse: 0, url: id, header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 24, total: 0, list: [] };
        const j = await fetchJson(API + '/videos?page=' + page + '&q=' + encodeURIComponent(wd));
        const list = toCards(j && j.videos);
        return { page, pagecount: list.length ? page + 1 : page, limit: 24, total: 24, list };
      });
    },
  };
}
