// PimpBunny 重写版（2026-12-13）：.com 实时站，jina/dfetch 双腿取页，
// 详情现铸 get_video 真实档位，播放直连探活→中转。分类/标签筛选小卡片。
import req from '../../util/req.js';

const KEY = 'py_pimpbunny';
const NAME = 'PimpBunny';
const COM = 'https://pimpbunny.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

const CAT_CARDS = [
  ['Amateur', 'amateur'], ['Anal', 'anal'], ['Asian', 'asian'], ['BBW', 'bbw'],
  ['Big Ass', 'big-ass'], ['Big Tits', 'big-tits'], ['Blonde', 'blonde'],
  ['Blowjob', 'blowjob'], ['Brunette', 'brunette'], ['Creampie', 'creampie'],
  ['Cumshot', 'cumshot'], ['Ebony', 'ebony'], ['Gangbang', 'gangbang'],
  ['Hardcore', 'hardcore'], ['HD Videos', 'hd-videos'], ['Interracial', 'interracial'],
  ['Japanese', 'japanese'], ['Latina', 'latina'], ['Lesbian', 'lesbian'],
  ['Mature', 'mature'], ['MILF', 'milf'], ['POV', 'pov'], ['Public', 'public'],
  ['Rough Sex', 'rough-sex'], ['Solo', 'solo'], ['Step Mom', 'step-mom'],
  ['Teen', 'teen'], ['Threesome', 'threesome'], ['Vintage', 'vintage'],
].map(([n, v]) => ({ n, v }));
const TAG_CARDS = [
  ['4K', '4k'], ['Creampie', 'creampie'], ['Big Ass', 'big-ass'],
  ['Big Tits', 'big-tits'], ['Step Mom', 'step-mom'], ['Amateur', 'amateur'],
  ['Anal', 'anal'], ['Asian', 'asian'], ['MILF', 'milf'], ['POV', 'pov'],
].map(([n, v]) => ({ n, v }));

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
}

async function getPage(url) {
  const legs = [
    'https://r.jina.ai/' + url,
    'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=' + encodeURIComponent(url),
    url,
  ];
  const results = await Promise.all(legs.map(async (u) => {
    try {
      const r = await req.get(u, {
        headers: { 'User-Agent': UA, 'x-respond-with': 'html', Referer: COM + '/' },
        timeout: 25000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true,
      });
      const s = typeof r.data === 'string' ? r.data : '';
      return (r.status === 200 && s.length > 3000 && !/Just a moment|bunny-shield|Establishing a secure/.test(s.slice(0, 4000))) ? s : '';
    } catch (e) { return ''; }
  }));
  // 详情页选档位最全的一腿（jina 常只给单档，dfetch 给全档含 1440p）
  let best = ''; let bestN = -1;
  for (const s of results) {
    if (!s) continue;
    const n = parseLadder(s).length;
    if (n > bestN) { bestN = n; best = s; }
  }
  return best;
}

function parseList(html) {
  const list = []; const seen = {};
  const re = /<a[^>]+href="(?:https:\/\/pimpbunny\.com)?(\/videos\/[a-z0-9-]+\/)"[^>]*>([\s\S]{0,1500}?)<\/a>/gi;
  let m;
  while ((m = re.exec(html || '')) !== null) {
    if (seen[m[1]]) continue;
    const img = m[2].match(/<img[^>]+src="([^"]+)"[^>]*alt="([^"]*)"/i)
      || m[2].match(/<img[^>]+alt="([^"]*)"[^>]*src="([^"]+)"/i);
    if (!img) continue;
    const pic = img[1].indexOf('http') === 0 ? img[1] : img[2];
    const name = clean(img[1].indexOf('http') === 0 ? img[2] : img[1]);
    if (!name) continue;
    seen[m[1]] = 1;
    list.push({ vod_id: COM + m[1], vod_name: name, vod_pic: pic.replace(/&amp;/g, '&'), vod_remarks: '' });
  }
  return list;
}

function parseLadder(html) {
  html = String(html || '').replace(/&quot;/g, '"').replace(/\\\//g, '/');
  const out = []; const seen = {};
  const re = /(https?:\/\/pimpbunny\.com\/get_(?:video|file)\/[^\s"'<>]+?_(\d{3,4})p\.mp4[^\s"'<>]*)/gi;
  let m;
  while ((m = re.exec(html || '')) !== null) {
    const h = parseInt(m[2], 10);
    const url = m[1].replace(/&amp;/g, '&');
    if (seen[h]) continue;
    seen[h] = 1;
    out.push({ h, label: h + 'p', url });
  }
  out.sort((a, b) => b.h - a.h);
  return out;
}

async function home() {
  return {
    class: [
      { type_id: 'latest', type_name: '最新' },
      { type_id: 'popular', type_name: '热门' },
      { type_id: 'cats', type_name: '分类' },
      { type_id: 'tags', type_name: '标签' },
    ],
    filters: {
      cats: [{ key: 'sub', name: '分类', value: CAT_CARDS }],
      tags: [{ key: 'sub', name: '标签', value: TAG_CARDS }],
    },
  };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const id = String(body.id || 'latest');
  const extend = body.filters || body.extend || {};
  const sub = String(extend.sub || '');
  let url = COM + '/videos/';
  if (id === 'popular') url = COM + '/videos/?sort_by=video_viewed';
  else if (id === 'cats') url = COM + '/categories/' + (sub || CAT_CARDS[0].v) + '/';
  else if (id === 'tags') url = COM + '/tags/' + (sub || TAG_CARDS[0].v) + '/';
  if (page > 1) url += (url.indexOf('?') >= 0 ? '&' : '?') + 'page=' + page;
  const list = parseList(await getPage(url));
  return { page, pagecount: list.length ? page + 1 : page, limit: list.length, total: 0, list };
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  const raw = Array.isArray(body.id) ? body.id[0] : body.id;
  const url = t(raw);
  if (!url) return { list: [] };
  const html = await getPage(url);
  const ladder = parseLadder(html);
  const ogT = html.match(/og:title" content="([^"]+)"/);
  const ogI = html.match(/og:image" content="([^"]+)"/);
  const name = ogT ? clean(ogT[1]) : url.replace(/\/$/, '').split('/').pop().replace(/-/g, ' ');
  let eps = ladder.length
    ? ladder.map((q) => q.label + '$pb:' + url + '|' + q.label + '|' + q.url).join('#')
    : '正片$pb:' + url + '|正片|';
  let diag = '';
  try {
    const dr = await req.get(url, { headers: { 'User-Agent': UA, Referer: COM + '/' }, timeout: 15000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const dl = parseLadder(String(dr.data || ''));
    let probe = '-';
    const target = (dl[0] || ladder[0] || {}).url || '';
    if (target) {
      const pr = await req.get(target, { headers: { 'User-Agent': UA, Referer: url, Range: 'bytes=0-1023' }, timeout: 12000, responseType: 'arraybuffer', validateStatus: () => true });
      probe = pr.status;
    }
    diag = '诊断 直连页=' + dr.status + ' 长=' + String(dr.data || '').length + ' 直连档=' + dl.length + ' 中转档=' + ladder.length + ' 探活=' + probe;
  } catch (e) {
    diag = '诊断 异常 ' + String(e && e.message || e).slice(0, 40);
  }
  return {
    list: [{
      vod_id: url, vod_name: name + ' | ' + diag, vod_pic: ogI ? ogI[1].replace(/&amp;/g, '&') : '',
      vod_remarks: diag, vod_content: diag, vod_play_from: NAME, vod_play_url: eps,
    }],
  };
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  const id = String(body.id || '');
  const m = /^pb:([^|]+)\|([^|]+)\|(.*)$/.exec(id);
  const pageUrl = m ? m[1] : '';
  const label = m ? m[2] : '';
  let fileUrl = m ? m[3] : id;
  // 点播现铸同档新令牌（令牌绑出口，详情时铸的可能已过期）
  if (pageUrl) {
    // 令牌绑铸造出口：先手机直连取页现铸（手机出口令牌手机能播），
    // 直连拿不到档位再走中转页。
    let ladder = [];
    try {
      const dr = await req.get(pageUrl, { headers: { 'User-Agent': UA, Referer: COM + '/' }, timeout: 15000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
      ladder = parseLadder(String(dr.data || ''));
    } catch (e) {}
    if (!ladder.length) ladder = parseLadder(await getPage(pageUrl));
    const hit = ladder.find((q) => q.label === label) || ladder[0];
    if (hit) fileUrl = hit.url;
  }
  // 诊断坐实：App 直连页 403、探活 403，令牌绑中转出口。
  // 播放全链走中转 pbstream（同出口现铸+取流，Range 透传）。
  if (pageUrl) {
    const h = parseInt(label, 10) || 0;
    return { parse: 0, url: 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=pbstream&q=' + h + '&u=' + encodeURIComponent(pageUrl), header: { 'User-Agent': UA } };
  }
  if (!fileUrl) return { parse: 1, url: pageUrl, header: { 'User-Agent': UA, Referer: COM + '/' } };
  // 直连探活，通走直连；不通走中转
  try {
    const r = await req.get(fileUrl, {
      headers: { 'User-Agent': UA, Referer: pageUrl || COM + '/', Range: 'bytes=0-1023' },
      timeout: 12000, responseType: 'arraybuffer', validateStatus: () => true,
    });
    if (r.status === 200 || r.status === 206) {
      return { parse: 0, url: fileUrl, header: { 'User-Agent': UA, Referer: pageUrl || COM + '/' } };
    }
  } catch (e) {}
  return {
    parse: 0,
    url: 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=' + encodeURIComponent(fileUrl) + '&r=' + encodeURIComponent(pageUrl || COM + '/'),
    header: { 'User-Agent': UA },
  };
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = String(body.wd || '').trim();
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page, pagecount: page, limit: 0, total: 0, list: [] };
  const url = COM + '/search/' + encodeURIComponent(wd) + '/' + (page > 1 ? '?page=' + page : '');
  const list = parseList(await getPage(url));
  return { page, pagecount: list.length ? page + 1 : page, limit: list.length, total: 0, list };
}

export default function spider() {
  return {
    meta: { key: KEY, name: NAME, type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', home);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
    },
  };
}
