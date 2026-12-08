// 野果短剧 - CatPawOpen 格式
// 转换自 REX forward.yeguodj.tut，API https://www.yeguodj.com/api.php (AES-CBC 加密响应)
import req from '../../util/req.js';
import crypto from 'crypto';

const KEY = 'py_yeguo';
const NAME = '野果短剧';
const API_BASE = 'https://yeguodj.com/api.php';
const YG_FETCH = 'https://yeguo-fetch.li768435813.workers.dev/api.php';
const SITE = 'https://yeguodj.com';
const IMG_WORKER = 'https://bagua-img-proxy.li768435813.workers.dev';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const API_KEY = '2acf7e91e9864673';
const API_IV = '1c29882d3ddfcfd6';

const CATS = [
  { type_id: 'home', type_name: '首页推荐' },
  { type_id: 'rank', type_name: '排行榜' },
  { type_id: 'yuanchuang', type_name: '野果原创' },
  { type_id: 'zhenren', type_name: '真人短剧' },
  { type_id: 'mogai', type_name: '魔改漫剧' },
  { type_id: 'manju', type_name: '漫剧' },
  { type_id: 'aiduanju', type_name: 'AI短剧' },
  { type_id: 'wanghong', type_name: '网红改编' },
  { type_id: 'jinji', type_name: '禁忌伦理' },
  { type_id: 'zhichang', type_name: '职场反差' },
];

function t(v) {
  return String(v == null ? '' : v).trim();
}

function aesDecrypt(b64) {
  const decipher = crypto.createDecipheriv(
    'aes-128-cbc',
    Buffer.from(API_KEY, 'utf8'),
    Buffer.from(API_IV, 'utf8')
  );
  decipher.setAutoPadding(true);
  let plain = decipher.update(b64, 'base64', 'utf8');
  plain += decipher.final('utf8');
  return plain;
}

async function apiPostOnce(base, path, body) {
  const url = base + path;
  const { data } = await req.post(url, body || {}, {
    headers: {
      'Accept': 'application/json, text/plain, */*',
      'Content-Type': 'application/json',
      'User-Agent': UA,
      'Referer': SITE + '/',
      'Origin': SITE,
    },
    timeout: 12000,
  });
  let d = data;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) {} }
  if (!d || typeof d !== 'object') throw new Error('空响应: ' + path);
  if (typeof d.data === 'string' && d.data.length > 20) {
    d.data = JSON.parse(aesDecrypt(d.data));
  }
  return d;
}
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';
function firstOk(fns) {
  return new Promise((res, rej) => {
    let n = fns.length; let last = null; let done = false;
    fns.forEach((f) => { f().then((v) => { if (!done) { done = true; res(v); } }).catch((e) => { last = e; if (--n === 0 && !done) rej(last); }); });
  });
}
async function apiPost(path, body) {
  // 2026-12-08：手机侧直连 API 加载不出内容（VM 直连正常），改直连与
  // dfetch 中转（Vercel 出口，实测 POST 200 且 AES 解密有效）并行竞速，
  // 先拿到可解密响应者胜。yeguo-fetch Worker 已死（站方拦 CF 出口），弃用。
  return firstOk([
    () => apiPostOnce(API_BASE, path, body),
    () => apiPostOnce(DFETCH + encodeURIComponent(API_BASE + path), '', body),
  ]);
}

function unwrap(d) {
  if (!d) return {};
  const x = d.data != null ? d.data : d;
  if (x && x.data != null && typeof x.data === 'object') return x.data;
  return x;
}

const IMG_WORKER_51 = 'https://51chigua.li768435813.workers.dev';
// 封面缩图：解密后的原图是 1280x521 PNG、约 722KB，一屏 12 张近 9MB、
// 每张经代理约 2s，用户报“加载得很慢”。走 weserv 缩到 400px、
// q75、转 JPG，实测 722KB -> 约 11KB（400x163），加载立刻变快。
// （weserv 链已实测：51chigua(解密) -> weserv(缩图) 回 200 真 JPG；
//  注意 weserv 的 url 参数必须是对整条代理 URL 做一次 encodeURIComponent，
//  内层 pic URL 的 %3A/%2F 会被二次编码成 %253A/%252F，这是对的。）
function shrinkCover(u) {
  if (!u) return '';
  return 'https://images.weserv.nl/?url=' + encodeURIComponent(u) + '&w=400&q=75&output=jpg';
}
function proxiedCover(url) {
  url = t(url);
  if (!url) return '';
  // pic.sugfew.cn 与 pic.jtzatly.cn 的图是 AES-128-CBC 加密存储
  // （与 818/91 同手法）：直连拿到的是密文、App 解不出图，必须走解密 Worker 出图。
  if (/pic\.sugfew\.cn|pic\.jtzatly\.cn/i.test(url)) {
    return shrinkCover(IMG_WORKER + '/img?url=' + encodeURIComponent(url));
  }
  // 2026-10-29 诊断坐实：封面主力域名已迁到 pic.nihmcl.cn（分类 24/24），
  // 直连同样是加密密文（非 JPEG 魔数）；且现行 bagua 代理对该域回 400，
  // 只有 51chigua 代理实测出真 JPEG，故 nihmcl 单独走 51chigua 代理。
  // 2026-11-01 诊断：主力域名又迁到 pic.hdhwqx.cn（分类 24/24），直连同样是密文，
  // 51chigua 代理已实测能解密 hdhwqx 出真图；nihmcl 保留（防回迁）。
  // 2026-11-21 诊断：主力域名又迁到 pic.biacea.cn（首页 13/13、exploreList 24/24、
  // videoRank 24/24），直连是密文（首字节 dde28c47、1,381,632B），bagua 代理回 400，
  // 51chigua 代理实测出真 PNG（89504e47）；hdhwqx/nihmcl 保留（防回迁）。
  // 2026-12-03 诊断：主力域名又迁到 pic.vojggi.cn（119/119），51chigua 代理实测出真 PNG。
  if (/pic\.nihmcl\.cn|pic\.hdhwqx\.cn|pic\.biacea\.cn|pic\.vojggi\.cn/i.test(url)) {
    return shrinkCover(IMG_WORKER_51 + '/img?url=' + encodeURIComponent(url));
  }
  // 其余主机（如 imgpublic.ycomesc.live）是明文图，直连即可；
  // 原 wulii 出图代理已失效（实测 500），不再走它。
  return url;
}

function toVod(it) {
  if (!it) return null;
  const id = t(it.video_id != null ? it.video_id : it.id);
  if (!id || !/^\d+$/.test(id)) return null;
  const title = t(it.title || it.video_title || it.name);
  if (!title) return null;
  const ep = it.episode_count || it.episodes || '';
  const remark = ep ? '更新至' + ep + '集' : t(it.update_status || '');
  return {
    vod_id: 'yeguo:' + id,
    vod_name: title,
    vod_pic: proxiedCover(t(it.cover || it.cover_img || it.pic || '')),
    vod_remarks: remark,
  };
}

function listFrom(data) {
  const inner = unwrap({ data });
  const arr = (inner && inner.list) || (inner && inner.top_list) || (Array.isArray(inner) ? inner : []);
  const out = [];
  const seen = {};
  for (const it of arr) {
    const v = toVod(it);
    if (!v || seen[v.vod_id]) continue;
    seen[v.vod_id] = 1;
    out.push(v);
  }
  return out;
}

async function home() {
  return { class: CATS };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const id = String(Array.isArray(body.id) ? body.id[0] : body.id || 'home');
  const page = Math.max(1, parseInt(body.page) || 1);
  let d;
  if (id === 'home') {
    if (page > 1) {
      d = await apiPost('/api/theater/exploreList', { page: page - 1, limit: 24 });
    } else {
      d = await apiPost('/api/home/homePage', {});
      const inner = unwrap(d);
      let list = (inner && inner.top_list) || [];
      const mods = (inner && inner.modules && inner.modules.list) || [];
      for (const m of mods) {
        if (m && Array.isArray(m.list)) list = list.concat(m.list);
        else if (m && (m.video_id || m.id)) list.push(m);
      }
      return { page, pagecount: page + 1, list: listFrom({ list }) };
    }
  } else if (id === 'rank') {
    d = await apiPost('/api/theater/videoRank', { page, limit: 24 });
  } else if (id === 'yuanchuang') {
    d = await apiPost('/api/theater/exploreList', { page, limit: 24, theme: 7 });
  } else if (id === 'zhenren') {
    d = await apiPost('/api/theater/exploreList', { page, limit: 24, theme: 8 });
  } else if (id === 'mogai') {
    d = await apiPost('/api/theater/exploreList', { page, limit: 24, theme: 9 });
  } else if (id === 'wanghong') {
    d = await apiPost('/api/theater/exploreList', { page, limit: 24, theme: 10 });
  } else if (id === 'jinji') {
    d = await apiPost('/api/theater/exploreList', { page, limit: 24, setting: 23 });
  } else if (id === 'zhichang') {
    d = await apiPost('/api/theater/exploreList', { page, limit: 24, setting: 24 });
  } else {
    d = await apiPost('/api/theater/exploreList', { page, limit: 24 });
  }
  const list = listFrom(d.data);
  return { page, pagecount: list.length ? page + 1 : page, list };
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const kw = t(body.wd);
  const page = Math.max(1, parseInt(body.page) || 1);
  if (!kw) return { list: [] };
  const d = await apiPost('/api/search/result', { keyword: kw, page, tab: 'video' });
  return { page, pagecount: page, list: listFrom(d.data) };
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '');
  id = id.replace(/^yeguo:/, '').split('||')[0].split(':')[0];
  if (!id || !/^\d+$/.test(id)) return { list: [] };
  const d = await apiPost('/api/playlet/detail', {
    video_id: Number(id), id: Number(id), episode_id: '0', related_limit: '0',
  });
  let info = unwrap(d);
  if (info.video_id == null && info.data) info = info.data;
  const title = t(info.title || id);
  const cover = proxiedCover(t(info.cover || info.cover_img || ''));
  const eps = Array.isArray(info.episodes) ? info.episodes : [];
  const playUrls = [];
  const seen = {};
  const epItems = [];
  for (const ep of eps) {
    if (!ep) continue;
    const eid = t(ep.id || ep.episode_id || '');
    const n = Number(ep.sort || ep.episode || 0) || 0;
    if (!eid || !/^\d+$/.test(eid) || n < 1 || seen[eid]) continue;
    seen[eid] = 1;
    epItems.push({ n, eid, title: t(ep.title || '第' + n + '集') });
  }
  epItems.sort((a, b) => a.n - b.n);
  if (epItems.length) {
    // 2026-12-06 合线（照黑料不打烊）：只出一组集，play 时先探直连、探不过走中转，
    // 不再手动切线。payload 不带 via。
    playUrls.push(epItems.map(e => e.title + '$' + JSON.stringify({ videoId: id, episodeId: e.eid, ep: String(e.n) })).join('#'));
  }
  return {
    list: [{
      vod_id: 'yeguo:' + id,
      vod_name: title,
      vod_pic: cover,
      vod_content: t(info.description || info.intro || ''),
      vod_play_from: epItems.length ? '野果短剧' : '',
      vod_play_url: playUrls.join('$$$'),
    }],
  };
}

// 2026-11-01 流中转 V2 (双集 + 按域名分流): 清单域名在用户手机上被拦, 但 2026-11-01 18:12
// 实测 oolrvd 分片/密钥直连可通, 故中转只改写非直连 host 的分片/密钥 (省额度), 其余直连。
// detail 给双集 (中转集 + 直连集), play 对两者原样返回 (包壳已移到 detail 的中转集里, 不再双重包壳)。
// 只用免费额度、绝不付费升级; 中转集失效时手动切直连集保底。
const RELAY_M3U8 = 'https://f4-sess-acme-a76e1.vercel.app/api/hls?u=';

async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '');
  let payload = null;
  try { payload = JSON.parse(id); } catch (e) {}
  if (!payload || !payload.videoId) return { parse: 0, url: '' };
  const d = await apiPost('/api/playlet/play', {
    video_id: Number(payload.videoId) || payload.videoId,
    playlet_id: Number(payload.videoId) || payload.videoId,
    episode_id: Number(payload.episodeId) || payload.episodeId,
  });
  let info = unwrap(d);
  if (info.video_url == null && info.data) info = info.data;
  const url = t(info.video_url || info.video_url_h265 || '');
  if (!url) return { parse: 0, url: '' };
  const header = { 'User-Agent': UA, 'Referer': SITE + '/', 'Origin': SITE };
  if (!/\.m3u8/i.test(url)) return { parse: 0, url, header };
  // 合线（黑料不打烊式）：先探直连清单（Range 前 1KB、5 秒、200/206 且含 #EXTM3U），
  // 通走直连，不通才走 javsb-relay 中转。旧详情 payload 带 via 时仍按探活结果走。
  let directOk = false;
  try {
    const r = await req.get(url, {
      headers: { ...header, Range: 'bytes=0-4095' },
      timeout: 5000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true,
    });
    const text = typeof r.data === 'string' ? r.data : '';
    if ((r.status === 200 || r.status === 206) && text.includes('#EXTM3U')) {
      // 清单通不算通：再探首分片（分片域可能单独被拦）
      const segLine = text.split('\n').map((x) => x.trim()).find((x) => x && x[0] !== '#');
      if (segLine) {
        const segUrl = /^https?:\/\//i.test(segLine) ? segLine : new URL(segLine, url).href;
        const sr = await req.get(segUrl, { headers: { ...header, Range: 'bytes=0-1023' }, timeout: 5000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
        directOk = sr.status === 200 || sr.status === 206;
      } else directOk = true;
    }
  } catch (e) { directOk = false; }
  // 中转改 f4 /api/hls（2026-12-08 实测主单/密钥/分片全通；javsb-relay 对该域连接被关）
  return { parse: 0, url: directOk ? url : RELAY_M3U8 + encodeURIComponent(url) + '&r=' + encodeURIComponent(SITE + '/'), header };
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
