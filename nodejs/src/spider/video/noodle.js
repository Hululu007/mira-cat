// NoodleMagazine - CatPawOpen JS Spider
// 站：https://noodlemagazine.com/（视频搜索聚合站）
// 已实测（2026-10-28）：
// - 首页列表：<div class="item" data-video-title-base="..."> 内
//   <a href="/watch/{owner}_{id}">，封面 <img data-src="...preview_320.jpg">；
//   首页导航只有范围切换：/home（最新）、/home?range=week（本周）、/home?range=month（本月），
//   无传统分类，故分类只给这三档，不猜标签分类。
// - 搜索：/video/{kw}（实测出 24 条 /watch/ 链接）。
// - 详情：/watch/{owner}_{id} 页含 <title data-video-title-base>、og:image（preview_800.jpg）
//   与 /videofile/{owner}_{id}.mp4（301 跳到 CDN vid_360p.mp4，带时效 token，
//   详情时现取现用，播放器跟随重定向即可）；另有 720p/480p/240p 变体但页内只给
//   videofile 入口，故只返回 videofile 一条线。
// 2026-10-29 封面修复（只动封面提取，翻页/详情/播放逻辑未动）：
// 新收录/探索全灭、实时少数坏的根因是 data-src 里的 HTML 实体 &amp; 未解码——
// img.pvvstream.pro 预览 URL 的 query 参数被 &amp; 拆散（如 tkn 变成 amp;tkn），
// 浏览器解析 HTML 时会自动还原所以浏览器里正常，但 App 直接拿原值请求会 403；
// 解码后实测 200 image/jpeg（与 Referer 无关）。cdn2 preview_320.jpg 直链不受影响。
// 另：实时里 3 条 VK 原图本身已死（上游 404，代理只回 575-790B 占位 PNG，详情页
// og:image 同样占位），任何渠道都无真封面，属片源问题、代码修不出来，如实保留。
import req from '../../util/req.js';

const KEY = 'py_noodle';
const NAME = 'NoodleMagazine';
const HOST = 'https://noodlemagazine.com/';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function H(referer) {
  return { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9', 'Referer': referer || HOST };
}
let DIAG = '';
async function getText(url, referer) {
  const t0 = Date.now();
  try {
    const res = await req.get(url, { headers: H(referer), timeout: 8000, maxRedirects: 10 });
    const data = (res && res.data !== undefined) ? res.data : res;
    const txt = String(data || '');
    DIAG += '直连:' + (res && res.status) + '/' + txt.length + '字/' + parseList(txt).length + '卡/' + (Date.now() - t0) + 'ms ';
    return txt;
  } catch (e) {
    DIAG += '直连:异常' + ((e && e.response && e.response.status) || (e && e.message) || '') + '/' + (Date.now() - t0) + 'ms ';
    return '';
  }
}
// 2026-10-29：与 javneon 同因——浏览器与本机都能抓、唯独 App 内列表为空，
// 疑为站方按客户端指纹拦 App 请求；中转 Worker（用户 CF 自建，
// 部署后地址 https://html-relay.li768435813.workers.dev/，代码见 fix15/html-relay-worker.js）
// 在 CF 边缘替 App 抓一次。策略：直连优先、解析为空才走中转；中转未部署时行为与原来一致。
const RELAY = 'https://html-relay.li768435813.workers.dev/';
async function fetchViaRelay(url, referer) {
  const t0 = Date.now();
  try {
    const res = await req.get(RELAY + '?url=' + encodeURIComponent(url), { headers: H(referer), timeout: 20000, maxRedirects: 10 });
    const data = (res && res.data !== undefined) ? res.data : res;
    const txt = String(data || '');
    DIAG += '中转:' + (res && res.status) + '/' + txt.length + '字/' + parseList(txt).length + '卡/' + (Date.now() - t0) + 'ms ';
    return txt;
  } catch (e) {
    DIAG += '中转:异常' + ((e && e.response && e.response.status) || (e && e.message) || '') + '/' + (Date.now() - t0) + 'ms ';
    return '';
  }
}
// 2026-12-06：站方上了 Cloudflare 验证，直连回验证页（或挂到超时把 App 预算吃光，
// 中转轮不到），中转实测 6/6 通（约 1.2s、24 条）。改中转优先：中转→中转重试→直连兜底。
// 2026-12-06 二修：真机诊断卡显示 html-relay 中转回 403——CF 按 Worker 出口 colo 拦，
// VM 所在 colo 通、手机所在 colo 被拦。改走 Vercel 出口中转（f4-sess /api/dfetch，
// 出口固定，VM 实测 GET 24 条 + POST 翻页 24 条新内容全通）为第一腿，
// html-relay 降为第二腿，直连兜底。
const VRELAY = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';
async function fetchViaVercel(url, referer) {
  const t0 = Date.now();
  try {
    const res = await req.get(VRELAY + encodeURIComponent(url), { headers: H(referer), timeout: 20000, maxRedirects: 10 });
    const data = (res && res.data !== undefined) ? res.data : res;
    const txt = String(data || '');
    DIAG += 'V中转:' + (res && res.status) + '/' + txt.length + '字/' + parseList(txt).length + '卡/' + (Date.now() - t0) + 'ms ';
    return txt;
  } catch (e) {
    DIAG += 'V中转:异常' + ((e && e.response && e.response.status) || (e && e.message) || '') + '/' + (Date.now() - t0) + 'ms ';
    return '';
  }
}
async function listSmart(url, referer) {
  let vh = await fetchViaVercel(url, referer);
  let list = parseList(vh);
  if (!list.length) {
    vh = await fetchViaVercel(url, referer);
    list = parseList(vh);
  }
  if (list.length) return { list, html: vh };
  let rh = await fetchViaRelay(url, referer);
  list = parseList(rh);
  if (!list.length) {
    rh = await fetchViaRelay(url, referer);
    list = parseList(rh);
  }
  if (list.length) return { list, html: rh };
  const html = await getText(url, referer);
  return { list: parseList(html), html };
}
function stripTags(s) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}
// HTML 属性值里的实体必须还原，否则带 query 参数的图片 URL 会被 &amp; 拆散而 403。
function decodeEntities(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
function parseList(html) {
  const items = [];
  const seen = new Set();
  const chunks = String(html).split('<div class="item"');
  for (let i = 1; i < chunks.length; i++) {
    const blk = chunks[i].slice(0, 4000);
    const am = blk.match(/<a href="(\/watch\/[^"]+)"[^>]*>/i);
    if (!am) continue;
    const url = HOST.replace(/\/$/, '') + am[1];
    if (seen.has(url)) continue;
    const tm = blk.match(/data-video-title-base="([^"]+)"/i);
    const title = tm ? stripTags(tm[1]) : '';
    if (!title || title.length < 2) continue;
    const pm = blk.match(/data-src="(https?:[^"]+preview_320\.jpg[^"]*)"/i) || blk.match(/data-src="(https?:[^"]+)"/i);
    seen.add(url);
    items.push({ vod_id: url, vod_name: title, vod_pic: pm ? decodeEntities(pm[1]) : '' });
    if (items.length >= 24) break;
  }
  return items;
}
async function init() { return {}; }
// 2026-10-29：分类实测——range=month 与 home 返回完全相同的 24 条（站方忽略 month），
// 故删掉“本月热门”这个重复分类；其余 6 档（day/week/recent/explore/now/热门趋势）
// 逐个验过、各 24 条（explore 首屏 48 条）且互不重复。
// 翻页实测——站方“加载更多”不是 GET 翻页：GET 带 ?page= 参数永远返回第 1 页，
// 真机制是 POST 到当前页（站方自己的 popular_index.js）：body 带原查询参数 +
// p=页码（从 0 起）+ csrfmiddlewaretoken（取自首页隐藏 input）。
// 之前 category 固定 pagecount=1，App 根本不请求第 2 页——这就是“无法加载更多”的原因。
function parseCsrf(html) {
  const m = html.match(/name="csrfmiddlewaretoken"[^>]*value="([^"]+)"/i)
    || html.match(/value="([^"]+)"[^>]*name="csrfmiddlewaretoken"/i);
  return m ? m[1] : '';
}
function pageForm(tid, page, token) {
  const q = (tid.split('?')[1] || '');
  const parts = q.split('&').filter(s => s && !/^p=/i.test(s) && !/^csrfmiddlewaretoken=/i.test(s));
  parts.push('p=' + (page - 1));
  if (token) parts.push('csrfmiddlewaretoken=' + encodeURIComponent(token));
  return parts.join('&');
}
// 2026-10-29 翻页根因补记：站方是 Django，POST 翻页必须带 GET 时种下的
// csrftoken cookie，否则 nginx 直接 403（本机实测：无 cookie 403、有 cookie 200
// 且三类分类——range=week、now、popular/trending——全部返回第 2 页新内容）。
// 旧代码 POST 不带任何 cookie，故永远 403、永远空——这就是“无法加载更多”的真因，
// 与 pagecount 无关。token 与 cookie 必须取自同一次 GET；中转路径下 Worker 会把
// 源站 Set-Cookie 透传回 x-set-cookie（见 html-relay-worker.js 职能三），
// 蜘蛛读 x-set-cookie 与 set-cookie 两路，再以 Cookie / X-Cookie 双头带回。
function parseSetCookie(headers) {
  if (!headers) return '';
  const raw = headers['set-cookie'] || headers['Set-Cookie'] || headers['x-set-cookie'] || headers['X-Set-Cookie'];
  const arr = Array.isArray(raw) ? raw : (raw ? [raw] : []);
  const pairs = [];
  for (const c of arr) {
    for (const part of String(c).split(';;')) {
      const nv = part.split(';')[0].trim();
      if (nv && nv.includes('=')) pairs.push(nv);
    }
  }
  return [...new Set(pairs)].join('; ');
}
async function getWithCookies(url, referer) {
  try {
    const res = await req.get(url, { headers: H(referer), timeout: 20000, maxRedirects: 10 });
    const data = (res && res.data !== undefined) ? res.data : res;
    return { html: String(data || ''), cookie: parseSetCookie(res && res.headers) };
  } catch { return { html: '', cookie: '' }; }
}
async function relayGetFull(url, referer) {
  try {
    const res = await req.get(RELAY + '?url=' + encodeURIComponent(url), { headers: H(referer), timeout: 20000, maxRedirects: 10 });
    const data = (res && res.data !== undefined) ? res.data : res;
    return { html: String(data || ''), cookie: parseSetCookie(res && res.headers) };
  } catch { return { html: '', cookie: '' }; }
}
async function vGetFull(url, referer) {
  try {
    const res = await req.get(VRELAY + encodeURIComponent(url), { headers: H(referer), timeout: 20000, maxRedirects: 10 });
    const data = (res && res.data !== undefined) ? res.data : res;
    return { html: String(data || ''), cookie: parseSetCookie(res && res.headers) };
  } catch { return { html: '', cookie: '' }; }
}
async function postWithCookie(url, form, cookie, referer) {
  try {
    const headers = { ...H(referer), 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
    if (cookie) headers['Cookie'] = cookie;
    const res = await req.post(url, form, { headers, timeout: 20000, maxRedirects: 10 });
    const data = (res && res.data !== undefined) ? res.data : res;
    return String(data || '');
  } catch { return ''; }
}
async function relayPostFull(url, form, cookie, referer) {
  try {
    const headers = { ...H(referer), 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
    if (cookie) { headers['Cookie'] = cookie; headers['X-Cookie'] = cookie; }
    const res = await req.post(RELAY + '?url=' + encodeURIComponent(url), form, { headers, timeout: 20000, maxRedirects: 10 });
    const data = (res && res.data !== undefined) ? res.data : res;
    return String(data || '');
  } catch { return ''; }
}
async function vPostFull(url, form, cookie, referer) {
  try {
    const headers = { ...H(referer), 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
    if (cookie) { headers['Cookie'] = cookie; headers['X-Cookie'] = cookie; }
    const res = await req.post(VRELAY + encodeURIComponent(url), form, { headers, timeout: 20000, maxRedirects: 10 });
    const data = (res && res.data !== undefined) ? res.data : res;
    return String(data || '');
  } catch { return ''; }
}
async function home() {
  DIAG = '';
  const { list } = await listSmart(HOST + 'home', HOST);
  return {
    class: [
      { type_id: 'home', type_name: '最新' },
      { type_id: 'home?range=day', type_name: '今日热门' },
      { type_id: 'home?range=week', type_name: '本周热门' },
      { type_id: 'home?range=recent', type_name: '新收录' },
      { type_id: 'home?range=explore', type_name: '探索' },
      { type_id: 'now', type_name: '实时' },
      { type_id: 'popular/trending', type_name: '趋势榜' },
    ],
    filters: {},
    list,
  };
}
async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = String(body.id || 'home');
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const url = HOST + tid;
  if (page <= 1) {
    DIAG = '';
    const { list } = await listSmart(url, HOST);
    if (!list.length) {
      return { page: 1, pagecount: 1, limit: 24, total: 1, list: [{ vod_id: 'diag', vod_name: '诊断（截图发我）', vod_pic: '', vod_remarks: DIAG }] };
    }
    // total 必须给一个“远大于已加载”的数：旧代码 total=list.length（24）会让
    // App 认为已加载全部、不再请求第 2 页；limit 改为真实页大小 24。
    return { page: 1, pagecount: 9999, limit: 24, total: list.length ? 999999 : 0, list };
  }
  // 第 2 页起：Vercel 中转 GET 先行同取 csrf token 与 cookie（x-set-cookie 透传，
  // 2026-12-06 实测 POST 回 24 条新内容），Vercel POST 先行；html-relay 与直连兜底。
  let base = await vGetFull(url, HOST);
  if (!parseList(base.html).length) {
    const rb = await relayGetFull(url, HOST);
    if (parseList(rb.html).length) base = rb;
  }
  if (!parseList(base.html).length) {
    const db = await getWithCookies(url, HOST);
    if (parseList(db.html).length) base = db;
  }
  const token = parseCsrf(base.html);
  const form = pageForm(tid, page, token);
  let html = await vPostFull(url, form, base.cookie, HOST);
  let list = parseList(html);
  if (!list.length) {
    html = await relayPostFull(url, form, base.cookie, HOST);
    list = parseList(html);
  }
  if (!list.length) {
    const dh = await postWithCookie(url, form, base.cookie, HOST);
    list = parseList(dh);
  }
  return { page, pagecount: 9999, limit: 24, total: list.length ? 999999 : 0, list };
}
// 2026-11-09 分辨率选择（只改 videofile 回退分支）：不跟随跳转取 301 Location
// 拿到 CDN 地址（vid_360p.mp4，含 token）。axios 在 maxRedirects:0 下对 301
// 可能直接返回也可能抛错，两路都从响应头读 Location。
async function resolveVideofile(vfUrl) {
  const pick = (headers) => {
    const loc = headers && (headers.location || headers.Location);
    if (!loc) return '';
    try { return new URL(String(loc), vfUrl).href; } catch { return String(loc); }
  };
  try {
    const res = await req.get(vfUrl, { headers: H(HOST), timeout: 10000, maxRedirects: 0 });
    return pick(res && res.headers);
  } catch (e) {
    return pick(e && e.response && e.response.headers);
  }
}
// 并行探活一个 CDN 变体地址：Range 请求回 200 或 206 才算存在。
async function probeCdn(u) {
  try {
    const res = await req.get(u, { headers: { ...H(HOST), Range: 'bytes=0-0' }, timeout: 10000, maxRedirects: 5 });
    const s = res && res.status;
    return s === 200 || s === 206;
  } catch (e) {
    const s = e && e.response && e.response.status;
    return s === 200 || s === 206;
  }
}
// 详情播放地址提取：window.playlist 四档优先，空时回退 videofile 单线
async function detailPlayUrl(html, raw) {
  const pl = [];
  const seenPl = new Set();
  const plRe = /"file"\s*:\s*"([^"]+)"\s*,\s*"label"\s*:\s*"([^"]+)"/gi;
  let pm;
  while ((pm = plRe.exec(html)) !== null) {
    const f = pm[1].replace(/\\u0026/g, '&').replace(/\\\//g, '/').replace(/&amp;/g, '&');
    const lab = pm[2].trim();
    if (!/^https?:\/\//i.test(f) || seenPl.has(f)) continue;
    seenPl.add(f);
    pl.push({ label: lab, file: f });
  }
  pl.sort((a, b) => (parseInt(b.label, 10) || 0) - (parseInt(a.label, 10) || 0));
  if (pl.length) return pl.map(x => x.label + '$' + x.file).join('#');
  const vm = html.match(/\/videofile\/[^"'\s<>]+\.mp4/i);
  if (!vm) return '未找到视频源$' + raw;
  const vfUrl = HOST.replace(/\/$/, '') + vm[0];
  // videofile 回退分支改多档：301 Location 拿到 CDN 360p 地址后，按 720p/480p/360p/240p
  // 构造变体并行探活，只出探活通过的档（720p>480p>360p>240p）；全部失败、拿不到
  // Location、或地址不含 360p 时回退原单线行为。
  try {
    const cdn = await resolveVideofile(vfUrl);
    if (cdn && cdn.includes('360p')) {
      const variants = [720, 480, 360, 240].map(q => ({ q, url: cdn.replace('360p', q + 'p') }));
      const results = await Promise.all(variants.map(async v => ({ ...v, ok: await probeCdn(v.url) })));
      const ok = results.filter(r => r.ok);
      if (ok.length) return ok.map(r => r.q + 'p$' + r.url).join('#');
    }
  } catch { /* 回退原单线 */ }
  return '播放$' + vfUrl;
}
async function detail(reqIn) {
  const ids = Array.isArray(reqIn?.body?.id) ? reqIn.body.id : [reqIn?.body?.id];
  const list = [];
  for (const raw of ids.filter(Boolean)) {
    const url = /^https?:\/\//i.test(raw) ? raw : HOST + String(raw).replace(/^\/+/, '');
    let html = await fetchViaVercel(url, HOST);
    let playUrl = await detailPlayUrl(html, raw);
    if (playUrl.startsWith('未找到视频源')) {
      const rh = await fetchViaRelay(url, HOST);
      const playUrlR = await detailPlayUrl(rh, raw);
      if (!playUrlR.startsWith('未找到视频源')) { html = rh; playUrl = playUrlR; }
    }
    if (playUrl.startsWith('未找到视频源')) {
      const dh = await getText(url, HOST);
      const playUrl2 = await detailPlayUrl(dh, raw);
      if (!playUrl2.startsWith('未找到视频源')) { html = dh; playUrl = playUrl2; }
    }
    const tm = html.match(/data-video-title-base="([^"]+)"/i);
    const title = tm ? stripTags(tm[1]) : 'NoodleMagazine';
    const om = html.match(/og:image[^>]*content="([^"]+)"/i);
    list.push({ vod_id: raw, vod_name: title, vod_pic: om ? decodeEntities(om[1]) : '', vod_play_from: 'NoodleMagazine', vod_play_url: playUrl });
  }
  return { list };
}
async function play(reqIn) {
  let id = String(reqIn?.body?.id || '').trim();
  if (id.includes('$')) id = id.split('$').pop().trim();
  const isVideo = /\.(m3u8|mp4)/i.test(id);
  return { parse: isVideo ? 0 : 1, url: id, header: H(HOST) };
}
async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = String(body.wd || '').trim();
  if (!wd) return { page: 1, pagecount: 1, limit: 90, total: 0, list: [] };
  const { list } = await listSmart(HOST + 'video/' + encodeURIComponent(wd), HOST);
  return { page: 1, pagecount: 1, limit: 90, total: list.length, list };
}
export default function createSpider() {
  return {
    meta: { key: KEY, name: NAME, type: 3 },
    api: async (fastify) => {
      fastify.post('/init', init);
      fastify.post('/home', home);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
    },
  };
}
