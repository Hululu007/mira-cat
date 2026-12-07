// Hanime1 (py_hanime1) — 2026-12-08 修：hanime1.me 動畫站。
// 根因（真机 暂无数据）：旧版猫源只有直连+jina 两腿，jina 回的是 markdown，
// HTML 锚点正则解析为 0；直连被拦时回的拦截页又被长度判定误收。
// 修法：直连→dfetch 中转→jina 三腿，按「解析出内容」验收每一腿；
// jina markdown 卡片/详情单独解析。分类按用户令：只有真子分类才挂筛选卡——
// 標籤是全站扁平维度，独立成顶级分类只挂标签卡；排序做成排行分类；
// 類型即各 genre 分类本身，不再重复挂卡。
import req from '../../util/req.js';

const KEY = 'py_hanime1';
const NAME = 'Hanime1';
const SITE = 'https://hanime1.me';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';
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
  ['rankday', '本日排行', '', '', '本日排行'],
  ['rankweek', '本週排行', '', '', '本週排行'],
  ['rankmonth', '本月排行', '', '', '本月排行'],
  ['views', '觀看次數', '', '', '觀看次數'],
  ['likes', '讚好比例', '', '', '讚好比例'],
  ['longest', '時長最長', '', '', '時長最長'],
  ['watching', '他們在看', '', '', '他們在看'],
  ['previews', '新番預告', '新番預告', '', ''],
  ['tags', '標籤', '', '', '最新上市'],
];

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
  const r = await req.get(url, { headers, timeout: 20000, responseType: 'text' });
  return typeof r === 'string' ? r : t(r && r.data != null ? r.data : r);
}

// 三腿取数，按解析结果验收：parser(html) 非空才收这一腿
async function fetchParsed(url, parser) {
  const legs = [
    () => fetchText(url, SITE + '/'),
    () => fetchText(DFETCH + enc(url), ''),
    () => fetchText('https://r.jina.ai/' + url, ''),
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
      vod_name: clean(titleM ? titleM[1] : ('Hanime1 ' + id)).replace(/^ssrbtn\s+/i, ''),
      vod_pic: picM ? picM[1].replace(/&amp;/g, '&') : '',
      vod_remarks: '',
    });
  }
  if (list.length) return list;
  // jina markdown 卡片：[![Image N](thumb) 04:15 _thumb_up_ 100% 108次 ssrbtn 标题](https://hanime1.me/watch?v=ID)
  const mre = /\[\!\[Image \d+\]\(([^)]+)\)([^\]]*)\]\(https:\/\/hanime1\.me\/watch\?v=(\d+)\)/g;
  while ((m = mre.exec(html)) !== null) {
    const id = m[3];
    if (seen[id]) continue;
    seen[id] = 1;
    const name = clean(m[2]).replace(/^[\d:]+\s+_thumb\\?_up_\s+\d+%\s+\S+次\s+ssrbtn\s*/i, '');
    list.push({ vod_id: id, vod_name: name || ('Hanime1 ' + id), vod_pic: m[1], vod_remarks: '' });
  }
  if (list.length) return list;
  const pre = /\[([^\]]{2,})\]\(https:\/\/hanime1\.me\/watch\?v=(\d+)\)/g;
  while ((m = pre.exec(html)) !== null) {
    const id = m[2];
    if (seen[id]) continue;
    seen[id] = 1;
    list.push({ vod_id: id, vod_name: clean(m[1]) || ('Hanime1 ' + id), vod_pic: '', vod_remarks: '' });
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
  let tag = cat ? cat[3] : '';
  if (cat && cat[0] === 'tags' && f.tag) tag = f.tag;
  let u = SITE + '/search?query=&type=';
  u += '&genre=' + enc(cat ? cat[2] : '');
  u += '&tags%5B%5D=' + enc(tag);
  u += '&sort=' + enc(cat ? cat[4] : '');
  u += '&date=&duration=';
  if (page > 1) u += '&page=' + page;
  return u;
}

async function init() { return {}; }

async function home() {
  const cls = CATS.map((c) => ({ type_id: c[0], type_name: c[1] }));
  const filters = {
    tags: [{ key: 'tag', name: '標籤', init: '', value: [{ n: '全部標籤', v: '' }].concat(TAGS.map((x) => ({ n: x, v: x }))) }],
  };
  return { class: cls, filters };
}

async function homeVod() {
  const r = await fetchParsed(buildSearchUrl(CATS[0], 1, {}), parseCards);
  return { list: (r.parsed || []).slice(0, 24) };
}

async function category(reqIn) {
  const id = t(reqIn && reqIn.id);
  const page = Math.max(1, parseInt(reqIn && reqIn.page, 10) || 1);
  const extend = (reqIn && (reqIn.filters || reqIn.extend)) || {};
  const cat = CATS.find((c) => c[0] === id) || CATS[0];
  const r = await fetchParsed(buildSearchUrl(cat, page, extend), parseCards);
  const list = r.parsed || [];
  let pc = parsePagecount(r.html || '');
  if (list.length >= 24 && pc <= page) pc = page + 1;
  return { page, pagecount: pc, limit: 24, total: list.length, list };
}

async function search(reqIn) {
  const kw = t(reqIn && reqIn.wd);
  const page = Math.max(1, parseInt(reqIn && reqIn.page, 10) || 1);
  let u = SITE + '/search?query=' + enc(kw) + '&type=&genre=&tags%5B%5D=&sort=&date=&duration=';
  if (page > 1) u += '&page=' + page;
  const r = await fetchParsed(u, parseCards);
  const list = r.parsed || [];
  return { page, pagecount: parsePagecount(r.html || ''), limit: 24, total: list.length, list };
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
  if (!out.length) {
    // jina markdown 详情：[Video N](https://vdownload.hembed.com/<id>-<size>p.mp4?secure=...)
    const re3 = /\[Video \d+\]\((https:\/\/vdownload\.hembed\.com\/[^)]+\.mp4[^)]*)\)/gi;
    while ((m = re3.exec(html)) !== null) {
      const sm = m[1].match(/-(\d+)p\.mp4/i);
      out.push({ size: sm ? parseInt(sm[1], 10) : 0, url: m[1] });
    }
  }
  out.sort((a, b) => b.size - a.size);
  return out;
}

async function detail(reqIn) {
  const id = t(reqIn && reqIn.id).replace(/[^\d]/g, '');
  const r = await fetchParsed(SITE + '/watch?v=' + id, parseSources);
  const html = r.html || '';
  const sources = r.parsed || [];
  const titleM = html.match(/<title>([^<]+)<\/title>/i) || html.match(/###\s*(?:\[[^\]]*\]\s*)?([^\n]+)/);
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

  const lines = [];
  const urls = [];
  if (sources.length) {
    lines.push('播放');
    urls.push(sources.map((s) => (s.size ? s.size + 'p' : '正片') + '$' + s.url).join('#'));
  }
  const plM = html.match(/playlist\?list=(\d+)/);
  if (plM) {
    try {
      const pr = await fetchParsed(SITE + '/playlist?list=' + plM[1] + '&sort=oldest', parseCards);
      const eps = pr.parsed || [];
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
  const r = await fetchParsed(SITE + '/watch?v=' + vid, parseSources);
  const sources = r.parsed || [];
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
