// TwiXive (py_twixive) — 2026-12-26 新增：twixive.net X(Twitter) 動画保存ランキング。
// 实测：/ranking/24h、/ranking/3days、/ranking/7days、/new、/trend/videos
// 均 SSR 200，RSC payload 内 initialData.items 50 条/页，含 video.twimg.com
// 直链 mp4（带真实宽高）、pbs.twimg.com 封面、author username/name。
// mp4 直链探活 200，播放直回真实线路（分辨率按宽高小边标）。
// 站方无搜索页，search 按用户名走 /user/<kw>。
import req from '../../util/req.js';

const KEY = 'py_twixive';
const NAME = 'TwiXive';
const SITE = 'https://twixive.net';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const CATS = [
  ['ranking/24h', '24小时排行'],
  ['ranking/3days', '3日排行'],
  ['ranking/7days', '7日排行'],
  ['new', '最新保存'],
  ['trend/videos', '趋势视频'],
];

const INFO = new Map();
function t(v) { return String(v == null ? '' : v).trim(); }

async function fetchText(url) {
  const r = await req.get(url, {
    headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*;q=0.8', 'Referer': SITE + '/' },
    timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true,
  });
  return typeof r.data === 'string' ? r.data : t(r.data);
}

function parseItems(html) {
  const list = [];
  const seen = {};
  const re = /\\"video\\":\{\\"id\\":\\"(\d+)\\",\\"postId\\":\\"(\d+)\\",\\"url\\":\\"([^"]+)\\",\\"thumbnail\\":\\"([^"]+)\\",\\"width\\":(\d+),\\"height\\":(\d+),\\"createdAt\\":\\"([^"]*)\\",\\"author\\":\{\\"id\\":\\"(\d+)\\",\\"username\\":\\"([^"]*)\\",\\"name\\":\\"((?:[^"\\]|\\.)*)\\"/g;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const vid = m[1];
    if (seen[vid]) continue;
    seen[vid] = 1;
    const url = m[3].replace(/\\\//g, '/');
    const thumb = m[4].replace(/\\\//g, '/');
    const w = parseInt(m[5], 10) || 0;
    const h = parseInt(m[6], 10) || 0;
    const user = m[9];
    let aname = m[10];
    try { aname = JSON.parse('"' + aname + '"'); } catch (e) {}
    const res = Math.min(w, h) || h || w;
    INFO.set(vid, { u: url, p: thumb, a: user, n: aname, w, h, d: m[7] });
    if (INFO.size > 500) INFO.delete(INFO.keys().next().value);
    list.push({
      vod_id: vid,
      vod_name: '@' + user,
      vod_pic: thumb,
      vod_remarks: res ? res + 'p' : '',
      type_name: 'TwiXive',
    });
  }
  return list;
}

async function init() { return {}; }
async function home() {
  return { class: CATS.map((c) => ({ type_id: c[0], type_name: c[1] })), filters: {} };
}
async function homeVod() {
  const html = await fetchText(SITE + '/ranking/24h').catch(() => '');
  return { list: parseItems(html).slice(0, 24) };
}
async function category(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const id = t(body.id) || 'ranking/24h';
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (page > 1) return { page, pagecount: 1, limit: 50, total: 0, list: [] };
  const html = await fetchText(SITE + '/' + id.replace(/^\/+/, '')).catch(() => '');
  const list = parseItems(html);
  return { page, pagecount: 1, limit: 50, total: list.length, list };
}
async function search(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const kw = t(body.wd).replace(/^@/, '');
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!kw || page > 1) return { page, pagecount: 1, limit: 50, total: 0, list: [] };
  const html = await fetchText(SITE + '/user/' + encodeURIComponent(kw)).catch(() => '');
  const list = parseItems(html);
  return { page, pagecount: 1, limit: 50, total: list.length, list };
}
async function detail(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const id = t(body.id);
  let info = INFO.get(id) || {};
  if (!info.u) {
    for (const c of CATS) {
      const html = await fetchText(SITE + '/' + c[0]).catch(() => '');
      parseItems(html);
      if (INFO.get(id)) { info = INFO.get(id); break; }
    }
  }
  const res = Math.min(info.w || 0, info.h || 0) || info.h || info.w || 0;
  const line = res ? res + 'p' : 'MP4';
  return {
    list: [{
      vod_id: id,
      vod_name: info.a ? '@' + info.a : 'TwiXive',
      vod_pic: info.p || '',
      vod_remarks: t(info.d).slice(0, 16),
      vod_content: '作者 @' + (info.a || '') + '，' + (info.w || '') + 'x' + (info.h || ''),
      vod_actor: info.a ? '@' + info.a : '',
      vod_play_from: 'TwiXive',
      vod_play_url: line + '$' + (info.u || ''),
    }],
  };
}
async function play(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const id = t(body.id);
  return { parse: 0, url: id, header: { 'User-Agent': UA, 'Referer': SITE + '/' } };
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
