import req from '../../util/req.js';

// OnlyChicksHub (py_onlychickshub) — onlychickshub.com（community-api JSON）
// 2026-12-08 新增：最新 + 分类/模特筛选卡（API 现取）；
// 播放链：详情 server1（vidaraa.cc/v/<code>）→ POST /api/stream 现铸 HLS 主单，真实档位分线。

const SITE = 'https://onlychickshub.com';
const API = SITE + '/community-api';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) { return t(s).replace(/\s+/g, ' '); }
async function fetchJson(url) {
  const legs = [
    () => req.get(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, timeout: 20000, responseType: 'text' }),
    () => req.get(DFETCH + encodeURIComponent(url), { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text' }),
  ];
  for (const leg of legs) {
    try {
      const r = await leg();
      const j = JSON.parse(typeof r === 'string' ? r : String((r && r.data) || ''));
      if (j && j.ok) return j;
    } catch (e) { /* 下一腿 */ }
  }
  return null;
}
function toCards(videos) {
  return (videos || []).map((v) => ({
    vod_id: String(v.id),
    vod_name: clean(v.title),
    vod_pic: t(v.thumbnail),
    vod_remarks: t(v.model),
  })).filter((x) => x.vod_name);
}
let taxCache = null;
async function loadTaxonomy() {
  if (taxCache && Date.now() - taxCache.ts < 600000) return taxCache.data;
  const j = await fetchJson(API + '/categories');
  const cats = (j && j.categories || []).map((c) => ({ name: clean(c.name), value: clean(c.name) }));
  const vj = await fetchJson(API + '/videos?page=1');
  const models = [...new Set(((vj && vj.videos) || []).map((v) => clean(v.model)).filter(Boolean))].map((n) => ({ name: n, value: n }));
  taxCache = { ts: Date.now(), data: { cats, models } };
  return taxCache.data;
}
async function mintLines(serverUrl) {
  const lines = [];
  const code = (String(serverUrl || '').match(/\/v\/([A-Za-z0-9]+)/) || [])[1] || '';
  if (!code) return lines;
  let origin = 'https://vidaraa.cc';
  try { origin = new URL(serverUrl).origin; } catch (e) { /* ignore */ }
  let master = '';
  try {
    const r = await req.post(origin + '/api/stream', { filecode: code, device: 'mobile', codecs: [] }, {
      headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Referer: origin + '/e/' + code }, timeout: 15000, responseType: 'text',
    });
    const j = JSON.parse(typeof r === 'string' ? r : String((r && r.data) || ''));
    master = t(j && j.streaming_url);
  } catch (e) { master = ''; }
  if (!master) return lines;
  try {
    const mr = await req.get(master, { headers: { 'User-Agent': UA, Referer: origin + '/' }, timeout: 10000, responseType: 'text', validateStatus: () => true });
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
        for (const v of use) lines.push([v.h ? v.h + 'p' : 'HLS', v.url]);
      } else lines.push(['HLS', master]);
    }
  } catch (e) { /* 主单探活失败 */ }
  if (!lines.length) lines.push(['HLS', master]);
  return lines;
}

export default function createSpider() {
  return {
    meta: { key: 'py_onlychickshub', name: 'OnlyChicksHub', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const tax = await loadTaxonomy();
        return {
          class: [
            { type_id: 'latest', type_name: '最新' },
            { type_id: 'cats', type_name: '分类' },
            { type_id: 'models', type_name: '模特' },
          ],
          filters: {
            cats: [{ key: 'cat', name: '分类', value: tax.cats.length ? tax.cats : [{ name: 'Amateur', value: 'Amateur' }] }],
            models: [{ key: 'model', name: '模特', value: tax.models.length ? tax.models : [{ name: 'JackAndJill', value: 'JackAndJill' }] }],
          },
        };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const filters = body.filters || body.extend || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        let url = API + '/videos?page=' + page;
        if (id === 'cats' && t(filters.cat)) url += '&category=' + encodeURIComponent(t(filters.cat));
        if (id === 'models' && t(filters.model)) url += '&model=' + encodeURIComponent(t(filters.model));
        const j = await fetchJson(url);
        const list = toCards(j && j.videos);
        return { page, pagecount: list.length ? page + 1 : page, limit: 24, total: 24, list };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const vid = String(body.id || '');
        const j = await fetchJson(API + '/videos/' + encodeURIComponent(vid));
        const v = j && j.video;
        if (!v) {
          return { list: [{ vod_id: vid, vod_name: 'OnlyChicksHub', vod_play_from: '原页', vod_play_url: '原页$' + SITE + '/video/' + vid }] };
        }
        let lines = await mintLines(v.server1);
        if (!lines.length && v.server2) lines = await mintLines(v.server2);
        if (!lines.length) lines.push(['原页', SITE + '/video/' + vid]);
        return {
          list: [{
            vod_id: vid,
            vod_name: clean(v.title),
            vod_pic: t(v.thumbnail),
            vod_play_from: lines.map((l) => l[0]).join('$$$'),
            vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$'),
          }],
        };
      });
      fastify.post('/play', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || '');
        const header = { 'User-Agent': UA, Referer: 'https://vidaraa.cc/' };
        if (/\.m3u8|\.mp4/.test(id)) return { parse: 0, url: id, header };
        return { parse: 1, url: id, header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 24, total: 0, list: [] };
        const j = await fetchJson(API + '/videos?page=' + page + '&search=' + encodeURIComponent(wd));
        const list = toCards(j && j.videos);
        return { page, pagecount: list.length ? page + 1 : page, limit: 24, total: 24, list };
      });
    },
  };
}
