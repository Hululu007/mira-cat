// ToJav - 由 https://tojav.net/ 移植（初稿，待用户定名）
// 站方结构：HTML 列表页（tray 卡片）+ JSON 接口（搜索 / 播放 / 分页）。
// 分页实测结论（2026-10-31 修正）：无码列表与 genre 页走 /page-N
// （如 /genre/big-tits/page-2，p1/p2/p3 实测均 30 条不同内容；
// 旧代码用的 ?page= 会被站方忽略，才导致翻页无内容）；
// 有码列表走 POST /api/v1/pageView {page}（实测 p1/p2/p3 均不同、
// 均为有码内容，可正常翻页）；关键词分类走搜索接口（见下）。
// 详情：/<slug>，取 og:title / og:image / filmId / epButton(data-id)。
// 播放链（点播时现取，不缓存）：首页 meta(_token/_socket) -> Basic 鉴权
// -> POST /api/v1/player {episode, filmId} -> iframe vid-snap-player.com/embed/<uuid>
// -> GET /api/playlist-token/<uuid> -> {t} -> HLS：https://vid-snap-player.com/v/<t>
// （302 跳到存储 playlist.sb；token 内含请求方 IP 与时间戳，须设备侧现取）。
// 清晰度：实测 3 部（有码/无码各一 + 1 部）主清单均只有 1920x1080 单档，
// 故只出一线 1080p，不编造 720p 等不存在的档位。
// 字幕：与猫源 27 源同款芯（迅雷/迅雷看看/SubtitleCat 三槽、严过滤、
// 全局上限 10、单槽软上限 8、详情串行预热、点播挂 subs、无命中不带键）。
// 番号只从片名取（FC2 另加 FPV/PPV 形），不从播放地址取。
import req from '../../util/req.js';

const KEY = 'py_tojav';
const NAME = 'ToJav';
const HOST = 'https://tojav.net';
const EMBED = 'https://vid-snap-player.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PAGE_SIZE = 30;

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();
}
// 纯 JS base64（ASCII 输入；token/socket 本身就是 base64 文本）
const B64C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64encode(str) {
  let out = ''; let i;
  for (i = 0; i + 2 < str.length; i += 3) {
    const n = (str.charCodeAt(i) << 16) | (str.charCodeAt(i + 1) << 8) | str.charCodeAt(i + 2);
    out += B64C[(n >> 18) & 63] + B64C[(n >> 12) & 63] + B64C[(n >> 6) & 63] + B64C[n & 63];
  }
  const rem = str.length - i;
  if (rem === 1) { const n1 = str.charCodeAt(i) << 16; out += B64C[(n1 >> 18) & 63] + B64C[(n1 >> 12) & 63] + '=='; }
  else if (rem === 2) { const n2 = (str.charCodeAt(i) << 16) | (str.charCodeAt(i + 1) << 8); out += B64C[(n2 >> 18) & 63] + B64C[(n2 >> 12) & 63] + B64C[(n2 >> 6) & 63] + '='; }
  return out;
}

// ---------- HTTP（只走框架 req） ----------
async function reqGet(url, headers, timeoutMs) {
  try {
    const r = await req.get(url, { headers: headers || {}, timeout: timeoutMs || 15000, responseType: 'text', transformResponse: [(d) => d] });
    const text = typeof r.data === 'string' ? r.data : (r.data === null || r.data === undefined ? '' : JSON.stringify(r.data));
    const ok = r.status >= 200 && r.status < 300;
    let finalUrl = url;
    try { finalUrl = (r.request && r.request.res && r.request.res.responseUrl) || url; } catch (e) {}
    return { status: r.status || 0, body: ok ? text : '', finalUrl };
  } catch (e) {
    return { status: 0, body: '' };
  }
}
async function reqPostForm(url, data, headers) {
  const body = Object.keys(data).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(data[k])).join('&');
  try {
    const r = await req.post(url, body, { headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, headers || {}), timeout: 15000 });
    if (typeof r.data === 'string') {
      try { return { status: r.status || 0, json: JSON.parse(r.data), text: r.data }; }
      catch (e) { return { status: r.status || 0, json: null, text: r.data }; }
    }
    return { status: r.status || 0, json: r.data, text: '' };
  } catch (e) {
    return { status: 0, json: null, text: '' };
  }
}

// ---- JavTiful 嵌套腿新链（2026-12-07，照 JavLust 新链）----
// POST playback endpoint 取 sources（ticket 可选；validateStatus 全收，409 续票体才读得到）
async function postTifulSources(endpoint, ticket, failedToken, jtEmbed) {
  try {
    let body = ticket ? 'ticket=' + encodeURIComponent(ticket) : '';
    if (failedToken) body += (body ? '&' : '') + 'failedMedia=' + encodeURIComponent(failedToken);
    const r = await req.post(endpoint, body, {
      headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', Referer: jtEmbed },
      timeout: 15000,
      validateStatus: () => true,
    });
    return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  } catch { return null; }
}
// 探活：Range 探首字节判真媒体。探活只作选路依据，探不过不丢弃地址。
async function probeTiful(url, jtEmbed) {
  try {
    const r = await req.get(url, {
      headers: { 'User-Agent': UA, Referer: jtEmbed, Range: 'bytes=0-2047', Accept: '*/*' },
      timeout: 10000,
      responseType: 'arraybuffer',
      validateStatus: () => true,
      maxRedirects: 4,
    });
    if (r.status !== 200 && r.status !== 206) return false;
    const buf = Buffer.from(r.data || []);
    if (buf.length <= 16) return false;
    const ct = String((r.headers && (r.headers['content-type'] || r.headers['Content-Type'])) || '').toLowerCase();
    const magic = buf.slice(4, 8).toString('latin1') === 'ftyp' || buf.slice(0, 7).toString('latin1') === '#EXTM3U' || buf[0] === 0x47;
    return /video|mpegurl|octet-stream/.test(ct) || magic;
  } catch { return false; }
}
// embed 页 -> 最佳源直链（新链全程）；解不出回 ''
async function resolveTifulEmbed(jtEmbed) {
  const eh = await reqGet(jtEmbed, { 'User-Agent': UA, Referer: HOST + '/' });
  const ehtml = eh.body || '';
  const pb = ehtml.match(/"playback"\s*:\s*\{([^}]*)\}/i);
  const scope = pb ? pb[1] : ehtml;
  const epM = scope.match(/"endpoint"\s*:\s*"([^"]+)"/i);
  // 2026-12-21: 站方改版，watch-config 只给 ticket，endpoint 由前端拼
  // /video/<videoId>/playback；旧代码找不到 endpoint 恒回空、减码全灭。
  let endpoint = '';
  if (epM) endpoint = epM[1].startsWith('http') ? epM[1] : 'https://javtiful.com' + epM[1];
  else {
    const vidM = ehtml.match(/"videoId"\s*:\s*(\d+)/);
    if (!vidM) return '';
    endpoint = 'https://javtiful.com/video/' + vidM[1] + '/playback';
  }
  const tkM = scope.match(/"ticket"\s*:\s*"([^"]+)"/i);
  let ticket = tkM ? tkM[1] : '';
  let pj = await postTifulSources(endpoint, ticket, '', jtEmbed);
  if (pj && pj.renewTicket) {
    if (ticket) ticket = String(pj.renewTicket);
    else endpoint = 'https://javtiful.com/playback/token=' + encodeURIComponent(String(pj.renewTicket));
    pj = await postTifulSources(endpoint, ticket, '', jtEmbed);
  }
  if (!pj || !pj.success || !Array.isArray(pj.sources) || !pj.sources.length) return '';
  let best = pj.sources[0];
  for (const s of pj.sources) { if ((s.size || 0) > (best.size || 0)) best = s; }
  let src = best.src || best.fallbackSrc || '';
  if (src && !/^https?:\/\//i.test(src)) src = 'https://javtiful.com' + (src.startsWith('/') ? '' : '/') + src;
  if (!src) return '';
  const ok = await probeTiful(src, jtEmbed);
  if (!ok && (best.wafAliasRetry || best.retryCdnOrigin)) {
    const tokM = src.match(/\/playback\/token=([0-9a-f]+)/i);
    if (tokM) {
      const rr = await postTifulSources(endpoint, ticket, tokM[1], jtEmbed);
      if (rr && rr.success && rr.retrySrc) {
        let retrySrc = rr.retrySrc;
        if (!/^https?:\/\//i.test(retrySrc)) retrySrc = 'https://javtiful.com' + (retrySrc.startsWith('/') ? '' : '/') + retrySrc;
        return retrySrc;
      }
    }
  }
  return src;
}

// ---------- 鉴权（首页 meta，30 分钟缓存） ----------
let AUTH_CACHE = null;
async function getAuth() {
  if (AUTH_CACHE && Date.now() - AUTH_CACHE.ts < 30 * 60 * 1000) return AUTH_CACHE.auth;
  const r = await reqGet(HOST + '/', { 'User-Agent': UA });
  if (r.status !== 200) throw new Error('auth page fail');
  const token = (r.body.match(/meta name="_token"[^>]*value="([^"]+)"/) || [])[1] || '';
  const socket = (r.body.match(/meta name="_socket"[^>]*value="([^"]+)"/) || [])[1] || '';
  if (!token || !socket) throw new Error('auth meta missing');
  const auth = 'Basic ' + b64encode(token + ':' + socket);
  AUTH_CACHE = { ts: Date.now(), auth };
  return auth;
}

// ---------- 列表解析 ----------
function absPoster(p) {
  if (!p) return '';
  if (/^https?:\/\//.test(p)) return p;
  return HOST + (p.charAt(0) === '/' ? '' : '/') + p;
}
function parseItems(html) {
  const out = [];
  const re = /<a href="\/([^"]+)">\s*<img class="tray-item-thumbnail" src="([^"]+)" alt="([^"]*)"/g;
  let m;
  while ((m = re.exec(html)) && out.length < 60) {
    out.push({ vod_id: m[1], vod_name: clean(m[3]), vod_pic: absPoster(m[2]), vod_remarks: '' });
  }
  return out;
}
async function listPage(path, page) {
  const url = HOST + path + (page > 1 ? '/page-' + page : '');
  const r = await reqGet(url, { 'User-Agent': UA });
  if (r.status !== 200) return { list: [], more: false };
  const list = parseItems(r.body);
  return { list, more: list.length >= PAGE_SIZE };
}

// ---------- 分类 ----------
const KW_CATS = [
  // 大屁股已改走原生 genre:big-asses（见 CATS；搜索接口只回 30 条且不支持翻页，2026-10-31 实测）
];
const CATS = [
  { type_id: 'latest', type_name: '最新' },
  { type_id: 'genre:uncensored-leaked', type_name: '无码流出' },
  { type_id: 'genre:4k', type_name: '4K' },
  { type_id: 'genre:reducing-mosaic', type_name: '减码' },
  { type_id: 'censored', type_name: '有码' },
];
// 2026-11-02 用户令删：其余 genre 分类站方只有索引、无在线片源
// （详情页 episode-list 为空、默认集接口回空 player，实测护士/女仆/巨乳等
// 30 条全无片源），留着只会点进详情报“视频信息获取失败”，故只留 5 类。
// 关键词分类：走站方搜索接口（POST /api/v1/search {term}，
// 站方返回 30 条；标题盲扫 240 条曾 0 命中，搜索接口是唯一可靠途径）。
// 搜索接口不支持翻页（page/offset 参数实测均被忽略、回同样 30 条），
// 故关键词分类只有 1 页、属接口上限，非程序 bug。
// 短剧：用户 2026-10-31 令四家统一去掉，本站不设（站内搜“短編”得 0 条）。
const KWCACHE = {};
async function kwSearch(cat, page) {
  if (page > 1) return { list: [], more: false };
  if (KWCACHE[cat.id]) return { list: KWCACHE[cat.id], more: false };
  const auth = await getAuth();
  const r = await reqPostForm(HOST + '/api/v1/search', { term: cat.term },
    { Authorization: auth, 'User-Agent': UA, Referer: HOST + '/', 'X-Requested-With': 'XMLHttpRequest' });
  if (r.status !== 200 || !Array.isArray(r.json)) return { list: [], more: false };
  const list = r.json.slice(0, PAGE_SIZE).map((it) => ({
    vod_id: it.slug, vod_name: clean(it.name), vod_pic: absPoster(it.poster), vod_remarks: '',
  }));
  KWCACHE[cat.id] = list;
  return { list, more: false };
}
// 有码分页：POST /api/v1/pageView {page}（type 参数站方忽略，实测恒回有码流）
async function censoredPage(page) {
  const auth = await getAuth();
  const r = await reqPostForm(HOST + '/api/v1/pageView', { page, type: 'censored' },
    { Authorization: auth, 'User-Agent': UA, Referer: HOST + '/jav/censored', 'X-Requested-With': 'XMLHttpRequest' });
  if (r.status !== 200 || !Array.isArray(r.json)) return { list: [], more: false };
  const list = r.json.slice(0, PAGE_SIZE).map((it) => ({
    vod_id: it.slug, vod_name: clean(it.name), vod_pic: absPoster(it.poster), vod_remarks: '',
  }));
  return { list, more: list.length >= PAGE_SIZE };
}

// ---------- 字幕聚合（与猫源 27 源同款芯一致；番号只从片名取） ----------
const SUB_TTL = 10 * 60 * 1000;
const subNameCache = new Map();
const subResultCache = new Map();
function subCacheName(url, name) {
  if (!url || !name) return;
  subNameCache.set(url, String(name));
  if (subNameCache.size > 200) subNameCache.delete(subNameCache.keys().next().value);
}
function subExtractCode(text) {
  const s = String(text || '').toUpperCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ');
  const pats = [
    /\bFC2[- ]?(?:PPV|FPV)[- ]?\d{5,8}\b/,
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
      .replace(/\b(UNCENSORED|LEAK|OTHER|COMPLETE|FULL|HDR|WEB|BLURAY|BDRIP|WEBDL|REMUX|X264|X265|10BIT|8BIT|HEVC|AVC|MOSAIC)\b/gi, ' ')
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
    const r = await reqGet('https://api-shoulei-ssl.xunlei.com/oracle/subtitle?name=' + encodeURIComponent(key),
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
  const r = await reqGet('https://subtitlecat.com/index.php?search=' + encodeURIComponent(key),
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
    const pr = await reqGet('https://subtitlecat.com/' + p, { 'User-Agent': UA, Referer: 'https://subtitlecat.com/' }, 4000);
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

// ---------- 接口 ----------
async function home() {
  try {
    const r = await listPage('/jav/uncensored', 1);
    return { class: CATS, list: r.list };
  } catch (e) {
    return { class: CATS, list: [] };
  }
}
async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = String(Array.isArray(body.id) ? body.id[0] : body.id || body.tid || 'latest');
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  let r = { list: [], more: false };
  try {
    if (tid === 'latest') {
      r = await listPage('/jav/uncensored', page);
    }
    else if (tid === 'censored') r = await censoredPage(page);
    else if (tid.indexOf('kw_') === 0) {
      const cat = KW_CATS.find((c) => c.id === tid);
      if (cat) r = await kwSearch(cat, page);
    } else if (tid.indexOf('genre:') === 0) {
      // genre 深翻页走 /genre/<slug>/page-N（站方分页锚链实测；?page= 会被忽略）
      r = await listPage('/genre/' + tid.slice(6), page);
    }
  } catch (e) { r = { list: [], more: false }; }
  return { page, pagecount: r.more ? page + 1 : page, list: r.list };
}
async function search(reqIn) {
  const body = reqIn?.body || {};
  const kw = t(body.wd);
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!kw || page > 1) return { list: [] };
  try {
    const auth = await getAuth();
    const r = await reqPostForm(HOST + '/api/v1/search', { term: kw },
      { Authorization: auth, 'User-Agent': UA, Referer: HOST + '/', 'X-Requested-With': 'XMLHttpRequest' });
    if (r.status !== 200 || !Array.isArray(r.json)) return { list: [] };
    return {
      list: r.json.slice(0, PAGE_SIZE).map((it) => ({
        vod_id: it.slug, vod_name: clean(it.name), vod_pic: absPoster(it.poster), vod_remarks: '',
      })),
    };
  } catch (e) {
    return { list: [] };
  }
}
async function detail(reqIn) {
  const body = reqIn?.body || {};
  const slug = String(Array.isArray(body.id) ? body.id[0] : body.id || '');
  if (!slug || /^(https?|tojav:)/.test(slug)) return { list: [] };
  let html = '';
  try {
    const r = await reqGet(HOST + '/' + slug, { 'User-Agent': UA });
    if (r.status !== 200) return { list: [] };
    html = r.body;
  } catch (e) {
    return { list: [] };
  }
  const title = clean((html.match(/og:title" content="([^"]*)"/) || [])[1] || (html.match(/<title>([^<]*)<\/title>/) || [])[1] || slug);
  // FC2 等条目站方本身无封面（og:image 为空）：退回站方默认图，与列表一致
  const pic = absPoster((html.match(/og:image" content="([^"]*)"/) || [])[1] || '/default-cover.jpg');
  const filmId = (html.match(/filmId\s*=\s*'(\d+)'/) || [])[1] || '';
  const eps = [];
  const epRe = /epButton[^>]*data-id="(\d+)"/g;
  let em;
  while ((em = epRe.exec(html))) eps.push(em[1]);
  const lines = [];
  if (filmId && eps.length) {
    eps.forEach((ep, i) => {
      lines.push({ name: eps.length > 1 ? '线路' + (i + 1) : '正片', url: 'tojav:' + filmId + ':' + ep });
    });
  }
  // 字幕预热：后台逐条串行（不 await；并行预热曾挤挂 SubtitleCat，见 ONE 教训）
  if (lines.length) {
    for (const l of lines) subCacheName(l.url, title);
    (async () => {
      for (const l of lines) {
        try { await subSearchAll(l.url); } catch (e) {}
      }
    })().catch(() => {});
  }
  return {
    list: [{
      vod_id: slug,
      vod_name: title,
      vod_pic: pic,
      vod_remarks: '',
      vod_play_from: lines.length ? 'ToJav' : '',
      vod_play_url: lines.map((l) => l.name + '$' + l.url).join('#'),
    }],
  };
}
async function play(reqIn) {
  const body = reqIn?.body || {};
  const id = String(Array.isArray(body.id) ? body.id[0] : body.id || '');
  const idx = id.indexOf('$');
  let url = idx >= 0 ? id.slice(idx + 1) : id;
  url = t(url);
  if (!url) return { parse: 0, url: '' };
  // 非 tojav: 编码直接放行（防御性，正常线均为 tojav:film:ep）
  if (!/^tojav:\d+:\d+$/.test(url)) return { parse: 0, url, header: { 'User-Agent': UA } };
  const subsP = subSearchAll(url).catch(() => []);
  const parts = url.split(':');
  const filmId = parts[1];
  const episode = parts[2];
  let embedUrl = '';
  try {
    const auth = await getAuth();
    const pr = await reqPostForm(HOST + '/api/v1/player', { episode, filmId },
      { Authorization: auth, 'User-Agent': UA, Referer: HOST + '/', 'X-Requested-With': 'XMLHttpRequest' });
    let playerHtml = '';
    if (pr.json && pr.json.player) playerHtml = pr.json.player;
    else if (pr.text) {
      try { playerHtml = JSON.parse(pr.text).player || ''; } catch (e) { /* 忽略 */ }
    }
    const m = playerHtml.match(/embed\/([0-9a-f-]{36})/);
    if (!m) {
      // javtiful 嵌套播放器（2026-10-31 查实：-mosaic 类条目走 javtiful.com/embed/<数字 id>，
      // 旧代码只认 36 位 UUID，匹配失败回空地址 → 播放器一直转圈；MNGS-079 即此类）
      const jm = playerHtml.match(/javtiful\.com\/embed\/(\d+)/);
      if (jm) {
        const jtEmbed = 'https://javtiful.com/embed/' + jm[1];
        try {
          const src = await resolveTifulEmbed(jtEmbed);
          if (src) {
            const subs = await subsP;
            const res = { parse: 0, url: src, header: { Referer: jtEmbed, 'User-Agent': UA } };
            if (subs && subs.length) res.subs = subs;
            return res;
          }
        } catch (e) { /* 落到嗅探 */ }
        // javtiful 链路失败时退回嵌套页嗅探，绝不回空地址（空地址即转圈）
        const subs = await subsP;
        const res = { parse: 1, url: jtEmbed, header: { Referer: HOST + '/', 'User-Agent': UA } };
        if (subs && subs.length) res.subs = subs;
        return res;
      }
      // 未知嵌套：有 iframe 地址就嗅探，否则才回空
      const im = playerHtml.match(/<iframe[^>]+src="(https?:\/\/[^"]+)"/i);
      const subs = await subsP;
      if (im) {
        const res = { parse: 1, url: im[1], header: { Referer: HOST + '/', 'User-Agent': UA } };
        if (subs && subs.length) res.subs = subs;
        return res;
      }
      const res = { parse: 0, url: '' };
      if (subs && subs.length) res.subs = subs;
      return res;
    }
    embedUrl = EMBED + '/embed/' + m[1];
    const subsR = await subsP;
    try {
      const rr = await reqGet('https://vidsnap-v-acme-a76e1.vercel.app/api/vs?u=' + encodeURIComponent(embedUrl), { 'User-Agent': MOBILE_UA });
      if (rr.status === 200 && rr.body) {
        const j = JSON.parse(rr.body);
        if (j && j.ok && j.master) {
          const vars = [];
          const lines = String(j.master).split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].indexOf('#EXT-X-STREAM-INF') !== 0) continue;
            const rm2 = lines[i].match(/RESOLUTION=(\d+)x(\d+)/);
            const u2 = (lines[i + 1] || '').trim();
            if (u2 && !u2.startsWith('#')) vars.push({ h: rm2 ? parseInt(rm2[2], 10) : 0, url: /^https?:\/\//i.test(u2) ? u2 : (u2.charAt(0) === '/' ? new URL(j.masterUrl).origin + u2 : String(j.masterUrl).replace(/[^/]*$/, '') + u2) });
          }
          vars.sort((a, b) => b.h - a.h);
          const top = vars.find(v => v.h >= 720) || vars[0];
          if (top) {
            const res = { parse: 0, url: top.url, header: { Referer: embedUrl, 'User-Agent': MOBILE_UA, Origin: EMBED } };
            if (subsR && subsR.length) res.subs = subsR;
            return res;
          }
        }
      }
    } catch (e) {}
    const tr = await reqGet(EMBED + '/api/playlist-token/' + m[1],
      { Accept: 'application/json', 'User-Agent': MOBILE_UA, Referer: embedUrl });
    let token = '';
    if (tr.status === 200) {
      try { token = JSON.parse(tr.body).t || ''; } catch (e) { /* 忽略 */ }
    }
    const subs = await subsP;
    if (token) {
      let playUrl = EMBED + '/v/' + token;
      try {
        const mr = await reqGet(playUrl, { 'User-Agent': MOBILE_UA, Referer: embedUrl, Origin: EMBED });
        if (mr && mr.finalUrl) playUrl = mr.finalUrl;
        if (mr && mr.body && mr.body.indexOf('#EXT-X-STREAM-INF') >= 0) {
          const vars = [];
          const lines = String(mr.body).split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].indexOf('#EXT-X-STREAM-INF') !== 0) continue;
            let h = 0;
            const rm2 = lines[i].match(/RESOLUTION=(\d+)x(\d+)/);
            if (rm2) h = parseInt(rm2[2], 10);
            let u2 = '';
            for (let j = i + 1; j < lines.length; j++) { const t2 = lines[j].trim(); if (t2) { u2 = t2; break; } }
            if (!u2) continue;
            if (!/^https?:\/\//i.test(u2)) {
              const bp = playUrl.split('?')[0];
              u2 = u2.indexOf('//') === 0 ? 'https:' + u2 : (u2.charAt(0) === '/' ? bp.replace(/^(https?:\/\/[^/]+).*/, '$1') + u2 : bp.slice(0, bp.lastIndexOf('/') + 1) + u2);
            }
            vars.push({ h, url: u2 });
          }
          vars.sort((a, b) => b.h - a.h);
          const hi = vars.filter(v => v.h >= 720);
          if (vars.length) playUrl = (hi.length ? hi[0] : vars[0]).url;
        }
      } catch (e) {}
      const res = { parse: 0, url: playUrl, header: { Referer: embedUrl, 'User-Agent': MOBILE_UA, Origin: EMBED } };
      if (subs && subs.length) res.subs = subs;
      return res;
    }
    // token 失败时退回 embed 页嗅探（parse:1）
    const res = { parse: 1, url: embedUrl, header: { Referer: HOST + '/', 'User-Agent': UA } };
    if (subs && subs.length) res.subs = subs;
    return res;
  } catch (e) {
    const subs = await subsP.catch(() => []);
    const res = { parse: embedUrl ? 1 : 0, url: embedUrl || '' };
    if (subs && subs.length) res.subs = subs;
    return res;
  }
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
