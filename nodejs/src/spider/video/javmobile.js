import req from '../../util/req.js';

// JavMobile (py_javmobile)
// 站点: https://javmobile.net/ (WordPress JAV 站，无反爬)
// 列表: GET /{cat}/[/page/N/]  30 条/页
// 搜索: GET /?s={kw}[/page/N/]  30 条/页
// 详情: GET /{slug}/  内联 JS var SOURCES = [upload18, audinifer]
// 播放: Server1 upload18.org -> window.PLAYER_CONFIG.m3u8 (helvid.com 直链, parse:0)
//       兜底 Server2 audinifer.com -> 解 pack 混淆 JS 取 m3u8

const KEY = 'py_javmobile';
const NAME = 'JavMobile';
const SITE = 'https://javmobile.net';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
// 手机 UA：helvid 的 token 按设备签发 (d=apple/d=chromium)，用手机 UA 取 token
// 才能保证用户手机端（MiraPlayer 原生 UA）请求分片不 404
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const REFERER = SITE + '/';

// 8 个真实分类 (2026-10-20 从首页导航实测)
const CATS = [
  { type_id: 'latest', type_name: '最新' },
  { type_id: 'censored', type_name: '有码' },
  { type_id: 'uncensored', type_name: '无码' },
  { type_id: 'uncensored-leaked', type_name: '破解无码' },
  { type_id: 'chinese-av', type_name: '国产' },
  { type_id: 'amateur', type_name: '素人' },
  { type_id: 'english-subtitle', type_name: '英字' },
  { type_id: 'actresses', type_name: '女优' },
];

function t(v) {
  return String(v == null ? '' : v).trim();
}

function clean(s) {
  return t(s)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#8217;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}

function fixUrl(u) {
  u = t(u);
  if (!u) return '';
  if (u.startsWith('//')) return 'https:' + u;
  if (u.startsWith('/')) return SITE + u;
  return u;
}

// 双通道: 先框架 req，失败再原生 fetch
// ua: 覆盖默认 UA（取 helvid token 时必须用手机 UA，否则签出的 d=chromium token 在手机端分片 404）
async function getHtml(url, referer, ua) {
  const headers = {
    'User-Agent': ua || UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.7',
    'Referer': referer || REFERER,
  };
  // 通道1: 框架 req
  try {
    const { data, status } = await req.get(url, { headers, timeout: 25000 });
    if (status === 200 && typeof data === 'string' && data.length > 1000) return data;
    if (status === 200 && data) return typeof data === 'string' ? data : '';
  } catch (e) { /* 换通道2 */ }
  // 通道2: 原生 fetch
  try {
    const r = await fetch(url, { headers });
    if (r.ok) {
      const txt = await r.text();
      if (txt.length > 1000) return txt;
    }
  } catch (e) { /* ignore */ }
  try {
    const sf = await fetch('https://site-fetch.li768435813.workers.dev/?u=' + encodeURIComponent(url), { headers });
    if (sf && sf.ok) { const t = await sf.text(); if (t && t.length > 200) return t; }
  } catch (e) {}
  return '';
}

// 解析列表卡片: article.loop-post > a[href] > h2.entry-title + img[src]
function parseCards(html) {
  const out = [];
  const seen = new Set();
  const re = /<article\s[^>]*class="[^"]*loop-post[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const card = m[1];
    const am = card.match(/<a\s[^>]*href="(https?:\/\/javmobile\.net\/[^"]+\/)"/);
    if (!am) continue;
    const durl = am[1];
    if (seen.has(durl)) continue;
    seen.add(durl);
    let title = '';
    const tm = card.match(/<h2[^>]*class="entry-title"[^>]*>([\s\S]*?)<\/h2>/);
    if (tm) title = clean(tm[1]);
    let pic = '';
    const im = card.match(/<img[^>]+src="([^"]+)"/);
    if (im) pic = fixUrl(im[1]);
    out.push({
      vod_id: durl,
      vod_name: title || durl.split('/').filter(Boolean).pop(),
      vod_pic: pic,
      vod_remarks: '',
    });
  }
  return out;
}

// 2026-11-01 女优重做：/actresses/ 是女优索引页（article.jdb-card 女优卡），
// 不是视频列表页；旧 parseCards 只认 article.loop-post，故女优分类永远为空。
// 解析女优卡：头像 + h3.jdb-name（英文名原文，不翻译）+ /star/<slug>/ 链接。
function parseActressCards(html) {
  const out = [];
  const seen = new Set();
  const re = /<article\s[^>]*class="[^"]*jdb-card[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const card = m[1];
    const am = card.match(/<a\s[^>]*href="https?:\/\/javmobile\.net\/star\/([a-z0-9\-]+)\/"/i);
    if (!am) continue;
    const slug = am[1].toLowerCase();
    if (seen.has(slug)) continue;
    seen.add(slug);
    let name = '';
    const nm = card.match(/<h3[^>]*class="[^"]*jdb-name[^"]*"[^>]*>([\s\S]*?)<\/h3>/i);
    if (nm) name = clean(nm[1]);
    if (!name) continue;
    out.push({ name, slug });
  }
  return out;
}

// 热门前一百：站方只有 ?jdb_sort=count（Most movies，默认）与 ?jdb_sort=name 两种排序，
// 没有播放量排行，故“热门”诚实地定义为默认 Most movies 顺序的前 100 人，不宣称按热度排。
// 每页 24 人，顺序拉第 1~5 页；p1 首张 Updating 是聚合占位卡、不是女优，必须跳过。
// jdb-count 数字明显虚高，不展示。模块级缓存，首次构建后不再重复拉取。
// 静态快照兜底（抓取日期：2026-11-01，VM 现取 /actresses/ 1~5 页，默认 Most movies 排序，
// 跳过 Updating 占位卡，取前 100 人；仅当实时拉取失败（空/异常/超时）时 home() 才用它，
// 实时拉取成功时一律用实时数据。快照会随时间变旧，仅作兜底，不宣称实时热门。
const TOP100_SNAPSHOT = [{"name": "Mina Kitano", "slug": "mina-kitano"}, {"name": "Yua Mikami", "slug": "yua-mikami"}, {"name": "Miu Shiramine", "slug": "miu-shiramine"}, {"name": "Nagi Hikaru", "slug": "nagi-hikaru"}, {"name": "Kaede Karen", "slug": "kaede-karen"}, {"name": "Actresses & Casts", "slug": "actresses-casts"}, {"name": "Yui Hatano", "slug": "yui-hatano"}, {"name": "Yumi Kazama", "slug": "yumi-kazama"}, {"name": "Julia", "slug": "julia"}, {"name": "Eimi Fukada", "slug": "eimi-fukada"}, {"name": "Reiko Kobayakawa", "slug": "reiko-kobayakawa"}, {"name": "Hana Haruna", "slug": "hana-haruna"}, {"name": "Yu Shinoda", "slug": "yu-shinoda"}, {"name": "Asahi Mizuno", "slug": "asahi-mizuno"}, {"name": "Momoko Isshiki", "slug": "momoko-isshiki"}, {"name": "Maki Hojo", "slug": "maki-hojo"}, {"name": "Ai Sayama", "slug": "ai-sayama"}, {"name": "Mako Oda", "slug": "mako-oda"}, {"name": "Meari Tachibana", "slug": "meari-tachibana"}, {"name": "Chitose Saegusa", "slug": "chitose-saegusa"}, {"name": "Ririko Kinoshita", "slug": "ririko-kinoshita"}, {"name": "Miu Shiromine", "slug": "miu-shiromine"}, {"name": "Nao Jinguuji", "slug": "nao-jinguuji"}, {"name": "Aka Asuka", "slug": "aka-asuka"}, {"name": "Hibiki Otsuki", "slug": "hibiki-otsuki"}, {"name": "Shinoda Yu", "slug": "shinoda-yu"}, {"name": "Ichika Matsumoto", "slug": "ichika-matsumoto"}, {"name": "Mitsuki Nagisa", "slug": "mitsuki-nagisa"}, {"name": "Akiho Yoshizawa", "slug": "akiho-yoshizawa"}, {"name": "Yu Kawakami (Shizuku Morino)", "slug": "yu-kawakami-shizuku-morino"}, {"name": "Ayumi Shinoda", "slug": "ayumi-shinoda"}, {"name": "Aika", "slug": "aika"}, {"name": "Mizuki Yayoi", "slug": "mizuki-yayoi"}, {"name": "Hamazaki Mao", "slug": "hamazaki-mao"}, {"name": "Akari Niimura", "slug": "akari-niimura"}, {"name": "Aki Sasaki", "slug": "aki-sasaki"}, {"name": "Kana Morisawa (Kanako Iioka)", "slug": "kana-morisawa-kanako-iioka"}, {"name": "Hasumi Claire", "slug": "hasumi-claire"}, {"name": "Ayaka Tomoda", "slug": "ayaka-tomoda"}, {"name": "Kobayakawa Reiko", "slug": "kobayakawa-reiko"}, {"name": "Really", "slug": "really"}, {"name": "Kanna Misaki", "slug": "kanna-misaki"}, {"name": "Ena Satsuki", "slug": "ena-satsuki"}, {"name": "Aoi Kururugi", "slug": "aoi-kururugi"}, {"name": "Sumire Kuramoto", "slug": "sumire-kuramoto"}, {"name": "Yuria Yoshine", "slug": "yuria-yoshine"}, {"name": "Ai Uehara", "slug": "ai-uehara"}, {"name": "Hojo Asahi", "slug": "hojo-asahi"}, {"name": "Bud", "slug": "bud"}, {"name": "Miho Tono", "slug": "miho-tono"}, {"name": "Mizuno Chaoyang", "slug": "mizuno-chaoyang"}, {"name": "Airi Kijima", "slug": "airi-kijima"}, {"name": "Actress Ranking Jun 2026", "slug": "actress-ranking-jun-2026"}, {"name": "Rena Aoi", "slug": "rena-aoi"}, {"name": "Riho Fujimori", "slug": "riho-fujimori"}, {"name": "Jun Suehiro", "slug": "jun-suehiro"}, {"name": "Nao Jinguji", "slug": "nao-jinguji"}, {"name": "Sayama Love", "slug": "sayama-love"}, {"name": "Akari Mitani", "slug": "akari-mitani"}, {"name": "Hinako Mori", "slug": "hinako-mori"}, {"name": "Hikaru Minazuki", "slug": "hikaru-minazuki"}, {"name": "Sumire Kurokawa", "slug": "sumire-kurokawa"}, {"name": "Misono Waka", "slug": "misono-waka"}, {"name": "Saki Okuda", "slug": "saki-okuda"}, {"name": "Tsumugi Akari", "slug": "tsumugi-akari"}, {"name": "Hikaru Konno", "slug": "hikaru-konno"}, {"name": "Shota Chisato", "slug": "shota-chisato"}, {"name": "Mei Satsuki", "slug": "mei-satsuki"}, {"name": "Chika Arimura", "slug": "chika-arimura"}, {"name": "Maki Kyoko", "slug": "maki-kyoko"}, {"name": "Sora Shiina", "slug": "sora-shiina"}, {"name": "Yuma Asami", "slug": "yuma-asami"}, {"name": "Shiori Tsukada", "slug": "shiori-tsukada"}, {"name": "Nozomi Arimura", "slug": "nozomi-arimura"}, {"name": "Azusa Misaki", "slug": "azusa-misaki"}, {"name": "Maki Tomoda", "slug": "maki-tomoda"}, {"name": "Yui Nagase", "slug": "yui-nagase"}, {"name": "Nanami Matsumoto", "slug": "nanami-matsumoto"}, {"name": "Kasumi Tsukino", "slug": "kasumi-tsukino"}, {"name": "Tsubomi", "slug": "tsubomi"}, {"name": "Kimishima Mio", "slug": "kimishima-mio"}, {"name": "Minami Kojima", "slug": "minami-kojima"}, {"name": "Tsubaki Rika", "slug": "tsubaki-rika"}, {"name": "Ayu Sakurai", "slug": "ayu-sakurai"}, {"name": "Nozomi Hazuki", "slug": "nozomi-hazuki"}, {"name": "Haruki Sato", "slug": "haruki-sato"}, {"name": "Konatsu Kashiwagi", "slug": "konatsu-kashiwagi"}, {"name": "Himari Kinoshita", "slug": "himari-kinoshita"}, {"name": "Tsubasa Hachino", "slug": "tsubasa-hachino"}, {"name": "Naho Kuroki)", "slug": "naho-kuroki"}, {"name": "Kaho Imai", "slug": "kaho-imai"}, {"name": "Erika Shinohara)", "slug": "erika-shinohara"}, {"name": "Ryoko Murakami (Rikako Nakamura", "slug": "ryoko-murakami-rikako-nakamura"}, {"name": "Yuka Osawa)", "slug": "yuka-osawa"}, {"name": "Sho Nishino", "slug": "sho-nishino"}, {"name": "Reiko Sawamura (Honami Kosaka", "slug": "reiko-sawamura-honami-kosaka"}, {"name": "Kitagawa Hitomi", "slug": "kitagawa-hitomi"}, {"name": "Yuna Shiina", "slug": "yuna-shiina"}, {"name": "Ichika Kamihata", "slug": "ichika-kamihata"}, {"name": "Minami Hatsukawa", "slug": "minami-hatsukawa"}];

let top100Cache = null;
async function getTop100() {
  if (top100Cache) return top100Cache;
  const out = [];
  for (let p = 1; p <= 5 && out.length < 100; p++) {
    const url = SITE + '/actresses/' + (p > 1 ? 'page/' + p + '/' : '');
    let html = '';
    try { html = await getHtml(url); } catch {}
    if (!html) continue;
    for (const a of parseActressCards(html)) {
      if (/^updating$/i.test(a.name)) continue; // 占位卡，不是女优
      out.push(a);
      if (out.length >= 100) break;
    }
  }
  const top = out.slice(0, 100);
  if (top.length) top100Cache = top; // 空结果不缓存，允许下次重试
  return top;
}

function parsePagecount(html) {
  // 取最大的 /page/N/ 数字
  let max = 1;
  const re = /\/page\/(\d+)\//g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const n = parseInt(m[1], 10);
    if (n > max && n < 1000000) max = n;
  }
  return max;
}

async function buildList(url, page, limit, tid) {
  limit = limit || 30;
  const html = await getHtml(url);
  if (!html) return { page, pagecount: page, limit, total: 0, list: [] };
  const list = parseCards(html);
  let pc = parsePagecount(html);
  // 最新：首页无翻页链接，且各页 HTML 里解析出的 pagecount 会随当前页码波动
  // （如第2页只能看到 /page/2/，pagecount 就变成 2），导致 App 误判已到最后一页。
  // 实测 /page/100/ 仍有 30 条，固定给 100。
  if (tid === 'latest' && list.length > 0) pc = 100;
  return { page, pagecount: Math.max(pc, page), limit, total: list.length, list };
}

function catUrl(tid, page) {
  let base;
  if (tid === 'latest' || !tid) base = SITE + '/';
  else base = SITE + '/' + tid + '/';
  if (page > 1) base += 'page/' + page + '/';
  return base;
}

// 从详情页提取 SOURCES 数组
function extractSources(html) {
  const m = html.match(/var\s+SOURCES\s*=\s*\[(.*?)\];/s);
  if (!m) return [];
  const urls = [];
  const re = /"(https?:\\?\/\\?\/[^"]+)"/g;
  let x;
  while ((x = re.exec(m[1])) !== null) {
    urls.push(x[1].replace(/\\\//g, '/'));
  }
  return urls;
}

// Server1: upload18 播放页 -> window.PLAYER_CONFIG.m3u8 (带1次重试, 站方偶发 chunked 截断)
// 注意: 必须用手机 UA 请求，helvid 按 UA 签发 token (d=apple)；用桌面 UA 签出的
// d=chromium token 在手机端请求分片会 404，导致播不全/无法快进
// 2026-12-10：playrandom.click 嵌页现为 wrapper iframe（指向轮换 playfree.cyou 子域），
// PLAYER_CONFIG 在 iframe 页里，不再在 wrapper 页——必须跟 iframe 再取，否则永远取不到 m3u8。
// token 绑铸造 IP/d=apple，须手机本机现铸，不可走 dfetch 代铸（会绑错出口 IP）。
async function resolveUpload18(embedUrl) {
  const _lm = await u18LoginMaster(embedUrl); if (_lm) return _lm;
  for (let attempt = 0; attempt < 2; attempt++) {
    const html = await getHtml(embedUrl, REFERER, MOBILE_UA);
    if (!html) continue;
    // 先在 wrapper 页找 iframe（playfree.cyou），跟过去再取 PLAYER_CONFIG
    const ifr = html.match(/<iframe[^>]+src="([^"]*playfree[^"]*)"/i) || html.match(/<iframe[^>]+src="([^"]+)"/i);
    let pageHtml = html;
    if (ifr) {
      const ifrUrl = ifr[1].startsWith('http') ? ifr[1] : new URL(ifr[1], embedUrl).href;
      const ih = await getHtml(ifrUrl, embedUrl, MOBILE_UA);
      if (ih) pageHtml = ih;
    }
    const m = pageHtml.match(/window\.PLAYER_CONFIG\s*=\s*(\{.*?\});/s);
    if (m) {
      try {
        const cfg = JSON.parse(m[1]);
        const url = t(cfg.m3u8).replace(/\\\//g, '/');
        // 注意: helvid 的 m3u8 路径是 base64, 字面量无 .m3u8, 用域名+路径特征判断
        if (/^https?:\/\/[^/]*helvid\.com\/m\//.test(url)) return url;
        if (/^https?:\/\//.test(url) && url.includes('.m3u8')) return url;
      } catch (e) { /* ignore */ }
    }
    const gm = pageHtml.match(/"m3u8"\s*:\s*"([^"]+)"/) || pageHtml.match(/file\s*:\s*"([^"]+\.m3u8[^"]*)"/) || pageHtml.match(/(https?:\\?\/\\?\/[^\s"']+\.m3u8[^\s"']*)/);
    if (gm) {
      const gu = gm[1].replace(/\\\//g, '/');
      if (/^https?:\/\//.test(gu)) return gu;
    }
  }
  return '';
}

// Server2: audinifer embed 页 -> 解 pack 混淆 JS 取 m3u8
// 注意: 站方 packer 用单引号包裹 payload: }('PAYLOAD',36,497,'SYMTAB'.split('|')))
function unpackAudinifer(html) {
  const m = html.match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('((?:[^'\\]|\\.)*)',(\d+),(\d+),'((?:[^'\\]|\\.)*)'\.split\('\|'\)\)/);
  if (!m) return '';
  let p = m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  const a = parseInt(m[2], 10);
  const c = parseInt(m[3], 10);
  const k = m[4].split('|');
  const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const tok = (n) => {
    let s = '';
    while (n > 0) { s = chars[n % a] + s; n = Math.floor(n / a); }
    return s || '0';
  };
  for (let i = c - 1; i >= 0; i--) {
    if (k[i]) {
      const re = new RegExp('\\b' + tok(i) + '\\b', 'g');
      p = p.replace(re, k[i]);
    }
  }
  const um = p.match(/https?:\/\/[^\s"']+\.m3u8[^\s"']*/);
  return um ? um[0] : '';
}

// m3u8 代理改写: helvid 原始 m3u8 有三个兼容性问题，可能导致 MiraPlayer
// (iOS AVPlayer 系) 播放不从头、无法快进后退:
//   1) #EXT-X-MEDIA-SEQUENCE:1 (VOD 标准应从 0 开始, AVPlayer 计算 seekable
//      范围/起始位置时会因此偏移, 表现为跳过开头、无法 seek 回开头)
//   2) #U18-CANARY:... 非标准行 (金丝雀检测行, 部分播放器解析受影响)
//   3) #EXT-X-ALLOW-CACHE:YES 非标准标签
// 播放时经本地 spider 代理下载原始 m3u8 并改写后再返回给播放器,
// 分片 URL 本身是带签名的绝对地址, 保持原样由播放器直连 helvid。
function fixM3u8(txt) {
  let out = String(txt || '');
  out = out.replace(/^#U18-CANARY:.*$/gm, '');
  out = out.replace(/^#EXT-X-ALLOW-CACHE:.*$/gm, '');
  out = out.replace(/^#EXT-X-MEDIA-SEQUENCE:\s*\d+\s*$/gm, '#EXT-X-MEDIA-SEQUENCE:0');
  out = out.replace(/\n{3,}/g, '\n\n');
  return out;
}

async function m3u8Proxy(request, reply) {
  const q = request?.query || {};
  const u = String(q.u || '');
  const r = String(q.r || '');
  if (!u) { reply.code(400).send('missing u'); return; }
  let m3u8Url = '';
  let referer = REFERER;
  try {
    m3u8Url = Buffer.from(u.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    if (r) referer = Buffer.from(r.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  } catch (e) { reply.code(400).send('bad u'); return; }
  if (!/^https?:\/\//.test(m3u8Url)) { reply.code(400).send('bad u'); return; }
  const headers = {
    'User-Agent': MOBILE_UA,
    'Accept': '*/*',
    'Referer': referer,
  };
  let raw = '';
  try {
    const { data, status } = await req.get(m3u8Url, { headers, timeout: 20000 });
    if (status === 200 && data) raw = typeof data === 'string' ? data : String(data);
  } catch (e) { /* 换通道2 */ }
  if (!raw) {
    try {
      const resp = await fetch(m3u8Url, { headers });
      if (resp.ok) raw = await resp.text();
    } catch (e) { /* ignore */ }
  }
  if (!raw || !raw.includes('#EXTM3U')) {
    // 降级：302 重定向到原始 m3u8（和之前直连行为一致）
    reply.redirect(m3u8Url);
    return;
  }
  reply.header('Content-Type', 'application/vnd.apple.mpegurl');
  reply.header('Cache-Control', 'no-cache');
  reply.send(fixM3u8(raw));
}

// base64url 编码 (供代理 URL 的 query 参数)
function b64url(s) {
  try {
    return Buffer.from(String(s), 'utf8').toString('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch (e) { return ''; }
}

// 构造本地 m3u8 代理地址 (js2p://_WEB_ 为 App 动态地址 scheme, 同 ffm3u8 先例)
function proxyM3u8Url(reqIn, m3u8Url, referer) {
  try {
    const server = reqIn?.server;
    const dynamic = server?.address?.()?.dynamic || 'js2p://_WEB_';
    const prefix = server?.prefix || ('/spider/' + KEY + '/3');
    return `${dynamic}${prefix}/proxy/m3u8?u=${b64url(m3u8Url)}&r=${b64url(referer || '')}`;
  } catch (e) { return ''; }
}

function unpackAll(html) {
  const m = String(html || '').match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('((?:[^'\\]|\\.)*)',(\d+),(\d+),'((?:[^'\\]|\\.)*)'\.split\('\|'\)\)/);
  if (!m) return '';
  let p = m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  const a = parseInt(m[2], 10), c = parseInt(m[3], 10), k = m[4].split('|');
  const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const tok = n => { let s = ''; while (n > 0) { s = chars[n % a] + s; n = Math.floor(n / a); } return s || '0'; };
  for (let i = c - 1; i >= 0; i--) { if (k[i]) p = p.replace(new RegExp('\\b' + tok(i) + '\\b', 'g'), k[i]); }
  return p;
}
async function resolveAudinifer(embedUrl) {
  const html = await getHtml(embedUrl, REFERER);
  if (!html) return '';
  const un = unpackAll(html);
  const cand = [];
  const re = /https?:\/\/[^\s"'\\]+\.(?:m3u8|txt)[^\s"'\\]*/g;
  let mm;
  while ((mm = re.exec(un))) cand.push(mm[0].replace(/\\\//g, '/'));
  const h3 = cand.filter(u => /hls3/i.test(u));
  const h2 = cand.filter(u => /hls2/i.test(u));
  const ordered = h3.concat(h2).concat(cand.filter(u => !h3.includes(u) && !h2.includes(u)));
  for (const u of ordered) {
    const txt = await getHtml(u, embedUrl);
    if (txt && txt.indexOf('#EXTM3U') >= 0) return u;
  }
  return ordered[0] || unpackAudinifer(html);
}

// 解析播放地址 (实时解析, token 时效约 30 分钟)
// 返回 { url, parse, referer }: referer 必须与取源站点一致,
// helvid.com 会 403 掉 Referer 为 javmobile.net 的请求, 必须用 upload18.org
function variantsOfMaster(master, baseUrl) {
  const out = [];
  if (!master || master.indexOf('#EXT-X-STREAM-INF') < 0) return out;
  const lines = String(master).split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].indexOf('#EXT-X-STREAM-INF') !== 0) continue;
    let h = 0;
    const rm = lines[i].match(/RESOLUTION=(\d+)x(\d+)/);
    if (rm) h = parseInt(rm[2], 10);
    const nm = lines[i].match(/NAME="([^"]+)"/);
    const name = nm ? nm[1] : (h ? h + 'p' : '正片');
    let url = '';
    for (let j = i + 1; j < lines.length; j++) {
      const t2 = lines[j].replace(/^\s+|\s+$/g, '');
      if (t2) { url = t2; break; }
    }
    if (!url) continue;
    if (!/^https?:\/\//i.test(url)) {
      const bp = String(baseUrl || '').split('?')[0];
      if (url.indexOf('//') === 0) url = 'https:' + url;
      else if (url.charAt(0) === '/') url = bp.replace(/^(https?:\/\/[^/]+).*/, '$1') + url;
      else url = bp.slice(0, bp.lastIndexOf('/') + 1) + url;
    }
    out.push({ name, h, url });
  }
  out.sort((a, b) => b.h - a.h);
  return out;
}
async function rowsOfMaster(masterUrl, referer, label) {
  let master = '';
  try { master = await getHtml(masterUrl, referer); } catch (e) { master = ''; }
  const vars = variantsOfMaster(master, masterUrl);
  if (vars.length > 1) {
    const hi = vars.filter(v => v.h >= 720);
    const use = hi.length ? hi : vars;
    return use.map(v => ({ name: label + ' · ' + v.name, url: v.url, referer }));
  }
  if (vars.length === 1) return [{ name: label + ' · ' + vars[0].name, url: vars[0].url, referer }];
  return [{ name: label, url: masterUrl, referer }];
}
async function resolveRows(durl, htmlIn) {
  const html = htmlIn || await getHtml(durl);
  if (!html) return [];
  const sources = extractSources(html);
  let rows = [];
  for (const s of sources) {
    if (/upload18\.(org|click|to)|playrandom\.click/i.test(s)) {
      const m3u8 = await resolveUpload18(s);
      if (m3u8) rows = rows.concat(await rowsOfMaster(m3u8, s, '正片'));
    }
  }
  for (const s of sources) {
    if (/audinifer\.com/i.test(s)) {
      const m3u8 = await resolveAudinifer(s);
      if (m3u8) rows = rows.concat(await rowsOfMaster(m3u8, s, 'Server2'));
    }
  }
  return rows;
}
async function resolvePlay(durl) {
  const html = await getHtml(durl);
  if (!html) return { url: '', parse: 0, referer: '' };
  const sources = extractSources(html);
  // 优先 Server1 (upload18, 直链 m3u8)
  for (const s of sources) {
    if (/upload18\.(org|click|to)|playrandom\.click/i.test(s)) {
      const m3u8 = await resolveUpload18(s);
      if (m3u8) return { url: m3u8, parse: 0, referer: s };
    }
  }
  // 兜底 Server2 (audinifer, 解混淆)
  for (const s of sources) {
    if (/audinifer\.com/i.test(s)) {
      const m3u8 = await resolveAudinifer(s);
      if (m3u8) return { url: m3u8, parse: 0, referer: s };
      // 解不出来就返回 embed 页走嗅探
      return { url: s, parse: 1, referer: s };
    }
  }
  // 都没有则返回第一个源走嗅探
  if (sources.length) return { url: sources[0], parse: 1, referer: sources[0] };
  return { url: '', parse: 0, referer: '' };
}

async function init(reqIn) {
  return {};
}

async function home(reqIn) {
  const cls = CATS.map(c => ({ type_id: c.type_id, type_name: c.type_name }));
  // 女优已是顶级分类（CATS 第 8 项），缺的是下面一行选人：filters 筛选卡片机制
  // （格式仿 juheduanju.js：{ key, name, value: [{ n, v }] }）；仅 actresses 一项。
  let filters = {};
  let top = [];
  try { top = await getTop100(); } catch {}
  if (!top.length) top = TOP100_SNAPSHOT; // 实时拉不到（空/异常/超时）时用静态快照兜底
  if (top.length) {
    filters = { actresses: [{ key: 'star', name: '女优', value: top.map(a => ({ n: a.name, v: a.slug })) }] };
  }
  return { class: cls, filters, list: [] };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = t(body.tid || body.id) || 'latest';
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (tid === 'actresses') {
    // 筛选值在分类请求中的字段名无仓库内先例，防御性多读几个位置；最终以真机点选为准。
    const ext = body.filter || body.filters || body.extend || body.ext || {};
    const rawStar = t(
      (ext && ext.star) || body.star || (body.ext && body.ext.star) || (body.filter && body.filter.star) || ''
    );
    const slug = /^[a-z0-9\-]+$/i.test(rawStar) ? rawStar.toLowerCase() : '';
    if (!slug) return { page, pagecount: page, limit: 30, total: 0, list: [] };
    // 选人后的列表直接复用现有 parseCards（/star/<slug>/ 页是 loop-post 视频卡）。
    // 未选人不默认塞第一位女优的视频，避免用户误以为“女优”分类就是该女优。
    const url = SITE + '/star/' + slug + '/' + (page > 1 ? 'page/' + page + '/' : '');
    return buildList(url, page, 30, 'actresses');
  }
  return buildList(catUrl(tid, page), page, 30, tid);
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  let id = t(body.id);
  if (!id) return { list: [] };
  // vod_id 为完整详情 URL
  const durl = /^https?:\/\//.test(id) ? id : (SITE + '/' + id.replace(/^\/+|\/+$/g, '') + '/');

  const html = await getHtml(durl);
  if (!html) return { list: [] };

  let name = '';
  const tm = html.match(/<h1 class="title">([\s\S]*?)<\/h1>/);
  if (tm) name = clean(tm[1]);
  if (!name) {
    const om = html.match(/<meta property="og:title" content="([^"]+)"/);
    if (om) name = clean(om[1]);
  }
  if (!name) name = durl.split('/').filter(Boolean).pop();

  let pic = '';
  const pm = html.match(/<meta property="og:image" content="([^"]+)"/);
  if (pm) pic = fixUrl(pm[1]);
  // 兜底: 海报 URL 可由 slug 推导 (upload18.cc/v/{大写SLUG}/poster.jpg, 与列表卡片一致)
  if (!pic || pic.includes('cropped-javmobile')) {
    const slug = durl.split('/').filter(Boolean).pop() || '';
    if (slug) pic = `https://upload18.cc/v/${slug.toUpperCase()}/poster.jpg`;
    else pic = '';
  }

  let desc = '';
  const dm = html.match(/<meta name="description" content="([^"]+)"/);
  if (dm) desc = clean(dm[1]);

  const vod = {
    vod_id: durl,
    vod_name: name,
    vod_pic: pic,
    vod_remarks: '',
    vod_content: desc || name,
    vod_play_from: 'JavMobile',
    vod_play_url: await (async () => {
      try {
        const rows = await resolveRows(durl, html);
        if (rows.length) return rows.map(r => `${r.name}$${durl}@@${encodeURIComponent(r.name)}`).join('#');
      } catch (e) {}
      return `正片$${durl}`;
    })(),
  };
  subRegister(id, vod);
  return { list: [vod] };
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = t(body.id);
  if (!id) return { parse: 0, url: '' };
  if (id.includes('$')) id = id.split('$').pop().trim();
  const idClean = id.split('@@')[0];
  const durl = /^https?:\/\//.test(idClean) ? idClean : (SITE + '/' + idClean.replace(/^\/+|\/+$/g, '') + '/');
  const subsP = subSearchAll(subNormKey(durl)).catch(() => []);

  let wantLab = '';
  const atIdx = id.indexOf('@@');
  if (atIdx > 0) { try { wantLab = decodeURIComponent(id.slice(atIdx + 2)); } catch (e) { wantLab = id.slice(atIdx + 2); } }
  const rows = await resolveRows(durl);
  let r = null;
  if (rows.length) {
    const pick = rows.find(x => x.name === wantLab) || rows[0];
    r = { url: pick.url, parse: 0, referer: pick.referer };
  } else {
    r = await resolvePlay(durl);
  }
  if (!r.url) return { parse: 0, url: '' };
  // Referer 必须与视频源站点一致 (helvid 只认 upload18.org, 否则 403)
  // UA 必须用手机 UA：token 按设备签发 (d=apple)，与取 token 时的 UA 保持一致
  const referer = r.referer || REFERER;
  let url = r.url;
  // helvid 直链 m3u8 走本地代理改写 (修正 MEDIA-SEQUENCE 等兼容性问题,
  // 解决 iOS 端播放不从头、无法快进后退)。其他源保持直连。
  if (r.parse === 0 && /helvid\.com/.test(r.url)) {
    const purl = proxyM3u8Url(reqIn, r.url, referer);
    if (purl) url = purl;
  }
  return subAttach({
    parse: r.parse,
    url,
    header: { 'User-Agent': MOBILE_UA, 'Referer': referer },
  }, subsP);
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = t(body.wd);
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page, pagecount: page, limit: 30, total: 0, list: [] };
  let url = SITE + '/?s=' + encodeURIComponent(wd);
  if (page > 1) url = SITE + '/page/' + page + '/?s=' + encodeURIComponent(wd);
  return buildList(url, page, 30);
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
      const jobs = [
        subSlotOracle(subKeysX(ctx), '迅雷', 0, ctx, match, ocache, bag),
        subSlotOracle(subKeysXL(ctx), '迅雷看看', 1, ctx, match, ocache, bag),
        subFromSubtitleCat(ctx, match, bag),
      ].map((jp) => Promise.resolve(jp).catch(() => {}));
      const all = Promise.allSettled(jobs);
      // 总预算 6s: 到点先用已入 bag 的部分合并返回; 后台源跑完
      // 后若凑出结果再迟填缓存 (慢出口下 detail 预热靠此命中)。
      // 空结果不缓存 (无字幕的片每次点播重查, 由在途去重兜底)。
      await Promise.race([all, new Promise((r) => setTimeout(r, 6000))]);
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
  subSearchAll(durl).catch(() => {});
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
      // m3u8 改写代理 (GET, 参考 ffm3u8 的 /proxy/hls 先例)
      fastify.get('/proxy/m3u8', m3u8Proxy);
    },
  };
}
async function streamsFromFrame(frameUrl) {
  try {
    const r = await req.get(frameUrl, { headers: { 'User-Agent': UA, 'Referer': 'https://upload18.org/' }, timeout: 25000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const html = String(r.data || '');
    const m = html.match(/"m3u8"\s*:\s*"([^"]+)"/) || html.match(/(https?:\\?\/\\?\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/);
    if (!m) return [];
    const master = m[1].replace(/\\\//g, '/').replace(/&amp;/g, '&');
    const mr = await req.get(master, { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const mt = String(mr.data || '');
    const out = []; const lines = mt.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('#EXT-X-STREAM-INF') !== 0) continue;
      const rm = lines[i].match(/RESOLUTION=(\d+)x(\d+)/); const nm = lines[i].match(/NAME="([^"]+)"/);
      let u = ''; for (let j = i + 1; j < lines.length; j++) { const t2 = lines[j].trim(); if (t2 && t2.charAt(0) !== '#') { u = t2; break; } }
      if (!u) continue; try { u = new URL(u, master).toString(); } catch (e) {}
      out.push({ label: nm ? nm[1].toUpperCase() : (rm ? rm[2] + 'P' : '正片'), url: u });
    }
    return out.length ? out : [{ label: '正片', url: master }];
  } catch (e) { return []; }
}

async function u18LoginMaster(embedUrl) {
  try {
    const r = await req.get('https://site-fetch.li768435813.workers.dev/u18?u=' + encodeURIComponent(embedUrl), { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X)' }, timeout: 60000, validateStatus: () => true });
    const uj = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    if (uj && uj.ok) {
      if (uj.master) return uj.master;
      if (uj.streams && uj.streams.length) return uj.streams[0].url;
      if (uj.frame && typeof streamsFromFrame === 'function') { const st = await streamsFromFrame(uj.frame); if (st.length) return st[0].url; }
    }
  } catch (e) {}
  return '';
}
