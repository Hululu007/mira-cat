// ThotHD (py_viralxxxporn) — 2026-12-08 新增：KVS 站（thothd.com/zh）。
// 结构（实测）：/latest-updates/<p>/、/most-popular/、/top-rated/、
// /categories/<slug>/<p>/、/models/<slug>/<p>/、搜索 /search/<q>/<p>/。
// 详情 flashvars：video_url（postfix _1080p 等）、video_alt_url*、event_reporting2 基档 mp4，
// get_file 直链带 v-acctoken，Range 探活 206。线路按真实档位分线（1080p/720p/原画）。
// 取数：直连→dfetch→jina HTML，按解析结果验收。
import req from '../../util/req.js';

const KEY = 'py_thothd';
const NAME = 'ThotHD';
const SITE = 'https://thothd.com';
const ZH = SITE + '';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';

// 2026-12-08 二修（用户令多加分类）：新增 今日/本周/本月热门（站方 sort_by 周期排序，实测各有内容）
// 与 标签 分类（站方 /tags/<slug>/，下表 38 个标签逐个实测出列表；casting 404、camgirl 仅 1 条未收）。
const TAG_CARDS = [
  ['onlyfans', 'OnlyFans'], ['big-ass', '大屁股'], ['big-tits', '巨乳'], ['amateur', '业余'],
  ['asian', '亚洲'], ['bbc', 'BBC'], ['blonde', '金发'], ['milf', 'MILF'], ['pawg', 'PAWG'],
  ['anal', '肛交'], ['blowjob', '口交'], ['creampie', '中出'], ['lesbian', '女同'], ['threesome', '三人行'],
  ['homemade', '自拍'], ['webcam', '直播'], ['latina', '拉丁'], ['ebony', '黑人'], ['petite', '娇小'],
  ['curvy', '丰满'], ['redhead', '红发'], ['brunette', '黑发'], ['cosplay', 'Cosplay'], ['lingerie', '内衣'],
  ['stockings', '丝袜'], ['bdsm', 'BDSM'], ['fetish', '恋物'], ['squirt', '潮吹'], ['cumshot', '射精'],
  ['masturbation', '手淫'], ['pov', 'POV'], ['public', '公共'], ['voyeur', '偷窥'], ['leaked', '泄漏'],
  ['chaturbate', 'Chaturbate'], ['sex-tape', 'Sex Tape'], ['nude', '裸体'], ['bikini', '比基尼'],
];
const CATS = [
  ['latest', '最新更新'],
  ['hot_today', '今日热门'],
  ['hot_week', '本周热门'],
  ['hot_month', '本月热门'],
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
  // 2026-12-18: legs in parallel, first parse-ok wins. Serial direct20+dfetch20
  // +jina20 could exceed app limit before a working leg returned (load-fail).
  const legs = [
    () => fetchText(url, ZH + '/'),
    () => fetchText(DFETCH + enc(url), ''),
    () => fetchText('https://r.jina.ai/' + url, '', true),
  ];
  return await new Promise((resolve) => {
    let pending = legs.length, done = false, lastHtml = '', lastParsed = null;
    const finish = () => { if (!done) { done = true; resolve({ html: lastHtml, parsed: lastParsed }); } };
    legs.forEach((leg) => {
      Promise.resolve().then(leg).then((html) => {
        if (done) return;
        if (html) {
          let parsed = null;
          try { parsed = parser(html); } catch (e) { parsed = null; }
          if (!lastHtml) { lastHtml = html; lastParsed = parsed; }
          const ok = Array.isArray(parsed) ? parsed.length > 0 : !!parsed;
          if (ok) { done = true; resolve({ html, parsed }); return; }
        }
        if (--pending <= 0) finish();
      }).catch(() => { if (--pending <= 0) finish(); });
    });
  });
}

function parseCards(html) {
  const list = [];
  const seen = {};
  const re = /<a\s+[^>]*href="((?:https:\/\/thothd\.com)?\/videos\/\d+\/[^"]+)"[^>]*>/gi;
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
let filterCache = { ts: 0, cats: [], models: [] };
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
    filterCache = { ts: Date.now(), cats: cats.slice(0, 200), models: models.slice(0, 200) };
  } catch (e) { /* 保持旧缓存 */ }
  return filterCache;
}

async function home(reqIn) {
  const f = await loadFilters();
  const classes = CATS.map(([id, name]) => ({ type_id: id, type_name: name }));
  const filters = {};
  if (f.cats.length) filters.cats = [{ key: 'cat', name: '分类', value: [{ n: '全部', v: '' }].concat(f.cats.map((c) => ({ n: c.name, v: c.value }))) }];
  if (f.models.length) filters.models = [{ key: 'model', name: '模特', value: [{ n: '全部', v: '' }].concat(f.models.map((c) => ({ n: c.name, v: c.value }))) }];
  filters.tags = [{ key: 'tag', name: '标签', value: TAG_CARDS.map(([v, n]) => ({ n, v })) }];
  return { class: classes, filters };
}

function fv(x) { if (x && typeof x === 'object') return t(x.v || x.value || ''); return t(x); }
function listUrl(tid, page, filters) {
  const p = page > 1 ? page + '/' : '';
  if (tid === 'hot_today') return ZH + '/most-popular/' + p + '?sort_by=video_viewed_today';
  if (tid === 'hot_week') return ZH + '/most-popular/' + p + '?sort_by=video_viewed_week';
  if (tid === 'hot_month') return ZH + '/most-popular/' + p + '?sort_by=video_viewed_month';
  if (tid === 'popular') return ZH + '/most-popular/' + p;
  if (tid === 'toprated') return ZH + '/top-rated/' + p;
  if (tid === 'cats') {
    const v = fv(filters.cat);
    return v ? ZH + '/categories/' + v + '/' + p : ZH + '/latest-updates/' + p;
  }
  if (tid === 'models') {
    const v = fv(filters.model);
    return v ? ZH + '/models/' + v + '/' + p : ZH + '/most-popular/' + p;
  }
  if (tid === 'tags') return ZH + '/tags/' + (fv(filters.tag) || 'onlyfans') + '/' + p;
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
function tierLabelWH(w, h) { if (w && h && w < h) return w + 'x' + h + '竖屏'; return h ? h + 'p' : '原画'; }
async function detail(reqIn) {
  const ids = Array.isArray(reqIn?.body?.id) ? reqIn.body.id : [reqIn?.body?.id];
  const list = [];
  for (const raw of ids.filter(Boolean)) {
    let url = t(raw);
    if (!/^https?:\/\//i.test(url)) url = absUrl(url);
    const { html, parsed } = await fetchParsed(url, (h) => (h.includes('video_url') ? h : null));
    if (!html || !parsed) {
      list.push({ vod_id: url, vod_name: 'ThotHD', vod_play_from: '', vod_play_url: '' });
      continue;
    }
    const name = clean(fvVal(html, 'video_title')) || clean((html.match(/<title>([^<]+)/i) || [])[1] || 'ThotHD');
    const pic = absUrl(fvVal(html, 'preview_url') || (html.match(/property=["']og:image["'][^>]*content=["']([^"']+)/i) || [])[1] || '');
    const cats = clean(fvVal(html, 'video_categories'));
    const models = clean(fvVal(html, 'video_models'));
    // 档位：video_url + video_alt_url* + event_reporting2 基档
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
    const lines = [];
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
      lines.push([label, u, h]);
    }
    const hi = lines.filter((l) => l[2] >= 720);
    const kept = hi.length ? hi : lines.slice().sort((a, b) => b[2] - a[2]).slice(0, 1);
    kept.sort((a, b) => b[2] - a[2]);
    lines.length = 0;
    for (const l of kept) lines.push([l[0], 'KVS:' + url + '@@' + l[0]]);
    
    list.push({
      vod_id: url,
      vod_name: name || 'ThotHD',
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
  const { html, parsed } = await fetchParsed(url, (h) => (h.includes('video_url') ? h : null));
  if (!html || !parsed) return [];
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
  return kept.map((l) => [l[0], l[1]]);
}
async function play(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  let id = t(body.id);
  if (id.indexOf('KVS:') === 0) {
    const rest = id.slice(4);
    const at = rest.lastIndexOf('@@');
    const durl = at > 0 ? rest.slice(0, at) : rest;
    const want = at > 0 ? rest.slice(at + 2) : '';
    const dd = await detail({ body: { id: durl } });
    const v = dd && dd.list && dd.list[0];
    if (v && v.vod_play_url) {
      const parts = v.vod_play_url.split('$$$').map((s) => { const i = s.indexOf('$'); return [s.slice(0, i), s.slice(i + 1)]; });
      const hit = parts.find((p) => p[0] === want) || parts[0];
      if (hit && hit[1].indexOf('KVS:') === 0) {
        // 二次现铸：detail 刚铸的直链藏在 KVS 壳里，重新解析取真直链
        const raw = await resolveRawLines(durl);
        const rhit = raw.find((p) => p[0] === want) || raw[0];
        if (rhit) id = rhit[1];
      } else if (hit) id = hit[1];
    }
  }
  const headers = { 'User-Agent': UA, 'Referer': ZH + '/' };
  if (/\.mp4/i.test(id)) {
    try {
      const r = await req.get(id, { headers: Object.assign({}, headers, { Range: 'bytes=0-1023' }), timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
      if (r && (r.status === 200 || r.status === 206)) return { parse: 0, url: 'https://thothd-stream.li768435813.workers.dev/?u=' + encodeURIComponent(id), header: headers };
    } catch (e) { /* 探活失败仍交播放器 */ }
    return { parse: 0, url: 'https://thothd-stream.li768435813.workers.dev/?u=' + encodeURIComponent(id), header: headers };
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
