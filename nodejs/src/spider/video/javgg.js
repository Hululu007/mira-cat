import req from '../../util/req.js';

// JavGG (py_javgg)
// 站点: https://javgg.net/ (WordPress + DooPlay 主题，无反爬；备用域名 javgg.co)
// 注意: javgg.co 的 /tag/* 归档页全部 500（站方镜像配置坏了），字幕分类改走搜索替代
// 列表: /new-post/[/page/N/]、/trending/[/page/N/]、/genre/{slug}/[/page/N/]
//       搜索型分类: /?s={kw}[&paged=N]（英字幕/中字幕，用搜索代替坏掉的 tag 页）
// 详情: /jav/{番号slug}/  解析 data-post 得到 post_id，透传进 play 的 id
// 播放: dooplayer API server1~3 并行收集 embed，按宿主分线：
//   playmate系(playmate.to /embed/): POST {host}/api/s → sx(master.txt)，m3u8/分片无任何 header 要求，
//              1080p，全链路无头可访问 → spider 直解
//   vidara系(shadowbyte.site /e/ 等): POST {host}/api/stream {filecode,...} → streaming_url(m3u8)，
//              播放列表/分片无特殊 header 要求 → spider 直解（英字幕分类部分视频靠它）
//   vidhide系(earnvidjavgg.xyz / streamhgjav.xyz): 不再 spider 侧解码。其 m3u8 带 asn= 参数，
//              token 按解码请求方的网络(ASN)签发，真机实测：哪怕 spider 在 detail 阶段预解码好
//              直链，播放器拉流时仍被 CDN 拒（全灭）。embed 页普通 GET 200、内联 packer 解开后
//              含完整 hls2 与 jwplayer setup → 改走 parse:1 嗅探 embed 页，让播放器在网页会话内
//              自己取流，令牌与会话同源，绕开 ASN 绑定。
//   f4系(f4jav.xyz /e/): m3u8 与分片都强制 Origin 头，播放器内核不转发 → spider 直返必挂，
//              同样只作 parse:1 嗅探（浏览器发请求自带 Origin）
// 播放策略(2026-10-20 第三轮): 只对 playmate/vidara 两类竞速直解（预算 13s、低优先级先成功
//   等 2.5s 宽限盼高优先级，最高优先级成功立即返回）；没有这两类线路或竞速失败，立刻
//   parse:1 嗅探，目标 vidhide 第一（同系保持 server 顺序）> f4 > other > 第一条 embed。
//   不解 vidhide、不等待。（第二轮的 detail 预解码缓存 + vidhide 直解已被真机证伪，整套删除。）
// 第四轮(2026-10-20): 第三轮嗅探真机仍全灭。矩阵实验定版根因: vidhide 流媒体层按
//   请求方网络身份放行（hls2 CDN 连接层切断、earnvid /stream/ 回 403），换任何请求头
//   都不变，token 按铸造时请求方的网络签发(asn= 明文可见，e=129600 非短时效问题)。
//   → vidhide 改走全链代理 Worker(javgg-vidhide-worker.js): 抓 embed、解包铸 token、
//   拉列表、透传分片全在 Worker 同一出口完成，播放器只连 Worker、零自定义头。
//   Worker 本体已在 VM 用真实样本全链验证（/v 200、719 分片全经 /s 200、Range 206）。
//   下方 VIDHIDE_WORKER 常量填入部署地址后生效；留空则 vidhide 维持第三轮嗅探行为。
// 第六轮(2026-10-20): 第五轮真机: 中字幕分类播不了、清晰度低、提速未显。
//   逐项实测结论: (1) 蜘蛛对中字幕样本的 play 输出与第四轮逐项一致 —— 该分类
//   死线占比高(抽样 12 条中 5 条: 无 hls4 的 vidhide 单线[hls2 被 ASN 锁、
//   hls3 源站 502/404]、javside/javb1[页面三方出口全被拦, 只能嗅探]、voe 嗅探),
//   属站方线路问题、非第五轮回归; 真正的快速通道毒点是"合法 JSON+坏地址"
//   型负载(见 play 内注释), 已加信任门槛回退。(2) 清晰度低在 vidhide 线:
//   master 变体是 480→720→1080 升序、播放器默认吃首档 —— Worker v3 把变体
//   降序并且 /v 直接返回最高档媒体列表; playmate/vidara 的 master 都是单档
//   (实测 playmate 720p 封顶/vidara 1080p, 由源决定, 蜘蛛返回完整 master)。
//   (3) 提速: Worker v2 缓存逻辑经 workerd 复现证明正确, 沙箱出口 POP 轮转
//   测不出命中; v3 改 /v 直达媒体列表省一整跳串行往返, 不再只依赖预热。
// 提速(2026-10-20 第五轮): 第四轮真机全通但播放加载慢。实测瓶颈在串行往返:
//   play() 先 collectEmbeds(3 个 dooplayer API)才返回 Worker /v, 播放器再串行
//   /v→/p→首分片, 每跳 Worker 都实时回源(/v 1.2~2.6s、/p 1.1~1.8s)。
//   → detail 阶段就并行收集线路, 把 embed 列表 base64url 编进 play id;
//     play() 解出后跳过 collectEmbeds: vidhide-only 直接返回 Worker 地址(本地零网络),
//     playmate/vidara 仍竞速直解。旧 id(无 $@ 负载)自动回退原 collectEmbeds 流程。
//   → Worker v2 给 /v、/p 加 Cache API 边缘缓存并在 /v 时后台预热首变体 /p 与首分片。
// 第七轮(2026-11-07, 清晰度自选): 用户真机: 一切正常, 只改播放能选分辨率, 现在分辨率低。
//   实测根因: vidara master 是 480→720→1080 三档升序 (15 样本全同), 播放器默认吃首档
//   = 480p; playmate master 单档 (720p 封顶, 2026-10-20 实测)、vidhide 走 Worker v3
//   已直返最高档媒体列表, 两者都不用分集。改法: detail 期只解优先级最高的
//   playmate/vidara 线, 取 master 变体按档位出多集 (1080p/720p/480p, 集 id 即变体
//   媒体列表直链), 末尾保留一集正片 (旧 playId, 兜底 vidhide/f4/嗅探); 单档或解
//   码失败回退单集正片, 行为与第六轮完全一致。play() 只加集名前缀剥离, 其余不动。
//   f4/other 仍只作嗅探, 无 master 可分, 不动。

const KEY = 'py_javgg';
const NAME = 'JavGG';
const SITE = 'https://javgg.net';
const BACKUP_SITE = 'https://javgg.co';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const REFERER = SITE + '/';
// vidhide 全链代理 Worker 基址（用户手动部署 javgg-vidhide-worker.js 后填入，
// 如 'https://javgg-vidhide.li768435813.workers.dev'）。留空 = 未部署，
// vidhide 线路维持第三轮的 parse:1 嗅探行为。
const VIDHIDE_WORKER = 'https://javgg-vidhide.li768435813.workers.dev';

// 10 个真实分类 (2026-10-20 实测，javgg.net/.co 均 200 且有内容)
// kind: 'path' 普通列表页翻页 /page/N/；'search' 搜索页翻页 &paged=N
const CATS = [
  { type_id: 'latest', type_name: '最新', kind: 'path', url: '/new-post/' },
  { type_id: 'trending', type_name: '热门', kind: 'path', url: '/trending/' },
  { type_id: 'english-subtitle', type_name: '英字幕', kind: 'search', kw: 'english subtitle' },
  { type_id: 'chinese-subtitle', type_name: '中字幕', kind: 'search', kw: 'chinese subtitle' },
  { type_id: 'uncensored', type_name: '无码', kind: 'path', url: '/genre/uncensored/' },
  { type_id: 'hd-uncensored', type_name: '高清无码', kind: 'path', url: '/genre/hd-uncensored/' },
  { type_id: 'minimal-mosaic', type_name: '减码', kind: 'path', url: '/genre/minimal-mosaic/' },
  { type_id: 'digital-mosaic', type_name: '有码', kind: 'path', url: '/genre/digital-mosaic/' },
  { type_id: 'genre-4k', type_name: '4K', kind: 'path', url: '/genre/4k/' },
  { type_id: 'genre-3p', type_name: '3P', kind: 'path', url: '/genre/3p/' },
];

function t(v) {
  return String(v == null ? '' : v).trim();
}

// base64url（与 avhub 等源同款 Buffer 写法）: detail 把线路 embed 列表编进 play id 用
function b64urlEncode(s) {
  return Buffer.from(String(s), 'utf8').toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(s) {
  try {
    return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  } catch (e) { return ''; }
}

function clean(s) {
  return t(s)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&ndash;/g, '-')
    .replace(/&mdash;/g, '-')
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

function switchDomain(url, from, to) {
  return url.replace(from, to);
}

// 硬超时上限: 防止单个请求挂起拖死整条播放链（旧版 fetch 通道无超时是主要慢因）
function withTimeout(p, ms) {
  return Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)),
  ]);
}

// 等一组 promise 全部 settle 或超时(ms)即返回已拿到的结果（慢请求不阻塞整条链）
function settleWithin(promises, ms) {
  return new Promise((resolve) => {
    const out = new Array(promises.length).fill(null);
    if (!promises.length) { resolve(out); return; }
    let done = 0;
    const timer = setTimeout(() => resolve(out), ms);
    promises.forEach((p, i) => {
      Promise.resolve(p)
        .then(v => { out[i] = v; }, () => {})
        .finally(() => {
          done++;
          if (done === promises.length) { clearTimeout(timer); resolve(out); }
        });
    });
  });
}

// 并行解码竞速: 最高优先级任务一成功立刻返回；低优先级先成功时，只等 graceMs 盼
// 更高优先级完成，超时就用已成功的低优先级结果；budgetMs 到点返回已有最好结果。
// （上一轮 firstByPriority 必须等排位靠前的任务先出结果，同为 vidhide 的两条线里
//   慢的那条会把已成功的快线堵到超时，是热门分类 play 冲到 16s 的原因之一）
function bestWithin(tasks, budgetMs, graceMs) {
  return new Promise((resolve) => {
    if (!tasks.length) { resolve(null); return; }
    const topPrio = tasks[0].prio;
    let best = null;
    let settled = 0;
    let finished = false;
    let graceTimer = null;
    const finish = (v) => {
      if (finished) return;
      finished = true;
      clearTimeout(budgetTimer);
      if (graceTimer) clearTimeout(graceTimer);
      resolve(v);
    };
    const budgetTimer = setTimeout(() => finish(best ? best.res : null), budgetMs);
    tasks.forEach((task) => {
      Promise.resolve()
        .then(task.run)
        .then((res) => {
          settled++;
          if (res) {
            if (!best || task.prio < best.prio) best = { prio: task.prio, res };
            if (task.prio <= topPrio) { finish(res); return; }
            if (!graceTimer) graceTimer = setTimeout(() => finish(best ? best.res : null), graceMs);
          }
          if (settled === tasks.length) finish(best ? best.res : null);
        }, () => {
          settled++;
          if (settled === tasks.length) finish(best ? best.res : null);
        });
    });
  });
}

// 双通道: 先框架 req，失败再原生 fetch。timeoutMs 可调（预解码给足、play 现解收紧）
async function getTextInner(url, headers, minLen, timeoutMs) {
  const to = timeoutMs || 12000;
  const h = {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': REFERER,
    ...(headers || {}),
  };
  const need = minLen || 500;
  // 2026-12-10：.co 已挂，只剩 WordPress 错误页（200 但 2207 字节，标题 "WordPress › Error"），
  // 必须当失败拒收，否则 failover 永不触发、列表 0 条。错误页无 "item movies" 卡片亦可判。
  const isWpError = (s) => s.indexOf('WordPress › Error') >= 0 || s.indexOf('<title>WordPress') >= 0 || /<title[^>]*>\s*WordPress\s*›\s*Error/i.test(s);
  // 2026-12-10晚：直连现回 CF 验证页（javgg.net 直连 403 "JAVGG | Checking Browser"，
  // 110KB 长页），长度够、非 WP 错误页，旧逻辑会当成正文、解析 0 条且永不回落；
  // .co 直连已不通。验证页一律拒收。
  const isChallenge = (s) => /Just a moment|Checking Browser|Checking your browser|Attention Required|cf-challenge|__cf_chl|Enable JavaScript and cookies/i.test(s || '');
  try {
    const { data, status } = await req.get(url, { headers: h, timeout: to, responseType: 'text' });
    if (status === 200 && data) {
      const txt = typeof data === 'string' ? data : String(data);
      if (txt.length >= need && !isWpError(txt) && !isChallenge(txt)) return txt;
    }
  } catch (e) { /* 换通道2 */ }
  try {
    const r = await withTimeout(fetch(url, { headers: h }), to);
    if (r.ok) {
      const txt = await r.text();
      if (txt.length >= need && !isWpError(txt) && !isChallenge(txt)) return txt;
    }
  } catch (e) { /* ignore */ }
  // 2026-12-10晚：直连两通道全灭时走 site-fetch 中转（javgg.net/.co 已在白名单，
  // 实测 /new-post/ 200、112 卡；小 JSON 如 dooplayer API 走中转会因长度门槛回 502，
  // 长度校验会挡掉，不影响原逻辑）。
  try {
    const r = await req.get('https://site-fetch.li768435813.workers.dev/?u=' + encodeURIComponent(url), { headers: h, timeout: to, responseType: 'text' });
    if (r.status === 200 && r.data) {
      const txt = typeof r.data === 'string' ? r.data : String(r.data);
      if (txt.length >= need && txt !== 'fetch failed' && !isWpError(txt) && !isChallenge(txt)) return txt;
    }
  } catch (e) { /* ignore */ }
  return '';
}

// 域名 failover: 主站抓不到时切备用域名再试（注意：javgg.co 的 /tag/* 坏了，分类已避开 tag）
async function getText(url, headers, minLen, timeoutMs) {
  let txt = await getTextInner(url, headers, minLen, timeoutMs);
  if (txt) return txt;
  if (url.includes('javgg.co')) {
    txt = await getTextInner(switchDomain(url, 'javgg.co', 'javgg.net'), headers, minLen, timeoutMs);
  } else if (url.includes('javgg.net')) {
    txt = await getTextInner(switchDomain(url, 'javgg.net', 'javgg.co'), headers, minLen, timeoutMs);
    if (txt) return txt;
  }
  return '';
}

// POST JSON 双通道
async function postJson(url, body, headers, timeoutMs) {
  const to = timeoutMs || 12000;
  const h = {
    'User-Agent': UA,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Referer': REFERER,
    ...(headers || {}),
  };
  const payload = JSON.stringify(body);
  try {
    const { data, status } = await req.post(url, payload, { headers: h, timeout: to });
    if (status === 200 && data) {
      return typeof data === 'string' ? JSON.parse(data) : data;
    }
  } catch (e) { /* 换通道2 */ }
  try {
    const r = await withTimeout(fetch(url, { method: 'POST', headers: h, body: payload }), to);
    if (r.ok) return await r.json();
  } catch (e) { /* ignore */ }
  return null;
}

// GET 取 JSON（f4 /api/play 用）。req.get 优先，fetch 兜底。
async function getJson(url, headers, timeoutMs) {
  const to = timeoutMs || 12000;
  const h = {
    'User-Agent': UA,
    'Accept': 'application/json',
    'Referer': REFERER,
    ...(headers || {}),
  };
  try {
    const { data, status } = await req.get(url, { headers: h, timeout: to });
    if (status === 200 && data) {
      return typeof data === 'string' ? JSON.parse(data) : data;
    }
  } catch (e) { /* 换通道2 */ }
  try {
    const r = await withTimeout(fetch(url, { headers: h }), to);
    if (r.ok) return await r.json();
  } catch (e) { /* ignore */ }
  return null;
}

// 解析列表卡片
// 结构1: 列表页 article.item.movies > .poster > img[data-src] + .titlecontent + a[href="/jav/xxx/"]
// 结构2: 搜索页 div.result-item > article > .image img[src] + .details .title a
function parseCards(html) {
  const out = [];
  const seen = new Set();
  const push = (durl, pic, name) => {
    if (!durl || seen.has(durl)) return;
    seen.add(durl);
    out.push({ vod_id: durl, vod_name: name || durl, vod_pic: pic || '', vod_remarks: '' });
  };
  let m;
  const re1 = /<article[^>]*class="[^"]*item movies[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
  while ((m = re1.exec(html)) !== null) {
    const card = m[1];
    const linkM = card.match(/<a[^>]*href="(https?:\/\/javgg\.(net|co)\/jav\/[^"]+\/)"/);
    if (!linkM) continue;
    const imgM = card.match(/<img[^>]*data-src="([^"]+)"/) || card.match(/<img[^>]*src="([^"]+)"/);
    const titleM = card.match(/<div class="titlecontent">([\s\S]*?)<\/div>/);
    const codeM = card.match(/<h3><a[^>]*>([^<]+)<\/a><\/h3>/);
    push(linkM[1], imgM ? fixUrl(imgM[1]) : '', titleM ? clean(titleM[1]) : (codeM ? clean(codeM[1]) : ''));
  }
  const re2 = /<div class="result-item">([\s\S]*?)<\/article>/g;
  while ((m = re2.exec(html)) !== null) {
    const card = m[1];
    const linkM = card.match(/<a[^>]*href="(https?:\/\/javgg\.(net|co)\/jav\/[^"]+\/)"/);
    if (!linkM) continue;
    const imgM = card.match(/<img[^>]*src="([^"]+)"/);
    const titleM = card.match(/<div class="title">\s*<a[^>]*>([\s\S]*?)<\/a>/);
    push(linkM[1], imgM ? fixUrl(imgM[1]) : '', titleM ? clean(titleM[1]) : '');
  }
  return out;
}

function catUrl(tid, page) {
  const cat = CATS.find(c => c.type_id === tid) || CATS[0];
  if (cat.kind === 'search') {
    let base = SITE + '/?s=' + encodeURIComponent(cat.kw);
    if (page > 1) base += '&paged=' + page;
    return base;
  }
  let base = SITE + cat.url;
  if (page > 1) base += 'page/' + page + '/';
  return base;
}

async function init(reqIn) {
  return {};
}

async function home(reqIn) {
  const cls = CATS.map(c => ({ type_id: c.type_id, type_name: c.type_name }));
  return { class: cls, list: [] };
}

function parsePagecount(html, page) {
  const nums = [...html.matchAll(/\/page\/(\d+)\//g)].map(x => parseInt(x[1], 10)).filter(n => n > 0 && n < 100000);
  const max = nums.length ? Math.max(...nums) : 0;
  return Math.max(max, page, 1);
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = t(body.tid || body.id) || 'latest';
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const html = await getText(catUrl(tid, page));
  if (!html) return { page, pagecount: page, limit: 20, total: 0, list: [] };
  const list = parseCards(html);
  return { page, pagecount: parsePagecount(html, page), limit: 20, total: list.length, list };
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  let id = t(body.id);
  if (!id) return { list: [] };
  const durl = /^https?:\/\//.test(id) ? id : (SITE + '/jav/' + id.replace(/^\//, '') + '/');

  const html = await getText(durl);
  if (!html) return { list: [] };

  let name = '';
  const titleM = html.match(/<title>([^<]+)<\/title>/);
  if (titleM) name = clean(titleM[1]).replace(/\s*[-|]\s*JAVGG.*$/i, '').trim();
  if (!name) {
    const ogM = html.match(/<meta property="og:title" content="([^"]+)"/);
    if (ogM) name = clean(ogM[1]);
  }

  let pic = '';
  const picM = html.match(/<meta property="og:image" content="([^"]+)"/);
  if (picM) pic = fixUrl(picM[1]);

  let content = '';
  const descM = html.match(/<meta property="og:description" content="([^"]+)"/);
  if (descM) content = clean(descM[1]);

  // 把 postId 拼进 play id，play() 可直接调 dooplayer API，省掉再抓一次详情页
  const postM = html.match(/data-post=['"](\d+)['"]/);
  const postId = postM ? postM[1] : '';

  // 提速: 在 detail 阶段顺带并行收集线路 embed（有界 4s），编进 play id 的 $@ 负载，
  // play() 解出后跳过 collectEmbeds 往返。收集失败/为空则退回旧 id 形式，
  // play() 会按原流程现场收集，行为与第四轮完全一致。
  // 2026-12-11 八修：API 被 CF 拦（403），改先从详情 HTML 提 iframe 线路，
  // API 只作补充（iframe 不足 2 条时再调）。
  let playId = postId ? postId + '$' + durl : durl;
  // 清晰度分集 (第七轮): 只解一条最优可解码线, 变体 >= 2 档才分集, 否则 null 回退正片
  let qualityEps = null;
  let f4Embed = null;
  if (postId) {
    try {
      let embeds = collectEmbedsFromHtml(html);
      if (embeds.length < 2) {
        const apiEmbeds = await collectEmbeds(postId, 4000);
        const seen2 = {};
        for (const e of embeds) seen2[e.embedUrl] = true;
        for (const e of apiEmbeds) {
          if (!seen2[e.embedUrl]) { seen2[e.embedUrl] = true; embeds.push(e); }
        }
        embeds.sort((a, b) => a.prio - b.prio);
      }
      if (embeds && embeds.length) {
        const payload = b64urlEncode(JSON.stringify({ e: embeds.map(e => e.embedUrl) }));
        if (payload) playId += '$@' + payload;
        f4Embed = embeds.find(e => e.kind === 'f4') || null;
        qualityEps = await tryQualityEpisodes(embeds, durl);
      }
    } catch (e) { /* 保持旧 id 形式 */ }
  }

  // 多集: 1080p/720p(变体直链) + F4(点播现铸签名) + 正片(旧 playId 兜底)。
  // 2026-12-11 用户令：低于 720p 的档位不上（480p/360p 剔除）；只剩一档
  // 720+ 时仍出该档（单档也比没有强）。
  // F4 线：f4 系已破（embed 页 data-video-id + /api/play/<id>?ab=0 取
  // 5 分钟签名 /v/），签名须点播时现铸，故详情只给懒标记 f4:<playId>，
  // play() 见 f4: 前缀即现铸。vidhide 分片是 1x1 PNG 假片、不可用，
  // 故 F4 为当前唯一可播的真线，排在正片之前。
  let playUrl = `正片$${playId}`;
  if (qualityEps && qualityEps.length) {
    const hi = qualityEps.filter(v => { const h = parseInt(String(v.label || '').replace(/\D/g, ''), 10); return !h || h >= 720; });
    if (hi.length) {
      playUrl = hi.map(v => v.label + '$' + v.url).join('#')
        + (f4Embed ? '#F4$f4:' + playId : '')
        + '#正片$' + playId;
    } else if (f4Embed) {
      playUrl = 'F4$f4:' + playId + '#正片$' + playId;
    }
  } else if (f4Embed) {
    playUrl = 'F4$f4:' + playId + '#正片$' + playId;
  }

  const vod = {
    vod_id: durl,
    vod_name: name || durl,
    vod_pic: pic,
    vod_content: content,
    vod_play_from: 'JavGG',
    vod_play_url: playUrl,
  };
  subRegister(id, vod);
  return { list: [vod] };
}

// ---- 播放解码（只有 playmate / vidara 两类在 spider 侧直解） ----

// vidara 系 (shadowbyte.site / dstyladsg.com / vidara*):
// POST {origin}/api/stream {filecode, device:'ios', codecs:['h265']}（须带 Origin 头）
// → JSON streaming_url(m3u8)，播放列表/分片无特殊头要求（2026-10-20 实测 200/200, 1080p）
async function tryVidara(embedUrl, durl, timeoutMs) {
  try {
    const u = new URL(embedUrl);
    const code = u.pathname.split('/').filter(Boolean).pop() || '';
    if (!code) return null;
    const resp = await postJson(u.origin + '/api/stream',
      { filecode: code, device: 'ios', codecs: ['h265'] },
      { 'Referer': embedUrl, 'Origin': u.origin }, timeoutMs);
    const src = resp && t(resp.streaming_url || resp.src || resp.url);
    if (!src || !/^https?:\/\//.test(src)) return null;
    return {
      parse: 0,
      url: src,
      header: { 'User-Agent': UA, 'Referer': embedUrl },
    };
  } catch (e) {
    return null;
  }
}

// playmate 系 (playmate.to /embed/): POST /api/s {c:filecode,d:'web'} → sx(master.txt)
async function tryPlaymate(embedUrl, durl, timeoutMs) {
  try {
    const u = new URL(embedUrl);
    const code = u.pathname.split('/').filter(Boolean).pop() || '';
    if (!code) return null;
    const resp = await postJson(u.origin + '/api/s', { c: code, d: 'web' }, { 'Referer': embedUrl }, timeoutMs);
    const src = resp && t(resp.sx || resp.src || resp.url);
    if (!src || !/^https?:\/\//.test(src)) return null;
    return {
      parse: 0,
      url: src,
      header: { 'User-Agent': UA, 'Referer': embedUrl },
    };
  } catch (e) {
    return null;
  }
}

// f4 系 (f4jav.xyz /e/): 2026-12-11 破解——embed 页 data-video-id +
// data-api=/api/play/<id>；GET /api/play/<id>?ab=0（ab=0=无广告拦截，
// 不带 ab 参数服务端默认判 adblock 拒掉）→ {url:"/v/<signed>", type:"hls",
/// expires_in:300}。/v/ 为 5 分钟有效签名，302 到 f4s.top playlist.txt。
// 须在 play() 点播时现铸（详情时铸 5 分钟后过期），故只作懒解码，不进
// tryQualityEpisodes。/v/ 疑似绑铸造 IP，须手机本机现铸、Worker 中转无效。

function b64url2(s){try{return Buffer.from(String(s),'utf8').toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');}catch(e){return '';}}
function proxyUrl2(reqIn,u,r){try{const server=reqIn&&reqIn.server;const dynamic=(server&&server.address&&server.address().dynamic)||'js2p://_WEB_';const prefix=(server&&server.prefix)||('/spider/'+KEY+'/3');return dynamic+prefix+'/proxy/m3u8?u='+b64url2(u)+'&r='+b64url2(r||'');}catch(e){return '';}}
async function m3u8Proxy2(reqIn,reply){
  const q=(reqIn&&reqIn.query)||{};
  const dec=(x)=>{try{return Buffer.from(String(x||'').replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8');}catch(e){return '';}};
  let u=dec(q.u), r=dec(q.r);
  if(!u){
    const wild=(reqIn&&reqIn.params&&reqIn.params['*'])||'';
    let segs=wild?String(wild).split('/').filter(Boolean):[];
    if(segs.length&&segs[segs.length-1].endsWith('.ts'))segs[segs.length-1]=segs[segs.length-1].slice(0,-3);
    if(segs.length){u=dec(segs[0]);r=dec(segs[1]||'');}
  }
  if(!u){reply.code(400).send('bad');return;}
  // F4 播单/变体/分片强制 Origin（2026-12-17 实测：无 Origin 全 403，只有 Referer 也 403，
  // Origin=embed 源站即 200/206；旧代理只带 Referer 且把变体/分片改成直链给播放器，必死）。
  let origin=''; try{origin=new URL(r||'https://f4jav.xyz/').origin;}catch(e){origin='https://f4jav.xyz';}
  const hdrs={'User-Agent':UA,'Referer':r||REFERER,'Origin':origin};
  const host=reqIn&&reqIn.headers&&reqIn.headers.host;
  const selfBase=host?('http://'+host+'/spider/'+KEY+'/3'):(proxyUrl2(reqIn,'','').replace(/\?.*$/,'')||('/spider/'+KEY+'/3'));
  try{
    const resp=await req.get(u,{headers:hdrs,timeout:20000,responseType:'arraybuffer',validateStatus:()=>true,maxRedirects:5});
    if(resp.status>=200&&resp.status<300&&resp.data){
      const buf=Buffer.from(resp.data);
      const head=buf.subarray(0,Math.min(buf.length,16)).toString('utf8');
      if(head.trimStart().startsWith('#EXTM3U')){
        const finalUrl=(resp.request&&resp.request.res&&resp.request.res.responseUrl)||u;
        const isMaster=buf.toString('utf8').includes('#EXT-X-STREAM-INF');
        const raw=buf.toString('utf8').split(/\r?\n/).map((line)=>{
          const s=line.trim(); if(!s)return line;
          if(s.charAt(0)==='#'){
            return line.replace(/URI="([^"]+)"/g,(a,uri)=>{try{return 'URI="'+selfBase+'/proxy/m3u8?u='+b64url2(new URL(uri,finalUrl).toString())+'&r='+b64url2(r||'')+'"';}catch(e){return a;}});
          }
          try{
            const abs=new URL(s,finalUrl).toString();
            return isMaster
              ? selfBase+'/proxy/m3u8?u='+b64url2(abs)+'&r='+b64url2(r||'')
              : selfBase+'/proxy/'+b64url2(abs)+'/'+b64url2(r||'')+'.ts';
          }catch(e){return line;}
        }).join('\n');
        reply.header('Content-Type','application/vnd.apple.mpegurl');reply.header('Cache-Control','no-cache');reply.send(raw);return;
      }
      // 分片：剥 PNG 伪装头（纯 TS 首字节 0x47 原样），Range 透传
      let ts=buf;
      if(ts.length&&ts[0]!==0x47){
        for(let off=0;off+376<ts.length;off++){if(ts[off]===0x47&&ts[off+188]===0x47&&ts[off+376]===0x47){ts=ts.subarray(off);break;}}
      }
      const range=reqIn&&reqIn.headers&&reqIn.headers.range;
      const m=range?String(range).match(/bytes=(\d+)-(\d*)/):null;
      reply.header('Content-Type','video/mp2t');reply.header('Cache-Control','no-cache');reply.header('Accept-Ranges','bytes');
      if(m){
        const start=Math.min(parseInt(m[1],10)||0,ts.length);
        const end=m[2]?Math.min(parseInt(m[2],10),ts.length-1):ts.length-1;
        if(start<=end){reply.code(206);reply.header('Content-Range','bytes '+start+'-'+end+'/'+ts.length);reply.send(ts.subarray(start,end+1));return;}
      }
      reply.send(ts);return;
    }
  }catch(e){}
  reply.redirect(u);
}
async function tryF4(embedUrl, durl, timeoutMs) {
  try {
    const html = await getText(embedUrl, { 'Referer': durl || REFERER }, 500, timeoutMs || 8000);
    if (!html) return null;
    const idM = /data-video-id="([0-9a-f-]{36})"/i.exec(html) || /data-api="\/api\/play\/([0-9a-f-]{36})"/i.exec(html);
    if (!idM) return null;
    const vid = idM[1];
    const origin = new URL(embedUrl).origin;
    const apiUrl = origin + '/api/play/' + vid + '?ab=0';
    const resp = await getJson(apiUrl, { 'Referer': embedUrl, 'Accept': 'application/json' }, timeoutMs || 8000);
    const v = resp && t(resp.src || resp.url || '');
    if (!v) return null;
    const full = v.startsWith('http') ? v : origin + v;
    return {
      parse: 0,
      url: full,
      header: { 'User-Agent': UA, 'Referer': embedUrl, 'Origin': origin },
    };
  } catch (e) {
    return null;
  }
}


// 深探：播单 200 且首分片可取才算真线（只看播单=假通，vidhide 分片曾是 1x1 PNG）
async function probeStream(url, headers, timeoutMs) {
  try {
    const r = await req.get(url, { headers: headers || {}, timeout: timeoutMs || 6000, responseType: 'text', transformResponse: [(x) => x], validateStatus: () => true, maxRedirects: 5 });
    if (!r || r.status !== 200) return false;
    const txt = typeof r.data === 'string' ? r.data : String(r.data || '');
    if (txt.indexOf('#EXTM3U') < 0) return /\.mp4(\?|$)/i.test(url);
    const lines = txt.split(/\r?\n/).map(s => s.trim()).filter(s => s && s.charAt(0) !== '#');
    if (!lines.length) return false;
    let next = lines[0];
    try { next = new URL(next, url).toString(); } catch (e) {}
    if (txt.includes('#EXT-X-STREAM-INF')) return probeStream(next, headers, timeoutMs);
    const seg = await req.get(next, { headers: Object.assign({}, headers || {}, { Range: 'bytes=0-1023' }), timeout: timeoutMs || 6000, responseType: 'arraybuffer', validateStatus: () => true, maxRedirects: 5 });
    if (!seg || (seg.status !== 200 && seg.status !== 206) || !seg.data) return false;
    const b = Buffer.from(seg.data);
    return b.length > 512 && (b[0] === 0x47 || b.indexOf(0x47) >= 0);
  } catch (e) { return false; }
}

// 线路收集 + 分类（decoder 只给 playmate/vidara；vidhide/f4/other 一律走嗅探）
function classifyEmbed(embedUrl) {
  let host = '';
  try { host = new URL(embedUrl).hostname; } catch (e) { return null; }
  if (host.includes('playmate')) return { embedUrl, prio: 1, kind: 'playmate', decoder: tryPlaymate };
  if (host.includes('shadowbyte') || host.includes('dstyladsg') || host.includes('vidara') || host.includes('abjav') || host.includes('vjobaio')) return { embedUrl, prio: 2, kind: 'vidara', decoder: tryVidara };
  if (host.includes('earnvidjavgg') || host.includes('vidhide') || host.includes('streamhg')) return { embedUrl, prio: 3, kind: 'vidhide', decoder: null };
  if (host.includes('dood') || host.includes('playmogo')) return { embedUrl, prio: 90, kind: 'other', decoder: null };
  if (host.includes('f4jav') || host.includes('f4scdn') || /\/e\/[A-Za-z0-9]+/.test(embedUrl)) return { embedUrl, prio: 4, kind: 'f4', decoder: null };
  return { embedUrl, prio: 99, kind: 'other', decoder: null };
}

// 2026-12-11 八修：dooplayer API（/wp-json/dooplayer/v2/…）现回 403
// “Checking Browser”（CF 浏览器验证），collectEmbeds 全空 → 详情无分集、
// 播放只剩嗅探详情页。详情页本身 200 且 <iframe class='metaframe'>
// 里直接带 4 条 embed 地址（f4/vidhide/abjav/dood），改从详情 HTML 直
// 接提 iframe src，不再只靠 API。API 仍作补充（iframe 不足时）。
function collectEmbedsFromHtml(html) {
  const out = [];
  const seen = {};
  const re = /<iframe[^>]+src=['"](https?:\/\/[^'"]+)['"]/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const u = t(m[1]);
    if (!u || seen[u]) continue;
    // 排除 WordPress 自带 embed（非播放器）
    if (u.indexOf('/embed/1.0/') >= 0) continue;
    const c = classifyEmbed(u);
    if (!c) continue;
    seen[u] = true;
    out.push(c);
  }
  out.sort((a, b) => a.prio - b.prio);
  return out;
}

async function collectEmbeds(postId, budgetMs) {
  const fetchEmbed = async (srv) => {
    try {
      const apiText = await getText(`${SITE}/wp-json/dooplayer/v2/${postId}/movie/${srv}`, { 'Accept': 'application/json' }, 10);
      if (!apiText) return null;
      const embedUrl = t(JSON.parse(apiText).embed_url);
      if (!embedUrl || !/^https?:\/\//.test(embedUrl)) return null;
      return classifyEmbed(embedUrl);
    } catch (e) { return null; }
  };
  // 并行收集，限时（默认 5s；detail 预收集收紧到 4s）：慢的 server 不阻塞已拿到的线路
  const embeds = (await settleWithin([1, 2, 3].map(fetchEmbed), budgetMs || 5000)).filter(Boolean);
  embeds.sort((a, b) => a.prio - b.prio);
  return embeds;
}

// 解析 master 播单的变体: 只认带 RESOLUTION 的档位, 按高度降序返回
// [{label:'1080p', url:<变体媒体列表绝对地址>}]; 不足 2 档或无 RESOLUTION 返回 []。
// 变体 URI 相对 master 地址解析 (自带 token 查询串, 原样保留); 同高度只留带宽最大者。
function parseVariants(masterText, masterUrl) {
  const lines = String(masterText || '').split('\n');
  const byHeight = new Map();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/#EXT-X-STREAM-INF:([^\n]*)/);
    if (!m) continue;
    const res = (m[1].match(/RESOLUTION=(\d+)x(\d+)/) || [])[2] || '';
    const bw = parseInt((m[1].match(/BANDWIDTH=(\d+)/) || [])[1] || '0', 10) || 0;
    const uri = (lines[i + 1] || '').trim();
    const h = parseInt(res, 10);
    if (!h || !uri || uri.startsWith('#')) continue;
    let abs = '';
    try { abs = new URL(uri, masterUrl).toString(); } catch (e) { continue; }
    const prev = byHeight.get(h);
    if (!prev || bw > prev.bw) byHeight.set(h, { label: h + 'p', url: abs, bw });
  }
  return [...byHeight.values()].sort((a, b) => parseInt(b.label, 10) - parseInt(a.label, 10))
    .map(v => ({ label: v.label, url: v.url }));
}

// detail 期解一档: 只解优先级最高的 playmate/vidara 线, 取其 master 变体。
// 全程 6s 封顶 (解码 4s + 拉 master 4s, 超时即弃); 失败/单档/无变体返回 null,
// detail 回退单集正片。vidhide/f4 不解 (前者 Worker 已给最高档, 后者只嗅探)。
async function tryQualityEpisodes(embeds, durl) {
  const decs = (embeds || []).filter(e => e.decoder && (e.kind === 'playmate' || e.kind === 'vidara'));
  if (!decs.length) return null;
  const all = await settleWithin(decs.map(e => (async () => {
    const got = await e.decoder(e.embedUrl, durl, 5000);
    if (!got || !got.url) return [];
    const txt = await getText(got.url, { 'Referer': e.embedUrl, 'Origin': (() => { try { return new URL(e.embedUrl).origin; } catch (x) { return ''; } })() }, 50, 5000);
    if (!txt || txt.indexOf('#EXTM3U') < 0) return [];
    const vs = parseVariants(txt, got.url);
    if (vs.length) return vs;
    // 单档 master/媒体单：探通才出真实行，档位未知不编，用线路名
    const ok = await probeStream(got.url, { 'User-Agent': UA, 'Referer': e.embedUrl }, 5000);
    return ok ? [{ label: e.kind === 'vidara' ? '正片线' : '备用线', url: got.url }] : [];
  })()), 9000);
  const byLabel = new Map();
  for (const vs of all) for (const v of (vs || [])) if (!byLabel.has(v.label)) byLabel.set(v.label, v);
  const out = [...byLabel.values()].sort((a, b) => (parseInt(b.label, 10) || 0) - (parseInt(a.label, 10) || 0));
  return out.length ? out : null;
}

// 播放: playmate/vidara 竞速直解 → 没有或失败立刻 parse:1 嗅探，全程不解 vidhide
async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = t(body.id);
  if (!id) return { parse: 0, url: '' };
  if (id.startsWith('正片$')) id = id.slice(3);
  // F4 现铸 (2026-12-11): 详情给的 F4 懒标记形如 f4:<postId>$<durl>$@<payload>，
  // play() 在此现铸签名（5 分钟有效，详情时铸必过期）。先解 payload 找 f4
  // embed，调 tryF4 取 /v/ 签名直链；铸失败落回原流程嗅探。
  if (id.startsWith('f4:')) {
    const f4id = id.slice(3);
    const subsF4 = subSearchAll(subNormKey(f4id)).catch(() => []);
    try {
      const fm4 = f4id.match(/\$@([A-Za-z0-9_-]+)$/);
      let f4Url = '';
      if (fm4) {
        const payload = JSON.parse(b64urlDecode(fm4[1]) || '{}');
        const urls = Array.isArray(payload.e) ? payload.e : [];
        const f4e = urls.map(u => classifyEmbed(t(u))).filter(Boolean).find(e => e.kind === 'f4');
        if (f4e) f4Url = f4e.embedUrl;
      }
      if (f4Url) {
        const durlM = f4id.match(/\$?(https?:\/\/[^$]+)/);
        const got = await tryF4(f4Url, durlM ? durlM[1] : REFERER, 10000);
        if (got && got.url) { const px = proxyUrl2(reqIn, got.url, f4Url); if (px) got.url = px; return subAttach(got, subsF4); }
      }
    } catch (e) { /* 落回原流程 */ }
    id = f4id;
  }
  // 分集直链 (第七轮): 个别 App 会把 "集名$地址" 整段传回, 先剥掉集名前缀再走
  // 下面的直链分支。只当剩余部分是直链媒体地址时剥离, 旧的 postId$durl$@payload
  // 形 id 不含 .m3u8/.mp4, 不受影响。
  const dm = id.match(/^[^$\s]{1,30}\$(https?:\/\/\S+)$/);
  if (dm && /\.(m3u8|mp4)(\?|#|$)/i.test(dm[1])) id = dm[1];
  const subsP = subSearchAll(subNormKey(id)).catch(() => []);
  if (/\.m3u8(\?|$)/i.test(id)) {
    return subAttach({ parse: 0, url: id, header: { 'User-Agent': UA, 'Referer': REFERER } }, subsP);
  }
  // 提速快速通道: detail 已把线路 embed 列表编进 id 尾部的 $@ 负载 → 解出后直接用，
  // 跳过 collectEmbeds 的 3 个 dooplayer API 往返（vidhide-only 时 play 本地零网络
  // 立刻返回 Worker 地址）。负载缺失/损坏则剥离后走原流程，旧 id 完全兼容。
  let fastEmbeds = null;
  const fm = id.match(/\$@([A-Za-z0-9_-]+)$/);
  if (fm) {
    try {
      const payload = JSON.parse(b64urlDecode(fm[1]) || '{}');
      const urls = Array.isArray(payload.e) ? payload.e : [];
      const list = urls.map(u => classifyEmbed(t(u))).filter(Boolean);
      // 只信任"像真线路"的负载: 至少一条能归入已知类型(playmate/vidara/
      // vidhide/f4)才用。整包都是 other 时多半是回传环节把地址弄坏了
      // (第六轮 harness 实测: 合法 JSON+坏地址的负载会毒死快速通道、跳过
      // 本该成功的现场收集, play 只剩嗅探坏地址) —— 此时不用负载,
      // 落到下面 collectEmbeds 全流程, 与第四轮行为完全一致。
      if (list.length && list.some(e => e.kind !== 'other')) fastEmbeds = list;
    } catch (e) { /* 负载坏了就当没有 */ }
    id = id.slice(0, fm.index);
  }
  let postId = '';
  let durl = '';
  const pm = id.match(/^(\d+)\$(https?:\/\/.+)$/);
  if (pm) {
    postId = pm[1];
    durl = pm[2];
  } else if (/^https?:\/\//.test(id)) {
    durl = id;
    const html0 = await getText(durl);
    const m0 = html0 ? html0.match(/data-post=['"](\d+)['"]/) : null;
    postId = m0 ? m0[1] : '';
  } else {
    postId = id.replace(/\D/g, '');
  }
  if (!postId) return { parse: 0, url: '' };
  if (!durl) durl = REFERER;

  // 2026-12-11 八修：API 被 CF 拦时 collectEmbeds 全空，改从详情页 HTML
  // 提 iframe 线路再试；仍空才嗅探详情页。
  let embeds = fastEmbeds || await collectEmbeds(postId);
  if (!embeds || !embeds.length) {
    try {
      const dh = await getText(durl);
      if (dh) embeds = collectEmbedsFromHtml(dh);
    } catch (e) { /* 保持空 */ }
  }

  // 1) 只对带解码器的 playmate/vidara 竞速直解：最高优先级成功立即返回，
  //    低优先级先成功等 2.5s 宽限盼高优先级，整轮预算 13s
  const cands = embeds.filter(e => e.decoder && (e.kind === 'playmate' || e.kind === 'vidara'));
  if (cands.length) {
    const res = await bestWithin(
      cands.map(e => ({ prio: e.prio, run: () => e.decoder(e.embedUrl, durl) })),
      13000, 2500
    );
    if (res && res.url) {
      const okRes = await probeStream(res.url, res.header || { 'User-Agent': UA, 'Referer': durl }, 6000);
      if (okRes) return subAttach({ parse: 0, url: res.url, header: res.header || { 'User-Agent': UA, 'Referer': durl } }, subsP);
      // 探不通不回死线，落到 vidhide/F4/嗅探
      for (const e of cands) {
        try {
          const alt = await e.decoder(e.embedUrl, durl, 6000);
          if (alt && alt.url && alt.url !== res.url && await probeStream(alt.url, alt.header || {}, 6000)) {
            return subAttach({ parse: 0, url: alt.url, header: alt.header || { 'User-Agent': UA, 'Referer': durl } }, subsP);
          }
        } catch (err) {}
      }
    }
  }

  // 2) vidhide 系：已部署全链代理 Worker 时走 Worker —— play 返回 parse:0 的
  //    Worker /v 地址，铸 token/拉列表/拉分片全在 Worker 同一出口完成，
  //    播放器不需要任何自定义头（真机已证播放器不透传 play 的 header 到分片）。
  //    未部署（常量为空）则不进此分支，维持第三轮嗅探。
  // 2026-12-11 八修：Worker 可能回 502（上游拦 CF 出口，hls2 403/hls3 525），
  //    死地址不能直接给播放器——先探活（8s），通才回 Worker 线，不通落到
  //    下面的嗅探（播放器网页会话自己取流）。
  const vh = embeds.find(e => e.kind === 'vidhide');
  if (VIDHIDE_WORKER && vh) {
    const wurl = VIDHIDE_WORKER + '/v?u=' + encodeURIComponent(vh.embedUrl) + '&r=' + encodeURIComponent(durl);
    try {
      const wr = await req.get(wurl, { headers: { 'User-Agent': UA, 'Referer': durl }, timeout: 8000, responseType: 'text', validateStatus: () => true });
      if (wr && wr.status === 200 && String(wr.data || '').indexOf('#EXTM3U') >= 0 && await probeStream(wurl, { 'User-Agent': UA, 'Referer': durl }, 8000)) {
        return subAttach({
          parse: 0,
          url: wurl,
          header: { 'User-Agent': UA, 'Referer': durl },
        }, subsP);
      }
    } catch (e) { /* 落到嗅探 */ }
  }

  // 2.5) F4 现铸走本地代理（代理带 Origin 全链改写，2026-12-17 实测播单/分片无 Origin 全 403）
  const f4e2 = embeds.find(e => e.kind === 'f4' && /f4jav|f4scdn/.test(e.embedUrl));
  if (f4e2) {
    try {
      const gotF4 = await tryF4(f4e2.embedUrl, durl, 8000);
      if (gotF4 && gotF4.url) {
        const px2 = proxyUrl2(reqIn, gotF4.url, f4e2.embedUrl);
        if (px2) return subAttach({ parse: 0, url: px2, header: { 'User-Agent': UA, 'Referer': durl } }, subsP);
      }
    } catch (e) { /* 落嗅探 */ }
  }

  // 3) 嗅探：vidhide 第一（同系多条保持 server 顺序，earnvid 在前）> f4 > other > 第一条。
  //    vidhide 直链的 token 按解码出口的 ASN 签发、真机全灭，只有让播放器在 embed 页的
  //    网页会话里自己取流才绕得开；f4 强制 Origin 同理。立刻返回，不解码、不等待。
  const sniff = embeds.find(e => e.kind === 'vidhide')
    || embeds.find(e => e.kind === 'f4')
    || embeds.find(e => e.kind === 'other')
    || embeds[0];
  if (sniff) {
    return subAttach({ parse: 1, url: sniff.embedUrl, header: { 'User-Agent': UA, 'Referer': durl } }, subsP);
  }
  // 线路一条都没收集到：把详情页本身交给嗅探，好过返回空让 App 直接报失败
  if (durl && durl !== REFERER) {
    return subAttach({ parse: 1, url: durl, header: { 'User-Agent': UA, 'Referer': REFERER } }, subsP);
  }
  return { parse: 0, url: '' };
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = t(body.wd);
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page, pagecount: page, limit: 20, total: 0, list: [] };
  let url = SITE + '/?s=' + encodeURIComponent(wd);
  if (page > 1) url += '&paged=' + page;
  const html = await getText(url);
  if (!html) return { page, pagecount: page, limit: 20, total: 0, list: [] };
  const list = parseCards(html);
  return { page, pagecount: parsePagecount(html, page), limit: 20, total: list.length, list };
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
      fastify.get('/proxy/m3u8', m3u8Proxy2);
      fastify.get('/proxy/*', m3u8Proxy2);
    },
  };
}
