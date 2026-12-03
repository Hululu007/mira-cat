// POPJAV — https://popjav.in/
// WordPress 站：详情页内联 Dean Edwards packer 解出嵌页
// （vsembed / minochinos / streamtape），蜘蛛在详情时把嵌页解析成真地址。
// 2026-11-28 VM 实测：首页 200；详情 cawb075 解包出
// vsembed.com/rc7iw、minochinos.com/v/70xwh0lvdnof、streamtape.com/e/0Wk3Y9jwK4UDxP；
// minochinos 嵌页 301 跳 callistanise.com（VidHide 系域名轮换），解包出
// hls2（带 asn 令牌）/ hls3（无令牌）；vsembed 是 SPA（JS bundle 动态取流），
// 静态解析不到，跳过。
// 720p 实测结论（2026-11-28，三部片）：hls2 master.m3u8 只含一个档位
// 1920x1080（cawb075、fc2ppv-5014920 均 200 取回、单条 STREAM-INF；
// adn808 一次 502 一次超时，属 CDN 抖动），站方嵌页里根本没有 720p，
// 蜘蛛按 master 有几档出几档，不编造 720p。
// streamtape 线（2026-11-28 用户令回到修前，加回来）：三部抽查片的 /v/ 页
// 曾 404，但用户实测修前能播，以用户真机为准。嵌页含 get_video 直链 mp4。
// 分类：censored / uncensored / amature / fc2ppv / vr / popularity / trend
// + studios（制作商筛选卡片，12 家实测均 200 且 36 卡）+ tags 标签（筛选卡片，
// 含 モザイク除去/無修正流出/javplayer-モザイク破壊 三个 LTX 相关标签）；
// models / series 是几千条的字母索引页、不是视频列表，不做分类；
// playlist 是用户自建收藏页，无公共片单，不做分类。
// popularity / trend 是固定 TOP100 榜单：/page/2/、/page/50/、/page/99999/
// 回的都是同一 100 条（p1 与 p50 交集 100/100），无分页链接，
// pagecount=1 是对的，不要“修”成大页数。
// 搜索 /?s=。封面 pics.dmm.co.jp 直链。
// 播放：详情时解析嵌页出真地址（minochinos 按 master 档位出 m3u8）；
// 有几档出几档，解析失败的线路直接省略、不留空集。
// 字幕：片名含番号（cawb075/adn808 等）才接字幕芯，无番号不接。
import req from '../../util/req.js';
import https from 'node:https';
import * as cheerio from 'cheerio';

const KEY = 'py_popjav';
const NAME = 'POPJAV';
const HOST = 'https://popjav.in';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

// 顶级分类：四个主分区 + VR + 人气/趋势 + 制作商 + 标签
// （制作商、标签走筛选卡片，不平铺；vr/popularity/trend 均实测为视频列表页）
const CLASSES = [
  { type_id: 'tags/%e7%84%a1%e4%bf%ae%e6%ad%a3%e6%b5%81%e5%87%ba', type_name: '无码流出' },
  { type_id: 'tags/%e3%83%a2%e3%82%b6%e3%82%a4%e3%82%af%e9%99%a4%e5%8e%bb', type_name: '减码' },
  { type_id: 'tags/javplayer-%e3%83%a2%e3%82%b6%e3%82%a4%e3%82%af%e7%a0%b4%e5%a3%8a', type_name: 'LTX' },
  { type_id: 'tags/%e5%b7%a8%e5%b0%bb', type_name: '大屁股' },
  { type_id: 'tags/%e5%b7%a8%e4%b9%b3', type_name: '巨乳' },
  { type_id: 'censored', type_name: '有碼' },
  { type_id: 'uncensored', type_name: '無碼' },
  { type_id: 'amature', type_name: '素人' },
  { type_id: 'fc2ppv', type_name: 'FC2' },
  { type_id: 'vr', type_name: 'VR' },
  { type_id: 'popularity', type_name: '人气' },
  { type_id: 'trend', type_name: '趋势' },
  { type_id: 'tags', type_name: '标签' },
  { type_id: 'studios', type_name: '制作商' },
  { type_id: 'models', type_name: '演员' },
  { type_id: 'series', type_name: '系列' },
];

// 标签筛选卡片（/tags/ 页按热度排序取前 30 + LTX 标签；v 为相对路径）
const TAG_FILTER = [
  { n: '单体作品', v: 'tags/%e5%8d%98%e4%bd%93%e4%bd%9c%e5%93%81' },
  { n: '中出', v: 'tags/%e4%b8%ad%e5%87%ba%e3%81%97' },
  { n: '去码', v: 'tags/%e3%83%a2%e3%82%b6%e3%82%a4%e3%82%af%e9%99%a4%e5%8e%bb' },
  { n: '巨乳', v: 'tags/%e5%b7%a8%e4%b9%b3' },
  { n: '人妻', v: 'tags/%e4%ba%ba%e5%a6%bb%e3%83%bb%e4%b8%bb%e5%a9%a6' },
  { n: '素人', v: 'tags/%e7%b4%a0%e4%ba%ba' },
  { n: '美少女', v: 'tags/%e7%be%8e%e5%b0%91%e5%a5%b3' },
  { n: '熟女', v: 'tags/%e7%86%9f%e5%a5%b3' },
  { n: '素人视频', v: 'tags/%e7%b4%a0%e4%ba%ba%e5%8b%95%e7%94%bb' },
  { n: '痴女', v: 'tags/%e7%97%b4%e5%a5%b3' },
  { n: '口交', v: 'tags/%e3%83%95%e3%82%a7%e3%83%a9' },
  { n: '苗条', v: 'tags/%e3%82%b9%e3%83%ac%e3%83%b3%e3%83%80%e3%83%bc' },
  { n: '美乳', v: 'tags/%e7%be%8e%e4%b9%b3' },
  { n: '3P/4P', v: 'tags/3p%e3%83%bb4p' },
  { n: '偷拍', v: 'tags/%e3%83%8f%e3%83%a1%e6%92%ae%e3%82%8a' },
  { n: '潮吹', v: 'tags/%e6%bd%ae%e5%90%b9%e3%81%8d' },
  { n: '数码', v: 'tags/%e3%83%87%e3%82%b8%e3%83%a2' },
  { n: 'NTR', v: 'tags/%e5%af%9d%e5%8f%96%e3%82%8a%e3%83%bb%e5%af%9d%e5%8f%96%e3%82%89%e3%82%8c%e3%83%bbntr' },
  { n: '女上位', v: 'tags/%e9%a8%8e%e4%b9%97%e4%bd%8d' },
  { n: '乳交', v: 'tags/%e3%83%91%e3%82%a4%e3%82%ba%e3%83%aa' },
  { n: '淫乱', v: 'tags/%e6%b7%ab%e4%b9%b1%e3%83%bb%e3%83%8f%e3%83%bc%e3%83%89%e7%b3%bb' },
  { n: '4小时以上', v: 'tags/4%e6%99%82%e9%96%93%e4%bb%a5%e4%b8%8a%e4%bd%9c%e5%93%81' },
  { n: '女校生', v: 'tags/%e5%a5%b3%e5%ad%90%e6%a0%a1%e7%94%9f' },
  { n: '剧情', v: 'tags/%e3%83%89%e3%83%a9%e3%83%9e' },
  { n: '破解马赛克', v: 'tags/javplayer-%e3%83%a2%e3%82%b6%e3%82%a4%e3%82%af%e7%a0%b4%e5%a3%8a' },
  { n: '颜射', v: 'tags/%e9%a1%94%e5%b0%84' },
  { n: '白虎', v: 'tags/%e3%83%91%e3%82%a4%e3%83%91%e3%83%b3' },
  { n: '妄想族', v: 'tags/%e5%a6%84%e6%83%b3%e6%97%8f' },
  { n: '巨臀', v: 'tags/%e5%b7%a8%e5%b0%bb' },
  { n: '姐姐', v: 'tags/%e3%81%8a%e5%a7%89%e3%81%95%e3%82%93' },
  { n: '无码流出', v: 'tags/%e7%84%a1%e4%bf%ae%e6%ad%a3%e6%b5%81%e5%87%ba' },
];
const TAG_DEFAULT = 'tags/%e3%83%a2%e3%82%b6%e3%82%a4%e3%82%af%e9%99%a4%e5%8e%bb';

// 制作商筛选卡片（/studios/ 索引页取的知名厂牌，2026-11-28 逐个实测：
// 子页均 200 且 36 卡，翻页 /studios/<slug>/page/2/ 同样 200；v 为相对路径）
const STUDIO_FILTER = [
  { n: 'S1', v: 'studios/s1-no-1-style' },
  { n: 'MOODYZ', v: 'studios/%e3%83%a0%e3%83%bc%e3%83%87%e3%82%a3%e3%83%bc%e3%82%ba' },
  { n: 'Madonna', v: 'studios/%e3%83%9e%e3%83%89%e3%83%b3%e3%83%8a' },
  { n: 'SOD', v: 'studios/sod%e3%82%af%e3%83%aa%e3%82%a8%e3%82%a4%e3%83%88' },
  { n: 'PRESTIGE', v: 'studios/%e3%83%97%e3%83%ac%e3%82%b9%e3%83%86%e3%83%bc%e3%82%b8' },
  { n: 'IdeaPocket', v: 'studios/%e3%82%a2%e3%82%a4%e3%83%87%e3%82%a2%e3%83%9d%e3%82%b1%e3%83%83%e3%83%88' },
  { n: 'Attackers', v: 'studios/%e3%82%a2%e3%82%bf%e3%83%83%e3%82%ab%e3%83%bc%e3%82%ba' },
  { n: 'kawaii', v: 'studios/kawaii' },
  { n: 'FALENO', v: 'studios/faleno' },
  { n: 'OPPAI', v: 'studios/oppai' },
  { n: '本中', v: 'studios/%e6%9c%ac%e4%b8%ad' },
  { n: 'Fitch', v: 'studios/fitch' },
];
const STUDIO_DEFAULT = 'studios/s1-no-1-style';

function cleanText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function absUrl(u, base) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('//')) return 'https:' + u;
  const b = base || HOST;
  return b + (u.startsWith('/') ? u : '/' + u);
}
// DMM 封面原图 ~190KB/张，整页 24 张在手机上加载慢/失败：走 wp photon 缩到 400 宽（实测 50KB）
function shrinkCover(u) {
  if (!u) return u;
  const m = String(u).match(/^https?:\/\/(pics\.dmm\.co\.jp)\/(.+)$/i);
  if (m) return 'https://i0.wp.com/' + m[1] + '/' + m[2] + '?w=400';
  return u;
}


// 并发限流：嵌页全并行会瞬间开出大量连接，手机 VPN 易被打爆掉线；限 3 路。
async function poolMap(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const k = i++;
      try { out[k] = await fn(items[k]); } catch (e) { out[k] = []; }
    }
  }
  const n = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: n }, worker));
  return out;
}

// 嵌页解析走中转（手机只发 1-2 个串行请求，避免详情瞬间多连接打挂 VPN）；失败回落直解。
const POPJAV_RELAY = 'https://f4-sess-acme-a76e1.vercel.app/api/popjav';
async function relayJson(url, timeoutMs) {
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, timeout: timeoutMs || 8000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    if (r.status !== 200 || typeof r.data !== 'string') return null;
    return JSON.parse(r.data);
  } catch (e) { return null; }
}
async function resolveEmbedRelay(embedUrl) {
  const host = (() => { try { return new URL(embedUrl).hostname; } catch (e) { return ''; } })();
  try {
    if (/vsembed\.com/i.test(host)) {
      // VS 线路已按用户令删除，只留 Minochinos
      return [];
      // vsembed 下载接口拦机房出口：VS 腿留手机侧串行铸造
      return null;
    }
    if (/minochinos\.com/i.test(host)) {
      const m2 = String(embedUrl).match(/\/v\/([A-Za-z0-9]+)/);
      if (!m2) return null;
      const j2 = await relayJson(POPJAV_RELAY + '?mode=mino&v=' + m2[1], 10000);
      if (!j2 || !j2.ok || !j2.lines || !j2.lines.length) return null;
      return j2.lines.map((ln) => ({ label: ln.label, url: ln.url, embed: embedUrl }));
    }
    if (/streamtape\.com/i.test(host)) return [];
  } catch (e) { return null; }
  return null;
}
async function fetchHtml(url, timeoutMs) {
  try {
    const r = await req.get(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Referer: HOST + '/' },
      timeout: timeoutMs || 20000,
    });
    const t = typeof r.data === 'string' ? r.data : '';
    if (!t || t.length < 1000) return '';
    return t;
  } catch (e) {
    return '';
  }
}

async function fetchText(url, timeoutMs) {
  try {
    const r = await req.get(url, {
      headers: { 'User-Agent': UA, Accept: '*/*', Referer: HOST + '/' },
      timeout: timeoutMs || 10000,
      responseType: 'text',
      transformResponse: [(d) => d],
    });
    return typeof r.data === 'string' ? r.data : '';
  } catch (e) {
    return '';
  }
}

// 列表解析：<a href="/<分区>/pp-<code>/"> 包着 .post-list-image，
// 封面 pics.dmm.co.jp，标题在 <span>，时长 .post-list-duration。
function parseCards(html) {
  const list = [];
  if (!html) return list;
  const $ = cheerio.load(html);
  $('a[href*="/pp-"]').each((_, a) => {
    const $a = $(a);
    const href = $a.attr('href') || '';
    if (!/\/pp-[^/]+\/?$/.test(href)) return;
    const title = cleanText($a.find('span').first().text()) || cleanText($a.find('img').attr('alt'));
    if (!title) return;
    const cover = shrinkCover(absUrl($a.find('img').attr('src')));
    const dur = cleanText($a.find('.post-list-duration').text());
    const date = cleanText($a.find('.post-list-time').text());
    list.push({
      vod_id: absUrl(href),
      vod_name: title,
      vod_pic: cover,
      vod_remarks: [dur, date].filter(Boolean).join(' '),
    });
  });
  const seen = new Set();
  return list.filter((it) => {
    if (seen.has(it.vod_id)) return false;
    seen.add(it.vod_id);
    return true;
  });
}

function parsePagecount(html, curPage) {
  let max = curPage;
  if (html) {
    const re = /\/page\/(\d+)\/?/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const n = parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return max;
}

// Dean Edwards packer 解包（与 missav 同款纯字符串实现）。
function unpackPacked(src) {
  const m = src.match(/eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)[\s\S]+?\}\s*\(\s*'([\s\S]+?)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'([\s\S]+?)'[\s\S]+?\)/);
  if (!m) return '';
  let p = m[1];
  const a = parseInt(m[2], 10);
  const c = parseInt(m[3], 10);
  const k = m[4].split('|');
  const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n = n % a) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
  for (let i = c - 1; i >= 0; i--) {
    const key = enc(i);
    if (k[i] !== undefined && k[i] !== '') {
      p = p.split(new RegExp('\\b' + key + '\\b', 'g')).join(k[i]);
    }
  }
  return p;
}

// 从详情页解出嵌页地址：解包后取全部 iframe src（e1s1/e1s2/e1s3）。
function extractEmbeds(html) {
  const out = [];
  if (!html) return out;
  const up = unpackPacked(html);
  const src = up || html;
  const seen = new Set();
  for (const m of src.matchAll(/<iframe[^>]+src="(https?:\/\/[^"]+)"/g)) {
    const u = m[1];
    if (/whitetrafsa|ad-nex|googletagmanager/i.test(u)) continue;
    if (seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

// streamtape 嵌页 -> 直链 mp4：嵌页含 get_video?id=&expires=&ip=&token=<redacted>
// （2026-11-28 用户令线路回到修前：修后只剩 minochinos、好多播不了，
// 修前 streamtape + minochinos 1080p 都能播，故把 streamtape 线加回来。
// 注：三部抽查片的 /v/ 页曾 404，但用户实测修前能播，以用户真机为准。）
async function resolveStreamtape(embedUrl) {
  const html = await fetchHtml(embedUrl, 5000);
  if (!html) return '';
  const m = html.match(/get_video\?id=[^"'&\s]+&expires=\d+&ip=[^"'&\s]+&token=[^"'&\s]+/);
  if (!m) return '';
  return 'https://streamtape.com/' + m[0];
}

// minochinos（VidHide 系）嵌页 -> m3u8：解包取 links.hls2（真 m3u8，
// asn 令牌绑取页 IP——蜘蛛在设备上取页，与播放器同 IP）优先，hls3 兜底。
async function resolveMinochinos(embedUrl) {
  const idm0 = String(embedUrl || '').match(/\/v\/([A-Za-z0-9]+)/);
  let html = idm0 ? await fetchHtml('https://callistanise.com/v/' + idm0[1], 5000) : '';
  if (!html) html = await fetchHtml(embedUrl, 5000);
  if (!html) return '';
  const up = unpackPacked(html) || html;
  const idm = String(embedUrl || '').match(/\/v\/([A-Za-z0-9]+)/);
  const finalEmbed = idm ? 'https://callistanise.com/v/' + idm[1] : embedUrl;
  const abs = (u) => {
    u = String(u || '').replace(/\\\//g, '/').replace(/\\u0026/g, '&');
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    if (u.startsWith('/')) return 'https://callistanise.com' + u;
    return 'https://callistanise.com/' + u;
  };
  const cands = [];
  const add = (u) => { const a = abs(u); if (a && !cands.includes(a)) cands.push(a); };
  add((up.match(/"hls3"\s*:\s*"([^"]+)"/) || [])[1]);
  add((up.match(/"hls4"\s*:\s*"([^"]+)"/) || [])[1]);
  add((up.match(/"hls2"\s*:\s*"([^"]+)"/) || [])[1]);
  if (!cands.length) add((up.match(/"file"\s*:\s*"([^"]*(?:master\.m3u8|master\.txt)[^"]*)"/) || [])[1]);
  if (cands.length) {
    const text = await fetchMasterText(cands[0], finalEmbed);
    if (text && text.includes('#EXTM3U')) return cands[0];
  }
  return cands[0] || '';
}

// master.m3u8 解析档位（与 podjav 同款）。
function parseMasterVariants(masterText, masterUrl) {
  const out = [];
  if (!masterText || !masterText.includes('#EXTM3U')) return out;
  const lines = masterText.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
    const resM = line.match(/RESOLUTION=(\d+)x(\d+)/);
    const res = resM ? resM[2] + 'p' : '';
    let uri = '';
    for (let j = i + 1; j < lines.length; j++) {
      const u = lines[j].trim();
      if (!u) continue;
      if (u.startsWith('#')) continue;
      uri = u;
      break;
    }
    if (!uri) continue;
    let abs = uri;
    try { abs = new URL(uri, masterUrl).href; } catch (e) { /* 保持原样 */ }
    if (res && !out.some((o) => o.res === res)) out.push({ res, url: abs });
  }
  const order = { '2160p': 0, '1080p': 1, '720p': 2, '480p': 3, '360p': 4 };
  out.sort((a, b) => (order[a.res] ?? 9) - (order[b.res] ?? 9));
  return out;
}

function hostOf(u) {
  try { return new URL(u).hostname.toLowerCase(); } catch (e) { return ''; }
}

// 把一个嵌页解析成真地址（返回 {label, urls[]}，urls 为可播地址；
// 解析失败返回空数组，该线路直接省略）。
async function fetchMasterText(url, embedUrl) {
  try {
    const origin = (() => { try { return new URL(embedUrl).origin; } catch (e) { return HOST; } })();
    const r = await req.get(url, {
      headers: { 'User-Agent': UA, Accept: '*/*', Referer: embedUrl, Origin: origin },
      timeout: 5000,
      responseType: 'text',
      transformResponse: [(d) => d],
    });
    return typeof r.data === 'string' ? r.data : '';
  } catch (e) {
    return '';
  }
}

// vsembed 嵌页 -> 直链 mp4：tiers 列档位，download/get?t={tier} 回签名 mp4（IP 绑定，蜘蛛侧现铸）。
async function resolveVsembed(embedUrl) {
  try {
    const m = String(embedUrl).match(/vsembed\.com\/([A-Za-z0-9]+)/i);
    if (!m) return [];
    const code = m[1];
    let tiers = ['1080p', '720p'];
    try {
      const tj = await fetchText('https://vsembed.com/api/download/tiers?s=' + code, 4000);
      const j = JSON.parse(tj);
      const arr = (j && j.data && j.data.tiers) || [];
      if (arr.length) tiers = arr.map((x) => String(x.file)).filter(Boolean);
    } catch (e) { /* default tiers */ }
    // 只留 1080/720（用户令删 540）；集 id 用 vs token，play 时现铸现解走本地代理
    const keep = tiers.filter((t) => t === '1080p' || t === '720p');
    const use = keep.length ? keep : tiers.slice(0, 2);
    return use.map((t) => ({ label: 'VS ' + t.replace('p', 'P'), url: 'vs:' + code + '@' + t, embed: embedUrl }));
  } catch (e) { return []; }
}

async function resolveEmbed(embedUrl) {
  const host = hostOf(embedUrl);
  // Streamtape 线已按用户令删除（2026-12-03），不再解析。
  if (/streamtape\.com/i.test(host)) return [];
  if (/minochinos\.com/i.test(host)) {
    const u = await resolveMinochinos(embedUrl);
    if (!u) return [];
    // master 取播单须带嵌页 Referer+Origin，否则 CDN 403、档位全丢
    const text = await fetchMasterText(u, embedUrl);
    const variants = parseMasterVariants(text, u);
    if (variants.length) {
      return variants.map((v) => ({ label: 'Minochinos ' + v.res.replace('p', 'P'), url: v.url, embed: embedUrl }));
    }
    return [{ label: 'Minochinos', url: u, embed: embedUrl }];
  }
  if (/vsembed\.com/i.test(host)) {
    return []; // VS 线路已删除
  }
  return [];
}

async function init() {
  return {};
}

// 四维索引现取（/tags/ /studios/ /models/ /series/ 单页全量、按热度排序），缓存 30 分钟
let pjTaxCache = { ts: 0, tags: null, studios: null, models: null, series: null };
const MODEL_FALLBACK = [
  { n: '波多野結衣', v: 'models/%e6%b3%a2%e5%a4%9a%e9%87%8e%e7%b5%90%e8%a1%a3' },
  { n: '大槻ひびき', v: 'models/%e5%a4%a7%e6%a7%bb%e3%81%b2%e3%81%b3%e3%81%8d' },
  { n: '篠田ゆう', v: 'models/%e7%af%a0%e7%94%b0%e3%82%86%e3%81%86' },
  { n: 'AIKA', v: 'models/aika' },
  { n: '尾崎えりか', v: 'models/%e5%b0%be%e5%b4%8e%e3%81%88%e3%82%8a%e3%81%8b' },
];
const SERIES_FALLBACK = [
  { n: 'ラグジュTV', v: 'series/%e3%83%a9%e3%82%b0%e3%82%b8%e3%83%a5tv' },
  { n: 'マジックミラー号', v: 'series/%e3%83%9e%e3%82%b8%e3%83%83%e3%82%af%e3%83%9f%e3%83%a9%e3%83%bc%e5%8f%b7' },
  { n: 'シロウトTV', v: 'series/%e3%82%b7%e3%83%ad%e3%82%a6%e3%83%88tv' },
  { n: '素人ホイホイ', v: 'series/%e7%b4%a0%e4%ba%ba%e3%83%9b%e3%82%a4%e3%83%9b%e3%82%a4' },
  { n: '嫁ちゃん。', v: 'series/%e5%ab%81%e3%81%a1%e3%82%83%e3%82%93%e3%80%82' },
];
function pjTaxPairs(html, dim) {
  const out = [];
  const seen = new Set();
  const re = new RegExp('href="[^"]*/' + dim + '/([^"/]+)/"[^>]*>([^<]{1,60})<', 'gi');
  let m;
  while ((m = re.exec(html || '')) !== null) {
    const enc = m[1].toLowerCase();
    const name = cleanText(m[2]);
    if (!enc || !name || seen.has(enc)) continue;
    seen.add(enc);
    out.push({ n: name, v: dim + '/' + enc });
    if (out.length >= 500) break;
  }
  return out;
}
async function pjLoadTaxonomy() {
  if (pjTaxCache.tags && Date.now() - pjTaxCache.ts < 30 * 60 * 1000) return pjTaxCache;
  const dims = ['tags', 'studios', 'models', 'series'];
  const pages = await Promise.all(dims.map(async (d) => {
    try { return await fetchHtml(HOST + '/' + d + '/', 15000); } catch (e) { return ''; }
  }));
  dims.forEach((d, i) => {
    const pairs = pjTaxPairs(pages[i], d);
    if (pairs.length) pjTaxCache[d] = pairs;
  });
  pjTaxCache.ts = Date.now();
  return pjTaxCache;
}
async function home() {
  const tax = await pjLoadTaxonomy();
  return {
    class: CLASSES,
    filters: {
      tags: [{ key: 'tag', name: '标签', value: tax.tags || TAG_FILTER }],
      studios: [{ key: 'studio', name: '制作商', value: tax.studios || STUDIO_FILTER }],
      models: [{ key: 'model', name: '演员', value: tax.models || MODEL_FALLBACK }],
      series: [{ key: 'series', name: '系列', value: tax.series || SERIES_FALLBACK }],
    },
  };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  let tid = String(body.id || 'censored').trim();
  const extend = body.filters || body.extend || {};
  // 标签维：选中卡片取卡片地址，未选默认 TAG_DEFAULT。
  if (tid === 'tags') {
    const tag = String(extend.tag || '');
    tid = (tag && tag.startsWith('tags/')) ? tag : TAG_DEFAULT;
  }
  // 制作商维：选中卡片取卡片地址，未选默认 STUDIO_DEFAULT。
  if (tid === 'studios') {
    const st = String(extend.studio || '');
    tid = (st && st.startsWith('studios/')) ? st : STUDIO_DEFAULT;
  }
  if (tid === 'models') {
    const md = String(extend.model || '');
    tid = (md && md.startsWith('models/')) ? md : MODEL_FALLBACK[0].v;
  }
  if (tid === 'series') {
    const sr = String(extend.series || '');
    tid = (sr && sr.startsWith('series/')) ? sr : SERIES_FALLBACK[0].v;
  }
  const path = '/' + tid.replace(/^\/+/, '').replace(/\/+$/, '');
  const url = page > 1 ? HOST + path + '/page/' + page + '/' : HOST + path + '/';
  const html = await fetchHtml(url);
  const list = parseCards(html);
  const pagecount = list.length ? parsePagecount(html, page) : page;
  return { page, pagecount, limit: list.length || 36, total: pagecount * 36, list };
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  const id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (!id) return { list: [] };
  const detailUrl = absUrl(id);
  const html = await fetchHtml(detailUrl, 8000);
  if (!html) return { list: [] };
  const $ = cheerio.load(html);
  const name = cleanText($('h1').first().text()) || cleanText($('title').text());
  const cover = shrinkCover(absUrl($('meta[property="og:image"]').attr('content')));
  const content = cleanText($('#post-content').text());
  // 播放：解出嵌页，逐个解析成真地址；解析失败的线路直接省略。
  const embeds = extractEmbeds(html);
  const eps = [];
  const allResolved = [];
  for (const em of embeds.slice(0, 8)) {
    let rows = await resolveEmbedRelay(em);
    if (!rows || !rows.length) rows = await resolveEmbed(em).catch(() => []);
    allResolved.push(rows || []);
  }
  const flat = [];
  for (const resolved of allResolved) for (const r of resolved) if (r.url) flat.push(r);
  const lineRank = (r) => {
    const lb = String(r.label || '');
    const resM = lb.match(/(\d{3,4})P/i);
    const res = resM ? parseInt(resM[1], 10) : 0;
    if (/minochinos/i.test(lb)) return 0 - res / 10000;
    if (/^VS/i.test(lb)) return 10 - res / 10000;
    return 20 - res / 10000;
  };
  flat.sort((a, b) => lineRank(a) - lineRank(b));
  for (const r of flat) {
    eps.push(r.label + '$' + detailUrl + '@@' + encodeURIComponent(r.embed || '') + '@@' + r.url);
  }
  const vod = {
    vod_id: detailUrl,
    vod_name: name || detailUrl,
    vod_pic: cover,
    vod_remarks: '',
    vod_content: content,
    vod_play_from: NAME,
    vod_play_url: eps.join('#'),
  };
  // 字幕：只有片名含可抽番号才预热（无番号不接）。
  const subUrls = eps.map((e) => e.split('@@').pop()).filter(Boolean);
  for (const u of subUrls) subCacheName(u, name);
  if (subUrls.length && subExtractCode(name)) {
    (async () => {
      for (const u of subUrls) {
        try { await subSearchAll(u); } catch (e) {}
      }
    })().catch(() => {});
  }
  return { list: [vod] };
}


// VS 现铸：get 签名地址 -> 手动跟跳到最终 CDN 地址（带 cookie）；最终地址走本地代理取流
const vsAgent = new https.Agent({ rejectUnauthorized: false });
async function vsGet(url, referer, cookie, range) {
  const headers = { 'User-Agent': UA, 'Referer': referer || 'https://vsembed.com/', 'Accept': '*/*' };
  if (cookie) headers['Cookie'] = cookie;
  if (range) headers['Range'] = range;
  const r = await req.get(url, { headers, timeout: 20000, responseType: 'arraybuffer', maxRedirects: 0, validateStatus: () => true, httpsAgent: vsAgent });
  const sc = r.headers && (r.headers['set-cookie'] || []);
  const ck = (Array.isArray(sc) ? sc : [sc]).map((x) => String(x).split(';')[0]).filter(Boolean).join('; ');
  return { status: r.status, buf: r.data ? Buffer.from(r.data) : Buffer.alloc(0), location: (r.headers && r.headers.location) || '', cookie: ck || cookie || '', headers: r.headers || {} };
}
let VS_STAGE = '';
function vsIsMp4(buf, headers) {
  if (!buf || buf.length < 12) return false;
  if (buf.toString('latin1', 4, 8) === 'ftyp') return true;
  const ct = String((headers && (headers['content-type'] || headers['Content-Type'])) || '');
  if (/video\//i.test(ct) && buf[0] !== 0x3c) return true;
  return false;
}
async function vsFollowMp4(url, cookie, referer) {
  let cur = url;
  let ck = cookie || '';
  for (let hop = 0; hop < 6; hop++) {
    const r = await vsGet(cur, referer, ck, 'bytes=0-1023');
    ck = r.cookie;
    if (r.status >= 300 && r.status < 400 && r.location) { cur = new URL(r.location, cur).href; continue; }
    if ((r.status === 200 || r.status === 206) && vsIsMp4(r.buf, r.headers)) return cur;
    // 中间页（HTML）：从页面里找真媒体链再跟一层
    const txt = r.buf.toString('utf8');
    if (txt && txt[0] === '<') {
      const cand = txt.match(/(?:href|src)="([^"]+(?:\.mp4[^"]*|\/download\/[^"]*|token=[^"]*))"/i) ||
        txt.match(/content="0;url=([^"]+)"/i);
      if (cand) { cur = new URL(cand[1].replace(/&amp;/g, '&'), cur).href; continue; }
    }
    return '';
  }
  return '';
}
async function vsMintFinal(code, tier) {
  const embed = 'https://vsembed.com/' + code;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // 暖会话：嵌页 + stream 接口收 cookie（get 可能查会话）
      let cookie = '';
      try { const w1 = await vsGet(embed, 'https://popjav.in/', '', ''); cookie = w1.cookie; } catch (e) { /* 继续 */ }
      try { const w2 = await vsGet('https://vsembed.com/api/stream?s=' + code + '&ld=1', embed, cookie, ''); cookie = w2.cookie; } catch (e) { /* 继续 */ }
      const g = await vsGet('https://vsembed.com/api/download/get?s=' + code + '&t=' + encodeURIComponent(tier), embed, cookie, '');
      cookie = g.cookie;
      if (g.status === 403) VS_STAGE = 'GET_403';
      const body = g.buf.toString('utf8');
      const hm = body && body.match(/href="([^"]+)"/);
      if (!hm) { if (!VS_STAGE) VS_STAGE = 'GET_NOHREF'; continue; }
      const url = hm[1].replace(/&amp;/g, '&');
      const fin = await vsFollowMp4(url, cookie, embed);
      if (fin) { VS_STAGE = 'OK'; return fin; }
      VS_STAGE = 'FOLLOW_FAIL';
    } catch (e) { /* 重铸一轮 */ }
  }
  return '';
}
function vsB64url(s) { return Buffer.from(String(s || ''), 'utf8').toString('base64url'); }
function vsUnb64url(s) { return Buffer.from(String(s || ''), 'base64url').toString('utf8'); }
function vsProxyUrl(reqIn, targetUrl) {
  try {
    const server = reqIn?.server;
    const dynamic = server?.address?.()?.dynamic || 'js2p://_WEB_';
    const prefix = server?.prefix || ('/spider/' + KEY + '/3');
    return dynamic + prefix + '/proxy/mp4?u=' + vsB64url(targetUrl);
  } catch (e) { return ''; }
}
async function vsProxy(request, reply) {
  const q = request?.query || {};
  let target = '';
  try { target = vsUnb64url(q.u || ''); } catch (e) { reply.code(400).send('bad u'); return; }
  if (!/^https?:\/\//.test(target)) { reply.code(400).send('bad u'); return; }
  try {
    const range = request?.headers && request.headers.range;
    let url = target;
    let cookie = '';
    for (let hop = 0; hop < 5; hop++) {
      const r = await vsGet(url, 'https://vsembed.com/', cookie, range || '');
      cookie = r.cookie;
      if (r.status >= 300 && r.status < 400 && r.location) { url = new URL(r.location, url).href; continue; }
      if (!r.buf.length) { reply.redirect(target); return; }
      reply.header('Content-Type', 'video/mp4');
      reply.header('Accept-Ranges', 'bytes');
      const cr = r.headers['content-range'] || r.headers['Content-Range'];
      const cl = r.headers['content-length'] || r.headers['Content-Length'];
      if (r.status === 206 && cr) { reply.code(206); reply.header('Content-Range', cr); }
      else if (cl) reply.header('Content-Length', cl);
      reply.send(r.buf);
      return;
    }
    reply.redirect(target);
  } catch (e) { try { reply.redirect(target); } catch (e2) { /* 已发送则忽略 */ } }
}
async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = String(Array.isArray(body.id) ? body.id[0] : body.id || '').trim();
  if (id.includes('$')) id = id.split('$').pop();
  const vsTok = id.match(/vs:([A-Za-z0-9]+)@(\d+p)/) || String(body.id || '').match(/vs:([A-Za-z0-9]+)@(\d+p)/);
  if (vsTok) {
    const mp4 = await vsMintFinal(vsTok[1], vsTok[2]);
    if (mp4) {
      const pu = vsProxyUrl(reqIn, mp4);
      if (pu) return { parse: 0, url: pu, header: { 'User-Agent': UA } };
      return { parse: 0, url: mp4, header: { 'User-Agent': UA, 'Referer': 'https://vsembed.com/', 'Origin': 'https://vsembed.com' } };
    }
    // 铸造失败兜底：WebView 嗅探嵌页（真浏览器过验证，页内播放器取流）
    try {
      const sniffer = await reqIn.server.messageToDart({
        action: 'sniff',
        opt: { url: 'https://vsembed.com/' + vsTok[1], timeout: 25000, rule: 'http((?!http).){12,}?\\.(mp4|m3u8)' },
      });
      if (sniffer && sniffer.url) {
        const sref = (sniffer.headers && (sniffer.headers['referer'] || sniffer.headers['Referer'])) || 'https://vsembed.com/';
        if (/\.mp4/i.test(sniffer.url)) {
          const pu2 = vsProxyUrl(reqIn, sniffer.url);
          if (pu2) return { parse: 0, url: pu2, header: { 'User-Agent': UA } };
        }
        return { parse: 0, url: sniffer.url, header: { 'User-Agent': UA, 'Referer': sref } };
      }
      VS_STAGE = (VS_STAGE || 'FAIL') + '+SNIFF0';
    } catch (e) { VS_STAGE = (VS_STAGE || 'FAIL') + '+SNIFF_EXC'; }
    return { parse: 0, url: '' };
  }
  if (!id) return { parse: 0, url: '' };
  let durl = '';
  let url = id;
  let embed = '';
  const at = id.indexOf('@@');
  if (at >= 0) {
    durl = id.slice(0, at);
    const rest = id.slice(at + 2);
    const at2 = rest.indexOf('@@');
    if (at2 >= 0) {
      try { embed = decodeURIComponent(rest.slice(0, at2)); } catch (e) { embed = ''; }
      url = rest.slice(at2 + 2);
    } else {
      url = rest;
    }
  }
  if (!url) return { parse: 0, url: '' };
  const regTitle = subNameCache.get(url) || '';
  const subs = subExtractCode(regTitle)
    ? await Promise.race([subSearchAll(url).catch(() => []), new Promise((r) => setTimeout(() => r([]), 3000))])
    : [];
  const result = {
    parse: 0,
    url,
    header: embed
      ? (() => { const fe = /minochinos\.com\/v\/([A-Za-z0-9]+)/.test(embed) ? 'https://callistanise.com/v/' + embed.match(/minochinos\.com\/v\/([A-Za-z0-9]+)/)[1] : embed; return { 'User-Agent': UA, Referer: fe, Origin: (() => { try { return new URL(fe).origin; } catch (e) { return HOST; } })() }; })()
      : { 'User-Agent': UA, Referer: durl || HOST + '/', Origin: HOST },
  };
  if (subs && subs.length) result.subs = subs;
  return result;
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const wd = String(body.wd || '').trim();
  if (!wd) return { page, pagecount: page, limit: 36, total: 0, list: [] };
  // 搜索走 /search/<词>（VM 实测：/?s= 会撞 Cloudflare 403，/search/ 回 200 且同卡片结构）
  const url = page > 1
    ? HOST + '/search/' + encodeURIComponent(wd) + '/page/' + page
    : HOST + '/search/' + encodeURIComponent(wd);
  const html = await fetchHtml(url);
  const list = parseCards(html);
  const pagecount = list.length ? parsePagecount(html, page) : page;
  return { page, pagecount, limit: list.length || 36, total: pagecount * 36, list };
}

// ---------------- 字幕聚合 (Layer A 铺开, 2026-10-23) ----------------
// 与 bestjavporn 试点同一实现 (提交 9c339419, 用户真机确认
// MiraPlayer 可加载并选择字幕): 点播时按片名/番号并行搜迅雷看看
// oracle (首档; 「迅雷」与「迅雷看看」实为同一接口) + SubtitleCat
// (第二档), 合并排序 = 来源档位 -> 语言 (简中>繁中>双语>英文>
// 其他) -> 番号命中 -> 热度, 只收 .srt/.vtt/.ass/.ssa 直链, 上限
// 10 条, 以 TVBox 标准 subs:[{name,url,format}] 挂到 play 结果。
// 总预算 6s、单请求 4~5s、全程框架 req (NOFETCH 安全)、结果缓存
// 10 分钟 (空结果不缓存); 无命中时不带 subs 键, play 返回与接入
// 前逐字段一致。SubHD (下载被站方门控) 与射手 (源站 522) 不接入。
const SUB_UA = (typeof UA !== 'undefined' && UA) ? UA : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko)';

function subCleanText(s) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

// subHttp: 与试点 reqRaw 同语义 (状态码不抛错、仅 2xx 给正文、
// 文本恒等变换防自动 JSON 解析), 底层框架 req。
async function subHttp(url, headers, timeoutMs) {
  try {
    const r = await req.request({
      method: 'GET',
      url,
      headers: headers || {},
      timeout: timeoutMs || 10000,
      responseType: 'text',
      transformResponse: [(d) => d],
      validateStatus: () => true,
      maxRedirects: 5,
    });
    const text = typeof r.data === 'string' ? r.data : (r.data == null ? '' : String(r.data));
    const ok = r.status >= 200 && r.status < 300;
    return { status: r.status || 0, body: ok ? text : '' };
  } catch (e) {
    return { status: 0, body: '' };
  }
}

// play 入参归一: 个别 App 会把 "集名$播放id" 整段传回, 集名短且
// 不含 {/http 时剥掉前缀, 与 detail 登记的 episode id 对齐。
function subNormKey(k) {
  const s = String(k || '');
  const i = s.indexOf('$');
  if (i > 0) {
    const before = s.slice(0, i);
    if (before.length <= 30 && !/[{/]/.test(before) && !/http/i.test(before)) return s.slice(i + 1).trim();
  }
  return s.trim();
}

// detail 侧登记: 片名按 [detail 入参 id, vod_id, 每个 episode 的
// 播放 id] 多键写入 subNameCache, 并以首个 episode id 预热搜索。
function subRegister(detailIds, vod) {
  try {
    if (!vod || !vod.vod_name) return;
    const name = String(vod.vod_name);
    const keys = new Set();
    for (const i of (Array.isArray(detailIds) ? detailIds : [detailIds])) {
      if (i) keys.add(String(i));
    }
    if (vod.vod_id) keys.add(String(vod.vod_id));
    const eps = [];
    for (const grp of String(vod.vod_play_url || '').split('$$$')) {
      for (const seg of grp.split('#')) {
        const k = seg.indexOf('$');
        if (k >= 0) {
          const ep = seg.slice(k + 1);
          if (ep) { keys.add(ep); eps.push(ep); }
        }
      }
    }
    for (const k of keys) subCacheName(k, name);
    const warmKey = eps[0] || (vod.vod_id ? String(vod.vod_id) : '');
    if (warmKey) subWarm(warmKey);
  } catch (e) { /* 字幕登记失败不影响详情 */ }
}

// play 侧挂载: 仅当结果带非空 url 且字幕有命中时才加 subs 键。
async function subAttach(res, subsP) {
  try {
    const subs = await subsP;
    if (subs && subs.length && res && typeof res === 'object' && res.url) res.subs = subs;
  } catch (e) { /* 字幕挂载失败不影响播放结果 */ }
  return res;
}

// ---------------- 字幕聚合 (Layer A 重写, 2026-10-23) ----------------
// 按用户自有迅雷看看 REX 组件 (xunlei.subtitle) 的方法重写: 旧版把
// [番号, 全标题, 番号+标题] 多个键的召回合并成一池只排序不过滤,
// 全标题键的模糊召回灌进大量别片字幕 (实测 JUR-887 全标题键池
// 前排即 JUX-021 等别片), 且迅雷档位恒占满上限 10, SubtitleCat
// 永远挤不进来。新版三招 (与组件一致):
// (a) 键序逐个查、首个有结果的键即停 — 番号键命中的池小而准;
// (b) 命中后严过滤: 条目 name/langs/ext 须含番号 (宽松形亦可)
//     或片名全文, 不含的全扔, 无回退 (组件原法的回退宽松名单
//     在冷门番号上会把邻近番号的模糊池整池放行, 实测有害已删;
//     乱码单字键亦实测能召回无关字幕, 同样靠严过滤挡下);
// (c) 组件打分: cid_match 100000、含番号 +25000, 再加 oracle 自
//     带 score / fingerprintScore / 下载量, 按名+址去重取 top。
// 槽位 (用户钦定): 迅雷 (键序 [番号, 紧凑番号]) > 迅雷看看
// (组件完整键序 [番号, 紧凑番号, 番号+标题, 紧凑番号+标题,
// 全标题]) > SubtitleCat; 两迅雷槽同走同一 oracle 接口、不管
// 重不重复, 合并按 URL 去重、同条归高档位。合并序 = 档位 ->
// 语言 (简中>繁中>双语>英文>日文>其他, 沿用 subLangOf 口径)
// -> 分数; 全局上限 10、单槽软上限 8 (SubtitleCat 留位)。
// 全程 subHttp (框架 req 主栈), 迅雷系逐请求超时 3s、键序串行
// 首中即停; 总预算 6s、失败全静默; 无结果时 play 返回对象不带
// subs 键, 与未接入前逐字段一致。SubHD (下载被站方门控) 与
// 射手 (源站 522) 仍不接入。
const SUB_TTL = 10 * 60 * 1000;
const subNameCache = new Map();   // durl -> 片名 (detail 时 best-effort 写入)
const subResultCache = new Map(); // durl -> {ts, subs}

function subCacheName(durl, name) {
  if (!durl || !name) return;
  subNameCache.set(durl, String(name));
  if (subNameCache.size > 200) subNameCache.delete(subNameCache.keys().next().value);
}

function subSlugTitle(durl) {
  const slug = (String(durl || '').match(/\/video\/([^/]+)\//) || [])[1] || '';
  return slug ? subCleanText(slug.replace(/[-_]+/g, ' ')) : '';
}

// 番号抽取 (移植自迅雷看看 REX 组件 extractSearchCode 的核心档)
function subExtractCode(text) {
  const s = String(text || '').toUpperCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ');
  const pats = [
    /\bFC2(?:[- ]?PPV)?[- ]?\d{5,8}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{2,8}[A-Z]?\b/,
  ];
  for (const re of pats) {
    const m = s.match(re);
    if (m) return m[0].replace(/\s+/g, '-').replace(/-+/g, '-');
  }
  return '';
}

// 搜索上下文: 片名、番号、紧凑番号、标题部分 (去番号与噪声词)
function subCtx(durl) {
  const title = (subNameCache.get(durl) || subSlugTitle(durl) || '').trim();
  const code = subExtractCode(title) || subExtractCode(String(durl || ''));
  const compact = code ? code.replace(/[-_ ]/g, '') : '';
  let titlePart = '';
  if (code && title) {
    titlePart = title
      .replace(new RegExp(code.replace(/[-_]/g, '[-_ ]?'), 'i'), ' ')
      .replace(/\b(UNCENSORED|LEAK|OTHER|COMPLETE|FULL|HDR|WEB|BLURAY|BDRIP|WEBDL|REMUX|X264|X265|10BIT|8BIT|HEVC|AVC)\b/gi, ' ')
      .replace(/\b(?:EP|E|S|SEASON)\s*\d{1,3}\b/gi, ' ')
      .replace(/^[\s\-_:]+|[\s\-_:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (titlePart === code || titlePart === compact) titlePart = '';
  }
  return { title, code, compact, titlePart };
}

// 迅雷槽键序: 只番号两键 (锚定)
function subKeysX(ctx) {
  const keys = [];
  if (ctx.code) {
    keys.push(ctx.code);
    if (ctx.compact && ctx.compact !== ctx.code) keys.push(ctx.compact);
  }
  return keys;
}

// 迅雷看看槽键序: 组件完整键序 (番号、紧凑番号、番号+标题、
// 紧凑番号+标题、全标题), 逐个查、首中即停。
function subKeysXL(ctx) {
  const keys = subKeysX(ctx);
  if (ctx.code && ctx.titlePart) {
    keys.push(ctx.code + ' ' + ctx.titlePart);
    keys.push(ctx.compact + ' ' + ctx.titlePart);
  }
  if (ctx.title && ctx.title !== ctx.code) keys.push(ctx.title);
  return [...new Set(keys)].filter((k) => k.length >= 2);
}

// 严过滤的匹配文本 (组件口径: 片名 + 上下文, 全小写与去分隔符两形)
function subMatchOf(durl, ctx) {
  const text = ((ctx.title || '') + ' ' + String(durl || '')).trim().toLowerCase();
  const title = (ctx.title || '').toLowerCase();
  return {
    text,
    loose: text.replace(/[-_\s.]/g, ''),
    title,
    titleLoose: title.replace(/[-_\s.]/g, ''),
  };
}

// 语言判定: rank 越小越优先 (简中 > 繁中 > 双语 > 英文 > 其他)
function subLangOf(name, langs) {
  const s = (String(name || '') + ' ' + String(langs || '')).toLowerCase();
  // 尾码优先 (2026-11-07)：SubtitleCat 文件形如 "<标题>-<语码>.srt"，尾码才是文件实际语言；标题里的"简体中文"是原字幕名，不能覆盖尾码。
  const tail = String(name || '').match(/[-_.]([a-z]{2,3})\.(?:srt|vtt|ass|ssa)$/i);
  if (tail) {
    const c = tail[1].toLowerCase();
    if (c === 'zh' || c === 'chs' || c === 'cn' || c === 'hans') return { tag: '简中', rank: 0 };
    if (c === 'cht' || c === 'tw' || c === 'hant') return { tag: '繁中', rank: 1 };
    if (c === 'en' || c === 'eng') return { tag: '英文', rank: 3 };
    if (c === 'ja' || c === 'jpn' || c === 'jp') return { tag: '日文', rank: 4 };
    if (/^(fr|fre|de|ger|es|spa|it|ita|pt|por|ru|rus|nl|dut|sv|swe|da|dan|fi|fin|no|nor|pl|pol|cs|cze|sk|slo|hu|hun|ro|rum|bg|bul|uk|ukr|el|gre|tr|tur|ar|ara|he|heb|hi|hin|id|ind|ms|may|vi|vie|th|tha|km|khm|ko|kor|ak|af|afr|sq|alb|eu|baq|ca|cat|gl|glg|cy|wel|ga|gle|gd|gla|br|bre|co|cos|eo|epo|et|est|lv|lav|lt|lit|mt|mlt|sl|slv|mk|mac|sr|srp|hr|hrv|bs|bos|am|amh|so|som|sw|swa|yo|yor|ig|ibo|ha|hau|zu|zul|xh|xho|st|sot|sn|sna|ka|geo|hy|arm|az|aze|kk|kaz|uz|uzb|mn|mon|ky|kir|tg|tgk|tk|tuk|ti|tir|fa|per|ur|urd|bn|ben|ta|tam|te|tel|ml|mal|mr|mar|pa|pan|gu|guj|kn|kan|as|asm|or|ori|sa|san|ne|nep|si|sin|my|bur|lo|lao)$/.test(c)) return { tag: '', rank: 5 };
  }
  if (/简体|简中|chs|zh[-_. ]?cn|zh[-_. ]?hans/.test(s)) return { tag: '简中', rank: 0 };
  if (/繁体|繁中|cht|zh[-_. ]?tw|zh[-_. ]?hk|zh[-_. ]?hant/.test(s)) return { tag: '繁中', rank: 1 };
  if (/双语|中英|中日|bilingual/.test(s)) return { tag: '双语', rank: 2 };
  if (/英文|english|eng|(^|[-_. ])en([-_. ]|$)/.test(s)) return { tag: '英文', rank: 3 };
  if (/日文|日语|japanese|jpn|(^|[-_. ])ja([-_. ]|$)/.test(s)) return { tag: '日文', rank: 4 };
  return { tag: '', rank: 5 };
}

const SUB_TEXT_RE = /\.(srt|vtt|ass|ssa)(\?|#|$)/i;

// 文本字幕格式判定: 文件名扩展名 > 条目 ext 字段 > url 后缀;
// 压缩包一律剔除 (与组件 getExt 口径一致, 只认 srt/vtt/ass/ssa)。
function subFmtOf(name, ext, url) {
  const hay = (String(name || '') + ' ' + String(url || '')).toLowerCase();
  if (/\.(zip|rar|7z)(\?|#|$)/.test(hay)) return '';
  const fromName = String(name || '').toLowerCase().match(/\.(srt|vtt|ass|ssa)$/);
  if (fromName) return fromName[1];
  const e = String(ext || '').toLowerCase().replace(/^\./, '');
  if (/^(srt|vtt|ass|ssa)$/.test(e)) return e;
  const fromUrl = String(url || '').match(SUB_TEXT_RE);
  if (fromUrl) return fromUrl[1].toLowerCase();
  return '';
}

// 裸哈希名不可读: 显示名换成番号字幕 (匹配/过滤仍用原名)
function subDispName(nm, code) {
  const base = String(nm || '').replace(/\.(srt|vtt|ass|ssa)$/i, '');
  if (/^[0-9a-f]{24,}$/i.test(base.trim())) return code ? code + ' 字幕' : '字幕';
  return nm;
}

// oracle 单键查询 (同趟搜索内按键缓存, 两槽共用, 不重复发请求)
async function subOracle(key, ocache) {
  if (ocache.has(key)) return ocache.get(key);
  const p = (async () => {
    const r = await subHttp('https://api-shoulei-ssl.xunlei.com/oracle/subtitle?name=' + encodeURIComponent(key),
      { 'User-Agent': 'ForwardWidgets/1.0.2', Accept: '*/*' }, 3000);
    if (r.status !== 200 || !r.body) return [];
    let j;
    try { j = JSON.parse(r.body); } catch (e) { return []; }
    if (!j || Number(j.code) !== 0 || !Array.isArray(j.data)) return [];
    return j.data;
  })();
  ocache.set(key, p);
  return p;
}

// oracle 条目归一 (组件 normalizeResult 的字段口径)
function subNormItem(it) {
  const name = String(it.name || it.Name || it.title || it.Title || it.filename || it.FileName || '字幕');
  const langs = Array.isArray(it.languages) ? it.languages.join(',')
    : (Array.isArray(it.Languages) ? it.Languages.join(',') : String(it.langs || it.Langs || it.language || ''));
  return {
    name,
    langs,
    ext: String(it.ext || it.Ext || it.format || it.Format || ''),
    url: String(it.url || it.Url || ''),
    cid: Boolean(it.cid_match ?? it.CidMatch),
    down: Number(it.down_count || it.DownCount || it.downloads || it.Downloads || 0) || 0,
    score: Number(it.score || it.Score || 0) || 0,
    fp: Number(it.fingerprintf_score || it.fingerprint_score || it.FingerprintScore || it.fingerprintfScore || 0) || 0,
    duration: Number(it.duration || it.Duration || 0) || 0,
    size: Number(it.file_size || it.FileSize || it.size || it.Size || 0) || 0,
  };
}

// 严过滤 (组件口径): 条目 name/langs/ext 须含番号 (原形或宽松
// 形) 或片名全文, 否则扔掉。片名分支必须守非空: 个别蜘蛛的
// 播放 id 与 detail 登记键对不上时片名缓存会落空 (title=''),
// 空串是任何字符串的子串, 不守就会全池放行 (bigbuttshub 实测
// 教训: 假番号 EMPTY-24 搜出的 Sherlock 剧集字幕整页漏入)。
function subRelevant(it, ctx, match) {
  const text = (it.name + ' ' + it.langs + ' ' + it.ext).toLowerCase();
  const loose = text.replace(/[-_\s.]/g, '');
  if (ctx.code) {
    if (text.includes(ctx.code.toLowerCase())) return true;
    if (ctx.compact && loose.includes(ctx.compact.toLowerCase())) return true;
  }
  if (!match.text) return false;
  return text.includes(match.text) || loose.includes(match.loose)
    || (match.title ? (text.includes(match.title) || loose.includes(match.titleLoose)) : false)
    || match.text.includes(text);
}

// 组件打分 (scoreItem 的电影路径): cid_match 100000、含番号
// +25000、oracle 自带 score/fingerprintScore、下载量、时长/大小。
function subScoreItem(it, ctx, match) {
  const text = (it.name + ' ' + it.langs + ' ' + it.ext).toLowerCase();
  const loose = text.replace(/[-_\s.]/g, '');
  let s = (it.cid ? 100000 : 0) + it.down / 10000;
  if (ctx.code && (text.includes(ctx.code.toLowerCase()) || (ctx.compact && loose.includes(ctx.compact.toLowerCase())))) s += 25000;
  s += Math.max(0, it.score) + Math.max(0, it.fp);
  if (it.duration > 0) s += 50;
  if (it.size > 0) s += Math.min(it.size / 1024 / 1024, 20);
  if (match.title && (text.includes(match.title) || loose.includes(match.titleLoose))) s += 1000;
  if (ctx.code) s += 500;
  if (text.includes('sub') || text.includes('subtitle') || text.includes('字幕')) s += 300;
  return s;
}

// 迅雷系槽位 (迅雷 tier 0 / 迅雷看看 tier 1): 键序逐个查、首个
// 有结果的键即停; 命中池只过严过滤、无任何回退 — 组件原法的
// 「过滤到空回退宽松名单」在冷门番号上实测有害 (oracle 对无精
// 确字幕的番号返回邻近番号的模糊池, 回退等于整池垃圾放行:
// MOGK-006 挂上 MOGK-004/002、FC2-PPV-4991508 挂上他人番号),
// 与「宁缺毋滥」冲突, 故删除 (与 REX 版相关性闸门口径一致)。
async function subSlotOracle(keys, src, tier, ctx, match, ocache, bag) {
  let pool = null;
  for (const k of keys) {
    const list = await subOracle(k, ocache);
    if (list && list.length) { pool = list; break; }
  }
  if (!pool) return;
  const items = [];
  for (const raw of pool) {
    if (!raw) continue;
    const it = subNormItem(raw);
    if (!it.url) continue;
    const fmt = subFmtOf(it.name, it.ext, it.url);
    if (!fmt) continue;
    items.push({ name: it.name, langs: it.langs, ext: it.ext, url: it.url, fmt, norm: it });
  }
  if (!items.length) return;
  const finalItems = items.filter((it) => subRelevant(it, ctx, match));
  for (const it of finalItems) {
    const lang = subLangOf(it.name, it.langs);
    bag.push({ src, tier, name: subDispName(it.name, ctx.code), url: it.url, fmt: it.fmt, lang: lang.tag, langRank: lang.rank, score: subScoreItem(it.norm, ctx, match), dur: it.norm.duration });
  }
}

// SubtitleCat 槽 (tier 2): 沿用旧芯搜索/解析 (按番号键搜、逐页
// 取按语言分的直链), 同样过严过滤 (无回退)。
async function subFromSubtitleCat(ctx, match, bag) {
  const key = ctx.code || ctx.title;
  if (!key) return;
  const r = await subHttp('https://subtitlecat.com/index.php?search=' + encodeURIComponent(key),
    { 'User-Agent': SUB_UA, Referer: 'https://subtitlecat.com/' }, 5000);
  if (r.status !== 200 || !r.body) return;
  const pages = [];
  const seen = new Set();
  for (const m of r.body.matchAll(/href="(subs\/\d+\/[^"]+\.html)"/g)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    pages.push(m[1]);
    if (pages.length >= 3) break;
  }
  await Promise.all(pages.map(async (p) => {
    const pr = await subHttp('https://subtitlecat.com/' + p, { 'User-Agent': SUB_UA, Referer: 'https://subtitlecat.com/' }, 4000);
    if (pr.status !== 200 || !pr.body) return;
    for (const m of pr.body.matchAll(/href="(\/subs\/\d+\/[^"]+\.(?:srt|vtt|ass))"/gi)) {
      let nm = m[1].split('/').pop() || '字幕';
      try { nm = decodeURIComponent(nm); } catch (e) { /* 保持原样 */ }
      if (!subRelevant({ name: nm, langs: '', ext: '' }, ctx, match)) continue;
      const lang = subLangOf(nm, '');
      const fmt = (nm.match(/\.(srt|vtt|ass)$/i) || [])[1].toLowerCase();
      bag.push({ src: 'SubtitleCat', tier: 2, name: nm, url: 'https://subtitlecat.com' + m[1], fmt, lang: lang.tag, langRank: lang.rank, score: 0 });
    }
  }));
}

// 合并: 档位 -> 语言 -> 分数; 按 URL 去重 (同条归先到高档位);
// 全局上限 10、单槽软上限 8 (给 SubtitleCat 留位)。
// 时长后缀（2026-11-02）：oracle 给毫秒（>100000 视为毫秒除 1000），
// 秒级原值直接用；无时长不显示、不编造。
// 去重键用秒（2026-11-02 名字+时长口径）：毫秒值 >100000 除 1000；
// 无时长记 nodur（沿用名字去重）；同名同时长才算重复。
function subDurSec(v) {
  let s = Number(v) || 0;
  if (s > 100000) s = Math.floor(s / 1000);
  return s > 0 ? s : 0;
}
function subDurStr(v) {
  let s = Number(v) || 0;
  if (s > 100000) s = Math.floor(s / 1000);
  if (s <= 0) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
}
function subMerge(items) {
  const sorted = items.slice().sort((a, b) =>
    (a.tier - b.tier) || (a.langRank - b.langRank) || (b.score - a.score) || String(a.name).localeCompare(String(b.name)));
  const seenUrl = new Set();
  const seenName = new Set();
  const perTier = {};
  const out = [];
  for (const it of sorted) {
    if (out.length >= 10) break;
    if (seenUrl.has(it.url)) continue;
    const nameKey = (it.lang || '') + '|' + it.name.toLowerCase().replace(/\.(srt|vtt|ass|ssa)$/i, '') + '|' + (subDurSec(it.dur) || 'nodur');
    if (seenName.has(nameKey)) continue;
    if ((perTier[it.tier] || 0) >= 8) continue;
    seenUrl.add(it.url);
    seenName.add(nameKey);
    perTier[it.tier] = (perTier[it.tier] || 0) + 1;
    const cleanName = it.name.replace(/\.(srt|vtt|ass|ssa)$/i, '').slice(0, 60);
    const dur = subDurStr(it.dur);
    out.push({ name: it.src + '·' + (it.lang ? it.lang + '·' : '') + cleanName + (dur ? '·' + dur : ''), url: it.url, format: it.fmt });
  }
  return out;
}

const subInflight = new Map(); // durl -> Promise<subs> (detail 预热与 play 共用同一趟)

async function subSearchAll(durl) {
  const hit = subResultCache.get(durl);
  if (hit && Date.now() - hit.ts < SUB_TTL) return hit.subs;
  if (subInflight.has(durl)) return subInflight.get(durl);
  const p = (async () => {
    const ctx = subCtx(durl);
    let subs = [];
    if (ctx.code || ctx.title) {
      const match = subMatchOf(durl, ctx);
      const bag = [];
      const ocache = new Map();
      // 串行跑字幕源（并行突发请求会打挂用户 VPN）：一源有货就少跑后面
      const all = (async () => {
        await subSlotOracle(subKeysX(ctx), '迅雷', 0, ctx, match, ocache, bag).catch(() => {});
        if (bag.length < 3) await subSlotOracle(subKeysXL(ctx), '迅雷看看', 1, ctx, match, ocache, bag).catch(() => {});
        if (bag.length < 3) await subFromSubtitleCat(ctx, match, bag).catch(() => {});
      })();
      // 总预算 6s: 到点先用已入 bag 的部分合并返回; 后台源跑完
      // 后若凑出结果再迟填缓存 (慢出口下 detail 预热靠此命中)。
      // 空结果不缓存 (无字幕的片每次点播重查, 由在途去重兜底)。
      await Promise.race([all, new Promise((r) => setTimeout(r, 5000))]);
      subs = subMerge(bag);
      if (subs.length) {
        subResultCache.set(durl, { ts: Date.now(), subs });
        if (subResultCache.size > 200) subResultCache.delete(subResultCache.keys().next().value);
      } else {
        all.then(() => {
          const late = subMerge(bag);
          if (late.length) {
            subResultCache.set(durl, { ts: Date.now(), subs: late });
            if (subResultCache.size > 200) subResultCache.delete(subResultCache.keys().next().value);
          }
        }).catch(() => {});
      }
    }
    return subs;
  })();
  subInflight.set(durl, p);
  try { return await p; } finally { subInflight.delete(durl); }
}

// detail 入口即预热 (不 await): 慢出口下单趟搜索可达数秒, 让它
// 与详情页的铸造链并行跑, 用户点播时 play 直接命中缓存/在途。
function subWarm(durl) {
  // 不再详情预热：与详情解析叠加的突发请求会打挂用户 VPN；play 时 3 秒预算内现查+缓存
}

export default function spider() {
  return {
    meta: { key: KEY, name: NAME, type: 3 },
    api: async (fastify) => {
      fastify.post('/init', init);
      fastify.post('/home', home);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
      fastify.get('/proxy/mp4', vsProxy);
    },
  };
}
