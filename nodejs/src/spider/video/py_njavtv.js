// NJAVTV — njavtv.com（中文站，dm 前缀为站方逐条生成的镜像段，构造时不用）
// 结构（2026-12-05 用户发来的列表/详情源码 + 手机浏览器实测）：
//   列表卡 .thumbnail.group：标题链接 /(dm\d+/)?cn/<slug>，封面
//     https://d.surrit.com/<slug>/cover-t.jpg，时长在卡内；每页 12 条，?page=N 翻页。
//   搜索 /cn/search/<关键词>；类型 /cn/genres/<类型名>（大屁股、巨乳均实测存在，
//     巨臀/美臀 404）；女优 /cn/actresses/<名>；发行商 /cn/makers/<名>。
//   详情播放地址在 Dean Edwards 打包 eval 里：source=c.surrit.com/<uuid>/playlist.m3u8，
//     source842=.../720p/video.m3u8，source1280=.../1080p/video.m3u8。
//     本蜘蛛纯字符串解包（不 eval），一档一集：1080p / 720p / 正片(master)。
//   取数：手机直连优先（站方 CF 拦 VM 出口，手机浏览器可开），失败走 site-fetch 中转。
//   有番号接字幕芯（Layer A：迅雷 > 迅雷看看 > SubtitleCat，严过滤，失败静默）。
import req from '../../util/req.js';
import * as cheerio from 'cheerio';

const KEY = 'py_njavtv';
const NAME = 'NJAVTV';
const HOST = 'https://njavtv.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PAGE_SIZE = 12;

const CLASSES = [
  { type_id: 'new', type_name: '最近更新', path: '/cn/new' },
  { type_id: 'release', type_name: '新作上市', path: '/cn/release' },
  { type_id: 'uncensored-leak', type_name: '无码流出', path: '/cn/uncensored-leak' },
  { type_id: 'bigass', type_name: '大屁股', path: '/cn/genres/' + encodeURIComponent('大屁股') },
  { type_id: 'bigboobs', type_name: '巨乳', path: '/cn/genres/' + encodeURIComponent('巨乳') },
  { type_id: 'chinese-subtitle', type_name: '中文字幕', path: '/cn/chinese-subtitle' },
  { type_id: 'today-hot', type_name: '今日热门', path: '/cn/today-hot' },
  { type_id: 'weekly-hot', type_name: '本周热门', path: '/cn/weekly-hot' },
  { type_id: 'monthly-hot', type_name: '本月热门', path: '/cn/monthly-hot' },
  { type_id: 'genres', type_name: '类型', path: '/cn/genres/' + encodeURIComponent('巨乳') },
  { type_id: 'vr', type_name: 'VR', path: '/cn/genres/VR' },
  { type_id: 'siro', type_name: 'SIRO', path: '/cn/siro' },
  { type_id: 'luxu', type_name: 'LUXU', path: '/cn/luxu' },
  { type_id: 'gana', type_name: 'GANA', path: '/cn/gana' },
  { type_id: 'maan', type_name: 'PRESTIGE PREMIUM', path: '/cn/maan' },
  { type_id: 'scute', type_name: 'S-CUTE', path: '/cn/scute' },
  { type_id: 'ara', type_name: 'ARA', path: '/cn/ara' },
  { type_id: 'fc2', type_name: 'FC2', path: '/cn/fc2' },
  { type_id: 'heyzo', type_name: 'HEYZO', path: '/cn/heyzo' },
  { type_id: 'tokyohot', type_name: '东京热', path: '/cn/tokyohot' },
  { type_id: '1pondo', type_name: '一本道', path: '/cn/1pondo' },
  { type_id: 'caribbeancom', type_name: 'Caribbeancom', path: '/cn/caribbeancom' },
  { type_id: 'caribbeancompr', type_name: 'Caribbeancompr', path: '/cn/caribbeancompr' },
  { type_id: '10musume', type_name: '10musume', path: '/cn/10musume' },
  { type_id: 'pacopacomama', type_name: 'pacopacomama', path: '/cn/pacopacomama' },
  { type_id: 'gachinco', type_name: 'Gachinco', path: '/cn/gachinco' },
  { type_id: 'xxxav', type_name: 'XXX-AV', path: '/cn/xxxav' },
  { type_id: 'marriedslash', type_name: '人妻斩', path: '/cn/marriedslash' },
  { type_id: 'naughty4610', type_name: '顽皮4610', path: '/cn/naughty4610' },
  { type_id: 'naughty0930', type_name: '顽皮0930', path: '/cn/naughty0930' },
  { type_id: 'madou', type_name: '麻豆传媒', path: '/cn/madou' },
  { type_id: 'twav', type_name: 'TWAV', path: '/cn/twav' },
  { type_id: 'furuke', type_name: 'Furuke', path: '/cn/furuke' },
];

// 类型筛选（站方类型页第 1 页 36 个 + 实测存在的大屁股/巨尻；类型页共 48 页，
// 其余长尾类型在详情页类型链接里可点，见 REX 版 genreItems）
const GENRES = ['大屁股', '巨尻', '高清', '独家', '中出', '单体作品', '巨乳', '人妻', '熟女', '素人', '美少女', '口交', '多人运动', '骑乘', '薄格', '痴女', '4小时以上', '女高中生', '潮吹', '苗条', '自拍', '乳交', '合集', '美乳', 'NTR', '恋物癖', '企划', '乱伦', '4K', '淫乱', '颜射', '搭讪', '偷拍', '剧情', '自慰', '手淫', '姐姐', '纪录片'];

function cleanText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function isChallenge(t) {
  return /Just a moment|Checking your browser|cf-challenge|__cf_chl|Attention Required/i.test(t || '');
}

async function getText(url) {
  const headers = {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    'Referer': HOST + '/',
  };
  try {
    const r = await req.get(url, { headers, timeout: 25000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const t = typeof r.data === 'string' ? r.data : '';
    if (r.status >= 200 && r.status < 300 && t.length > 2000 && !isChallenge(t)) return t;
  } catch (e) {}
  try {
    const dmUrl = url.replace(HOST + '/cn/', HOST + '/dm247/cn/');
    if (dmUrl !== url) {
      const r = await req.get(dmUrl, { headers, timeout: 25000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
      const t = typeof r.data === 'string' ? r.data : '';
      if (r.status >= 200 && r.status < 300 && t.length > 2000 && !isChallenge(t)) return t;
    }
  } catch (e) {}
  try {
    const r = await req.get('https://r.jina.ai/' + url, { headers: { 'User-Agent': UA, 'x-return-format': 'html' }, timeout: 30000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const t = typeof r.data === 'string' ? r.data : '';
    if (r.status >= 200 && r.status < 300 && t.length > 2000 && !isChallenge(t)) return t;
  } catch (e) {}
  try {
    const relay = 'https://site-fetch.li768435813.workers.dev/?u=' + encodeURIComponent(url);
    const r = await req.get(relay, { headers, timeout: 30000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const t = typeof r.data === 'string' ? r.data : '';
    if (r.status >= 200 && r.status < 300 && t.length > 2000 && !isChallenge(t)) return t;
  } catch (e) {}
  return '';
}

function parseCards(html) {
  const $ = cheerio.load(html || '');
  const list = [];
  const seen = new Set();
  $('.thumbnail.group').each((i, el) => {
    const $el = $(el);
    let slug = '';
    let title = '';
    $el.find('a[href]').each((j, a) => {
      const href = $(a).attr('href') || '';
      const m = href.match(/\/(?:dm\d+\/)?cn\/([a-z0-9][a-z0-9-]*)(?:[?#]|$)/i);
      if (!m) return;
      if (!slug) slug = m[1].toLowerCase();
      const txt = cleanText($(a).text());
      if (txt && txt.length > title.length && !/^\d+\s*:\s*\d+/.test(txt) && txt !== '中文字幕' && txt !== '英文字幕' && txt !== '无码影片') title = txt;
    });
    if (!slug || seen.has(slug)) return;
    if (/^(new|release|uncensored-leak|chinese-subtitle|today-hot|weekly-hot|monthly-hot|actresses|genres|makers|search|saved|playlists|history|klive|clive)$/.test(slug)) return;
    seen.add(slug);
    let cover = '';
    $el.find('img').each((j, img) => {
      const ds = $(img).attr('data-src') || '';
      if (!cover && /surrit\.com/.test(ds)) cover = ds;
    });
    if (!cover) cover = 'https://d.surrit.com/' + slug + '/cover-t.jpg';
    let dur = '';
    $el.find('span').each((j, sp) => {
      const txt = cleanText($(sp).text());
      if (!dur && /^\d+\s*:\s*\d{2}(\s*:\s*\d{2})?$/.test(txt)) dur = txt.replace(/\s+/g, '');
    });
    list.push({
      vod_id: HOST + '/cn/' + slug,
      vod_name: title || slug.toUpperCase(),
      vod_pic: cover,
      vod_remarks: dur,
    });
  });
  return list;
}

function parsePagecount(html, page, listLen) {
  const h = String(html || '');
  const m = h.match(/(\d+)\s*\/\s*(\d{2,6})/);
  if (m) {
    const total = parseInt(m[2], 10);
    if (total > 0 && total < 100000) return total;
  }
  let max = page;
  const re = /[?&]page=(\d+)/g;
  let mm;
  while ((mm = re.exec(h)) !== null) {
    const n = parseInt(mm[1], 10);
    if (n > max && n < 100000) max = n;
  }
  if (max > page) return max;
  return listLen >= PAGE_SIZE ? page + 1 : page;
}

async function home() {
  return {
    class: CLASSES.map((c) => ({ type_id: c.type_id, type_name: c.type_name })),
    filters: {
      genres: [{ key: 'genre', name: '类型', value: GENRES.map((g) => ({ n: g, v: g })) }],
    },
  };
}

async function category(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const tid = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  const pg = Math.max(1, parseInt(body.page, 10) || 1);
  const filters = body.filters || body.extend || {};
  let path;
  if (tid === 'genres') {
    const g = String(filters.genre || '巨乳').trim() || '巨乳';
    path = '/cn/genres/' + encodeURIComponent(g);
  } else if (tid.indexOf('genre:') === 0) {
    path = '/cn/genres/' + encodeURIComponent(tid.slice(6));
  } else if (tid.indexOf('actress:') === 0) {
    path = '/cn/actresses/' + encodeURIComponent(tid.slice(8));
  } else if (tid.indexOf('maker:') === 0) {
    path = '/cn/makers/' + encodeURIComponent(tid.slice(6));
  } else {
    const c = CLASSES.find((x) => x.type_id === tid) || CLASSES[0];
    path = c.path;
  }
  const url = HOST + path + (pg > 1 ? '?page=' + pg : '');
  const html = await getText(url);
  const list = parseCards(html);
  return { page: pg, pagecount: list.length ? parsePagecount(html, pg, list.length) : pg, list };
}

// Dean Edwards 打包解包（纯字符串，不 eval）
function unpackPacked(html) {
  const m = /eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('((?:[^'\\]|\\.)*)',(\d+),(\d+),'((?:[^'\\]|\\.)*)'\.split\('\|'\)/.exec(html || '');
  if (!m) return '';
  let p = m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  const a = parseInt(m[2], 10);
  let c = parseInt(m[3], 10);
  const k = m[4].split('|');
  const dict = {};
  while (c--) {
    dict[c.toString(a)] = k[c] || c.toString(a);
  }
  p = p.replace(/\b\w+\b/g, (w) => (dict[w] !== undefined ? dict[w] : w));
  return p;
}

function parseStreams(html) {
  const out = [];
  const unpacked = unpackPacked(html);
  const grab = (re) => {
    const m = re.exec(unpacked);
    return m ? m[1] : '';
  };
  const u1080 = grab(/source1280\s*=\s*'([^']+)'/);
  const u720 = grab(/source842\s*=\s*'([^']+)'/);
  const master = grab(/(?:^|;)\s*source\s*=\s*'([^']+)'/);
  if (u1080) out.push({ label: '1080p', url: u1080 });
  if (u720) out.push({ label: '720p', url: u720 });
  if (master) out.push({ label: '正片', url: master });
  if (!out.length) {
    const um = /c\.surrit\.com\/([0-9a-f-]{36})\//i.exec(String(html || '').replace(/\\\//g, '/'));
    if (um) {
      out.push({ label: '1080p', url: 'https://c.surrit.com/' + um[1] + '/1080p/video.m3u8' });
      out.push({ label: '720p', url: 'https://c.surrit.com/' + um[1] + '/720p/video.m3u8' });
      out.push({ label: '正片', url: 'https://c.surrit.com/' + um[1] + '/playlist.m3u8' });
    }
  }
  return out;
}

function slugOf(id) {
  const s = String(id || '').trim();
  const m = s.match(/\/(?:dm\d+\/)?cn\/([a-z0-9][a-z0-9-]*)/i) || s.match(/^njavtv:([a-z0-9][a-z0-9-]*)/i);
  return m ? m[1].toLowerCase() : '';
}

async function detail(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  const slug = slugOf(id);
  if (!slug) return { list: [] };
  const detailUrl = HOST + '/cn/' + slug;
  const html = await getText(detailUrl);
  const $ = cheerio.load(html || '');
  let name = cleanText($('title').text()).replace(/\s*-\s*nJAV.*$/i, '');
  if (!name) name = slug.toUpperCase();
  const cover = 'https://d.surrit.com/' + slug + '/cover-n.jpg';
  const text = cleanText($('body').text());
  const pick = (label) => {
    const m = new RegExp(label + '[:：]\\s*([^]+?)(?=\\s+(?:发行日期|番号|标题|女优|类型|发行商|导演|标籤|标签)[:：]|$)').exec(text);
    return m ? cleanText(m[1]).slice(0, 200) : '';
  };
  const date = (text.match(/发行日期[:：]\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || '';
  const actor = pick('女优');
  const genres = pick('类型');
  const maker = pick('发行商');
  const director = pick('导演');
  const streams = parseStreams(html);
  const eps = streams.length
    ? streams.map((s) => s.label + '$njavtv:' + slug + '@@' + s.label).join('#')
    : '正片$njavtv:' + slug + '@@正片';
  const vod = {
    vod_id: detailUrl,
    vod_name: name,
    vod_pic: cover,
    vod_remarks: date,
    vod_content: [maker ? '发行商：' + maker : '', genres ? '类型：' + genres : ''].filter(Boolean).join('\n'),
    vod_actor: actor,
    vod_director: director,
    vod_area: '',
    vod_year: (date.match(/(\d{4})/) || [])[1] || '',
    vod_class: genres,
    vod_play_from: NAME,
    vod_play_url: eps,
  };
  if (slug) subCacheName('njavtv:' + slug, name);
  if (slug && subExtractCode(name || slug)) {
    (async () => {
      try { await subSearchAll('njavtv:' + slug); } catch (e) {}
    })().catch(() => {});
  }
  return { list: [vod] };
}

async function play(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (id.includes('$')) id = id.split('$').pop();
  const m = id.match(/^njavtv:([a-z0-9][a-z0-9-]*)(?:@@(.+))?$/i);
  const slug = m ? m[1].toLowerCase() : slugOf(id);
  const want = m && m[2] ? m[2] : '';
  if (!slug) return { parse: 0, url: '' };
  const subsP = (async () => {
    try { return subExtractCode(slug.toUpperCase()) ? await subSearchAll('njavtv:' + slug) : []; } catch (e) { return []; }
  })();
  const attach = async (result) => {
    const subs = await subsP;
    if (subs && subs.length) result.subs = subs;
    return result;
  };
  const detailUrl = HOST + '/cn/' + slug;
  const html = await getText(detailUrl);
  const streams = parseStreams(html);
  const hit = streams.find((s) => s.label === want) || streams[0];
  if (hit && hit.url) {
    // c.surrit.com 走 MissAV 同款 Vercel /api/m3u8 代理（CF Worker 出口取不到它，
    // Vercel 出口实测播单/分片均通，2026-11-29 MissAV 真机已验此路）
    return attach({ parse: 0, url: 'https://missav-cover-vercel-acme-a76e1.vercel.app/api/m3u8?u=' + encodeURIComponent(hit.url) + '&r=' + encodeURIComponent('https://njavtv.com/'), header: { 'User-Agent': UA, 'Referer': detailUrl } });
  }
  return attach({ parse: 1, url: detailUrl, header: { 'User-Agent': UA, 'Referer': HOST + '/' } });
}

async function search(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const wd = String(Array.isArray(body.wd) ? body.wd[0] : body.wd || '').trim();
  const pg = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page: pg, pagecount: 1, list: [] };
  const url = HOST + '/cn/search/' + encodeURIComponent(wd) + (pg > 1 ? '?page=' + pg : '');
  const html = await getText(url);
  const list = parseCards(html);
  return { page: pg, pagecount: list.length ? parsePagecount(html, pg, list.length) : pg, list };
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
