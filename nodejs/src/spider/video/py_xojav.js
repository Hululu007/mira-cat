// XOJAV — xojav.tv（KVS 模板站，精選亞洲素人成人影片）
// 结构（2026-12-04 实测）：
//   列表卡片 .item.card-video：a[href*="/videos/"] 取 slug；img[data-src] 是封面
//     （320_180.jpg；src 是占位图，勿用）；img[alt] 是标题；figcaption.card-video__duration 是时长。
//   详情 /videos/<slug>/：og:title/og:image/og:description、video:actor（女优名）、
//     分类与标签链接、<time> 日期、觀看数；播放地址在 <script> var stream = '<m3u8>'。
//   m3u8 是单档媒体播单（无多分辨率，故不设分辨率选择）；直链须带 Referer
//     （无 Referer 回 403，有 Referer 回 200 真播单）；token 有效期约 2 小时，
//     每次取详情页现铸新 token。播放时 play() 重取详情现铸（与 javxxx 同式，
//     详情给的 token 只作展示、不直接播）。
//   翻页是 AJAX（KVS get_block）：
//     <页>?mode=async&function=get_block&block_id=<bid>&sort_by=<sort>&from=<页>
//     第 1 页直接取原地址；第 2 页起走 AJAX。/categories/jav/2、/tags/big-tits/2
//     这类直链路由不存在（404），勿用。
//   分类 14 个（/categories/<slug>/，站方顺序按量降序）；另有 最新/热门/近期最佳
//     三个列表页（/latest-updates、/hot、/stars，stars 是按星级排的视频列表，
//     不是女优索引——站方无女优索引页，女优只在详情页 video:actor 给名）。
//   标签 110 个（/tags/<slug>/），做成筛选卡片；标签列表 home() 时动态取 /tags，
//     取不到用 TAG_FALLBACK。/stars 在 VM 侧被 CF 拦（403），蜘蛛跑在手机上，
//     按浏览器实测的 AJAX 格式取。
//   有番号（slug 即番号，如 ssni-695、FC2PPV4067240），接字幕芯（与 javxxx 同套
//   Layer A：迅雷 > 迅雷看看 > SubtitleCat，键序逐个查首中即停，严过滤，
//   全局上限 10、单槽 8、总预算 6s、失败静默，无结果不带 subs 键）。
import req from '../../util/req.js';
import * as cheerio from 'cheerio';

const KEY = 'py_xojav';
const NAME = 'XOJAV';
const HOST = 'https://xojav.tv';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const REFERER = HOST + '/';
const PAGE_SIZE = 24;

// 顶级分类（type_id 即路由键；顺序：最新/热门/近期最佳在前，其后 14 分类按站方量降序，标签在末）
const CLASSES = [
  { type_id: 'latest', type_name: '最新' },
  { type_id: 'hot', type_name: '热门' },
  { type_id: 'stars', type_name: '近期最佳' },
  { type_id: 'chinese-subtitle', type_name: '中文字幕' },
  { type_id: 'uncensored', type_name: '無碼解放' },
  { type_id: 'taiwan-av', type_name: '台灣AV' },
  { type_id: 'jav', type_name: '日本AV' },
  { type_id: 'uniform', type_name: '制服誘惑' },
  { type_id: 'roleplay', type_name: '角色劇情' },
  { type_id: 'pantyhose', type_name: '絲襪' },
  { type_id: 'sex-only', type_name: '直接開啪' },
  { type_id: 'bdsm', type_name: '主奴調教' },
  { type_id: 'groupsex', type_name: '多P群交' },
  { type_id: 'intrusion', type_name: '進犯' },
  { type_id: 'pov', type_name: '男友視角' },
  { type_id: 'hixxen-cam', type_name: '流出' },
  { type_id: 'lesbian', type_name: '女同歡愉' },
  { type_id: 'tags', type_name: '標籤' },
];

// 分类路由：path + AJAX block_id + sort
const CAT_ROUTE = {
  latest: { path: '/latest-updates', bid: 'list_videos_latest_videos_list', sort: 'release_at' },
  hot: { path: '/hot', bid: 'list_videos_common_videos_list', sort: 'views' },
  stars: { path: '/stars', bid: 'list_videos_common_videos_list', sort: 'stars' },
};
for (const c of CLASSES) {
  if (!CAT_ROUTE[c.type_id] && c.type_id !== 'tags') {
    CAT_ROUTE[c.type_id] = { path: '/categories/' + c.type_id, bid: 'list_videos_common_videos_list', sort: 'release_at' };
  }
}

// 标签回落表（/tags 取不到时用；[slug, 中文名]）
const TAG_FALLBACK = [
  ['3p', '3P'],
  ['more-than-4-hours', '4小時以上'],
  ['ntr', 'NTR'],
  ['ol', 'OL'],
  ['10-times-a-day', '一日十回'],
  ['rainy-day', '下雨天'],
  ['creampie', '中出'],
  ['female-anchor', '主播'],
  ['tit-wank', '乳交'],
  ['wife', '人妻'],
  ['store', '便利店'],
  ['gym-room', '健身房'],
  ['idol', '偶像'],
  ['hypnosis', '催眠'],
  ['bunny-girl', '兔女郎'],
  ['insult', '凌辱'],
  ['affair', '出軌'],
  ['torture', '刑具'],
  ['blowjob', '口交'],
  ['cum-in-mouth', '口爆'],
  ['stockings', '吊帶襪'],
  ['kimono', '和服'],
  ['library', '圖書館'],
  ['gangbang', '多P'],
  ['sex-beside-husband', '夫目前犯'],
  ['maid', '女僕'],
  ['wedding-dress', '婚紗'],
  ['love-potion', '媚藥'],
  ['dainty', '嬌小'],
  ['school', '學校'],
  ['private-teacher', '家庭教師'],
  ['housewife', '家政婦'],
  ['girl', '少女'],
  ['big-tits', '巨乳'],
  ['giant', '巨漢'],
  ['age-difference', '年齡差'],
  ['toilet', '廁所'],
  ['avenge', '復仇'],
  ['couple', '情侶'],
  ['thanksgiving', '感謝祭'],
  ['massage', '按摩'],
  ['kiss', '接吻'],
  ['detective', '搜查官'],
  ['piss', '放尿'],
  ['cheongsam', '旗袍'],
  ['time-stop', '時間停止'],
  ['widow', '未亡人'],
  ['school-uniform', '校服'],
  ['breast-milk', '母乳'],
  ['swimsuit', '水着'],
  ['car', '汽車'],
  ['soapland', '泡姬'],
  ['crapulence', '泥醉'],
  ['swimming-pool', '泳池'],
  ['bathing-place', '洗浴場'],
  ['hixxen-cam', '流出'],
  ['deep-throat', '深喉'],
  ['hot-spring', '溫泉'],
  ['fishnets', '漁網'],
  ['squirting', '潮吹'],
  ['mature-woman', '熟女'],
  ['kemonomimi', '獸耳'],
  ['team-manager', '球隊經理'],
  ['masochism-guy', '男M'],
  ['spasms', '痙攣'],
  ['chizyo', '痴女'],
  ['chikan', '痴漢'],
  ['hairless-pussy', '白虎'],
  ['prison', '監獄'],
  ['glasses', '眼鏡娘'],
  ['quickie', '瞬間插入'],
  ['short-hair', '短髮'],
  ['flight-attendant', '空姐'],
  ['virginity', '童貞'],
  ['festival', '節日主題'],
  ['tattoo', '紋身'],
  ['pantyhose', '絲襪'],
  ['bondage', '綑綁'],
  ['variety-show', '綜藝'],
  ['beautiful-butt', '美尻'],
  ['beautiful-leg', '美腿'],
  ['teacher', '老師'],
  ['flesh-toned-pantyhose', '肉絲'],
  ['anal-sex', '肛交'],
  ['footjob', '腳交'],
  ['first-night', '處女'],
  ['debut-retires', '處女作/引退作'],
  ['kinship', '親屬'],
  ['temptation', '誘惑'],
  ['tune', '調教'],
  ['nurse', '護士'],
  ['small-tits', '貧乳'],
  ['flexible-body', '軟體'],
  ['fugitive', '逃犯'],
  ['intrusion', '進犯'],
  ['sportswear', '運動裝'],
  ['knee-socks', '過膝襪'],
  ['ugly-man', '醜男'],
  ['doctor', '醫生'],
  ['video-recording', '錄像'],
  ['tall', '長身'],
  ['gang-intrusion', '集團進犯'],
  ['tram', '電車'],
  ['outdoor', '露出'],
  ['facial', '顏射'],
  ['club-hostess-and-sex-worker', '風俗娘'],
  ['magic-mirror', '魔鏡號'],
  ['black', '黑人'],
  ['black-pantyhose', '黑絲'],
  ['suntan', '黑肉']
];

function cleanText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function absUrl(u, base) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('//')) return 'https:' + u;
  if (u.startsWith('/')) return (base || HOST) + u;
  return (base || HOST) + '/' + u;
}

async function getText(url) {
  const r = await req.get(url, {
    headers: { 'User-Agent': UA, 'Referer': REFERER, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' },
    timeout: 30000, responseType: 'text', transformResponse: [(d) => d],
  });
  if (r.status < 200 || r.status >= 300) return '';
  return typeof r.data === 'string' ? r.data : '';
}

// 列表卡片解析
function parseCards(html) {
  const $ = cheerio.load(html || '');
  const list = [];
  const seen = new Set();
  $('.item.card-video').each((i, el) => {
    const $el = $(el);
    const a = $el.find('a[href*="/videos/"]').first();
    const href = a.attr('href') || '';
    const m = href.match(/\/videos\/([A-Za-z0-9\-]+)/);
    const slug = m ? m[1] : '';
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    const img = $el.find('img').first();
    let cover = img.attr('data-src') || '';
    if (!cover || /video-placeholder\.png/i.test(cover)) cover = img.attr('src') || '';
    if (/video-placeholder\.png/i.test(cover)) cover = '';
    const title = cleanText(img.attr('alt')) || cleanText($el.find('a').last().text());
    const dur = cleanText($el.find('figcaption.card-video__duration').text());
    list.push({
      vod_id: HOST + '/videos/' + slug,
      vod_name: title || slug,
      vod_pic: absUrl(cover, HOST),
      vod_remarks: dur,
    });
  });
  return list;
}

// 页数：优先取分页 select 的最大 from 值，退而求其次用「X 部影片」/24
function parsePagecount(html, page) {
  const h = String(html || '');
  let max = 0;
  const re = /from:(\d+)/g;
  let m;
  while ((m = re.exec(h)) !== null) {
    const n = parseInt(m[1], 10);
    if (n > max) max = n;
  }
  if (max > 0) return max;
  const total = h.match(/([0-9,]+)\s*部影片/);
  if (total) {
    const n = parseInt(total[1].replace(/,/g, ''), 10);
    if (n > 0) return Math.max(1, Math.ceil(n / PAGE_SIZE));
  }
  return page;
}

let taxCache = null;
let taxCacheTs = 0;
async function loadTaxonomy() {
  if (taxCache && Date.now() - taxCacheTs < 30 * 60 * 1000) return taxCache;
  let tags = null;
  try {
    const html = await getText(HOST + '/tags');
    const $ = cheerio.load(html || '');
    const arr = [];
    const seen = new Set();
    $('a[href*="/tags/"]').each((i, el) => {
      const href = $(el).attr('href') || '';
      const mm = href.match(/\/tags\/([a-z0-9\-]+)/);
      const slug = mm ? mm[1] : '';
      const name = cleanText($(el).text());
      if (!slug || !name || seen.has(slug)) return;
      seen.add(slug);
      arr.push({ n: name, v: slug });
    });
    if (arr.length >= 20) tags = arr;
  } catch (e) { /* ignore */ }
  taxCache = { tags: tags || TAG_FALLBACK.map(([v, n]) => ({ n, v })) };
  taxCacheTs = Date.now();
  return taxCache;
}

async function home() {
  const tax = await loadTaxonomy();
  return {
    class: CLASSES,
    filters: {
      tags: [{ key: 'tag', name: '標籤', value: tax.tags }],
    },
  };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  const pg = Math.max(1, parseInt(body.page, 10) || 1);
  const filters = body.filters || body.extend || {};
  let route;
  if (tid === 'tags') {
    const tag = String(filters.tag || 'big-tits').trim();
    route = { path: '/tags/' + tag, bid: 'list_videos_common_videos_list', sort: 'release_at' };
  } else {
    route = CAT_ROUTE[tid] || CAT_ROUTE.latest;
  }
  let url = HOST + route.path;
  if (pg > 1) {
    url += '?mode=async&function=get_block&block_id=' + route.bid + '&sort_by=' + route.sort + '&from=' + pg;
  }
  let html = '';
  try { html = await getText(url); } catch (e) { html = ''; }
  const list = parseCards(html);
  const pagecount = parsePagecount(html, pg);
  return { page: pg, pagecount: list.length ? pagecount : pg, list };
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  const id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (!id) return { list: [] };
  const detailUrl = absUrl(id);
  const slug = (detailUrl.match(/\/videos\/([A-Za-z0-9\-]+)/) || [])[1] || '';
  let html = '';
  try { html = await getText(detailUrl); } catch (e) { html = ''; }
  const $ = cheerio.load(html || '');
  const name = cleanText($('meta[property="og:title"]').attr('content'))
    || cleanText($('meta[property="og:description"]').attr('content'))
    || cleanText($('title').text());
  const cover = absUrl($('meta[property="og:image"]').attr('content'), HOST);
  const content = cleanText($('meta[property="og:description"]').attr('content'));
  const actor = cleanText($('meta[property="video:actor"]').attr('content'));
  const date = cleanText($('time').first().text());
  const views = cleanText($('span:contains("觀看")').first().text());
  const cats = [];
  $('a[href*="/categories/"]').each((i, el) => {
    const href = $(el).attr('href') || '';
    const mm = href.match(/\/categories\/([a-z0-9\-]+)/);
    const nm = cleanText($(el).text());
    if (mm && nm && !cats.some((c) => c.v === mm[1])) cats.push({ n: nm, v: mm[1] });
  });
  const tags = [];
  $('a[href*="/tags/"]').each((i, el) => {
    const href = $(el).attr('href') || '';
    const mm = href.match(/\/tags\/([a-z0-9\-]+)/);
    const nm = cleanText($(el).text());
    if (mm && nm && !tags.some((c) => c.v === mm[1])) tags.push({ n: nm, v: mm[1] });
  });
  const cls = cats.map((c) => c.n).concat(tags.map((c) => c.n)).join('，');
  const vod = {
    vod_id: detailUrl,
    vod_name: name || slug,
    vod_pic: cover,
    vod_remarks: [date, views].filter(Boolean).join(' · '),
    vod_content: content,
    vod_actor: actor,
    vod_director: '',
    vod_area: '',
    vod_year: (date.match(/(\d{4})/) || [])[1] || '',
    vod_class: cls,
    vod_play_from: NAME,
    vod_play_url: '正片$xo:' + slug,
  };
  // 字幕：含可抽番号才预热（不 await）；预热键与 play 查询键一致（xo:<slug>），播放直接命中缓存
  if (slug) subCacheName('xo:' + slug, name);
  if (slug && subExtractCode(name || slug)) {
    (async () => {
      try { await subSearchAll('xo:' + slug); } catch (e) {}
    })().catch(() => {});
  }
  return { list: [vod] };
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (id.includes('$')) id = id.split('$').pop();
  if (!id) return { parse: 0, url: '' };
  const jm = id.match(/^xo:([A-Za-z0-9\-]+)$/i);
  const slug = jm ? jm[1] : (id.match(/\/videos\/([A-Za-z0-9\-]+)/) || [])[1] || '';
  if (!slug) return { parse: 0, url: '' };
  const detailUrl = HOST + '/videos/' + slug;
  const subsP = (async () => {
    try { return subExtractCode(slug.toUpperCase()) ? await subSearchAll('xo:' + slug) : []; } catch (e) { return []; }
  })();
  const attach = async (result) => {
    const subs = await subsP;
    if (subs && subs.length) result.subs = subs;
    return result;
  };
  // 播放时现铸：重取详情页拿新鲜 stream（token 约 2 小时有效，详情时铸的到播放时可能已过期）
  try {
    const html = await getText(detailUrl);
    const m = String(html || '').match(/var\s+stream\s*=\s*'([^']+\.m3u8[^']*)'/);
    const m3u8 = m ? m[1] : '';
    if (m3u8) {
      return attach({ parse: 0, url: m3u8, header: { 'User-Agent': UA, 'Referer': REFERER } });
    }
  } catch (e) { /* ignore */ }
  return attach({ parse: 0, url: '' });
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = String(Array.isArray(body.wd) ? body.wd[0] : body.wd || '').trim();
  const pg = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page: pg, pagecount: 1, list: [] };
  let url = HOST + '/search/' + encodeURIComponent(wd) + '/';
  if (pg > 1) {
    url += '?mode=async&function=get_block&block_id=list_videos_common_videos_list&sort_by=release_at&from=' + pg;
  }
  let html = '';
  try { html = await getText(url); } catch (e) { html = ''; }
  const list = parseCards(html);
  const pagecount = parsePagecount(html, pg);
  return { page: pg, pagecount: list.length ? pagecount : pg, list };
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
  const slug = (String(durl || '').match(/\/video\/([^/]+)\//) || [])[1] || '';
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
