import req from '../../util/req.js';

const KEY = 'py_supjav';
const NAME = 'SupJav';
const HOST = 'https://supjav.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
// 2026-12-06：直连通道改 iPhone Safari UA + 浏览器头——站方 CF 硬封全部机房出口
// （直连/jina/fzcrym/Worker 五通道全灭已实测），手机是真 iPhone，桌面 Chrome UA
// 从手机发出来比本机 UA 更像机器人；本机 UA 是目前唯一没试过的直连形态。
const UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const HDR_IOS = {
  'User-Agent': UA_IOS,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
};

// 走代理过 Cloudflare
const PROXY_BASE = 'https://py.fzcrym.link:1314';
const FS_PAGE_API = PROXY_BASE + '/fs?u=';
const PAGE_API = PROXY_BASE + '/page?u=';

// supjav-fetch Worker（取页机会通道之一；播放解析里另作 lk1 的备用出口——
// v1 在岗时对 lk1 回 "host not allowed" 自动判败，v2 在岗时可手工跟跳转
// 并提供 /wrap 包装页。部署状态不影响其余通道）
const FETCH_WORKER = 'https://supjav-fetch.li768435813.workers.dev';
const LK_BASE = 'https://lk1.supremejav.com/supjav.php';

const CATS = [
  ['__home', '最新'],
  ['__popular', '热门'],
  ['censored-jav', '有码 Censored'],
  ['uncensored-jav', '无码 Uncensored'],
  ['amateur', '素人 Amateur'],
  ['reducing-mosaic', '破解 Reducing Mosaic'],
  ['english-subtitles', '英文字幕 Eng Sub'],
  ['tag:big-tits', '巨乳'],
];

const SORTS = [
  { key: 'sort', name: '排序', value: [{ n: '最新', v: '' }, { n: '最多观看', v: 'views' }] },
];

async function getText(url, timeout = 60000, headers) {
  try {
    const h = { ...(headers || { 'User-Agent': UA }) };
    // 通行证：有 cf_clearance 时直连带上（同机同出口、本机 UA，站方放行）
    if (cfCookie && String(url).indexOf(HOST) === 0) h['Cookie'] = cfCookie;
    const { data } = await req.get(url, {
      headers: h,
      timeout,
    });
    return String(data || '');
  } catch (e) {
    return '';
  }
}

// ---------------- CF 通行证（2026-12-06） ----------------
// 手机 Safari 能过验证（用户真机确认：有验证、过后能进），App 的 req
// （无 JS 引擎）过不了。WebView 嗅探开首页（真浏览器过验证），嗅到的
// 请求头里若带 cf_clearance 就存下来供直连通道用。通行证约 2 小时有效，
// 过期重拿；嗅探 10 分钟内只试一次。
// 2026-12-06 再改：验证要手动点，后台 WebView 点不了——改由用户在 App
// 内置浏览器里手动过一次（列表里的“点我去过验证”入口），通行证进了
// App 的共享存取后，嗅探再捡（两个 WebView 是否共用存取待真机验）。
let cfCookie = '';
let cfCookieAt = 0;
let cfSniffAt = 0;
let cfJustVerified = 0; // 用户刚点过“去过验证”的时间：回来重进时先嗅探、别等通道全败
async function sniffClearance(reqIn) {
  if (!reqIn || !reqIn.server || !reqIn.server.messageToDart) return '';
  try {
    const sn = await reqIn.server.messageToDart({
      action: 'sniff',
      // 只认封面图请求：真首页才加载 img.supjav.com，验证页不会——
      // 嗅到即页面已过验证；15 秒给渲染留余量。
      opt: { url: HOST + '/', timeout: 15000, rule: 'img\\.supjav\\.com' },
    });
    const h = (sn && sn.headers) || {};
    const ck = String(h['cookie'] || h['Cookie'] || '');
    const parts = ck.split(/;\s*/).filter((p) => /^(cf_clearance|cf_bm)/i.test(p));
    // 必须有 cf_clearance 才算通行证（只有 cf_bm 过不了，别存废证误导直连）
    if (parts.some((p) => /^cf_clearance/i.test(p))) return parts.join('; ');
  } catch (e) { /* 无通行证 */ }
  return '';
}
async function tryBootstrap(url, reqIn) {
  if (!reqIn) return '';
  const now = Date.now();
  if (cfCookie && now - cfCookieAt < 2 * 3600 * 1000) {
    try {
      const html = await getText(url, 15000);
      if (goodPage(html)) { pageCache.set(url, { html, at: Date.now() }); return html; }
    } catch (e) { /* 落嗅探 */ }
  }
  if (now - cfSniffAt < 10 * 60 * 1000) return '';
  cfSniffAt = now;
  const ck = await sniffClearance(reqIn);
  if (!ck) return '';
  cfCookie = ck;
  cfCookieAt = Date.now();
  try {
    const html = await getText(url, 15000);
    if (goodPage(html)) { pageCache.set(url, { html, at: Date.now() }); return html; }
  } catch (e) { /* ignore */ }
  return '';
}

// ---------------- 取页通道（2026-10-22 晚重构） ----------------
// 旧版只有 fzcrym 一条路（/fs 220s×2 → /page 90s），2026-10-22 晚实测
// py.fzcrym.link 主机级死亡（根路径亦无响应、请求挂到超时 0 字节），
// 每个列表/详情请求要烧最长 530 秒、分类/搜索再整轮重试 2 次（最长
// ~26 分钟）才回空——即用户所报「特别特别慢、加载不出来」。
// 改法：多通道机会集 + 单通道熔断 + 总预算封顶。任一通道拿到真页面
// 即返回；失败通道 90 秒内跳过（蜘蛛进程常驻，模块级状态跨请求有效），
// 通道复活后由后续请求自动探活恢复。校验沿用旧口径（非拦截页且
// >3000B），并补挡 "Attention Required" 硬封页（4.8KB 会漏过旧校验）。
const PAGE_CHANNELS = [
  { name: 'direct', timeout: 10000, headers: HDR_IOS, build: (u) => u },
  { name: 'jina', timeout: 20000, build: (u) => 'https://r.jina.ai/' + u },
  { name: 'fs', timeout: 45000, build: (u) => FS_PAGE_API + encodeURIComponent(u) },
  { name: 'page', timeout: 45000, build: (u) => PAGE_API + encodeURIComponent(u) },
  // 2026-12-06：Worker 通道 25 秒→12 秒——Worker 回 502“upstream blocked”
  // 是定论（站方拦 CF 出口），等满 25 秒只是多转 13 秒圈。
  { name: 'worker', timeout: 12000, build: (u) => FETCH_WORKER + '/?u=' + encodeURIComponent(u) },
];
const PAGE_BUDGET_MS = 90000; // 2026-12-06：60 秒→90 秒，给全通道失败后的通行证嗅探（25 秒）+ 直连重试（15 秒）留时间
const CHAN_COOLDOWN_MS = 90 * 1000;
const chanDeadUntil = {};

function goodPage(html) {
  return !!html && html.length > 3000 &&
    !html.includes('Just a moment') && !html.includes('Attention Required');
}

const pageCache = new Map(); // target url -> { html, at }，只缓存 goodPage 真页 180 秒
let lastFetchStarted = 0, lastFetchFromCache = false;
async function fetchPage(url, bypassCooldown = false, reqIn) {
  const hit = pageCache.get(url);
  if (hit && Date.now() - hit.at < 180000) { lastFetchStarted = 0; lastFetchFromCache = true; return hit.html; }
  lastFetchFromCache = false;
  // 用户刚在 App 浏览器里过完验证：别等五通道全败，先嗅探捡通行证直连
  if (cfJustVerified && Date.now() - cfJustVerified < 5 * 60 * 1000) {
    const b = await tryBootstrap(url, reqIn);
    if (b) { cfJustVerified = 0; return b; }
  }
  const live = PAGE_CHANNELS.filter((ch) => bypassCooldown || (chanDeadUntil[ch.name] || 0) <= Date.now());
  lastFetchStarted = live.length;
  // 全通道在熔断期内：不直接回空——通行证（已存或嗅探现拿）可能让直连直接通
  if (!live.length) return await tryBootstrap(url, reqIn);
  // 并行取页：各通道同时发出，首个 goodPage 胜出；失败者只记熔断、不写缓存、不覆盖胜者；
  // req 无 signal，失败者取消不了，会在后台跑到各自超时后自行结算（结果丢弃）
  return new Promise((resolve) => {
    let done = false, settled = 0;
    const timer = setTimeout(() => { if (!done) { done = true; resolve(''); } }, PAGE_BUDGET_MS);
    const finish = (html) => { if (done) return; done = true; clearTimeout(timer); resolve(html); };
    for (const ch of live) {
      (async () => {
        let html = '';
        try { html = await getText(ch.build(url), ch.timeout, ch.headers); } catch (e) { html = ''; }
        if (done) {
          if (goodPage(html)) delete chanDeadUntil[ch.name];
          else chanDeadUntil[ch.name] = Date.now() + CHAN_COOLDOWN_MS;
          return;
        }
        if (goodPage(html)) {
          delete chanDeadUntil[ch.name];
          pageCache.set(url, { html, at: Date.now() });
          finish(html);
        } else {
          chanDeadUntil[ch.name] = Date.now() + CHAN_COOLDOWN_MS;
          settled++;
          // 全通道失败：试通行证（WebView 过验证拿 cf_clearance），再直连重试一次
          if (settled >= live.length) tryBootstrap(url, reqIn).then((html2) => finish(html2 || ''));
        }
      })();
    }
  });
}

function parseCards(html) {
  const out = [];
  const seen = new Set();
  const blocks = String(html || '').split('<div class="post">').slice(1);
  for (const b of blocks) {
    const m = b.match(new RegExp(`href="${HOST.replace(/\./g, '\\.')}/(\\d+)\\.html"`));
    if (!m) continue;
    const vid = m[1];
    if (seen.has(vid)) continue;
    const t = b.match(/title="([^"]+)"/);
    let title = t ? t[1] : '';
    title = title.replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&quot;/g, '"').replace(/&#8211;/g, '-').trim();
    if (!title) continue;
    seen.add(vid);
    let pic = '';
    for (const pat of [/<img[^>]+data-original="([^"]+)"/, /<img[^>]+data-src="([^"]+)"/, /<img[^>]+src="(https?:\/\/[^"]+)"/]) {
      const pm = b.match(pat);
      if (pm) { pic = pm[1]; break; }
    }
    if (pic.startsWith('//')) pic = 'https:' + pic;
    let code = '';
    const cm = title.match(/\b([A-Z]{2,6}-?\d{2,6}|FC2PPV[\s-]?\d{5,8})\b/);
    if (cm) code = cm[1];
    out.push({
      vod_id: vid,
      vod_name: title.slice(0, 90),
      vod_pic: pic,
      vod_remarks: code,
    });
  }
  return out;
}

function pagecount(html, cur) {
  const nums = [...String(html || '').matchAll(/\/page\/(\d+)/g)].map(x => parseInt(x[1], 10));
  if (!nums.length) return cur;
  return Math.max(...nums, cur);
}

async function init() {
  return {};
}

async function home() {
  const classes = CATS.map(([id, name]) => ({ type_id: id, type_name: name }));
  const filters = {};
  for (const [cid] of CATS) {
    // 标签分类不挂 SORTS：标签页是否接受 ?sort= 未实测，避免把未验证的筛选拼上去
    if (!cid.startsWith('__') && !cid.startsWith('tag:')) filters[cid] = SORTS;
  }
  return { class: classes, filters };
}

// 没内容时的验证入口（2026-12-06）：站方验证要手动点，后台过不了——
// 列表给一项“点我去过验证”，点开在 App 浏览器里打开 supjav.com，
// 用户点过验证后回来重进，蜘蛛嗅探捡通行证（见 cfJustVerified）。
const VERIFY_ID = 'cfverify';
function verifyItem() {
  return {
    vod_id: VERIFY_ID,
    vod_name: '点我去过验证',
    vod_pic: '',
    vod_remarks: '过完回来重进 SupJav',
  };
}

async function homeVod(reqIn) {
  const html = await fetchPage(HOST + '/', false, reqIn);
  const items = parseCards(html);
  if (!items.length) return { list: [verifyItem()] };
  return { list: items };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const tid = String(body.id || '__home').trim();
  const ext = body.filters || body.extend || {};
  const sort = String(ext.sort || '').trim();
  let url;
  if (tid === '__home') {
    url = page === 1 ? HOST + '/' : `${HOST}/page/${page}/`;
  } else if (tid === '__popular') {
    url = page === 1 ? HOST + '/popular/' : `${HOST}/popular/page/${page}/`;
  } else if (tid.startsWith('tag:')) {
    // 2026-11-01 新增：站方原生标签页（实测 /tag/big-tits/ p1/p2 各 24 条，翻页 /tag/<slug>/page/N/）
    const base = HOST + '/tag/' + tid.slice(4);
    url = page === 1 ? base + '/' : `${base}/page/${page}/`;
  } else {
    const base = HOST + '/category/' + tid;
    url = page === 1 ? base + '/' : `${base}/page/${page}/`;
    if (sort) url += '?sort=' + encodeURIComponent(sort);
  }
  let html = await fetchPage(url, false, reqIn);
  let items = parseCards(html);
  if (!items.length && lastFetchStarted === 0 && !lastFetchFromCache) {
    // 首轮一个通道都没启动（全被熔断跳过）时，才绕开熔断做一次真重试；首轮已实打实试过全部通道时不再烧第二轮
    html = await fetchPage(url, true, reqIn);
    items = parseCards(html);
  }
  if (!items.length && page === 1) return { page, pagecount: page, limit: 1, total: 1, list: [verifyItem()] };
  return { page, pagecount: pagecount(html, page), limit: items.length || 24, total: items.length, list: items };
}

async function detail(reqIn) {
  const ids = Array.isArray(reqIn?.body?.id) ? reqIn.body.id : [reqIn?.body?.id];
  let vid = String(ids[0] || '');
  if (vid === VERIFY_ID || vid.indexOf(VERIFY_ID) >= 0) {
    return {
      list: [{
        vod_id: VERIFY_ID,
        vod_name: '点我去过验证',
        vod_pic: '',
        vod_remarks: '过完回来重进 SupJav',
        vod_content: '点开下面这一集，会在 App 浏览器里打开 supjav.com。把验证点过去（打勾或点按钮），看到首页后返回，再重新进 SupJav，列表就会出来。通行证约 2 小时有效，过期再过一次。若过完回来还是没有列表，告诉我一声。',
        vod_play_from: 'SupJav',
        vod_play_url: '打开 supjav.com 过验证$' + VERIFY_ID,
      }],
    };
  }
  vid = (vid.split('/').pop().replace('.html', '').replace(/\D/g, '')) || vid;
  const durl = `${HOST}/${vid}.html`;
  const html = await fetchPage(durl, false, reqIn);

  let title = '';
  const tm = html.match(/<h1[^>]*>(.*?)<\/h1>/s);
  if (tm) {
    title = tm[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-').trim();
  }
  let pic = '';
  const pm = html.match(/background-image:\s*url\((https:\/\/img\.supjav\.com\/[^)]+)\)/);
  if (pm) pic = pm[1];
  if (!pic) {
    const im = html.match(/(https:\/\/img\.supjav\.com\/[^\s"'<>)]+\.(?:jpg|jpeg|png|webp)[^\s"'<>)]*)/i);
    if (im) pic = im[1];
  }
  if (pic.startsWith('//')) pic = 'https:' + pic;

  let views = '';
  const vm = html.match(/<span class="views">([^<]+)<\/span>/);
  if (vm) views = vm[1].trim();

  const tags = [];
  const tagRe = new RegExp(`href="${HOST.replace(/\./g, '\\.')}/(tag|actress)/([^"/]+)`, 'g');
  let tg;
  while ((tg = tagRe.exec(html)) !== null) {
    const s = tg[2].replace(/-/g, ' ').trim();
    if (s && !tags.includes(s)) tags.push(s);
  }
  let year = '';
  const ym = html.match(/\/images\/(\d{4})\//);
  if (ym) year = ym[1];

  // 线路 data-link（详情页常有两组重复的线路块，按 hex 去重）
  const links = [...html.matchAll(/data-link="([0-9a-f]{40,})"/g)].map(x => x[1]);
  const names = [...html.matchAll(/data-link="[0-9a-f]{40,}"[^>]*>([^<]{1,12})</g)].map(x => x[1].trim());
  const pairs = [];
  const seenHex = new Set();
  for (let i = 0; i < links.length; i++) {
    if (seenHex.has(links[i])) continue;
    seenHex.add(links[i]);
    const nm = names[i] || ('线路' + (pairs.length + 1));
    pairs.push([nm, `正片$${vid}|${links[i]}`]);
  }
  const LINE_ORDER = { VOE: 0, EVS: 10, LUC: 20, VAS: 30, FST: 35, ST: 40, TV: 90 };
  pairs.sort((a, b) => (LINE_ORDER[a[0].toUpperCase()] ?? 50) - (LINE_ORDER[b[0].toUpperCase()] ?? 50));
  // 分辨率探针（2026-11-09）：各线路并行走一遍 lk→嵌入页→主清单，≥2 档时该线
  // 按档出集（集名取高度，地址只编码档位标识，点播时 play() 重新现解再按标识
  // 选档——签名有时效，不把详情期地址写死）；探针失败/单档/15s 超时一律回落
  // 原单集，不阻塞详情。
  const probeOut = new Array(pairs.length).fill(null);
  await Promise.race([
    Promise.all(pairs.map(async ([nm, ep], i) => {
      const idPart = String(ep.split('$').pop() || '');
      const hex = idPart.split('|')[1] || '';
      if (!hex) return;
      const vs = await probeLineVariants(hex, durl).catch(() => null);
      if (vs && vs.length >= 2) probeOut[i] = vs;
    })),
    new Promise((r) => setTimeout(r, 15000)),
  ]);
  const froms = pairs.map(p => p[0]);
  const urls = pairs.map((p, i) => {
    const vs = probeOut[i];
    if (!vs) return p[1];
    const idPart = String(p[1].split('$').pop() || '');
    const [vidPart, hex] = idPart.split('|');
    return vs.map(v => `${v.h}p$${vidPart}|${hex}|${v.h}`).join('#');
  });

  let content = title;
  if (tags.length) content += '\n标签: ' + tags.slice(0, 10).join(', ');

  const vod = {
    vod_id: vid,
    vod_name: title || ('SupJav ' + vid),
    vod_pic: pic,
    vod_year: year,
    vod_remarks: views,
    vod_content: content.slice(0, 600),
    vod_play_from: froms.length ? froms.join('$$$') : 'SupJav',
    vod_play_url: urls.length ? urls.join('$$$') : ('正片$' + vid + '|'),
  };
  subRegister(ids, vod);
  return { list: [vod] };
}

// ================= 播放解析（2026-10-22 重构） =================
// 旧版死因（实测）: lk1 的 ?c= 回 302 跳到真嵌入页 (voe/streamtape/
// evsishere/...), 嵌入页正文里根本没有明文 m3u8——VOE 系是混淆 JSON
// 配置、EVS/LUC 是 packer 打包的 links、ST 靠 JS 拼 get_video——旧版只
// 用正则在 ?c= 正文里找明文 .m3u8, 必然全灭; 最后 parse:1 把 lk1 门页
// (?l=) 交给客户端嗅探, 而门页有顶层自毁逻辑 (top==location 就清空
// 页面), 嗅探也抓不到东西。本版改为服务端全程解算:
//   lk1 手工读跳转 → 嵌入页按签名分派解包 → 直链 parse:0;
//   ST 直链是 IP 绑定令牌, 服务端试活不过时改 parse:1 嗅探嵌入页本身
//   (播放器在自己的网络会话里打开嵌入页, 令牌自洽);
//   全灭的最后兜底也只给嵌入页/包装页, 不再给会自毁的门页。

function reverseStr(s) {
  return String(s || '').split('').reverse().join('');
}

// 带状态码/响应头的 GET（不自动抛错, 跳转由调用方决定跟不跟）
async function httpRaw(url, { headers = {}, timeout = 20000, maxRedirects = 5, responseType = 'text' } = {}) {
  try {
    const r = await req.get(url, {
      headers: { 'User-Agent': UA, ...headers },
      timeout,
      maxRedirects,
      responseType,
      validateStatus: () => true,
    });
    let data = r.data;
    if (responseType === 'text' && data != null && typeof data !== 'string') {
      data = typeof data === 'object' ? JSON.stringify(data) : String(data);
    }
    return { status: r.status || 0, headers: r.headers || {}, data };
  } catch (e) {
    return { status: 0, headers: {}, data: responseType === 'arraybuffer' ? null : '' };
  }
}

function locOf(resp) {
  const loc = resp.headers?.location || resp.headers?.Location || '';
  return typeof loc === 'string' ? loc.trim() : '';
}

// lk1 取嵌入地址: ?c= 手工读 Location; 空跳转/失败时经门页 OLID 重试,
// 再失败试 supjav-fetch Worker 备用出口 (v2 才支持, v1 自动判败)。
// 返回 { embedUrl } 或 { embedBody, embedUrl } 或 null。
async function lkResolveEmbed(hex, detailUrl) {
  const gateUrl = `${LK_BASE}?l=${hex}`;
  const navHeaders = {
    'Referer': gateUrl,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Sec-Fetch-Dest': 'iframe',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'cross-site',
  };
  const tryC = async (h) => {
    const cUrl = `${LK_BASE}?c=${reverseStr(h)}`;
    const r = await httpRaw(cUrl, { headers: navHeaders, timeout: 15000, maxRedirects: 0 });
    const loc = locOf(r);
    if (loc) {
      try {
        const u = new URL(loc, cUrl);
        u.hash = '';
        return { embedUrl: u.toString() };
      } catch {}
    }
    const body = String(r.data || '');
    // 个别出口下 ?c= 直接回嵌入页正文（无跳转）
    if (body.length > 800 && !/OLID|start_player/.test(body)) return { embedBody: body, embedUrl: cUrl };
    return null;
  };
  // 直试两次 (lk1 本身抖)
  for (let i = 0; i < 2; i++) {
    const got = await tryC(hex);
    if (got) return got;
  }
  // 门页拿 OLID 再试 (OLID 实测与 data-link hex 相同, 但形态以站方为准)
  const gate = await httpRaw(gateUrl, { headers: { Referer: detailUrl, ...navHeaders }, timeout: 15000, maxRedirects: 0 });
  const gateBody = String(gate.data || '');
  const olidM = gateBody.match(/OLID\s*=\s*['"]([0-9a-fA-F]{32,})['"]/) || gateBody.match(/["']([0-9a-fA-F]{32,})["']/);
  if (olidM && olidM[1] && olidM[1] !== hex) {
    const got = await tryC(olidM[1]);
    if (got) return got;
  }
  // 备用出口: supjav-fetch Worker (v2 手工跟跳转回 x-final-url; v1 回
  // "host not allowed" 判败)。只在直连全灭时才走, 不拖慢正常路径。
  try {
    const w = await httpRaw(FETCH_WORKER + '/?u=' + encodeURIComponent(`${LK_BASE}?c=${reverseStr(hex)}`), { timeout: 30000, maxRedirects: 0 });
    const finalUrl = w.headers?.['x-final-url'] || '';
    const wbody = String(w.data || '');
    if (finalUrl && !/supjav\.php/.test(finalUrl) && wbody.length > 300) {
      return { embedBody: wbody, embedUrl: finalUrl };
    }
    if (wbody.length > 800 && !/host not allowed|bad url|upstream blocked/.test(wbody) && !/OLID|start_player/.test(wbody)) {
      return { embedBody: wbody, embedUrl: `${LK_BASE}?c=${reverseStr(hex)}` };
    }
  } catch {}
  return null;
}

// ---------- 通用提取 ----------
function extractStream(text) {
  const s = String(text || '');
  const m = s.match(/(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/i);
  if (m && !/test-videos/i.test(m[1])) return m[1];
  const trimmed = s.trim();
  if (trimmed.startsWith('{')) {
    try {
      const j = JSON.parse(trimmed);
      const u = j.url || j.file || j.source || j.m3u8 || '';
      if (/^https?:\/\//i.test(u)) return u;
    } catch {}
  }
  const mm = s.match(/(https?:\/\/[^\s"'<>\\]+\.mp4[^\s"'<>\\]*)/i);
  if (mm) return mm[1];
  return '';
}

// 主清单多档解析（2026-11-09 分辨率选择）：拉一次清单，返回
// { ok, isMaster, top, variants }；variants 只保留带 RESOLUTION 高度的
// 档（同高度留最大 BANDWIDTH，按高度降序），top 为最高档地址；
// 非主清单/拉取失败时 top 为原地址、variants 为空（调用方回落原行为）。
async function fetchVariants(url, headers, timeoutMs = 20000) {
  const res = { ok: false, isMaster: false, top: url, variants: [] };
  try {
    const r = await httpRaw(url, { headers, timeout: timeoutMs });
    const text = String(r.data || '');
    if (r.status !== 200 || !text.includes('#EXTM3U')) return res;
    res.ok = true;
    if (!text.includes('#EXT-X-STREAM-INF')) return res;
    const lines = text.split(/\r?\n/);
    const list = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
      let uri = '';
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trim()) { uri = lines[j].trim(); break; }
      }
      if (!uri) continue;
      const rm = line.match(/RESOLUTION=(\d+)x(\d+)/i);
      const bm = line.match(/BANDWIDTH=(\d+)/i);
      const h = rm ? parseInt(rm[2], 10) : 0;
      if (!h) continue;
      let abs = '';
      if (/^https?:\/\//i.test(uri)) abs = uri;
      else {
        try { abs = new URL(uri, url).toString(); } catch (e) { continue; }
      }
      list.push({ h, bw: bm ? parseInt(bm[1], 10) : 0, url: abs });
    }
    const byH = new Map();
    for (const v of list) {
      const cur = byH.get(v.h);
      if (!cur || v.bw > cur.bw) byH.set(v.h, v);
    }
    res.variants = [...byH.values()].sort((a, b) => b.h - a.h || b.bw - a.bw);
    if (res.variants.length) { res.isMaster = true; res.top = res.variants[0].url; }
    return res;
  } catch (e) {
    return res;
  }
}

function playHeadersFor(videoUrl, embedUrl, detailUrl) {
  let ref = detailUrl || HOST + '/';
  // VOE 系 CDN 防盗链口径与 hanbj 蜘蛛在真机验通的一致
  if (/cloudwindow-route|ugc-cdn/i.test(videoUrl)) ref = 'https://jeremyparticipantanything.com/';
  else if (embedUrl) ref = embedUrl;
  return { 'User-Agent': UA, 'Referer': ref };
}

// ---------- VOE 家族解包（与 hanbj 蜘蛛同一算法） ----------
function rot13(s) {
  return String(s).replace(/[a-zA-Z]/g, (c) => {
    const b = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b);
  });
}
function b64d(x) {
  try {
    return Buffer.from(String(x).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  } catch (e) {
    return '';
  }
}
function voeDecode(html) {
  try {
    const m = String(html || '').match(/<script[^>]*type=["']application\/json["'][^>]*>(.*?)<\/script>/s);
    if (!m) return {};
    let raw = m[1].trim();
    try {
      const j = JSON.parse(raw);
      raw = (Array.isArray(j) && j.length) ? String(j[0]) : raw;
    } catch (e) {}
    let s = String(raw);
    for (const k of ['@$', '^^', '~@', '%?', '*~', '!!', '#&']) s = s.split(k).join('_');
    s = s.split('_').join('');
    let tt = b64d(rot13(s));
    let shifted = '';
    for (let i = 0; i < tt.length; i++) shifted += String.fromCharCode(tt.charCodeAt(i) - 3);
    tt = b64d(shifted.split('').reverse().join(''));
    const cfg = JSON.parse(tt);
    return cfg && typeof cfg === 'object' ? cfg : {};
  } catch (e) {
    return {};
  }
}

// ---------- Dean-Edwards packer 解包（EVS/LUC 等 VidHide 系嵌入页） ----------
function unpackPacker(html) {
  const m = String(html || '').match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'([\s\S]*?)'\.split\('\|'\)\)\)/);
  if (!m) return '';
  let p = m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  const radix = parseInt(m[2], 10);
  const count = parseInt(m[3], 10);
  const keys = m[4].split('|');
  for (let c = count - 1; c >= 0; c--) {
    if (keys[c]) {
      const tok = c.toString(radix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      p = p.replace(new RegExp('\\b' + tok + '\\b', 'g'), () => keys[c]);
    }
  }
  return p;
}

function hlsFromUnpacked(text) {
  const s = String(text || '');
  const found = [];
  const lm = s.match(/links\s*=\s*(\{[\s\S]*?\});/);
  const scope = lm ? lm[1] : s;
  const re = /["']?(hls\d+)["']?\s*:\s*["'](https?:\/\/[^"']+)["']/g;
  let mm;
  while ((mm = re.exec(scope)) !== null) {
    found.push({ key: mm[1], url: mm[2].replace(/\\\//g, '/') });
  }
  if (!found.length) {
    const any = [...s.matchAll(/https?:\/\/[^\s"'<>\\]+\.(?:m3u8|txt)[^\s"'<>\\]*/g)].map(x => x[0]);
    for (const u of any) found.push({ key: 'hls', url: u });
  }
  // 优先真 .m3u8（hls4 > hls2 > 其他），.txt 伪装清单最后
  const rank = (f) => {
    const isTxt = /\.txt(\?|$)/i.test(f.url);
    const n = parseInt((f.key.match(/\d+/) || ['0'])[0], 10);
    return (isTxt ? 100 : 0) - n;
  };
  found.sort((a, b) => rank(a) - rank(b));
  return found.map(f => f.url);
}



// ---------- Streamtape: 求值 innerHTML 拼接表达式提 get_video 候选 ----------
function evalConcatExpr(expr) {
  const s = String(expr || '');
  let pos = 0;
  const skipWs = () => { while (pos < s.length && /\s/.test(s.charAt(pos))) pos++; };
  const parseStr = () => {
    const q = s.charAt(pos);
    if (q !== '"' && q !== "'") return null;
    pos++;
    let out = '';
    while (pos < s.length) {
      const c = s.charAt(pos);
      if (c === '\\' && pos + 1 < s.length) {
        const n = s.charAt(pos + 1);
        out += (n === 'n' ? '\n' : n === 't' ? '\t' : n);
        pos += 2;
        continue;
      }
      if (c === q) { pos++; return out; }
      out += c;
      pos++;
    }
    return null;
  };
  const parseNum = () => {
    const m = s.slice(pos).match(/^-?\d+/);
    if (!m) return null;
    pos += m[0].length;
    return parseInt(m[0], 10);
  };
  const parsePrimary = () => {
    skipWs();
    const c = s.charAt(pos);
    if (c === '(') {
      pos++;
      const v = parseExpr();
      skipWs();
      if (s.charAt(pos) === ')') pos++;
      return v;
    }
    if (c === '"' || c === "'") return parseStr();
    return null;
  };
  const parseTerm = () => {
    let v = parsePrimary();
    if (v === null) return null;
    for (;;) {
      skipWs();
      const mm = s.slice(pos).match(/^\.(substring|slice)\s*\(/);
      if (!mm) break;
      pos += mm[0].length;
      skipWs();
      const a = parseNum();
      skipWs();
      let b = null;
      if (s.charAt(pos) === ',') { pos++; skipWs(); b = parseNum(); skipWs(); }
      if (s.charAt(pos) === ')') pos++;
      if (a === null) return null;
      v = (mm[1] === 'substring') ? (b === null ? v.substring(a) : v.substring(a, b)) : (b === null ? v.slice(a) : v.slice(a, b));
    }
    return v;
  };
  const parseExpr = () => {
    let v = parseTerm();
    if (v === null) return null;
    for (;;) {
      skipWs();
      if (s.charAt(pos) !== '+') break;
      pos++;
      const rhs = parseTerm();
      if (rhs === null) return null;
      v = v + rhs;
    }
    return v;
  };
  try {
    const out = parseExpr();
    skipWs();
    if (pos < s.length && s.charAt(pos) !== ';') return null;
    return out;
  } catch (e) {
    return null;
  }
}

function stCandidates(html) {
  const s = String(html || '');
  const evaled = [];
  const re = /innerHTML\s*=\s*([^;]+);/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const v = evalConcatExpr(m[1]);
    if (v && v.includes('get_video')) evaled.push(v);
  }
  const seen = new Set();
  const out = [];
  const add = (u) => {
    if (!u) return;
    u = String(u).trim();
    if (u.startsWith('//')) u = 'https:' + u;
    else if (!/^https?:\/\//i.test(u)) {
      if (/^[\w.-]+\.[a-z]{2,}\//i.test(u)) u = 'https://' + u;
      else return;
    }
    u = u.replace(/&amp;/g, '&');
    if (!u.includes('get_video') || seen.has(u)) return;
    // 诱饵域名（streamtape.cob 之类仿冒后缀）剔除：只认 streamtape 系真域
    try {
      const h = new URL(u).hostname;
      if (!/(^|\.)streamtape\.com$|(^|\.)amtape\.com$/.test(h)) return;
    } catch { return; }
    seen.add(u);
    out.push(u);
  };
  // 页面 JS 的最后一次有效赋值才是真地址，前面的多为诱饵
  for (let i = evaled.length - 1; i >= 0; i--) add(evaled[i]);
  for (const u of s.match(/https?:\/\/[^\s"'<>]+get_video\?[^\s"'<>]+/g) || []) add(u);
  for (const u of s.match(/\/\/[\w.-]+get_video\?[^\s"'<>]+/g) || []) add(u);
  return out;
}

// ST 的错误响应是 HTTP 200/403 + JSON {"status":...}，据此判活
async function probeStFile(url, referer) {
  const r = await httpRaw(url, {
    headers: { Referer: referer, Range: 'bytes=0-1023' },
    timeout: 20000,
  });
  if (!r.status) return false;
  const head = String(r.data || '').slice(0, 120);
  if (head.startsWith('{') && /"status"\s*:/.test(head)) return false;
  return r.status === 200 || r.status === 206;
}

// ---------- VAS 系（vvaassjjav 等）: /api/stream 换 streaming_url ----------
// 页面 JS: POST {origin}/api/stream {filecode, device, codecs} →
// {streaming_url, fallback_url}。该 API 在机房出口实测 47~84 秒才回
// (且时有超时)，只给 30 秒，超时即回退到嵌入页嗅探（播放器在手机会话
// 里跑页面原生流程，API 响应速度以真机环境为准）。
async function resolveVasApi(embedUrl, embedHtml) {
  try {
    const u = new URL(embedUrl);
    const codeM = u.pathname.match(/\/e\/([A-Za-z0-9]+)/);
    if (!codeM) return null;
    const code = codeM[1];
    // 先取嵌入页的 cookie（站方会话）
    let cookie = '';
    if (!embedHtml) {
      const g = await httpRaw(embedUrl, { headers: { Referer: HOST + '/' }, timeout: 15000 });
      const sc = g.headers?.['set-cookie'];
      if (Array.isArray(sc)) cookie = sc.map(x => String(x).split(';')[0]).join('; ');
    }
    const r = await req.post(u.origin + '/api/stream', {
      filecode: code, device: 'web', codecs: [],
    }, {
      headers: {
        'User-Agent': UA,
        'Content-Type': 'application/json',
        'Origin': u.origin,
        'Referer': embedUrl,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      timeout: 30000,
      validateStatus: () => true,
    });
    const j = typeof r.data === 'object' && r.data ? r.data : JSON.parse(String(r.data || '{}'));
    const su = j.streaming_url || j.fallback_url || '';
    if (/^https?:\/\//i.test(su)) return su;
  } catch (e) {}
  return null;
}

// ---------- 嵌入页解析分派 ----------
// 成功回 { url, header, variants }（直链；variants 为主清单档位表，无档
// 时为空数组）；ST 令牌服务端试活不过时回
// { sniff: embedUrl }（让播放器在自身会话里打开嵌入页）；全败回 null。
// opts.fast（详情期探针）：跳过 VAS API 与 ST 试活、缩短各步超时。
async function resolveEmbed(embedUrl, embedBody, detailUrl, opts = {}) {
  const fast = !!opts.fast;
  let html = embedBody || '';
  let finalUrl = embedUrl;
  if (!html) {
    const r = await httpRaw(embedUrl, { headers: { Referer: detailUrl }, timeout: fast ? 12000 : 25000 });
    html = String(r.data || '');
  }
  if (!html) return null;
  // VOE 系落地页先给一跳 JS 跳转到镜像域真嵌入页
  const jsJump = html.match(/window\.location\.href\s*=\s*'(https?:\/\/[^']+)'/) ||
    html.match(/window\.location\.href\s*=\s*"(https?:\/\/[^"]+)"/);
  if (jsJump && html.length < 3000 && !/jwplayer|application\/json|get_video/.test(html)) {
    const r2 = await httpRaw(jsJump[1], { headers: { Referer: embedUrl }, timeout: fast ? 12000 : 25000 });
    if (r2.data) { html = String(r2.data); finalUrl = jsJump[1]; }
  }

  const direct0 = extractStream(html);
  // 1) Streamtape 签名
  if (html.includes('get_video')) {
    if (fast) return null; // 探针期跳过：令牌与出口 IP 绑定、逐个试活慢，详情只留单集
    const cands = stCandidates(html);
    for (const c of cands) {
      if (await probeStFile(c, finalUrl)) {
        return { url: c, header: playHeadersFor(c, finalUrl, detailUrl) };
      }
    }
    // 令牌与铸造出口 IP 绑定：服务端试活不过不代表播放器不行，
    // 交回嵌入页让播放器在自己的会话里铸造
    if (cands.length) return { sniff: finalUrl };
  }
  // 2) VAS 系 API 型
  if (/\/api\/stream/.test(html) && /filecode/i.test(html)) {
    if (fast) return null; // 探针期跳过：API 回包慢（实测 47~84s），详情只留单集
    const su = await resolveVasApi(finalUrl, html);
    if (su) {
      const hdr = playHeadersFor(su, finalUrl, detailUrl);
      const fv = /\.m3u8/i.test(su) ? await fetchVariants(su, hdr) : { top: su, variants: [] };
      return { url: fv.top, header: playHeadersFor(fv.top, finalUrl, detailUrl), variants: fv.variants };
    }
    return { sniff: finalUrl };
  }
  // 3) VOE 家族混淆 JSON
  const cfg = voeDecode(html);
  const src = String(cfg.source || '');
  if (/\.m3u8/i.test(src)) {
    const hdr = playHeadersFor(src, finalUrl, detailUrl);
    const fv = await fetchVariants(src, hdr, fast ? 10000 : 20000);
    return { url: fv.top, header: hdr, variants: fv.variants };
  }
  const dau = String(cfg.direct_access_url || '');
  if (/^https?:\/\//i.test(dau)) return { url: dau, header: playHeadersFor(dau, finalUrl, detailUrl) };
  if (/^https?:\/\//i.test(src)) return { url: src, header: playHeadersFor(src, finalUrl, detailUrl) };
  // 4) packer 打包（EVS/LUC 等）
  if (/eval\(function\(p,a,c,k/.test(html)) {
    const unpacked = unpackPacker(html);
    const urls = hlsFromUnpacked(unpacked);
    for (const u of urls.slice(0, 3)) {
      const hdr = playHeadersFor(u, finalUrl, detailUrl);
      // 单次拉取同时完成验活与拆档（旧版 verifyPlaylist+pickTopVariant 两次拉取）
      const fv = await fetchVariants(u, hdr, fast ? 8000 : 20000);
      if (fv.ok) return { url: fv.top, header: hdr, variants: fv.variants };
    }
  }
  // 5) 明文/jwplayer 兜底
  if (direct0) {
    const hdr = playHeadersFor(direct0, finalUrl, detailUrl);
    const fv = /\.m3u8/i.test(direct0) ? await fetchVariants(direct0, hdr, fast ? 10000 : 20000) : { top: direct0, variants: [] };
    return { url: fv.top, header: hdr, variants: fv.variants };
  }
  const jw = html.match(/jwplayer\([^)]*\)\.setup\(\{\s*file:\s*"([^"]+)"/i);
  if (jw) {
    const f = jw[1].replace(/\\\//g, '/');
    if (/^https?:\/\//i.test(f)) {
      const hdr = playHeadersFor(f, finalUrl, detailUrl);
      const fv = /\.m3u8/i.test(f) ? await fetchVariants(f, hdr, fast ? 10000 : 20000) : { top: f, variants: [] };
      return { url: fv.top, header: hdr, variants: fv.variants };
    }
  }
  return null;
}

// 详情期分辨率探针：走 lk→嵌入页→resolveEmbed（fast 模式，跳过 VAS API 与
// ST 试活），只取主清单的档位表；拿不到/单档时返回 null，详情回落单集。
async function probeLineVariants(hex, detailUrl) {
  try {
    const lk = await lkResolveEmbed(hex, detailUrl);
    if (!lk || (!lk.embedUrl && !lk.embedBody)) return null;
    const got = await resolveEmbed(lk.embedUrl || '', lk.embedBody || '', detailUrl, { fast: true });
    if (!got || !got.variants || got.variants.length < 2) return null;
    return got.variants;
  } catch (e) {
    return null;
  }
}

// supjav-fetch v2 的 /wrap 探活（包装页把门页嵌进 iframe, 绕门页顶层自毁）
async function probeWrap(gateUrl) {
  try {
    const r = await httpRaw(FETCH_WORKER + '/wrap?u=' + encodeURIComponent(gateUrl), { timeout: 10000 });
    return String(r.data || '').includes('<iframe');
  } catch (e) {
    return false;
  }
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  const id = String(body.id || '');
  // 验证入口：在 App 浏览器里打开 supjav.com，用户手动点过验证；
  // 清嗅探冷却并标记刚过验证，他回来重进时 fetchPage 先嗅探捡通行证。
  if (id === VERIFY_ID || id.indexOf(VERIFY_ID) >= 0) {
    cfSniffAt = 0;
    cfJustVerified = Date.now();
    return { parse: 1, jx: 0, url: HOST + '/', header: { 'User-Agent': UA_IOS } };
  }
  // id 格式: vid|hex_link 或 vid|hex_link|高度（分辨率集）
  const parts = id.split('|');
  const vid = parts[0] || '';
  const hex = parts[1] || '';
  const wantH = parts[2] ? parseInt(parts[2], 10) || 0 : 0;
  if (!hex) {
    return { parse: 0, url: '', message: '无播放线路' };
  }
  const subsP = subSearchAll(subNormKey(id)).catch(() => []);
  const detailUrl = `${HOST}/${vid}.html`;
  const gateUrl = `${LK_BASE}?l=${hex}`;
  const headers = { 'User-Agent': UA, 'Referer': detailUrl };
  try {
    const lk = await lkResolveEmbed(hex, detailUrl);
    if (lk && (lk.embedUrl || lk.embedBody)) {
      const got = await resolveEmbed(lk.embedUrl || '', lk.embedBody || '', detailUrl);
      if (got && got.url) {
        // 集地址带档位标识（vid|hex|高度）时按标识选档：精确匹配优先，
        // 其次取不高于该档的最高档，档位已下线时回落最高档。
        let finalUrl = got.url;
        if (wantH > 0 && got.variants && got.variants.length) {
          const exact = got.variants.find((v) => v.h === wantH);
          const lower = got.variants.filter((v) => v.h < wantH).sort((a, b) => b.h - a.h)[0];
          const pick = exact || lower || got.variants[0];
          if (pick) finalUrl = pick.url;
        }
        return subAttach({ parse: 0, url: finalUrl, header: got.header || headers }, subsP);
      }
      if (got && got.sniff) {
        return subAttach({ parse: 1, jx: 0, url: got.sniff, header: headers }, subsP);
      }
      // 嵌入页拿到了但没解出：嗅探嵌入页本身（不再回会自毁的门页）
      if (lk.embedUrl && !/supjav\.php/.test(lk.embedUrl)) {
        return subAttach({ parse: 1, jx: 0, url: lk.embedUrl, header: headers }, subsP);
      }
    }
  } catch (e) {}
  // 全灭兜底：Worker v2 在线时经 /wrap 包装页嗅探；否则维持旧行为给门页
  if (await probeWrap(gateUrl)) {
    return subAttach({ parse: 1, jx: 0, url: FETCH_WORKER + '/wrap?u=' + encodeURIComponent(gateUrl), header: headers }, subsP);
  }
  return subAttach({ parse: 1, url: gateUrl, header: headers }, subsP);
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const wd = String(body.wd || '').trim();
  if (!wd) return { page, pagecount: page, limit: 24, total: 0, list: [] };
  const kw = encodeURIComponent(wd);
  const url = page === 1 ? `${HOST}/?s=${kw}` : `${HOST}/page/${page}/?s=${kw}`;
  let html = await fetchPage(url, false, reqIn);
  let items = parseCards(html);
  if (!items.length) {
    html = await fetchPage(url, false, reqIn);
    items = parseCards(html);
  }
  return { page, pagecount: pagecount(html, page), limit: items.length || 24, total: items.length, list: items };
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
      fastify.post('/homeVod', homeVod);
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.post('/search', search);
    },
  };
}
