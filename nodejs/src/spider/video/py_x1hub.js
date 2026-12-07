// X1Hub (py_viralxxxporn) — 2026-12-08 新增：KVS 站（www.x1hub.com/zh）。
// 结构（实测）：/latest-updates/<p>/、/most-popular/、/top-rated/、
// /categories/<slug>/<p>/、/models/<slug>/<p>/、搜索 /search/<q>/<p>/。
// 详情 flashvars：video_url（postfix _1080p 等）、video_alt_url*、event_reporting2 基档 mp4，
// get_file 直链带 v-acctoken，Range 探活 206。线路按真实档位分线（1080p/720p/原画）。
// 取数：直连→dfetch→jina HTML，按解析结果验收。
import req from '../../util/req.js';

const KEY = 'py_x1hub';
const NAME = 'X1Hub';
const SITE = 'https://www.x1hub.com';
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
  const re = /<a\s+[^>]*href="((?:https:\/\/www\.x1hub\.com)?\/videos\/\d+\/[^"]+)"[^>]*>/gi;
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


async function probeTkhd(url, referer) {
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, Referer: referer, Range: 'bytes=0-262143' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
    if (!r || (r.status !== 200 && r.status !== 206)) return 0;
    const b = new Uint8Array(r.data);
    let best = 0;
    for (let i = 0; i + 8 < b.length; i++) {
      if (b[i] === 0x74 && b[i + 1] === 0x6b && b[i + 2] === 0x68 && b[i + 3] === 0x64) {
        const ver = b[i + 4];
        const wOff = ver === 1 ? i + 4 + 88 : i + 4 + 76;
        if (wOff + 8 <= b.length) {
          const w = ((b[wOff] << 24) | (b[wOff + 1] << 16) | (b[wOff + 2] << 8) | b[wOff + 3]) / 65536;
          const h = ((b[wOff + 4] << 24) | (b[wOff + 5] << 16) | (b[wOff + 6] << 8) | b[wOff + 7]) / 65536;
          if (w > 0 && h > 0 && h < 5000) best = Math.max(best, Math.round(h));
        }
      }
    }
    return best;
  } catch (e) { return 0; }
}
async function detail(reqIn) {
  const ids = Array.isArray(reqIn?.body?.id) ? reqIn.body.id : [reqIn?.body?.id];
  const list = [];
  for (const raw of ids.filter(Boolean)) {
    let url = t(raw);
    if (!/^https?:\/\//i.test(url)) url = absUrl(url);
    const { html, parsed } = await fetchParsed(url, (h) => (h.includes('video_url') ? h : null));
    if (!html || !parsed) {
      list.push({ vod_id: url, vod_name: 'X1Hub', vod_play_from: '原页', vod_play_url: '原页$' + url });
      continue;
    }
    const name = clean(fvVal(html, 'video_title')) || clean((html.match(/<title>([^<]+)/i) || [])[1] || 'X1Hub');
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
      const realH = await probeTkhd(u, url);
      const h = realH || fileH;
      const label = h ? h + 'p' : (textLabels[fn] || '原画');
      lines.push([label, u, h]);
    }
    const hi = lines.filter((l) => l[2] >= 720);
    const kept = hi.length ? hi : lines.slice().sort((a, b) => b[2] - a[2]).slice(0, 1);
    kept.sort((a, b) => b[2] - a[2]);
    lines.length = 0;
    for (const l of kept) lines.push([l[0], 'KVS:' + url + '@@' + l[0]]);
    if (!lines.length) lines.push(['原页', url]);
    const vodObj = {
      vod_id: url,
      vod_name: name || 'X1Hub',
      vod_pic: pic,
      vod_actor: models,
      vod_class: cats,
      vod_remarks: '',
      vod_content: cats,
      vod_play_from: lines.map((l) => l[0]).join('$$$'),
      vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$'),
    };
    if (subExtractCode(name) || subExtractCode(url)) { subRegister([url], vodObj); subWarm(url); }
    list.push(vodObj);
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
    const realH = await probeTkhd(u, url);
    const h = realH || (pm ? parseInt(pm[1], 10) : 0);
    out.push([h ? h + 'p' : '原画', u, h]);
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
    const subsP = subSearchAll(subNormKey(id)).catch(() => []);
    try {
      const r = await req.get(id, { headers: Object.assign({}, headers, { Range: 'bytes=0-1023' }), timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
      if (r && (r.status === 200 || r.status === 206)) return subAttach({ parse: 0, url: id, header: headers }, subsP);
    } catch (e) { /* 探活失败仍交播放器 */ }
    return subAttach({ parse: 0, url: id, header: headers }, subsP);
  }
  return { parse: 1, url: id, header: headers };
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
async function subAttach(res, subsP) {
  try {
    const subs = await subsP;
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
      fastify.post('/init', async () => ({}));
      fastify.post('/home', home);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
    },
  };
}
