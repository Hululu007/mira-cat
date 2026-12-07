import req from '../../util/req.js';

// HornyLeak (py_hornyleak) — hornyleak.tv（KVS 系 OnlyFans 泄漏站）
// 2026-12-08 新增：最新/热门/高分 + 分类/模特筛选卡（现取枚举）；
// 播放链：详情 → /embed/<id> → hdplayer.gives/embed/<code> → HLS 主单（真实 RESOLUTION 档位）。

const SITE = 'https://www.hornyleak.tv';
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
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' };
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
  const re = /<a[^>]+href="(https:\/\/www\.hornyleak\.tv\/video\/\d+\/[^"]+)"[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (seen[id]) continue;
    const win = html.slice(m.index, m.index + 2600);
    const title = clean((m[0].match(/title="([^"]+)"/i) || [])[1] || (win.match(/<img[^>]+alt="([^"]+)"/i) || [])[1] || '');
    if (!title) continue;
    const pic = (win.match(/data-(?:original|src|lazy)="([^"]+)"/i) || win.match(/<img[^>]+src="(https:[^"]+)"/i) || [])[1] || '';
    seen[id] = true;
    list.push({ vod_id: id, vod_name: title, vod_pic: absUrl(pic), vod_remarks: '' });
  }
  return list;
}
function parseTax(html, kind) {
  const out = [];
  const seen = {};
  const re = kind === 'cats'
    ? /href="https:\/\/www\.hornyleak\.tv\/categories\/([a-z0-9-]+)\/"[^>]*>([^<]{1,40})</gi
    : /href="https:\/\/www\.hornyleak\.tv\/models\/([a-z0-9-]+)\/"[^>]*>([^<]{1,40})</gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    out.push({ name: clean(m[2]) || m[1], value: m[1] });
  }
  return out;
}
let taxCache = {};
async function loadTaxonomy(kind) {
  const hit = taxCache[kind];
  if (hit && Date.now() - hit.ts < 600000) return hit.data;
  const base = kind === 'cats' ? SITE + '/categories/' : SITE + '/models/';
  const all = [];
  const seen = {};
  for (let p = 1; p <= 6; p++) {
    const terms = await fetchParsed(base + (p > 1 ? p + '/' : ''), (h) => parseTax(h, kind));
    let added = 0;
    for (const it of terms || []) { if (seen[it.value]) continue; seen[it.value] = true; all.push(it); added++; }
    if (!added) break;
  }
  taxCache[kind] = { ts: Date.now(), data: all.slice(0, 320) };
  return taxCache[kind].data;
}
function listUrl(id, page, filters) {
  const p = page > 1 ? page + '/' : '';
  if (id === 'cats') return t(filters.cat) ? SITE + '/categories/' + t(filters.cat) + '/' + p : SITE + '/latest-updates/' + p;
  if (id === 'models') return t(filters.model) ? SITE + '/models/' + t(filters.model) + '/' + p : SITE + '/latest-updates/' + p;
  if (id === 'popular') return SITE + '/most-popular/' + p;
  if (id === 'toprated') return SITE + '/top-rated/' + p;
  return SITE + '/latest-updates/' + p;
}
const mintCache = new Map();
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const html = await fetchParsed(durl, (h) => (h.indexOf('embed/') >= 0 || h.indexOf('og:title') >= 0 ? h : null));
  if (!html) return null;
  const title = clean((html.match(/og:title" content="([^"]+)"/i) || [])[1] || (html.match(/<title>([^<]+)/i) || [])[1] || 'HornyLeak');
  const pic = absUrl((html.match(/og:image" content="([^"]+)"/i) || [])[1] || '');
  const vid = (durl.match(/\/video\/(\d+)\//) || [])[1] || '';
  let lines = [];
  if (vid) {
    const emb = await fetchParsed(SITE + '/embed/' + vid, (h) => (h.indexOf('hdplayer') >= 0 ? h : null));
    const hd = emb ? (emb.match(/https:\/\/hdplayer\.gives\/embed\/[A-Za-z0-9]+/) || [])[0] : '';
    if (hd) {
      const ph = await fetchParsed(hd, (h) => (h.indexOf('sources') >= 0 ? h : null));
      const master = ph ? (ph.match(/file\s*:\s*"(https:[^"]+)"/) || [])[1] : '';
      if (master) {
        try {
          const mr = await req.get(master, { headers: { 'User-Agent': UA, Referer: hd }, timeout: 10000, responseType: 'text', validateStatus: () => true });
          const mt = String((mr && mr.data) || '');
          if (mr && mr.status === 200 && mt.indexOf('#EXTM3U') >= 0) {
            const ml = mt.split('\n');
            const vars = [];
            for (let i = 0; i < ml.length; i++) {
              const mm = ml[i].match(/RESOLUTION=(\d+)x(\d+)/i);
              const nl = (ml[i + 1] || '').trim();
              if (nl && nl.charAt(0) !== '#') vars.push({ h: mm ? parseInt(mm[2], 10) : 0, url: new URL(nl, master).href });
            }
            if (vars.length) {
              const hi = vars.filter((v) => v.h >= 720);
              const use = hi.length ? hi : vars.slice().sort((a, b) => b.h - a.h).slice(0, 1);
              use.sort((a, b) => b.h - a.h);
              lines = use.map((v) => [v.h ? v.h + 'p' : 'HLS', v.url]);
            } else lines.push(['HLS', master]);
          }
        } catch (e) { /* 主单探活失败 */ }
        if (!lines.length) lines.push(['HLS', master]);
      }
    }
  }
  const out = { title, pic, lines };
  mintCache.set(durl, { ts: Date.now(), out });
  return out;
}

export default function createSpider() {
  return {
    meta: { key: 'py_hornyleak', name: 'HornyLeak', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const [cats, models] = await Promise.all([loadTaxonomy('cats'), loadTaxonomy('models')]);
        return {
          class: [
            { type_id: 'latest', type_name: '最新' },
            { type_id: 'popular', type_name: '热门' },
            { type_id: 'toprated', type_name: '高分' },
            { type_id: 'cats', type_name: '分类' },
            { type_id: 'models', type_name: '模特' },
          ],
          filters: {
            cats: [{ key: 'cat', name: '分类', value: cats.length ? cats : [{ name: 'Amateur', value: 'amateur' }] }],
            models: [{ key: 'model', name: '模特', value: models.length ? models : [{ name: 'Alanna Pow', value: 'alanna-pow-porn' }] }],
          },
        };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const filters = body.filters || body.extend || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const list = await fetchParsed(listUrl(id, page, filters), parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 40, total: 40, list: list || [] };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info) {
          return { list: [{ vod_id: durl, vod_name: 'HornyLeak', vod_play_from: '原页', vod_play_url: '原页$' + durl }] };
        }
        const lines = info.lines.length ? info.lines : [['原页', durl]];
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
        const header = { 'User-Agent': UA, Referer: 'https://hdplayer.gives/' };
        if (/\.m3u8|\.mp4|\/list\//.test(id)) return { parse: 0, url: id, header };
        return { parse: 1, url: id, header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 40, total: 0, list: [] };
        const url = SITE + '/search/' + encodeURIComponent(wd) + '/' + (page > 1 ? page + '/' : '');
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 40, total: 40, list: list || [] };
      });
    },
  };
}
