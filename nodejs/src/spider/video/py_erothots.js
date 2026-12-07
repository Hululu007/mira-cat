import req from '../../util/req.js';

// EroThots (py_erothots) — erothots1.com OnlyFans 泄漏站
// 2026-12-08 新增：热门/最新 + 分类/模特筛选卡（站方 /videos/<词条> 词条页）；
// 详情单 <source> mp4（erocdn 令牌链），探 tkhd 真实高度标线（站方每片只有一条流）。
// 取数：直连→dfetch 中转→jina HTML（部分出口有地区限制，中转腿兜底）。

const SITE = 'https://erothots1.com';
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
async function fetchOnce(url, referer, jinaHtml) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 25000, responseType: 'text' });
  return typeof r === 'string' ? r : String((r && r.data) || '');
}
async function fetchParsed(url, parser) {
  const legs = [
    () => fetchOnce(url, SITE + '/'),
    () => fetchOnce(DFETCH + encodeURIComponent(url), ''),
    () => fetchOnce('https://r.jina.ai/' + url, '', true),
  ];
  let last = null;
  for (const leg of legs) {
    let html = '';
    try { html = await leg(); } catch (e) { html = ''; }
    if (!html) continue;
    let parsed = null;
    try { parsed = parser(html); } catch (e) { parsed = null; }
    last = parsed;
    const ok = Array.isArray(parsed) ? parsed.length > 0 : !!parsed;
    if (ok) return parsed;
  }
  return last;
}
function parseCards(html) {
  const list = [];
  const seen = {};
  const re = /<a[^>]+class="[^"]*video-media[^"]*"[^>]+href="((?:https:\/\/erothots1\.com)?\/video\/[^"]+)"[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = absUrl(m[1]);
    if (seen[id]) continue;
    const win = html.slice(m.index, m.index + 1600);
    const imgTag = (win.match(/<img[^>]+>/i) || [])[0] || '';
    const pic = (imgTag.match(/data-src="(https:[^"]+)"/i) || imgTag.match(/src="(https:[^"]+)"/i) || [])[1] || '';
    const alt = (imgTag.match(/alt="([^"]*)"/i) || [])[1] || '';
    const dur = (win.match(/class="caption[^"]*"[^>]*>([^<]+)</i) || [])[1] || '';
    seen[id] = true;
    list.push({
      vod_id: id,
      vod_name: clean(alt) || clean(id.split('/').filter(Boolean).pop().replace(/-/g, ' ')),
      vod_pic: absUrl(pic),
      vod_remarks: clean(dur),
    });
  }
  return list;
}
function parsePagecount(html) {
  let max = 1;
  const re = /[?&]p=(\d+)/g;
  let m;
  while ((m = re.exec(html)) !== null) max = Math.max(max, parseInt(m[1], 10) || 1);
  return max;
}
function parseTerms(html) {
  const out = [];
  const seen = {};
  const re = /<a[^>]+href="(?:https:\/\/erothots1\.com)?\/videos\/([^"]+)"[^>]*>([\s\S]{0,160}?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const term = decodeURIComponent(m[1]).replace(/\/$/, '');
    if (!term || seen[term] || term === 'hot' || term === 'new') continue;
    const name = clean(m[2]).replace(/\s*\d[\d,]*\s*$/, '').trim();
    if (!name || name.length > 40) continue;
    seen[term] = true;
    out.push({ name, value: term });
  }
  return out;
}
function parseModels(html) {
  const out = [];
  const seen = {};
  const re = /href="(?:https:\/\/erothots1\.com)?\/([a-z0-9._-]+)-videos-onlyfans-leaks"/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    out.push({ name: m[1], value: m[1] });
  }
  return out;
}
async function loadTaxonomy(kind) {
  if (kind === 'models') {
    const all = [];
    const seen = {};
    for (let p = 1; p <= 4; p++) {
      const terms = await fetchParsed(SITE + '/models' + (p > 1 ? '?p=' + p : ''), parseModels);
      let added = 0;
      for (const it of terms || []) { if (seen[it.value]) continue; seen[it.value] = true; all.push(it); added++; }
      if (!added) break;
    }
    return all.slice(0, 120);
  }
  const terms = await fetchParsed(SITE + '/categories', parseTerms);
  return (terms || []).slice(0, 120);
}
function listUrl(id, page, filters) {
  const p = page > 1 ? '?p=' + page : '';
  if (id === 'cats') return SITE + '/videos/' + encodeURIComponent(t(filters.cat)) + p;
  if (id === 'models') return SITE + '/videos/' + encodeURIComponent(t(filters.model)) + p;
  if (id === 'new') return SITE + '/videos/new' + p;
  return SITE + '/videos/hot' + p;
}
async function probeHeight(url) {
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, 'Referer': SITE + '/', Range: 'bytes=0-262143' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
    if (!r || (r.status !== 200 && r.status !== 206) || !r.data) return 0;
    const b = Buffer.from(r.data);
    const i = b.indexOf('tkhd');
    if (i < 0 || i + 88 > b.length) return 0;
    const ver = b[i + 4];
    const hOff = ver === 1 ? i + 4 + 4 + 8 + 8 + 4 + 8 + 8 + 2 + 2 + 2 + 2 + 36 + 4 : i + 4 + 4 + 4 + 4 + 4 + 4 + 8 + 2 + 2 + 2 + 2 + 36 + 4;
    const h = Math.round(b.readUInt32BE(hOff) / 65536);
    return h >= 100 && h <= 4320 ? h : 0;
  } catch (e) { return 0; }
}

export default function createSpider() {
  return {
    meta: { key: 'py_erothots', name: 'EroThots', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const [cats, models] = await Promise.all([loadTaxonomy('cats'), loadTaxonomy('models')]);
        return {
          class: [
            { type_id: 'hot', type_name: '热门' },
            { type_id: 'new', type_name: '最新' },
            { type_id: 'cats', type_name: '分类' },
            { type_id: 'models', type_name: '模特' },
          ],
          filters: {
            cats: [{ key: 'cat', name: '分类', value: cats.length ? cats : [{ name: 'Onlyfans girls', value: 'onlyfans girls videos' }] }],
            models: [{ key: 'model', name: '模特', value: models.length ? models : [{ name: 'misscarriejune', value: 'misscarriejune' }] }],
          },
        };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || 'hot');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const filters = body.filters || body.extend || {};
        const url = listUrl(id, page, filters);
        const list = await fetchParsed(url, parseCards);
        const pc = list && list.length ? Math.max(page + 1, 2) : page;
        return { page, pagecount: pc, limit: 30, total: pc * 30, list: list || [] };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const html = await fetchParsed(durl, (h) => (h.indexOf('<source') >= 0 || h.indexOf('og:title') >= 0 ? h : null));
        if (!html) {
          return { list: [{ vod_id: durl, vod_name: 'EroThots', vod_play_from: '原页', vod_play_url: '原页$' + durl }] };
        }
        const title = clean(((html.match(/<title>([^<]+)/i) || [])[1] || 'EroThots').replace(/\s*-\s*EroThots\s*$/i, ''));
        const poster = absUrl((html.match(/poster="([^"]+)"/i) || [])[1] || (html.match(/og:image" content="([^"]+)"/i) || [])[1] || '');
        const srcs = [...html.matchAll(/<source[^>]+src="([^"]+)"/gi)].map((x) => absUrl(x[1])).filter((u) => /\.mp4/i.test(u));
        const lines = [];
        if (srcs.length) {
          const h = await probeHeight(srcs[0]);
          lines.push([h ? h + 'p' : '原画', srcs[0]]);
        }
        if (!lines.length) lines.push(['原页', durl]);
        const from = lines.map((l) => l[0]).join('$$$');
        const playUrl = lines.map((l) => l[0] + '$' + l[1]).join('$$$');
        return {
          list: [{
            vod_id: durl,
            vod_name: title,
            vod_pic: poster,
            vod_play_from: from,
            vod_play_url: playUrl,
          }],
        };
      });
      fastify.post('/play', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || '');
        const header = { 'User-Agent': UA, Referer: SITE + '/' };
        if (/^https?:\/\//i.test(id) && /\.mp4/i.test(id)) return { parse: 0, url: id, header };
        return { parse: 1, url: id, header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 30, total: 0, list: [] };
        const url = SITE + '/videos/' + encodeURIComponent(wd) + (page > 1 ? '?p=' + page : '');
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 30, total: 30, list: list || [] };
      });
    },
  };
}
