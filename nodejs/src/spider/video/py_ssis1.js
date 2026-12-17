import req from '../../util/req.js';

// ssis1 (py_ssis1) — ssis1.cc（JAV 分享站，整页 XOR 加密，密钥在页面内）
// 2026-12-08 新增：最新 + 分类筛选卡（/genres 现取）；
// 2026-12-08 修：顶级分类扩为最新 + 站方导航 8 个真专题（中文字幕/亚洲无码/亚洲有码/日本精品/
// 女优系列/巨乳美乳/制服丝袜/欧美精品）+ 分类（全部 36 个专题筛选卡，按视频数降序）；
// 详情 data-video-url 直出 m3u8，master 拆档 SPS 实测标线；有番号标题挂字幕聚合。

const SITE = 'https://ssis1.cc';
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
function decryptPage(html) {
  const km = html.match(/CRYPT_KEY\s*=\s*"([^"]+)"/);
  const bm = html.match(/h\s*=\s*decrypt\('([A-Za-z0-9+/=]+)'\)/);
  if (!km || !bm) return html;
  const key = km[1];
  const bin = atob(bm[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) ^ key.charCodeAt(i % key.length);
  return new TextDecoder().decode(bytes);
}
async function fetchOnce(url, referer, jinaHtml) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 8000, responseType: 'text' });
  return decryptPage(typeof r === 'string' ? r : String((r && r.data) || ''));
}
async function fetchParsed(url, parser) {
  // 2026-12-18: legs in parallel, first parse-ok wins. Serial legs with long
  // timeouts could exceed app limit before a working leg returned (load-fail).
  const legs = [
    () => fetchOnce(url, SITE + '/'),
    () => fetchOnce(DFETCH + encodeURIComponent(url), ''),
    () => fetchOnce('https://r.jina.ai/' + url, '', true),
  ];
  return await new Promise((resolve) => {
    let pending = legs.length, done = false, lastParsed = null;
    const finish = () => { if (!done) { done = true; resolve(lastParsed); } };
    legs.forEach((leg) => {
      Promise.resolve().then(leg).then((html) => {
        if (done) return;
        if (html) {
          let parsed = null;
          try { parsed = parser(html); } catch (e) { parsed = null; }
          if (lastParsed == null) lastParsed = parsed;
          const ok = Array.isArray(parsed) ? parsed.length > 0 : !!parsed;
          if (ok) { done = true; resolve(parsed); return; }
        }
        if (--pending <= 0) finish();
      }).catch(() => { if (--pending <= 0) finish(); });
    });
  });
}
function parseCards(html) {
  const list = [];
  const seen = {};
  const re = /<a[^>]+href="(\/watch\?id=\d+)"[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = SITE + m[1];
    if (seen[id]) continue;
    const win = html.slice(Math.max(0, m.index - 200), m.index + 1400);
    const title = clean((m[0].match(/title="([^"]+)"/i) || [])[1] || (win.match(/<img[^>]+alt="([^"]+)"/i) || [])[1] || (win.match(/class="[^"]*title[^"]*"[^>]*>([^<]+)</i) || [])[1] || '');
    if (!title) continue;
    const pic = (win.match(/<img[^>]+src="(https:[^"]+)"/i) || [])[1] || '';
    seen[id] = true;
    list.push({ vod_id: id, vod_name: title, vod_pic: absUrl(pic), vod_remarks: '' });
  }
  return list;
}
function parseCats(html) {
  const byId = {};
  const re = /href="(\/topic\?id=(\d+))"[^>]*>([\s\S]{0,300}?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[2];
    const inner = m[3];
    const nm = (inner.match(/iw-cat-name">([^<]+)</) || [])[1] || clean(inner).split(/\s*共\s*\d/)[0];
    const name = clean(nm);
    if (!name) continue;
    const cnt = parseInt((clean(inner).match(/共\s*(\d+)\s*个/) || [])[1] || '', 10) || 0;
    if (!byId[id] || cnt > byId[id].cnt) byId[id] = { name, value: m[1], cnt };
  }
  return Object.keys(byId).map((k) => byId[k]).sort((a, b) => b.cnt - a.cnt)
    .map((x) => ({ name: x.name, value: x.value }));
}
const TOPICS = [
  { id: 't14', name: '中文字幕', topic: 14 },
  { id: 't18', name: '亚洲无码', topic: 18 },
  { id: 't11', name: '亚洲有码', topic: 11 },
  { id: 't6', name: '日本精品', topic: 6 },
  { id: 't5', name: '女优系列', topic: 5 },
  { id: 't7', name: '巨乳美乳', topic: 7 },
  { id: 't40', name: '制服丝袜', topic: 40 },
  { id: 't15', name: '欧美精品', topic: 15 },
];
let catCache = null;
async function loadCats() {
  if (catCache && Date.now() - catCache.ts < 600000) return catCache.data;
  const cats = await fetchParsed(SITE + '/genres', parseCats);
  catCache = { ts: Date.now(), data: cats || [] };
  return catCache.data;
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
function spsHeight(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf || []);
  const dims = findSpsDims(bytes) || findTkhdDims(bytes);
  return dims ? dims.h : 0;
}
async function probeVariantHeight(url) {
  try {
    const mr = await req.get(url, { headers: { 'User-Agent': UA, Referer: SITE + '/' }, timeout: 8000, responseType: 'text', validateStatus: () => true });
    const mt = String((mr && mr.data) || '');
    if (!mr || mr.status !== 200 || mt.indexOf('#EXTM3U') < 0) return 0;
    const seg = (mt.match(/^https?:[^\n]+/m) || [])[0];
    if (!seg) return 0;
    const sr = await req.get(seg.trim(), { headers: { 'User-Agent': UA, Referer: SITE + '/', Range: 'bytes=0-262143' }, timeout: 6000, responseType: 'arraybuffer', validateStatus: () => true });
    return spsHeight(sr && sr.data);
  } catch (e) { return 0; }
}
async function expandMaster(master) {
  try {
    const mr = await req.get(master, { headers: { 'User-Agent': UA, Referer: SITE + '/' }, timeout: 8000, responseType: 'text', validateStatus: () => true });
    const mt = String((mr && mr.data) || '');
    if (!mr || mr.status !== 200 || mt.indexOf('#EXTM3U') < 0) return [['HLS', master]];
    const vars = [];
    const ml = mt.split('\n');
    for (let i = 0; i < ml.length; i++) {
      if (ml[i].indexOf('#EXT-X-STREAM-INF') === 0) {
        const mm = ml[i].match(/RESOLUTION=(\d+)x(\d+)/i);
        const nl = (ml[i + 1] || '').trim();
        if (nl && nl.charAt(0) !== '#') vars.push({ h: mm ? parseInt(mm[2], 10) : 0, url: new URL(nl, master).href });
      }
    }
    if (!vars.length) {
      const h = await probeVariantHeight(master);
      return [[h ? h + 'p' : 'HLS', master]];
    }
    const probed = await Promise.all(vars.slice(0, 6).map(async (v) => {
      const h = await probeVariantHeight(v.url);
      return { h: h || v.h, url: v.url };
    }));
    const byH = {};
    for (const v of probed) { if (!byH[v.h]) byH[v.h] = v; }
    let pool = Object.keys(byH).map((k) => byH[k]).sort((a, b) => b.h - a.h);
    if (pool.some((v) => v.h >= 720)) pool = pool.filter((v) => v.h >= 720);
    else if (pool.length && pool[0].h > 0) pool = pool.slice(0, 1);
    return pool.map((v) => [v.h ? v.h + 'p' : 'HLS', v.url]);
  } catch (e) { return [['HLS', master]]; }
}
const mintCache = new Map();
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const html = await fetchParsed(durl, (h) => (h.indexOf('data-video-url') >= 0 ? h : null));
  if (!html) return null;
  const title = clean((html.match(/<img[^>]+alt="([^"]+)"/i) || [])[1] || (html.match(/og:title" content="([^"]+)"/i) || [])[1] || 'ssis1');
  const pic = absUrl((html.match(/<img[^>]+src="(https:[^"]+)"/i) || [])[1] || '');
  const master = (html.match(/data-video-url="([^"]+)"/) || [])[1] || '';
  let lines = [];
  if (master) lines = await expandMaster(master);
  const out = { title, pic, lines };
  mintCache.set(durl, { ts: Date.now(), out });
  return out;
}
function subAttachLines(lines, durl, title) {
  const vod = { vod_id: durl, vod_name: title, vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$') };
  subRegister([durl], vod);
  return lines;
}

export default function createSpider() {
  return {
    meta: { key: 'py_ssis1', name: 'ssis1', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const cats = await loadCats();
        return {
          class: [{ type_id: 'latest', type_name: '最新' }]
            .concat(TOPICS.map((x) => ({ type_id: x.id, type_name: x.name })))
            .concat([{ type_id: 'cats', type_name: '分类' }]),
          filters: {
            cats: [{ key: 'cat', name: '分类', value: cats.length ? cats : [{ name: '亚洲无码', value: '/topic?id=18' }] }],
          },
        };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const filters = body.filters || body.extend || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const tp = TOPICS.find((x) => x.id === id);
        const url = tp
          ? SITE + '/topic?id=' + tp.topic + '&page=' + page
          : id === 'cats'
            ? SITE + (t(filters.cat) || '/topic?id=18') + '&page=' + page
            : SITE + '/home?page=' + page;
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 40, total: 40, list: list || [] };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info) {
          return { list: [{ vod_id: durl, vod_name: 'ssis1', vod_play_from: 'ssis1', vod_play_url: '' }] };
        }
        const lines = info.lines.length ? subAttachLines(info.lines, durl, info.title) : [];
        return {
          list: [{
            vod_id: durl,
            vod_name: info.title,
            vod_pic: info.pic,
            vod_play_from: lines.map((l) => l[0]).join('$$$'),
            vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$'),
          }],
        };
      });
      fastify.post('/play', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || '');
        const header = { 'User-Agent': UA, Referer: SITE + '/' };
        if (/\.m3u8|\.mp4/.test(id)) {
          const subsP = subSearchAll(id).catch(() => []);
          return subAttach({ parse: 0, url: id, header }, subsP);
        }
        if (id.indexOf('/watch?id=') >= 0) {
          const info = await resolveDetail(id.startsWith('http') ? id : SITE + id);
          if (info && info.lines.length) {
            const subsP = subSearchAll(info.lines[0][1]).catch(() => []);
            return subAttach({ parse: 0, url: info.lines[0][1], header }, subsP);
          }
        }
        return { parse: 0, url: '', header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 40, total: 0, list: [] };
        const url = SITE + '/search?q=' + encodeURIComponent(wd) + '&page=' + page;
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 40, total: 40, list: list || [] };
      });
    },
  };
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
