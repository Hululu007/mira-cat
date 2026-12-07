// tiktok成人版 — tiktvod01.xyz（MacCMS 风格）
// 结构（2026-12-05 实测）：4 分类 /vodtype/<slug>/（国产传媒/日本AV/无码视频/中文字幕），
// 翻页 /vodtype/<slug>/page/<n>/；列表卡 .thumbnail.group，链接 /vodplay/<slug>，
// 封面 img[data-src]；播放页 player_aaaa JSON 含转义 m3u8 url 与 vod_name/actor/class。
// 首页广告外链不收录，只镜像站内 /vodplay/。搜索真路由 /vodsearch/?wd=<kw>&page=N（2026-12-06 实测，路径形忽略关键词）。
// 关键词分类走搜索路由（无码破解/无码流出/大屁股/巨乳等站方无原生分类，搜索结果真实且互不相同）。
// 2026-12-08 复核：站方无码破解仅 8 部、无码流出仅 11 部（原生无码视频 22 页全扫一致），
// 加载不出更多是站方就这么多；pagecount 改读站方分页末页号，不再靠条数猜。
// 有番号接字幕芯。
import req from '../../util/req.js';
import * as cheerio from 'cheerio';

const KEY = 'py_tiktvod';
const NAME = 'tiktok成人版';
const HOST = 'https://tiktvod01.xyz';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const CLASSES = [
  { type_id: 'kw:无码破解', type_name: '无码破解' },
  { type_id: 'kw:无码流出', type_name: '无码流出' },
  { type_id: 'kw:大屁股', type_name: '大屁股' },
  { type_id: 'kw:巨乳', type_name: '巨乳' },
  { type_id: 'domestic-media', type_name: '国产传媒' },
  { type_id: 'japanese-av', type_name: '日本AV' },
  { type_id: 'uncensored-video', type_name: '无码视频' },
  { type_id: 'chinese-subtitles', type_name: '中文字幕' },
  { type_id: 'kw:人妻', type_name: '人妻' },
  { type_id: 'kw:熟女', type_name: '熟女' },
  { type_id: 'kw:素人', type_name: '素人' },
  { type_id: 'kw:中出', type_name: '中出' },
  { type_id: 'kw:制服', type_name: '制服' },
];

function cleanText(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

async function getText(url) {
  try {
    const r = await req.get(url, {
      headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Referer': HOST + '/' },
      timeout: 25000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true,
    });
    const t = typeof r.data === 'string' ? r.data : '';
    if (r.status >= 200 && r.status < 300 && t.length > 2000) return t;
  } catch (e) {}
  return '';
}

function parseCards(html) {
  const $ = cheerio.load(html || '');
  const list = [];
  const seen = new Set();
  $('.thumbnail.group').each((i, el) => {
    const $el = $(el);
    const a = $el.find('a[href*="/vodplay/"]').first();
    const href = a.attr('href') || '';
    const m = href.match(/\/vodplay\/([A-Za-z0-9-]+)/);
    if (!m || seen.has(m[1])) return;
    seen.add(m[1]);
    const img = $el.find('img').first();
    const cover = img.attr('data-src') || img.attr('src') || '';
    const title = cleanText(a.attr('title')) || cleanText(img.attr('alt')) || cleanText($el.find('.truncate a').first().text()) || cleanText($el.find('.title, h3, h4').first().text()) || m[1];
    list.push({ vod_id: HOST + '/vodplay/' + m[1], vod_name: title, vod_pic: cover, vod_remarks: '' });
  });
  return list;
}

function parsePagecount(html, listLen, pg, fullPage) {
  const h = String(html || '');
  // 站方分页末页号写在注释表单的 price-currency「/ N」里，最权威。
  const totalM = h.match(/id="price-currency">\/\s*(\d{1,6})</);
  if (totalM) return Math.max(pg, parseInt(totalM[1], 10) || pg);
  let max = pg;
  let m;
  const pats = [/\/vodsearch\/page\/(\d+)\//g, /\/vodtype\/[A-Za-z0-9-]+-(\d+)\//g];
  for (const re of pats) {
    while ((m = re.exec(h)) !== null) {
      const n = parseInt(m[1], 10);
      if (n > max && n < 100000) max = n;
    }
  }
  if (max === pg && listLen >= fullPage) return pg + 1;
  return max;
}

async function home() { return { class: CLASSES }; }

async function category(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const tid = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  const pg = Math.max(1, parseInt(body.page, 10) || 1);
  if (tid.indexOf('kw:') === 0) {
    const kw = tid.slice(3);
    const kwHtml = await getText(HOST + '/vodsearch/?wd=' + encodeURIComponent(kw) + '&page=' + pg);
    const kwList = parseCards(kwHtml);
    return { page: pg, pagecount: parsePagecount(kwHtml, kwList.length, pg, 30), total: 999999, list: kwList };
  }
  const slug = CLASSES.some((c) => c.type_id === tid) ? tid : 'domestic-media';
  const url = HOST + '/vodtype/' + slug + '/' + (pg > 1 ? 'page/' + pg + '/' : '');
  const html = await getText(url);
  const list = parseCards(html);
  return { page: pg, pagecount: parsePagecount(html, list.length, pg, 20), list };
}

function slugOf(id) {
  const m = String(id || '').match(/\/vodplay\/([A-Za-z0-9-]+)/) || String(id || '').match(/^tik:([A-Za-z0-9-]+)/);
  return m ? m[1] : '';
}

function playerJson(html) {
  const m = /player_aaaa\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/.exec(html || '');
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
}

async function detail(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const slug = slugOf(String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim());
  if (!slug) return { list: [] };
  const detailUrl = HOST + '/vodplay/' + slug;
  const html = await getText(detailUrl);
  const pj = playerJson(html);
  const data = (pj && (pj.vod_data || pj.data)) || {};
  const $ = cheerio.load(html || '');
  const name = cleanText(data.vod_name) || cleanText($('title').text()).replace(/\s*\|.*$/, '') || slug;
  const cover = $('meta[property="og:image"]').attr('content') || '';
  const vod = {
    vod_id: detailUrl,
    vod_name: name,
    vod_pic: cover,
    vod_remarks: '',
    vod_content: cleanText($('meta[name="description"]').attr('content')),
    vod_actor: cleanText(data.vod_actor),
    vod_director: cleanText(data.vod_director),
    vod_area: '',
    vod_year: '',
    vod_class: cleanText(data.vod_class),
    vod_play_from: NAME,
    vod_play_url: '正片$tik:' + slug,
  };
  subCacheName('tik:' + slug, name);
  if (subExtractCode(name)) {
    (async () => { try { await subSearchAll('tik:' + slug); } catch (e) {} })().catch(() => {});
  }
  return { list: [vod] };
}

async function play(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (id.includes('$')) id = id.split('$').pop();
  const slug = slugOf(id);
  if (!slug) return { parse: 0, url: '' };
  const detailUrl = HOST + '/vodplay/' + slug;
  const html = await getText(detailUrl);
  const pj = playerJson(html);
  const subsP = (async () => {
    try {
      const ctx = subCtx('tik:' + slug);
      return (ctx.code || subExtractCode(slug.toUpperCase())) ? await subSearchAll('tik:' + slug) : [];
    } catch (e) { return []; }
  })();
  const attach = async (result) => {
    const subs = await subsP;
    if (subs && subs.length) result.subs = subs;
    return result;
  };
  if (pj && pj.url) {
    return attach({ parse: 0, url: String(pj.url), header: { 'User-Agent': UA, 'Referer': detailUrl } });
  }
  return attach({ parse: 1, url: detailUrl, header: { 'User-Agent': UA, 'Referer': HOST + '/' } });
}

async function search(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const wd = String(Array.isArray(body.wd) ? body.wd[0] : body.wd || '').trim();
  const pg = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page: pg, pagecount: 1, list: [] };
  const html = await getText(HOST + '/vodsearch/?wd=' + encodeURIComponent(wd) + '&page=' + pg);
  const list = parseCards(html);
  return { page: pg, pagecount: parsePagecount(html, list.length, pg, 30), list };
}

async function reqRaw(url, headers, timeoutMs) {
  try {
    const r = await req.get(url, { headers: headers || {}, timeout: timeoutMs || 10000, responseType: 'text', transformResponse: [(d) => d] });
    const text = typeof r.data === 'string' ? r.data : (r.data === null || r.data === undefined ? '' : JSON.stringify(r.data));
    const ok = r.status >= 200 && r.status < 300;
    return { status: r.status || 0, body: ok ? text : '' };
  } catch (e) {
    return { status: 0, body: '' };
  }
}

// ---------------- 字幕聚合 (与 32 个带芯猫源同一套 Layer A，2026-11-02 定版) ----------------
// 槽位：迅雷（键序 [番号, 紧凑番号]）> 迅雷看看（完整键序）> SubtitleCat；
// 键序逐个查、首中即停；命中后严过滤（须含番号或片名全文，无回退）；
// 合并序 = 档位 -> 语言（简中>繁中>双语>英文>日文>其他）-> 分数；
// 全局上限 10、单槽软上限 8；总预算 6s、失败全静默；无结果时 play 不带 subs 键。
// 时长后缀：oracle 给毫秒（>100000 除 1000），无时长不显示、不编造；
// 去重键 = 语言 + 小写名（去扩展名）+ 秒（无时长记 nodur），同名同时长才算重复。
const SUB_TTL = 10 * 60 * 1000;
const subNameCache = new Map();
const subResultCache = new Map();

function subCacheName(durl, name) {
  if (!durl || !name) return;
  subNameCache.set(durl, String(name));
  if (subNameCache.size > 200) subNameCache.delete(subNameCache.keys().next().value);
}

function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

function subSlugTitle(durl) {
  const s = String(durl || '');
  const slug = (s.match(/\/vodplay\/([A-Za-z0-9-]+)/) || s.match(/^tik:([A-Za-z0-9-]+)/) || s.match(/\/video\/([^/]+)\//) || [])[1] || '';
  return slug ? clean(slug.replace(/[-_]+/g, ' ')) : '';
}

function subExtractCode(text) {
  const s = String(text || '').toUpperCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ');
  const pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{2,8}[A-Z]?\b/,
  ];
  for (const re of pats) {
    const m = s.match(re);
    if (m) return m[0].replace(/\s+/g, '-').replace(/-+/g, '-');
  }
  return '';
}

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

function subKeysX(ctx) {
  const keys = [];
  if (ctx.code) {
    keys.push(ctx.code);
    if (ctx.compact && ctx.compact !== ctx.code) keys.push(ctx.compact);
  }
  return keys;
}

function subKeysXL(ctx) {
  const keys = subKeysX(ctx);
  if (ctx.code && ctx.titlePart) {
    keys.push(ctx.code + ' ' + ctx.titlePart);
    keys.push(ctx.compact + ' ' + ctx.titlePart);
  }
  if (ctx.title && ctx.title !== ctx.code) keys.push(ctx.title);
  return [...new Set(keys)].filter((k) => k.length >= 2);
}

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

function subLangOf(name, langs) {
  const s = (String(name || '') + ' ' + String(langs || '')).toLowerCase();
  if (/简体|简中|chs|zh[-_. ]?cn|zh[-_. ]?hans/.test(s)) return { tag: '简中', rank: 0 };
  if (/繁体|繁中|cht|zh[-_. ]?tw|zh[-_. ]?hk|zh[-_. ]?hant/.test(s)) return { tag: '繁中', rank: 1 };
  if (/双语|中英|中日|bilingual/.test(s)) return { tag: '双语', rank: 2 };
  if (/英文|english|eng|(^|[-_. ])en([-_. ]|$)/.test(s)) return { tag: '英文', rank: 3 };
  if (/日文|日语|japanese|jpn|(^|[-_. ])ja([-_. ]|$)/.test(s)) return { tag: '日文', rank: 4 };
  return { tag: '', rank: 5 };
}

const SUB_TEXT_RE = /\.(srt|vtt|ass|ssa)(\?|#|$)/i;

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

function subDispName(nm, code) {
  const base = String(nm || '').replace(/\.(srt|vtt|ass|ssa)$/i, '');
  if (/^[0-9a-f]{24,}$/i.test(base.trim())) return code ? code + ' 字幕' : '字幕';
  return nm;
}

async function subOracle(key, ocache) {
  if (ocache.has(key)) return ocache.get(key);
  const p = (async () => {
    const r = await reqRaw('https://api-shoulei-ssl.xunlei.com/oracle/subtitle?name=' + encodeURIComponent(key),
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

async function subFromSubtitleCat(ctx, match, bag) {
  const key = ctx.code || ctx.title;
  if (!key) return;
  const r = await reqRaw('https://subtitlecat.com/index.php?search=' + encodeURIComponent(key),
    { 'User-Agent': UA, Referer: 'https://subtitlecat.com/' }, 5000);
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
    const pr = await reqRaw('https://subtitlecat.com/' + p, { 'User-Agent': UA, Referer: 'https://subtitlecat.com/' }, 4000);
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

const subInflight = new Map();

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

function subWarm(durl) {
  subSearchAll(durl).catch(() => {});
}

export default function spider() {
  return {
    meta: { key: KEY, name: NAME, type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async (reqIn, reply) => { reply.send({}); });
      fastify.post('/home', async (reqIn, reply) => { reply.send(await home()); });
      fastify.post('/category', async (reqIn, reply) => { reply.send(await category(reqIn)); });
      fastify.post('/detail', async (reqIn, reply) => { reply.send(await detail(reqIn)); });
      fastify.post('/play', async (reqIn, reply) => { reply.send(await play(reqIn)); });
      fastify.post('/search', async (reqIn, reply) => { reply.send(await search(reqIn)); });
    },
  };
}
