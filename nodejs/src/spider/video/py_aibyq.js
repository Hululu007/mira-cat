import req from '../../util/req.js';

// AI不用钱 (py_aibyq) — oandandfor.aibyq.cc（MacCMS AI 成人短剧站）
// 2026-12-08 新增：分类现取侧栏 /aidj/<slug>/；详情集数 /play/<id>-<sid>-<nid>/；
// 播放走站内 huangguo.php 接口铸代理 HLS（ac=play → ac=media），点播现铸。

const SITE = 'https://oandandfor.aibyq.cc';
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
    () => fetchOnce(url, SITE + '/home/'),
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
  const re = /<a[^>]+href="(\/detail\/\d+\/)\s*"[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = SITE + m[1];
    if (seen[id]) continue;
    const win = html.slice(Math.max(0, m.index - 200), m.index + 1400);
    const title = clean((m[0].match(/title="([^"]+)"/i) || [])[1] || (win.match(/<img[^>]+alt="([^"]+)"/i) || [])[1] || (win.match(/<h\d[^>]*>([^<]+)</i) || [])[1] || '');
    if (!title) continue;
    const pic = (win.match(/data-(?:original|src|lazy)="([^"]+)"/i) || win.match(/<img[^>]+src="(https:[^"]+)"/i) || [])[1] || '';
    seen[id] = true;
    list.push({ vod_id: id, vod_name: title, vod_pic: absUrl(pic), vod_remarks: '' });
  }
  return list;
}
function parseCats(html) {
  const out = [];
  const seen = {};
  const re = /href="(\/aidj\/[^"]+)"[^>]*>[\s\S]{0,120}?<span>([^<]{1,16})<\/span>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    out.push({ type_id: m[1], type_name: clean(m[2]) });
  }
  return out;
}
let catCache = null;
async function loadCats() {
  if (catCache && Date.now() - catCache.ts < 600000) return catCache.data;
  const cats = await fetchParsed(SITE + '/home/', parseCats);
  catCache = { ts: Date.now(), data: cats && cats.length ? cats : [
    { type_id: '/aidj/AIchengrenduanju/', type_name: 'AI成人短剧' },
    { type_id: '/aidj/AIchengrenmanju/', type_name: 'AI成人漫剧' },
    { type_id: '/aidj/AIhuanlian/', type_name: 'AI换脸' },
    { type_id: '/aidj/AImogai/', type_name: 'AI魔改' },
  ] };
  return catCache.data;
}
async function mintPlay(playPath) {
  const html = await fetchParsed(SITE + playPath, (h) => (h.indexOf('player_data') >= 0 ? h : null));
  if (!html) return '';
  const pd = (html.match(/player_data\s*=\s*(\{[^}]+\})/) || [])[1] || '';
  let info = null;
  try { info = JSON.parse(pd); } catch (e) { info = null; }
  if (!info) return '';
  let url = String(info.url || '');
  if (info.encrypt == '1') url = unescape(url);
  else if (info.encrypt == '2') { try { url = unescape(atob(url)); } catch (e) { /* ignore */ } }
  const mm = url.match(/^(\d+)\|(\d+)$/);
  if (!mm) return /^https?:\/\//.test(url) ? url : '';
  const api = SITE + '/huangguo.php?ac=play&id=' + mm[1] + '&ep=' + mm[2] + '&_=' + Date.now();
  const legs = [
    () => req.get(api, { headers: { 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest', Referer: SITE + '/static/player/huangguo.html' }, timeout: 15000, responseType: 'text', validateStatus: () => true }),
    () => req.get(DFETCH + encodeURIComponent(api), { headers: { 'User-Agent': UA }, timeout: 15000, responseType: 'text', validateStatus: () => true }),
  ];
  for (const leg of legs) {
    try {
      const r = await leg();
      const j = JSON.parse(typeof r === 'string' ? r : String((r && r.data) || ''));
      if (j && j.code == 1 && j.url) return absUrl(j.url);
    } catch (e) { /* 下一腿 */ }
  }
  return '';
}

export default function createSpider() {
  return {
    meta: { key: 'py_aibyq', name: 'AI不用钱', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const cats = await loadCats();
        return { class: [{ type_id: 'latest', type_name: '最新' }].concat(cats), filters: {} };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const url = id === 'latest'
          ? SITE + '/home/' + (page > 1 ? 'page/' + page + '/' : '')
          : SITE + id + 'page/' + page + '/';
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 40, total: 40, list: list || [] };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const html = await fetchParsed(durl, (h) => (h.indexOf('/play/') >= 0 ? h : null));
        if (!html) {
          return { list: [{ vod_id: durl, vod_name: 'AI不用钱', vod_play_from: '原页', vod_play_url: '原页$' + durl }] };
        }
        const title = clean((html.match(/og:title" content="([^"]+)"/i) || [])[1] || (html.match(/<title>([^<]+)/i) || [])[1] || 'AI不用钱');
        const pic = absUrl((html.match(/og:image" content="([^"]+)"/i) || [])[1] || '');
        const vid = (durl.match(/\/detail\/(\d+)\//) || [])[1] || '';
        const eps = [...new Set([...html.matchAll(new RegExp('href="(/play/' + vid + '-[^"]+)"', 'g'))].map((x) => x[1]))];
        const lines = eps.length ? eps.map((p, i) => ['第' + (i + 1) + '集', 'PLAY:' + p]) : [['原页', durl]];
        return {
          list: [{
            vod_id: durl,
            vod_name: title,
            vod_pic: pic,
            vod_play_from: lines.map((l) => l[0]).join('$$$'),
            vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$'),
          }],
        };
      });
      fastify.post('/play', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || '');
        const header = { 'User-Agent': UA, Referer: SITE + '/' };
        if (id.indexOf('PLAY:') === 0) {
          const u = await mintPlay(id.slice(5));
          if (u) return { parse: 0, url: u, header };
          return { parse: 1, url: SITE + id.slice(5), header };
        }
        if (/\.m3u8|huangguo\.php/.test(id)) return { parse: 0, url: id, header };
        return { parse: 1, url: id, header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 40, total: 0, list: [] };
        const url = SITE + '/search/------------' + encodeURIComponent(wd) + '-/' + (page > 1 ? 'page/' + page + '/' : '');
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 40, total: 40, list: list || [] };
      });
    },
  };
}
