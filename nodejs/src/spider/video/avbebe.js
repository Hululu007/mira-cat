// Avbebe — avbebe.com（H動畫/成人動畫/里番 + 華語AV/高清中字/高清素人，WordPress JNews）
// 结构：分类 /archives/category/{slug}/，分页 /page/N/；列表为 JNews 文章块
// （标题 h3.jeg_post_title、封面 img data-src）；详情页两路播放器：
// ① 动漫类走 FV Player：data-item 里 "sources":[{"src":"https://52cute.com/acg/...m3u8"}]
//    （/acg/watch/{id}/playlist.m3u8 或 /acg/watch/{id}-{q}/video.m3u8 或 /acg/{id}/{nn}/video.m3u8）；
// ② 非动漫类（華語AV/高清中字/高清素人/馬賽克破解/華語成人AI 等）走嵌页 iframe：
//    <iframe src="https://play.52cute.com/e/{code}">，嵌页 <source> 给
//    https://pb.52cute.com/v/{code}/{ts}/{token}/index.m3u8（带时间戳 token，详情现取现用）。
// ③ 綜合AV（JAV/中文字幕）走 AIOVG：详情页 <source type="application/x-mpegurl"
//    src="https://t33.cdn2020.com/video/m3u8/.../index.m3u8">（JSON-LD contentUrl 同条）。
// m3u8 均为单档位媒体播单（站方只给一档，无多清晰度变体，-720/-1080 试过全 404，
// 播单里无 EXT-X-STREAM-INF），不编造档位；须带 Referer（avbebe.com）才回 200，
// 否则 403；分片为相对路径，播放器按 m3u8 地址解析。搜索 /?s=<词>。
// 字幕芯（2026-11-29 接入）：本站綜合AV 有番号，按“只要有番号一律接字幕芯”接
// py_javtiful 同款内嵌芯；動畫类标题无番号时芯回 []，不报错、不挂字幕。
// 分類：馬賽克破解（LTX 相关）必须保留；
// 成人漫畫已删（它是漫画 234P 图片，不是视频）；子分类做筛选卡片。
import req from '../../util/req.js';
import * as cheerio from 'cheerio';

const KEY = 'py_avbebe';
const NAME = 'Avbebe';
const HOST = 'https://avbebe.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

// 顶级分类（slug 为站方 URL 编码后的形态，2026-11-28 实测；
// 成人漫畫已删——它是漫画（234P 图片），不是视频；
// 新增 綜合AV、華語成人AI，均为站方真实顶级分类，WP API 核实有内容）
// 顺序（2026-11-29 用户令）：馬賽克破解（无码破解）第一位；动漫类（新番/動畫卡通/
// 3D動畫/泡麵番，站方内容实测皆为动画）全部移至最后，彼此相对顺序不变。
// 新番虽名“新”但内容实测全为 OVA/THE ANIMATION 等动画，非通用“最新”，故亦归动漫组。
const CLASSES = [
  { type_id: '%e9%a6%ac%e8%b3%bd%e5%85%8b%e7%a0%b4%e8%a7%a3', type_name: '馬賽克破解' },
  { type_id: '%e8%8f%af%e8%aa%9eav', type_name: '華語AV' },
  { type_id: '%e9%ab%98%e6%b8%85%e4%b8%ad%e5%ad%97', type_name: '高清中字' },
  { type_id: '%e9%ab%98%e6%b8%85%e7%b4%a0%e4%ba%ba', type_name: '高清素人' },
  { type_id: '%e7%b6%9c%e5%90%88av', type_name: '綜合AV' },
  { type_id: '%e8%8f%af%e8%aa%9e%e6%88%90%e4%ba%baai', type_name: '華語成人AI' },
  { type_id: 'new', type_name: '新番' },
  { type_id: 'h%e5%8b%95%e7%95%ab%e5%bd%b1%e7%89%87', type_name: '動畫卡通' },
  { type_id: '3d%e5%8b%95%e7%95%ab', type_name: '3D動畫' },
  { type_id: '%e6%b3%a1%e9%ba%b5%e7%95%aa', type_name: '泡麵番' },
];

// 子分类做筛选卡片（不平铺）：各顶级分类下的真实子分类，WP API 核实
const FILTERS = {
  'h%e5%8b%95%e7%95%ab%e5%bd%b1%e7%89%87': [
    { key: 'sub', name: '子分类', value: [
      { n: '中文字幕', v: 'h%e5%8b%95%e7%95%ab%e5%bd%b1%e7%89%87/%e4%b8%ad%e6%96%87%e5%ad%97%e5%b9%95' },
    ] },
  ],
  '3d%e5%8b%95%e7%95%ab': [
    { key: 'sub', name: '子分类', value: [
      { n: '同人動畫', v: '3d%e5%8b%95%e7%95%ab/%e5%90%8c%e4%ba%ba%e5%8b%95%e7%95%ab' },
      { n: 'Motion Anime', v: '3d%e5%8b%95%e7%95%ab/motion-anime' },
      { n: 'MMD', v: '3d%e5%8b%95%e7%95%ab/mmd' },
    ] },
  ],
  '%e8%8f%af%e8%aa%9eav': [
    { key: 'sub', name: '子分类', value: [
      { n: '華語AV-片商', v: '%e8%8f%af%e8%aa%9eav/%e8%8f%af%e8%aa%9eav-%e7%89%87%e5%95%86' },
      { n: '華語AV-素人', v: '%e8%8f%af%e8%aa%9eav/%e8%8f%af%e8%aa%9eav-%e7%b4%a0%e4%ba%ba' },
      { n: '華語AV-探花', v: '%e8%8f%af%e8%aa%9eav/%e8%8f%af%e8%aa%9eav-%e6%8e%a2%e8%8a%b1' },
      { n: '華語AV-雙十', v: '%e8%8f%af%e8%aa%9eav/%e8%8f%af%e8%aa%9eav-%e9%9b%99%e5%8d%81' },
    ] },
  ],
  '%e9%ab%98%e6%b8%85%e7%b4%a0%e4%ba%ba': [
    { key: 'sub', name: '子分类', value: [
      { n: '絕美逸品', v: '%e9%ab%98%e6%b8%85%e7%b4%a0%e4%ba%ba/%e7%b5%95%e7%be%8e%e9%80%b8%e5%93%81' },
    ] },
  ],
  '%e7%b6%9c%e5%90%88av': [
    { key: 'sub', name: '子分类', value: [
      { n: '綜合AV-JAV', v: '%e7%b6%9c%e5%90%88av/%e7%b6%9c%e5%90%88av-jav' },
      { n: '綜合AV-中文字幕', v: '%e7%b6%9c%e5%90%88av/%e7%b6%9c%e5%90%88av-%e4%b8%ad%e6%96%87%e5%ad%97%e5%b9%95' },
    ] },
  ],
  '%e8%8f%af%e8%aa%9e%e6%88%90%e4%ba%baai': [
    { key: 'sub', name: '子分类', value: [
      { n: '華語成人AI-短劇', v: '%e8%8f%af%e8%aa%9e%e6%88%90%e4%ba%baai/%e8%8f%af%e8%aa%9e%e6%88%90%e4%ba%baai-%e7%9f%ad%e5%8a%87' },
      { n: '華語成人AI-長劇', v: '%e8%8f%af%e8%aa%9e%e6%88%90%e4%ba%baai/%e8%8f%af%e8%aa%9e%e6%88%90%e4%ba%baai-%e9%95%b7%e5%8a%87' },
    ] },
  ],
};

function cleanText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function absUrl(u, base) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('//')) return 'https:' + u;
  const b = base || HOST;
  return b + (u.startsWith('/') ? u : '/' + u);
}

async function getText(url, extraHeaders) {
  try {
    const r = await req.get(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'zh-TW,zh;q=0.9', ...(extraHeaders || {}) },
      timeout: 20000,
      responseType: 'text',
      transformResponse: [(d) => d],
    });
    if (r.status !== 200) return '';
    return typeof r.data === 'string' ? r.data : '';
  } catch (e) { return ''; }
}

// 列表：JNews 文章块。封面 img 在标题之前（同一文章块内），用正则一次抓
// 封面+链接+标题；data-src 为真图（data:image 占位图跳过）。
function parseCards(html) {
  const cards = [];
  if (!html) return cards;
  const seen = new Set();
  const re = /<img[^>]+data-src="(https?:\/\/[^"]+)"[^>]*>[\s\S]{0,3000}?<h3 class="jeg_post_title">\s*<a href="(https:\/\/avbebe\.com\/archives\/\d+)"[^>]*>([^<]+)<\/a>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const cover = m[1];
    const href = m[2];
    const title = cleanText(m[3]);
    if (!href || !title || seen.has(href)) continue;
    if (/^data:image/i.test(cover)) continue;
    seen.add(href);
    cards.push({ vod_id: href, vod_name: title, vod_pic: cover, vod_remarks: '' });
  }
  // 兜底：只有标题无封面的，用 cheerio 补
  if (!cards.length) {
    const $ = cheerio.load(html);
    $('h3.jeg_post_title a').each((_, a) => {
      const href = $(a).attr('href') || '';
      const title = cleanText($(a).text());
      if (!href || !title || seen.has(href)) return;
      seen.add(href);
      cards.push({ vod_id: href, vod_name: title, vod_pic: '', vod_remarks: '' });
    });
  }
  return cards;
}

function parsePagecount(html, curPage) {
  let max = curPage;
  if (html) {
    const re = /\/page\/(\d+)[\/'"]/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const n = parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return max;
}

// 详情页 FV Player sources：站方现把配置写进 data-item 属性，JSON 经 HTML 实体编码
// （&quot; 代引号、\/ 代斜杠），地址是 /acg/watch/{id}/playlist.m3u8（单集）
// 或旧式 /acg/{id}/{nn}/video.m3u8（多集按 nn 分集）。先解码再匹配，两式兼容。
function extractSources(html) {
  const out = [];
  const seen = new Set();
  const norm = String(html || '').replace(/&quot;/g, '"').replace(/\\\//g, '/');
  const re = /"src"\s*:\s*"((?:https?:)?\/\/[^"]+?\.m3u8)"/g;
  let m;
  while ((m = re.exec(norm)) !== null) {
    let u = m[1];
    if (u.startsWith('//')) u = 'https:' + u;
    if (!/^https?:\/\//i.test(u) || seen.has(u)) continue;
    seen.add(u);
    const nn = (u.match(/\/acg\/\d+\/(\d+)\/video\.m3u8/) || [])[1] || '';
    out.push({ nn, url: u });
  }
  out.sort((a, b) => (parseInt(a.nn, 10) || 0) - (parseInt(b.nn, 10) || 0));
  return out;
}

// 嵌页 iframe：非动漫分类（華語AV/高清中字/高清素人/馬賽克破解/華語成人AI 等）
// 不用 FV Player，详情页直接嵌 <iframe src="https://play.52cute.com/e/{code}">，
// 嵌页里 <source src="https://pb.52cute.com/v/{code}/{ts}/{token}/index.m3u8">。
// 嵌页地址带时间戳 token（约 1 天过期），详情时现取现用，不缓存。
function extractEmbeds(html) {
  const out = [];
  const seen = new Set();
  const re = /<iframe[^>]+src="(https?:\/\/play\.52cute\.com\/e\/[^"]+)"[^>]*>/g;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const u = m[1];
    // 廣告 iframe（whitetrafsa）不在 play.52cute.com，已被正则排除
    if (!seen.has(u)) { seen.add(u); out.push(u); }
  }
  return out;
}

// AIOVG 播放器（綜合AV JAV/中文字幕）：详情页直接嵌
// <video-js><source type="application/x-mpegurl" src="https://t33.cdn2020.com/video/m3u8/.../index.m3u8">
// （JSON-LD 的 contentUrl 也是同一条）。FV 的 data-item 里没有它，须另取。
function extractAiovg(html) {
  const out = [];
  const seen = new Set();
  const re = /<source[^>]*type="application\/x-mpegurl"[^>]*src="(https?:\/\/[^"]+?\.m3u8)"[^>]*>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const u = m[1];
    if (!/^https?:\/\//i.test(u) || seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

async function resolveEmbed(embedUrl) {
  const html = await getText(embedUrl, { 'Referer': HOST + '/' });
  if (!html) return '';
  const m = html.match(/<source[^>]+src="(https?:\/\/[^"]+?\.m3u8)"/i)
    || html.match(/"src"\s*:\s*"(https?:\/\/[^"]+?\.m3u8)"/i);
  return m ? m[1] : '';
}

// ---------------- 字幕聚合（2026-11-29 接入；与 py_javtiful 内嵌芯同一实现，原文照搬）----------------
// 点播时按片名/番号并行搜迅雷 oracle + SubtitleCat，合并排序，只收 .srt/.vtt/.ass/.ssa
// 直链，上限 10 条，以 TVBox 标准 subs:[{name,url,format}] 挂到 play 结果。
// 总预算 6s、结果缓存 10 分钟（空结果不缓存）；无命中时不带 subs 键。
// 動畫类标题无番号时 subExtractCode 取不到码，subSearchAll 回 []，不报错、不挂字幕。
const SUB_TTL = 10 * 60 * 1000;
const subNameCache = new Map();
const subResultCache = new Map();
function subCacheName(url, name) {
  if (!url || !name) return;
  subNameCache.set(url, String(name));
  if (subNameCache.size > 200) subNameCache.delete(subNameCache.keys().next().value);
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
function subCtx(url) {
  const title = (subNameCache.get(url) || '').trim();
  const code = subExtractCode(title);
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
function subMatchOf(url, ctx) {
  const text = ((ctx.title || '') + ' ' + String(url || '')).trim().toLowerCase();
  const title = (ctx.title || '').toLowerCase();
  return { text, loose: text.replace(/[-_\s.]/g, ''), title, titleLoose: title.replace(/[-_\s.]/g, '') };
}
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
const subInflight = new Map();
async function subSearchAll(url) {
  const hit = subResultCache.get(url);
  if (hit && Date.now() - hit.ts < SUB_TTL) return hit.subs;
  if (subInflight.has(url)) return subInflight.get(url);
  const p = (async () => {
    const ctx = subCtx(url);
    let subs = [];
    if (ctx.code || ctx.title) {
      const match = subMatchOf(url, ctx);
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
        subResultCache.set(url, { ts: Date.now(), subs });
        if (subResultCache.size > 200) subResultCache.delete(subResultCache.keys().next().value);
      } else {
        all.then(() => {
          const late = subMerge(bag);
          if (late.length) {
            subResultCache.set(url, { ts: Date.now(), subs: late });
            if (subResultCache.size > 200) subResultCache.delete(subResultCache.keys().next().value);
          }
        }).catch(() => {});
      }
    }
    return subs;
  })();
  subInflight.set(url, p);
  try { return await p; } finally { subInflight.delete(url); }
}

// detail 入口即预热 (不 await): 慢出口下单趟搜索可达数秒, 让它
// 与详情页的铸造链并行跑, 用户点播时 play 直接命中缓存/在途。
function subWarm(durl) {
  subSearchAll(durl).catch(() => {});
}

async function init() {
  return {};
}

async function home() {
  const html = await getText(HOST + '/');
  return { class: CLASSES, filters: FILTERS, list: parseCards(html) };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const id = String(body.id || 'new').trim();
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const extend = body.filters || body.extend || {};
  // 子分类筛选卡片：选中的卡片地址优先，未选走顶级分类
  const slug = (extend.sub && String(extend.sub).trim()) || id;
  const base = '/archives/category/' + String(slug).replace(/^\/+/, '').replace(/\/+$/, '');
  const url = page > 1 ? HOST + base + '/page/' + page + '/' : HOST + base + '/';
  const html = await getText(url);
  const list = parseCards(html);
  const pagecount = list.length ? parsePagecount(html, page) : page;
  return { page, pagecount, limit: list.length || 20, total: pagecount * 20, list };
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  const id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (!id) return { list: [] };
  const durl = absUrl(id);
  const html = await getText(durl);
  if (!html) return { list: [] };
  const $ = cheerio.load(html);
  let name = cleanText($('meta[property="og:title"]').attr('content'))
    || cleanText($('title').text()).replace(/\s*[–-]\s*Avbebe.*$/i, '').trim();
  const pic = absUrl($('meta[property="og:image"]').attr('content')) || '';
  // 三路播放源：动漫类走 FV Player（data-item 里 m3u8），非动漫类走嵌页 iframe，
  // 綜合AV 走 AIOVG（<source type="application/x-mpegurl">）。一页只用其中一路
  // （实测无混用），但代码三路都取、合并出线，互不干扰。
  const srcs = extractSources(html);
  const embeds = extractEmbeds(html);
  const embedUrls = embeds.length
    ? await Promise.all(embeds.map((u) => resolveEmbed(u)))
    : [];
  const aiovgUrls = extractAiovg(html);
  const urls = [];
  for (const s of srcs) urls.push({ nn: s.nn, url: s.url });
  for (const u of embedUrls) if (u) urls.push({ nn: '', url: u });
  for (const u of aiovgUrls) urls.push({ nn: '', url: u });
  const eps = [];
  for (let i = 0; i < urls.length; i++) {
    const u = urls[i];
    // 单集出“正片”，多集按集号（FV 自带 nn，嵌页按页面顺序）
    const label = urls.length > 1 ? ('第' + (parseInt(u.nn, 10) || (i + 1)) + '集') : '正片';
    eps.push(label + '$' + u.url);
  }
  // 字幕预热：按每条播放地址登记片名；后台逐条串行找字幕（不 await，
  // 不一拥而上——并行预热会把 SubtitleCat 搜索挤挂，见 py_one 实测教训）
  if (urls.length && name) {
    for (const u of urls) subCacheName(u.url, name);
    subCacheName(durl, name);
    (async () => {
      for (const u of urls) {
        try { await subSearchAll(u.url); } catch (e) {}
      }
    })().catch(() => {});
  }
  const vod = {
    vod_id: durl,
    vod_name: name,
    vod_pic: pic,
    vod_play_from: NAME,
    vod_play_url: eps.join('#'),
  };
  return { list: [vod] };
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (id.includes('$')) id = id.split('$').pop();
  if (!id) return { parse: 0, url: '' };
  // 字幕：detail 预热过则命中缓存/在途，一般不增加点播延迟；无命中不带 subs 键
  const subs = await subSearchAll(id).catch(() => []);
  // 52cute m3u8 须带 Referer（avbebe.com）才回 200，否则 403；分片为相对路径。
  const result = {
    parse: 0,
    url: id,
    header: {
      'User-Agent': UA,
      'Referer': HOST + '/',
      'Origin': HOST,
    },
  };
  if (subs && subs.length) result.subs = subs;
  return result;
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const wd = String(body.wd || '').trim();
  if (!wd) return { page, pagecount: page, limit: 20, total: 0, list: [] };
  const q = encodeURIComponent(wd);
  const url = page > 1 ? HOST + '/page/' + page + '/?s=' + q : HOST + '/?s=' + q;
  const html = await getText(url);
  const list = parseCards(html);
  const pagecount = list.length ? parsePagecount(html, page) : page;
  return { page, pagecount, limit: list.length || 20, total: pagecount * 20, list };
}

export default function spider() {
  return {
    meta: { key: KEY, name: NAME, type: 3 },
    api: async (fastify) => {
      fastify.post('/init', init);
      fastify.post('/home', home);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
    },
  };
}
