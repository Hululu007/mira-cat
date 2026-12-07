import req from '../../util/req.js';

// SauceSenpai (py_saucesenpai) — saucesenpai.com OnlyFans 泄漏站（WordPress）
// 2026-12-08 新增：最新/热门/最多观看/最长（站方 filter）+ 模特/分类筛选卡；
// 详情 sauceplayer 嵌页 JWT 解出 VOE/Filemoon/Dood 嵌链，VOE 解出 HLS 主单按真实档位分线（720p+）。
// 取数：直连→dfetch 中转→jina HTML。

const SITE = 'https://saucesenpai.com';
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
function b64d(s) {
  try { return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch (e) { return ''; }
}
function rot13(s) {
  return String(s).replace(/[a-zA-Z]/g, (c) => {
    const b = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b);
  });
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
  const re = /<a[^>]+href="(https:\/\/saucesenpai\.com\/[a-z0-9-]+\/[a-z0-9-]+\/)"[^>]*title="([^"]*)"/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (/\/page\/|\/Pornstar\/|\/Category\/|\/pornstars\/|\/categories\//i.test(id)) continue;
    if (seen[id]) continue;
    const win = html.slice(Math.max(0, m.index - 500), m.index + 900);
    const pic = (win.match(/data-main-thumb="([^"]+)"/i) || win.match(/data-src="(https:[^"]+)"/i) || win.match(/<img[^>]+src="(https:[^"]+)"/i) || [])[1] || '';
    seen[id] = true;
    list.push({
      vod_id: id,
      vod_name: clean(m[2]) || clean(id.split('/').filter(Boolean).pop().replace(/-/g, ' ')),
      vod_pic: absUrl(pic),
      vod_remarks: '',
    });
  }
  return list;
}
function parseTax(html, kind) {
  const out = [];
  const seen = {};
  const re = kind === 'stars'
    ? /<a[^>]+href="https:\/\/saucesenpai\.com\/Pornstar\/([a-z0-9-]+)\/"[^>]*title="([^"]*)"/gi
    : /<a[^>]+href="https:\/\/saucesenpai\.com\/Category\/([a-z0-9-]+)\/"[^>]*title="View all post filed under ([^"]*)"/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    out.push({ name: clean(m[2]) || m[1], value: m[1] });
  }
  return out;
}
async function loadTaxonomy(kind) {
  const base = kind === 'stars' ? SITE + '/pornstars/' : SITE + '/categories/';
  const all = [];
  const seen = {};
  for (let p = 1; p <= 10; p++) {
    const terms = await fetchParsed(base + (p > 1 ? 'page/' + p + '/' : ''), (h) => parseTax(h, kind));
    let added = 0;
    for (const it of terms || []) { if (seen[it.value]) continue; seen[it.value] = true; all.push(it); added++; }
    if (!added) break;
  }
  return all.slice(0, 320);
}
function listUrl(id, page, filters) {
  const p = page > 1 ? 'page/' + page + '/' : '';
  if (id === 'stars') return t(filters.star) ? SITE + '/Pornstar/' + t(filters.star) + '/' + p : SITE + '/' + p + '?filter=latest';
  if (id === 'cats') return t(filters.cat) ? SITE + '/Category/' + t(filters.cat) + '/' + p : SITE + '/' + p + '?filter=latest';
  if (id.indexOf('cat:') === 0) return SITE + '/Category/' + id.slice(4) + '/' + p;
  const f = id === 'popular' ? 'popular' : id === 'mostviewed' ? 'most-viewed' : id === 'longest' ? 'longest' : 'latest';
  return SITE + '/' + p + '?filter=' + f;
}
function voeDecode(html) {
  try {
    const m = String(html || '').match(/<script[^>]*type=["']application\/json["'][^>]*>(.*?)<\/script>/s);
    if (!m) return {};
    let raw = t(m[1]);
    try { const j = JSON.parse(raw); raw = Array.isArray(j) && j.length ? String(j[0]) : raw; } catch (e) { /* raw */ }
    let s = String(raw);
    for (const k of ['@$', '^^', '~@', '%?', '*~', '!!', '#&']) s = s.split(k).join('_');
    s = s.split('_').join('');
    let tt = b64d(rot13(s));
    tt = [...tt].map((c) => String.fromCharCode(c.charCodeAt(0) - 3)).join('');
    tt = b64d([...tt].reverse().join(''));
    const cfg = JSON.parse(tt);
    return cfg && typeof cfg === 'object' ? cfg : {};
  } catch (e) { return {}; }
}
async function resolveVoe(embedUrl) {
  let html = '';
  try { html = await fetchOnce(embedUrl, 'https://sauceplayer.co/'); } catch (e) { html = ''; }
  if (html && /Redirecting/i.test(html)) {
    const mir = (html.match(/window\.location\.href = '([^']+)'/) || [])[1] || '';
    if (mir) { try { html = await fetchOnce(mir, 'https://sauceplayer.co/'); } catch (e) { html = ''; } }
  }
  if (!html) return '';
  const cfg = voeDecode(html);
  const src = t(cfg.source) || t(cfg.direct_access_url);
  if (/^https?:\/\//i.test(src)) return src;
  const hits = html.match(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/g) || [];
  return hits.length && !/test-videos/i.test(hits[0]) ? hits[0] : '';
}
async function hlsVars(masterUrl, referer) {
  const vars = [];
  try {
    const r = await req.get(masterUrl, { headers: { 'User-Agent': UA, Referer: referer || SITE + '/' }, timeout: 10000, responseType: 'text', validateStatus: () => true });
    const text = String((r && r.data) || '');
    if (!r || r.status !== 200 || text.indexOf('#EXTM3U') < 0) return vars;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const mm = lines[i].match(/RESOLUTION=(\d+)x(\d+)/i);
      if (mm) {
        const nl = (lines[i + 1] || '').trim();
        if (nl && nl.charAt(0) !== '#') vars.push({ h: parseInt(mm[2], 10), url: new URL(nl, masterUrl).href });
      }
    }
    if (!vars.length) vars.push({ h: 0, url: masterUrl });
  } catch (e) { /* 空 */ }
  return vars;
}
const mintCache = new Map();
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const html = await fetchParsed(durl, (h) => (h.indexOf('sauceplayer') >= 0 || h.indexOf('og:title') >= 0 ? h : null));
  if (!html) return null;
  const title = clean(((html.match(/og:title" content="([^"]+)"/i) || [])[1] || (html.match(/<title>([^<]+)/i) || [])[1] || 'SauceSenpai'));
  const pic = absUrl((html.match(/og:image" content="([^"]+)"/i) || [])[1] || '');
  const iframe = (html.match(/<iframe[^>]+src="([^"]*sauceplayer[^"]*)"/i) || [])[1] || '';
  const lines = [];
  if (iframe) {
    let emb = '';
    try { emb = await fetchOnce(iframe, durl); } catch (e) { emb = ''; }
    if (!emb || emb.indexOf('dataLink') < 0) { try { emb = await fetchOnce(DFETCH + encodeURIComponent(iframe), ''); } catch (e) { emb = ''; } }
    const embeds = [];
    const dlM = emb.match(/let dataLink = (\{.*?\});/s);
    if (dlM) {
      try {
        const dl = JSON.parse(dlM[1]);
        for (const e of (dl.data && dl.data.embeds) || []) {
          const payload = b64d(String(e.link || '').split('.')[1] || '');
          try { const pj = JSON.parse(payload); if (pj.link) embeds.push({ server: e.servername, link: pj.link }); } catch (e2) { /* skip */ }
        }
      } catch (e) { /* skip */ }
    }
    const voe = embeds.find((e) => /voe/i.test(e.server) || /voe\.sx/i.test(e.link));
    if (voe) {
      const master = await resolveVoe(voe.link);
      if (master) {
        const vars = await hlsVars(master, 'https://sauceplayer.co/');
        const hi = vars.filter((v) => v.h >= 720);
        const use = hi.length ? hi : vars.slice().sort((a, b) => b.h - a.h).slice(0, 1);
        use.sort((a, b) => b.h - a.h);
        for (const v of use) lines.push([v.h ? v.h + 'p' : 'VOE', 'VOE:' + v.url]);
      }
    }
    if (!lines.length) {
      const fm = embeds.find((e) => /filemoon/i.test(e.server));
      if (fm) lines.push(['Filemoon', 'FM:' + fm.link]);
    }
  }
  const out = { title, pic, lines };
  mintCache.set(durl, { ts: Date.now(), out });
  return out;
}

export default function createSpider() {
  return {
    meta: { key: 'py_saucesenpai', name: 'SauceSenpai', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const [stars, cats] = await Promise.all([loadTaxonomy('stars'), loadTaxonomy('cats')]);
        return {
          class: [
            { type_id: 'latest', type_name: '最新' },
            { type_id: 'popular', type_name: '热门' },
            { type_id: 'mostviewed', type_name: '最多观看' },
            { type_id: 'longest', type_name: '最长' },
            { type_id: 'cat:big-ass', type_name: '大屁股' },
            { type_id: 'cat:big-tits', type_name: '巨乳' },
            { type_id: 'cat:onlyfans', type_name: 'OnlyFans' },
            { type_id: 'cat:leaked', type_name: '泄漏' },
            { type_id: 'cat:milf', type_name: 'MILF' },
            { type_id: 'cat:asian', type_name: '亚洲' },
            { type_id: 'cat:amateur', type_name: '业余' },
            { type_id: 'cat:cosplay', type_name: 'Cosplay' },
            { type_id: 'cat:pawg', type_name: 'PAWG' },
            { type_id: 'cat:bbw', type_name: 'BBW' },
            { type_id: 'stars', type_name: '模特' },
            { type_id: 'cats', type_name: '分类' },
          ],
          filters: {
            stars: [{ key: 'star', name: '模特', value: stars.length ? stars : [{ name: '444vanessa', value: '444vanessa' }] }],
            cats: [{ key: 'cat', name: '分类', value: cats.length ? cats : [{ name: 'big ass', value: 'big-ass' }] }],
          },
        };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const filters = body.filters || body.extend || {};
        const list = await fetchParsed(listUrl(id, page, filters), parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 30, total: 30, list: list || [] };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info) {
          return { list: [{ vod_id: durl, vod_name: 'SauceSenpai', vod_play_from: '原页', vod_play_url: '原页$' + durl }] };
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
        const header = { 'User-Agent': UA, Referer: 'https://sauceplayer.co/' };
        if (id.indexOf('VOE:') === 0) {
          const url = id.slice(4);
          try {
            const r = await req.get(url, { headers: { 'User-Agent': UA, Referer: 'https://sauceplayer.co/', Range: 'bytes=0-1023' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
            if (r && (r.status === 200 || r.status === 206)) return { parse: 0, url, header };
          } catch (e) { /* 落原页 */ }
          return { parse: 0, url, header };
        }
        if (id.indexOf('FM:') === 0) return { parse: 1, url: id.slice(3), header };
        return { parse: 1, url: id, header: { 'User-Agent': UA, Referer: SITE + '/' } };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 30, total: 0, list: [] };
        const url = SITE + '/' + (page > 1 ? 'page/' + page + '/' : '') + '?s=' + encodeURIComponent(wd);
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 30, total: 30, list: list || [] };
      });
    },
  };
}
