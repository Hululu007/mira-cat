// Hanime1 (py_hanime1) — 2026-12-07 新增：hanime1.me 動畫站。
// 列表 /search?genre=&tags[]=&sort=&page=，卡片 watch?v=<id>；
// 详情 /watch?v=<id> 内 <source src="vdownload.hembed.com/<id>-<size>p.mp4?secure=...">
// 多档真实分辨率（1080/720/480 按站方实际给出）；系列走 playlist?list=。
// 站方对机房出口 403，手机直连为主腿，jina 渲染作兜底腿。
import req from '../../util/req.js';

const KEY = 'py_hanime1';
const NAME = 'Hanime1';
const SITE = 'https://hanime1.me';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

// [id, 名称, genre, 固定tag, 固定sort]
const CATS = [
  ['newest', '最新上市', '', '', '最新上市'],
  ['uploaded', '最新上傳', '', '', '最新上傳'],
  ['ltx', 'LTX破解', '', 'AI解碼', ''],
  ['uncensored', '無碼', '', '無碼', ''],
  ['uraban', '裏番', '裏番', '', ''],
  ['paomian', '泡麵番', '泡麵番', '', ''],
  ['motion', 'Motion Anime', 'Motion Anime', '', ''],
  ['3dcg', '3DCG', '3DCG', '', ''],
  ['25d', '2.5D', '2.5D', '', ''],
  ['2d', '2D動畫', '2D動畫', '', ''],
  ['aigen', 'AI生成', 'AI生成', '', ''],
  ['mmd', 'MMD', 'MMD', '', ''],
  ['cosplay', 'Cosplay', 'Cosplay', '', ''],
  ['watching', '他們在看', '', '', '他們在看'],
  ['previews', '新番預告', '', '', ''],
];

const GENRES = ['裏番', '泡麵番', 'Motion Anime', '3DCG', '2.5D', '2D動畫', 'AI生成', 'MMD', 'Cosplay'];
const SORTS = ['最新上市', '最新上傳', '本日排行', '本週排行', '本月排行', '觀看次數', '讚好比例', '時長最長', '他們在看'];
const DURATIONS = [['', '全部時長'], ['0-10分鐘', '0-10分鐘'], ['10-20分鐘', '10-20分鐘'], ['20-30分鐘', '20-30分鐘'], ['30-60分鐘', '30-60分鐘'], ['60分鐘以上', '60分鐘以上']];
const TAGS = ['無碼', 'AI解碼', '中文字幕', '英文字幕', '中英字幕', '日語', '1080p', '4K', '60FPS', '新作', '舊作',
  '巨乳', '美乳', '女僕', '御姐', '人妻', '熟女', '姐', '妹', '學園', '純愛', '後宮', '百合', '扶他', '觸手',
  '催眠', '3P', '內射', '口交', '乳交', '肛交', '中出', '顏射', '潮吹', '調教', 'NTR', '出軌', '溫泉', '泳裝', '制服', '眼鏡', '黑絲', '獸耳', '女教師', '護士', '巫女', '魔法少女', '異世界', '復仇', '凌辱', '強制', '痴漢', '電車', '野外', '人外', '怪物', '機械', '孕婦', '母乳'];

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}
function enc(s) { return encodeURIComponent(s); }

async function fetchText(url, referer) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'zh-TW,zh;q=0.9' };
  if (referer) headers.Referer = referer;
  const r = await req.get(url, { headers, timeout: 15000, responseType: 'text' });
  return typeof r === 'string' ? r : t(r && r.data != null ? r.data : r);
}

async function getHtml(url) {
  let html = '';
  try { html = await fetchText(url, SITE + '/'); } catch (e) { html = ''; }
  if (!html || html.indexOf('watch?v=') < 0 && html.indexOf('<source') < 0 && html.length < 5000) {
    // 直连被拦/异常时走 jina 渲染兜底
    try {
      const j = await fetchText('https://r.jina.ai/' + url, '');
      if (j && j.length > html.length) html = j;
    } catch (e) { /* keep direct result */ }
  }
  return html || '';
}

function parseCards(html) {
  const list = [];
  const seen = {};
  const re = /<a[^>]+href="(?:https:\/\/hanime1\.me)?\/watch\?v=(\d+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (seen[id]) continue;
    const inner = m[2];
    const picM = inner.match(/<img[^>]+src="([^"]+)"/i);
    const titleM = inner.match(/home-rows-videos-title">([\s\S]*?)<\/div>/i) || inner.match(/<div class="title">([\s\S]*?)<\/div>/i);
    if (!titleM && !picM) continue;
    seen[id] = 1;
    list.push({
      vod_id: id,
      vod_name: clean(titleM ? titleM[1] : ('Hanime1 ' + id)),
      vod_pic: picM ? picM[1].replace(/&amp;/g, '&') : '',
      vod_remarks: '',
    });
  }
  return list;
}

function parsePagecount(html) {
  let max = 1;
  const re = /page=(\d+)/g;
  let m;
  while ((m = re.exec(html)) !== null) { const n = parseInt(m[1], 10); if (n > max) max = n; }
  return max;
}

function buildSearchUrl(cat, page, filters) {
  const f = filters || {};
  const genre = f.genre != null && f.genre !== '' ? f.genre : (cat ? cat[2] : '');
  const tag = f.tag != null && f.tag !== '' ? f.tag : (cat ? cat[3] : '');
  const sort = f.sort != null && f.sort !== '' ? f.sort : (cat ? cat[4] : '');
  const duration = f.duration || '';
  let u = SITE + '/search?query=&type=';
  u += '&genre=' + enc(genre);
  u += '&tags%5B%5D=' + enc(tag);
  u += '&sort=' + enc(sort);
  u += '&date=&duration=' + enc(duration);
  if (page > 1) u += '&page=' + page;
  return u;
}

function filtersFor(cat) {
  const out = [];
  if (!cat[2]) {
    out.push({ key: 'genre', name: '類型', init: '', value: [{ n: '全部類型', v: '' }].concat(GENRES.map((g) => ({ n: g, v: g }))) });
  }
  if (!cat[3]) {
    out.push({ key: 'tag', name: '標籤', init: '', value: [{ n: '全部標籤', v: '' }].concat(TAGS.map((x) => ({ n: x, v: x }))) });
  }
  out.push({ key: 'sort', name: '排序', init: cat[4] || '', value: SORTS.map((s) => ({ n: s, v: s })) });
  out.push({ key: 'duration', name: '時長', init: '', value: DURATIONS.map((d) => ({ n: d[1], v: d[0] })) });
  return out;
}

async function init() { return {}; }

async function home() {
  const cls = CATS.map((c) => ({ type_id: c[0], type_name: c[1] }));
  const filters = {};
  CATS.forEach((c) => { if (c[0] !== 'previews') filters[c[0]] = filtersFor(c); });
  return { class: cls, filters };
}

async function homeVod() {
  const html = await getHtml(buildSearchUrl(CATS[0], 1, {}));
  return { list: parseCards(html).slice(0, 24) };
}

async function category(reqIn) {
  const id = t(reqIn && reqIn.id);
  const page = Math.max(1, parseInt(reqIn && reqIn.page, 10) || 1);
  const extend = (reqIn && (reqIn.filters || reqIn.extend)) || {};
  const cat = CATS.find((c) => c[0] === id) || CATS[0];
  let html;
  if (cat[0] === 'previews') {
    html = await getHtml(SITE + '/previews' + (page > 1 ? '?page=' + page : ''));
  } else {
    html = await getHtml(buildSearchUrl(cat, page, extend));
  }
  const list = parseCards(html);
  return { page, pagecount: parsePagecount(html), limit: 24, total: list.length, list };
}

async function search(reqIn) {
  const kw = t(reqIn && reqIn.wd);
  const page = Math.max(1, parseInt(reqIn && reqIn.page, 10) || 1);
  let u = SITE + '/search?query=' + enc(kw) + '&type=&genre=&tags%5B%5D=&sort=&date=&duration=';
  if (page > 1) u += '&page=' + page;
  const html = await getHtml(u);
  const list = parseCards(html);
  return { page, pagecount: parsePagecount(html), limit: 24, total: list.length, list };
}

function parseSources(html) {
  const out = [];
  const re = /<source[^>]+src="([^"]+)"[^>]*size="(\d+)"/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    out.push({ size: parseInt(m[2], 10), url: m[1].replace(/&amp;/g, '&') });
  }
  if (!out.length) {
    const re2 = /<source[^>]+src="([^"]+\.mp4[^"]*)"/gi;
    while ((m = re2.exec(html)) !== null) {
      const sm = m[1].match(/-(\d+)p\.mp4/i);
      out.push({ size: sm ? parseInt(sm[1], 10) : 0, url: m[1].replace(/&amp;/g, '&') });
    }
  }
  out.sort((a, b) => b.size - a.size);
  return out;
}

async function detail(reqIn) {
  const id = t(reqIn && reqIn.id).replace(/[^\d]/g, '');
  const html = await getHtml(SITE + '/watch?v=' + id);
  const titleM = html.match(/<title>([^<]+)<\/title>/i);
  let name = titleM ? clean(titleM[1]).replace(/\s*-\s*H動漫.*$/i, '').replace(/\s*-\s*Hanime1.*$/i, '') : ('Hanime1 ' + id);
  const ogM = html.match(/property="og:image" content="([^"]+)"/i);
  const pic = ogM ? ogM[1].replace(/&amp;/g, '&') : '';
  const studioM = html.match(/search\?query=([^"&]+)&(?:amp;)?type=studio/i);
  const userM = html.match(/search\?query=([^"&]+)&(?:amp;)?type=user/i);
  const seriesM = html.match(/search\?query=([^"&]+)&(?:amp;)?type=series/i);
  const viewsM = html.match(/觀看次數[：:]\s*([\d.,]+[萬億]?次)\s*(\d{4}-\d{2}-\d{2})?/);
  const genreM = html.match(/search\?genre=([^"&]+)"/i);
  const tagSet = {};
  const tagRe = /tags%5B%5D=([^"&]+)/g;
  let tm;
  while ((tm = tagRe.exec(html)) !== null) { try { tagSet[decodeURIComponent(tm[1])] = 1; } catch (e) { tagSet[tm[1]] = 1; } }
  const tags = Object.keys(tagSet).slice(0, 12);
  const descM = html.match(/property="og:description" content="([^"]+)"/i);

  const sources = parseSources(html);
  const lines = [];
  const urls = [];
  if (sources.length) {
    lines.push('播放');
    urls.push(sources.map((s) => (s.size ? s.size + 'p' : '正片') + '$' + s.url).join('#'));
  }
  // 系列播放清單 → 系列線（集 url 为 watch id，play 时现解析该集最高档）
  const plM = html.match(/playlist\?list=(\d+)/);
  if (plM) {
    try {
      const plHtml = await getHtml(SITE + '/playlist?list=' + plM[1] + '&sort=oldest');
      const eps = parseCards(plHtml);
      if (eps.length > 1) {
        lines.push('系列');
        urls.push(eps.map((e, i) => ('第' + (i + 1) + '集') + '$' + e.vod_id).join('#'));
      }
    } catch (e) { /* series optional */ }
  }
  if (!lines.length) { lines.push('播放'); urls.push('正片$' + id); }

  const vod = {
    vod_id: id,
    vod_name: name,
    vod_pic: pic,
    vod_remarks: viewsM ? (viewsM[1] + (viewsM[2] ? ' · ' + viewsM[2] : '')) : '',
    vod_year: viewsM && viewsM[2] ? viewsM[2].slice(0, 4) : '',
    vod_class: genreM ? decodeURIComponent(genreM[1]) : '',
    vod_actor: userM ? decodeURIComponent(userM[1]) : '',
    vod_director: studioM ? decodeURIComponent(studioM[1]) : '',
    vod_content: clean(descM ? descM[1] : '') + (seriesM ? (' 系列：' + decodeURIComponent(seriesM[1])) : '') + (tags.length ? (' 標籤：' + tags.join('、')) : ''),
    vod_play_from: lines.join('$$$'),
    vod_play_url: urls.join('$$$'),
  };
  return { list: [vod] };
}

async function play(reqIn) {
  const id = t(reqIn && reqIn.id);
  const header = { 'User-Agent': UA, 'Referer': SITE + '/' };
  if (/^https?:\/\//i.test(id)) {
    return { parse: 0, url: id, header };
  }
  const vid = id.replace(/[^\d]/g, '');
  const html = await getHtml(SITE + '/watch?v=' + vid);
  const sources = parseSources(html);
  if (sources.length) return { parse: 0, url: sources[0].url, header };
  return { parse: 0, url: '', header };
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
