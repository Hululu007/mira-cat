// Erome (py_erome) — 2026-12-08 新增：erome.com 相册站（图片+视频相册）。
// 结构（实测）：/explore 热门、/explore/new 最新，?page=N 翻页，36 相册/页；
// 相册页 media-group 逐个媒体：视频为 <video><source src="v*.erome.com/..._<res>p.mp4" res="720">，
// 直链带 Referer 探活 206；图片为 img-front 全图。搜索 /search?q=。
// 详情按真实分辨率分线（站方给几档列几档），集为相册内视频。
// 2026-12-08 二修（用户令）：纯图片相册打不开，列表/搜索只取含视频的相册
// （卡片 album-videos 徽章计数为据，实测每卡必有徽章）；混合相册保留、详情只播视频。
// 取数：直连优先（实测 200 无墙），失败落 jina HTML 渲染，按解析结果验收。
import req from '../../util/req.js';

const KEY = 'py_erome';
const NAME = 'Erome';
const SITE = 'https://www.erome.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const CATS = [
  ['hot', '热门'],
  ['new', '最新'],
];

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}
function enc(s) { return encodeURIComponent(s); }

async function fetchText(url, referer, jinaHtml) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 20000, responseType: 'text' });
  return typeof r === 'string' ? r : t(r && r.data != null ? r.data : r);
}

async function fetchParsed(url, parser) {
  const legs = [
    () => fetchText(url, SITE + '/'),
    () => fetchText('https://r.jina.ai/' + url, '', true),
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
  const blocks = String(html || '').split(/album-link" href="https:\/\/www\.erome\.com\/a\//i);
  for (let i = 1; i < blocks.length; i++) {
    const b = blocks[i];
    const idM = b.match(/^([A-Za-z0-9]+)"/);
    if (!idM) continue;
    const id = idM[1];
    if (seen[id]) continue;
    seen[id] = 1;
    const imgM = b.match(/<img[^>]+alt="([^"]*)"[^>]+src="([^"]+)"/i) || b.match(/<img[^>]+src="([^"]+)"[^>]+alt="([^"]*)"/i);
    let title = '';
    let pic = '';
    if (imgM) {
      if (/^https?:/i.test(imgM[1])) { pic = imgM[1]; title = imgM[2]; }
      else { title = imgM[1]; pic = imgM[2]; }
    }
    title = clean(title).replace(/\s+#[A-Za-z0-9]+$/, '');
    const vids = (b.match(/album-videos[\s\S]{0,240}?(\d+)\s*</i) || [])[1];
    const imgs = (b.match(/album-images[\s\S]{0,240}?(\d+)\s*</i) || [])[1];
    // 纯图片相册过滤：有图片徽章且无视频徽章（或视频数为 0）→ 不进列表
    const vCount = vids ? parseInt(vids, 10) : 0;
    if (imgs && !(vCount > 0)) continue;
    const remarks = [vids ? ('视频' + vids) : '', imgs ? ('图片' + imgs) : ''].filter(Boolean).join(' · ');
    list.push({
      vod_id: SITE + '/a/' + id,
      vod_name: title || ('Erome ' + id),
      vod_pic: pic.replace(/&amp;/g, '&'),
      vod_remarks: remarks,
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

async function init() { return {}; }

async function home() {
  return { class: CATS.map((c) => ({ type_id: c[0], type_name: c[1] })), filters: {} };
}

async function homeVod() {
  const r = await fetchParsed(SITE + '/explore', parseCards);
  return { list: (r.parsed || []).slice(0, 24) };
}

async function category(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const id = t(body.id);
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const base = id === 'new' ? SITE + '/explore/new' : SITE + '/explore';
  const url = base + (page > 1 ? '?page=' + page : '');
  const r = await fetchParsed(url, parseCards);
  const list = r.parsed || [];
  let pc = parsePagecount(r.html || '');
  if (list.length >= 24 && pc <= page) pc = page + 1;
  return { page, pagecount: pc, limit: 24, total: list.length, list };
}

async function search(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const kw = t(body.wd);
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!kw) return { page, pagecount: 1, limit: 24, total: 0, list: [] };
  const url = SITE + '/search?q=' + enc(kw) + (page > 1 ? '&page=' + page : '');
  const r = await fetchParsed(url, parseCards);
  const list = r.parsed || [];
  return { page, pagecount: parsePagecount(r.html || ''), limit: 24, total: list.length, list };
}

function parseAlbum(html) {
  const groups = [];
  const parts = String(html || '').split(/<div class="media-group"/i);
  for (let i = 1; i < parts.length; i++) {
    const b = parts[i];
    const srcs = [];
    const sre = /<source src="([^"]+\.mp4[^"]*)"[^>]*>/gi;
    let sm;
    while ((sm = sre.exec(b)) !== null) {
      const resM = sm[0].match(/res="(\d+)"/i) || sm[1].match(/_(\d+)p\.mp4/i);
      srcs.push({ res: resM ? parseInt(resM[1], 10) : 0, url: sm[1].replace(/&amp;/g, '&') });
    }
    if (srcs.length) {
      srcs.sort((a, b2) => b2.res - a.res);
      const poster = ((b.match(/poster="([^"]+)"/i) || [])[1] || '').replace(/&amp;/g, '&');
      const dur = ((b.match(/class="duration"[^>]*>([^<]+)</i) || [])[1] || '').trim();
      groups.push({ type: 'video', sources: srcs, poster, dur });
      continue;
    }
    const imgM = b.match(/class="img-front" src="([^"]+)"/i) || b.match(/<img[^>]+src="(https:\/\/s\d+\.erome\.com[^"]+)"/i);
    if (imgM) groups.push({ type: 'image', url: imgM[1].replace(/&amp;/g, '&') });
  }
  return groups;
}

async function detail(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const durl = t(body.id);
  const idM = durl.match(/\/a\/([A-Za-z0-9]+)/);
  const aid = idM ? idM[1] : '';
  const url = aid ? SITE + '/a/' + aid : durl;
  const r = await fetchParsed(url, parseAlbum);
  const html = r.html || '';
  const groups = r.parsed || [];
  const titleM = html.match(/<title>([^<]+)<\/title>/i);
  const name = clean(titleM ? titleM[1] : '').replace(/\s*-\s*Porn Videos & Photos\s*-\s*EroMe.*$/i, '').replace(/\s*-\s*EroMe.*$/i, '') || ('Erome ' + aid);
  const userM = html.match(/href="https:\/\/www\.erome\.com\/([A-Za-z0-9_.-]+)\?t=posts"/i);
  const uploader = userM ? userM[1] : '';
  const videos = groups.filter((g) => g.type === 'video');
  const images = groups.filter((g) => g.type === 'image');
  const pic = (images[0] && images[0].url) || (videos[0] && videos[0].poster) || '';

  const lines = [];
  const urls = [];
  if (videos.length) {
    const resSet = {};
    videos.forEach((v) => v.sources.forEach((s) => { if (s.res) resSet[s.res] = 1; }));
    const ress = Object.keys(resSet).map((x) => parseInt(x, 10)).sort((a, b) => b - a);
    const pick = (v, res) => {
      const exact = v.sources.find((s) => s.res === res);
      if (exact) return exact.url;
      const lower = v.sources.filter((s) => s.res && s.res < res).sort((a, b) => b.res - a.res)[0];
      return (lower || v.sources[0]).url;
    };
    if (ress.length) {
      ress.forEach((res) => {
        lines.push(res + 'p');
        urls.push(videos.map((v, i) => ('视频' + (i + 1) + (v.dur ? ' ' + v.dur : '')) + '$' + pick(v, res)).join('#'));
      });
    } else {
      lines.push('播放');
      urls.push(videos.map((v, i) => ('视频' + (i + 1)) + '$' + v.sources[0].url).join('#'));
    }
  }
  if (!lines.length) { lines.push('网页查看'); urls.push('打开相册$' + url); }

  const vod = {
    vod_id: url,
    vod_name: name,
    vod_pic: pic,
    vod_remarks: '视频' + videos.length + ' · 图片' + images.length,
    vod_year: '',
    vod_class: '',
    vod_actor: uploader,
    vod_director: '',
    vod_content: name + (uploader ? (' 上传者：' + uploader) : '') + '（视频' + videos.length + ' 个，图片' + images.length + ' 张）',
    vod_play_from: lines.join('$$$'),
    vod_play_url: urls.join('$$$'),
  };
  return { list: [vod] };
}

async function play(reqIn) {
  const body = (reqIn && reqIn.body) || {};
  const id = t(body.id);
  const header = { 'User-Agent': UA, 'Referer': SITE + '/' };
  if (/\.mp4(\?|$)/i.test(id)) return { parse: 0, url: id, header };
  if (/erome\.com\/a\//i.test(id)) return { parse: 1, url: id, header };
  return { parse: 0, url: id, header };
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
