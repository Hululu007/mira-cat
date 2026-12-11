import req from '../../util/req.js';

// SpankBang (py_spankbang) — 2026-12-09 三修：站方 CF 挑战拦全部机房出口与手机普通请求
// （VM/Vercel 五区真浏览器/CF Worker/EdgeOne/jina 全灭，镜像域名停放或不存在），
// 列表/详情改走 Wayback 存档快照（archive.org 抓取出口曾通过 CF，快照为真实页面）；
// 播放用详情快照里的 streamkey 现铸：手机直连 POST /api/videos/stream → dfetch sbstream 中转。
// 内容新鲜度以存档快照时间为准；无快照时触发 archive.org 存档抓取。
// 最新/热门/趋势 + 分类筛选卡（/s/<tag>/）+ 日本无码；有番号标题挂字幕聚合。

// 2026-12-08 二修（真机仍空）：旧版 5 腿×2 域名串行、每腿 25 秒，最坏 250 秒超 App 时限；
// 改全腿并行竞速（照 WatchFreeJAV 修法），加镜像 .porn/.name 与桌面 UA 直连腿；
// 全腿失败时回一条诊断项（各腿状态/长度/卡数），截图即可定位手机侧卡在哪一腿。
const HOSTS = ['https://spankbang.party', 'https://spankbang.com', 'https://spankbang.porn', 'https://spankbang.name'];
const UA_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';
const SBFETCH = 'https://sb-fetch-v6jdir8f.edgeone.dev/api/fetch?u=';
const SITEFETCH = 'https://site-fetch.li768435813.workers.dev/?u=';
// 分类卡片 = 站方 /tags 页 Top Tags 97 个（2026-12-08 浏览器实测核验，全部出列表）
const TAGS = [
  ['日本无码', 'japanese+uncensored'], ['JAV无码', 'jav+uncensored'], ['无码', 'uncensored'], ['JAV', 'jav'],
  ['日本', 'japanese'], ['中文', 'chinese'], ['亚洲', 'asian'], ['韩国', 'korean'], ['韩国BJ', 'korean+bj'],
  ['FC2', 'fc2'], ['FC2PPV', 'fc2ppv'], ['4K', '4k'], ['OnlyFans', 'onlyfans'],
  ['泄漏', 'leaked'], ['大屁股', 'big+ass'], ['巨乳', 'big+tits'], ['大屌', 'big+dick'], ['PAWG', 'pawg'],
  ['肛交', 'anal'], ['口交', 'blowjob'], ['深喉', 'deep+throat'], ['中出', 'creampie'], ['射精', 'cumshot'],
  ['手淫', 'masturbation'], ['舔', 'licking'], ['足交', 'footjob'], ['恋足', 'feet'], ['足崇拜', 'foot+worship'],
  ['女同', 'lesbian'], ['三人行', 'threesome'], ['群交', 'groupsex'], ['双插', 'dp'], ['轮奸', 'gangbang'],
  ['业余', 'amateur'], ['自拍', 'homemade'], ['POV', 'pov'], ['偷窥', 'voyeur'], ['公共', 'public'],
  ['MILF', 'milf'], ['熟女', 'mature'], ['妈妈', 'mom'], ['人妻', 'wife'], ['女友', 'girlfriend'],
  ['BBW', 'bbw'], ['丰满', 'curvy'], ['娇小', 'petite'], ['金发', 'blonde'], ['红发', 'redhead'], ['黑发', 'brunette'],
  ['黑人', 'ebony'], ['BBC', 'bbc'], ['Blacked', 'blacked'], ['跨种族', 'interracial'], ['拉丁', 'latina'],
  ['印度', 'indian'], ['俄罗斯', 'russian'], ['AMWF', 'amwf'], ['Cosplay', 'cosplay'], ['JK', 'jk'],
  ['护士', 'nurse'], ['女仆', 'maid'], ['教师', 'teacher'], ['按摩', 'massage'], ['健身', 'yoga'],
  ['纹身', 'tattoo'], ['内衣', 'lingerie'], ['丝袜', 'stockings'], ['BDSM', 'bdsm'], ['束缚', 'bondage'],
  ['恋物', 'fetish'], ['女王', 'femdom'], ['拳交', 'fisting'], ['绿帽', 'cuckold'], ['粗暴', 'rough'],
  ['催眠', 'mind+control'], ['JOI', 'joi'], ['ASMR', 'asmr'], ['动漫', 'anime'], ['Hentai', 'hentai'],
  ['Hentai动漫', 'hentai+anime'], ['Eroge', 'eroge'], ['3D', '3d'], ['HMV', 'hmv'], ['合集', 'compilation'],
  ['试镜', 'casting'], ['硬核', 'hardcore'], ['潮吹', 'squirting'], ['阴部', 'pussy'], ['扭臀', 'twerk'],
  ['复古', 'vintage'], ['YouTuber', 'youtuber'], ['Xvideos', 'xvideos'],
  ['Angela White', 'angela+white'], ['Ava Addams', 'ava+addams'], ['Lana Rhoades', 'lana+rhoades'],
  ['Riley Reid', 'riley+reid'], ['Sunny Leone', 'sunny+leone'], ['Pornstar', 'pornstar'], ['Babe', 'babe'],
];

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}
// 封面地址归一化：快照里常是 // 或 / 开头的相对地址，App 图床认不出会白卡
function absPic(p, host) {
  p = t(p);
  if (!p) return '';
  if (/^https?:\/\//i.test(p)) return p;
  if (p.indexOf('//') === 0) return 'https:' + p;
  if (p.charAt(0) === '/') return (host || 'https://spankbang.com') + p;
  return p;
}
async function fetchOnce(url, referer, jinaHtml, ua) {
  // 2026-12-11：Sec-Fetch-Site 须与 Referer 一致——旧版 Referer 是站内页却硬写
  // 'none'，真浏览器从不这样发，CF 机器人规则可能据此拦手机请求。站内跳转发
  // same-origin，无 Referer 才发 none。
  const sameSite = !!referer && /spankbang\.(com|party|porn|name)/i.test(referer);
  const headers = { 'User-Agent': ua || UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Site': sameSite ? 'same-origin' : 'none', 'Upgrade-Insecure-Requests': '1' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 12000, responseType: 'text', validateStatus: () => true });
  const data = typeof r === 'string' ? r : String((r && r.data) || '');
  return { status: (r && r.status) || 0, html: data };
}
let lastDiag = '';
// 2026-12-10 四修：availability API 只给“最近”快照，而最近的快照常是 CF 挑战页
// （2026-12-10 04:26 的首页快照即挑战页），导致分类/详情全空。改走 CDX 列出最近
// 快照（新→旧），逐条取 id_/ 原始 HTML，首个含真内容（视频卡/stream_data/streamkey）
// 的即用；CDX 失败（503 常见）时回落 availability。快照 stream_data 已过期，只作
// 兜底且逐条探活；新鲜地址仍靠手机现铸（streamkeyLines 直连优先）。
const snapCache = new Map();
const lastGoodSnap = new Map();
async function cdxSnaps(path) {
  // 2026-12-11：CDX 常 503 限流，失败重试一次；to 硬编码 20261211 会漏掉此后
  // 的新快照，改掉（默认到现在）；同一路径试有/无尾斜杠两种写法；近窗
  // （20261001 起）无快照时放宽到全时段——旧快照也比空分类强（/s/4k/ 只
  // 有 2022 年快照，近窗恒空）。
  const paths = [path, path.endsWith('/') ? path.slice(0, -1) : path + '/'];
  for (const p of paths) {
    for (const from of ['20261001', '']) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const u = 'https://web.archive.org/cdx/search/cdx?url=' + encodeURIComponent('spankbang.com' + p) + '&output=json&limit=20' + (from ? '&from=' + from : '') + '&filter=statuscode:200&fl=timestamp,digest&collapse=digest';
          const r = await fetchOnce(u, '');
          const j = JSON.parse(r.html || '[]');
          if (!Array.isArray(j) || j.length < 2) break;
          const out = [];
          for (let i = j.length - 1; i >= 1; i--) {
            const ts = String(j[i][0] || '');
            if (/^\d{14}$/.test(ts)) out.push(ts);
          }
          if (out.length) return out;
          break;
        } catch (e) { /* 重试一次 */ }
      }
    }
  }
  return [];
}
async function wbSnap(path) {
  const target = 'https://spankbang.com' + path;
  const hit = snapCache.get(target);
  if (hit && Date.now() - hit.ts < 3600000) return hit;
  // 候选时间戳：CDX 新→旧；无 CDX 时用 availability 的最近一条
  let cand = await cdxSnaps(path);
  if (!cand.length) {
    try {
      const av = await fetchOnce('https://archive.org/wayback/available?url=' + encodeURIComponent('spankbang.com' + path), '');
      const j = JSON.parse(av.html);
      const c = j && j.archived_snapshots && j.archived_snapshots.closest;
      if (c && c.available && c.timestamp) cand = [c.timestamp];
    } catch (e) { /* 落空 */ }
  }
  // 2026-12-11：刷新时有时无的主因是 CDX 限流/快照挑到挑战页后直接判空；
  // 本轮若无可用快照，兜底重取上次确认可用的快照时间戳，不直接回空。
  const tried = new Set();
  const tryTs = async (snapTs) => {
    if (tried.has(snapTs)) return null;
    tried.add(snapTs);
    let html = '';
    try {
      const r = await fetchOnce('http://web.archive.org/web/' + snapTs + 'id_/' + target, '');
      if (r.status === 200) html = r.html;
    } catch (e) { /* 下一条 */ }
    if (!html || html.length < 2000) return null;
    if (html.indexOf('Just a moment') >= 0) return null;
    if (html.indexOf('/video/') < 0 && html.indexOf('stream_data') < 0 && html.indexOf('streamkey') < 0 && html.indexOf('video-item') < 0) return null;
    const out = { ts: Date.now(), html, snapTs };
    snapCache.set(target, out);
    lastGoodSnap.set(target, snapTs);
    return out;
  };
  for (const snapTs of cand.slice(0, 6)) {
    const got = await tryTs(snapTs);
    if (got) return got;
  }
  const lg = lastGoodSnap.get(target);
  if (lg) {
    const got = await tryTs(lg);
    if (got) return got;
  }
  return null;
}
async function fetchParsed(path, parser) {
  const snap = await wbSnap(path);
  if (snap) {
    lastDiag = 'WB快照' + snap.snapTs.slice(0, 8);
    let parsed = null;
    try { parsed = parser(snap.html, 'https://spankbang.com'); } catch (e) { parsed = null; }
    const n = Array.isArray(parsed) ? parsed.length : (parsed ? 1 : 0);
    if (n > 0) return parsed;
  }
  // 2026-12-10 五修：/s/4k/ 等分类在 Wayback 里一条快照都没有（CDX 宽窗
  // 20261001–20261211 仍为空），快照腿注定无内容。改加现取腿：手机直连优先
  // （住宅出口可能过 CF），再走 site-fetch、dfetch；三腿全是挑战页/空页才
  // 回诊断。VM 侧三腿都 403 是已知现象，真机才是定性。
  const target = 'https://spankbang.com' + path;
  const legs = [target, SITEFETCH + encodeURIComponent(target), DFETCH + encodeURIComponent(target), 'https://r.jina.ai/' + target];
  for (const u of legs) {
    try {
      const r = await fetchOnce(u, 'https://spankbang.com/', u.indexOf('r.jina.ai/') >= 0);
      if (r.status !== 200 || !r.html || r.html.length < 2000) continue;
      if (r.html.indexOf('Just a moment') >= 0 || r.html.indexOf('Attention Required') >= 0) continue;
      if (r.html.indexOf('/video/') < 0 && r.html.indexOf('video-item') < 0) continue;
      let parsed = null;
      try { parsed = parser(r.html, 'https://spankbang.com'); } catch (e) { parsed = null; }
      const n = Array.isArray(parsed) ? parsed.length : (parsed ? 1 : 0);
      if (n > 0) { lastDiag = '现取' + u.slice(0, 30); return parsed; }
    } catch (e) { /* 下一腿 */ }
  }
  lastDiag = 'WB无快照 ' + path;
  try { fetchOnce('https://web.archive.org/save/https://spankbang.com' + path, '').catch(() => {}); } catch (e) {}
  return null;
}
function parseCards(html, host) {
  const list = [];
  const seen = {};
  const re = /<a[^>]+href="(\/[a-z0-9]+\/video\/[^"]+)"[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = host + m[1];
    if (seen[id]) continue;
    const win = html.slice(m.index, m.index + 4200);
    const title = clean((m[0].match(/title="([^"]+)"/i) || [])[1] || (win.match(/<img[^>]+alt="([^"]+)"/i) || [])[1] || '');
    if (!title) continue;
    // 2026-12-10 五修：封面必须是真图。卡片里 <source data-src> 是 tbv.sb-cd.com
    // 的 .mp4 预告片，旧正则 data-(original|src|lazy) 先抓到它就当了封面，
    // 图床播不了 mp4 → 全是白卡。真封面在 <img src>（tbi.sb-cd.com/*.jpg），
    // data-* 只在图片后缀时才认；封面走 site-fetch /img 代理（sb-cd.com 已
    // 在白名单，实测 200 image/jpeg）。
    // 2026-12-11 六修：热门/趋势用旧快照，卡片里 <img src> 常是协议相对
    // （//tbi.sb-cd.com/...）或 Wayback im_ 改写地址，正则抓不到 → 全是
    // 无封面白卡。兜底：窗口内扫任意图片后缀 URL（tbi.sb-cd.com 优先），
    // 并把 im_/ 后面的真实地址剥出来。
    let pic = (win.match(/<img[^>]+src="(https:[^"]+)"/i) || [])[1] || '';
    if (!pic) {
      const d = (win.match(/data-(?:original|src|lazy)="([^"]+)"/i) || [])[1] || '';
      if (d && !/\.mp4(\?|$)/i.test(d)) pic = d;
    }
    if (!pic) {
      const im = win.match(/im_\/((?:https?:)?\/\/tbi\.sb-cd\.com\/[^"'\s]+\.(?:jpg|jpeg|png|webp))/i);
      if (im) pic = im[1];
    }
    if (!pic) {
      const any = win.match(/(?:https?:)?\/\/tbi\.sb-cd\.com\/[^"'\s]+\.(?:jpg|jpeg|png|webp)/i);
      if (any) pic = any[0];
    }
    if (!pic) {
      const any2 = win.match(/(?:https?:)?\/\/[^"'\s]+\.(?:jpg|jpeg|png|webp)/i);
      if (any2 && !/logo\.svg|RTA/i.test(any2[0])) pic = any2[0];
    }
    if (pic && pic.indexOf('http') !== 0) pic = 'https:' + pic;
    // 2026-12-11 六修续：旧快照封面在 cdnthumb*.spankbang.com，site-fetch
    // 代取回 403（宿主拦服务器出口），/img 代理走不通；改直连原地址、让
    // 手机图片加载器自己取（手机住宅 IP 未必被拦）。tbi.sb-cd.com 仍走
    // site-fetch /img 代理（已实测 200）。
    if (pic) {
      if (/cdnthumb\d*\.spankbang\.com/i.test(pic)) pic = absPic(pic, host);
      else pic = 'https://site-fetch.li768435813.workers.dev/img?u=' + encodeURIComponent(absPic(pic, host));
    }
    const remarks = clean((win.match(/data-testid="video-item-length"[^>]*>([^<]+)</i) || win.match(/class="[^"]*(?:duration|time)[^"]*"[^>]*>([^<]+)</i) || [])[1] || '');
    seen[id] = true;
    list.push({ vod_id: id, vod_name: title, vod_pic: pic, vod_remarks: remarks });
  }
  return list;
}
function listPath(id, page, filters) {
  const p = page > 1 ? page + '/' : '';
  if (id === 'cats') return '/s/' + (t(filters.tag) || 'japanese+uncensored') + '/' + p;
  if (id === 'popular') return '/most_popular/' + p;
  if (id === 'trending') return '/trending_videos/' + p;
  if (id === 'jav') return '/s/japanese+uncensored/' + p;
  if (id === 'javunc') return '/s/jav+uncensored/' + p;
  if (id === 'unc') return '/s/uncensored/' + p;
  if (id === 'chinese') return '/s/chinese/' + p;
  if (id === 'official') return '/s/official/' + p;
  if (id === 'fourk') return '/s/4k/' + p;
  return '/new_videos/' + p;
}
async function probeTkhd(url, referer) {
  const scan = (b) => {
    let best = null;
    for (let i = 0; i + 8 < b.length; i++) {
      if (b[i] === 0x74 && b[i + 1] === 0x6b && b[i + 2] === 0x68 && b[i + 3] === 0x64) {
        const ver = b[i + 4];
        const wOff = ver === 1 ? i + 4 + 88 : i + 4 + 76;
        if (wOff + 8 <= b.length) {
          const w = ((b[wOff] << 24) | (b[wOff + 1] << 16) | (b[wOff + 2] << 8) | b[wOff + 3]) / 65536;
          const h = ((b[wOff + 4] << 24) | (b[wOff + 5] << 16) | (b[wOff + 6] << 8) | b[wOff + 7]) / 65536;
          if (w > 0 && h > 0 && h < 5000 && w < 8000) { const hh = Math.round(h); if (!best || hh > best.h) best = { w: Math.round(w), h: hh }; }
        }
      }
    }
    return best;
  };
  try {
    const r = await req.get(url, { headers: { 'User-Agent': UA, Referer: referer, Range: 'bytes=0-262143' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
    if (r && (r.status === 200 || r.status === 206)) { const d = scan(new Uint8Array(r.data)); if (d) return d; }
    const r2 = await req.get(url, { headers: { 'User-Agent': UA, Referer: referer, Range: 'bytes=0-1048575' }, timeout: 10000, responseType: 'arraybuffer', validateStatus: () => true });
    if (r2 && (r2.status === 200 || r2.status === 206)) return scan(new Uint8Array(r2.data));
    return null;
  } catch (e) { return null; }
}
function tierLabelWH(w, h) { if (w && h && w < h) return w + 'x' + h + '竖屏'; return h ? h + 'p' : 'HLS'; }
async function relabelTiers(use, referer) {
  await Promise.all(use.map(async (x) => {
    try {
      if (/\.mp4(\?|$)/i.test(x.url)) {
        const dims = await probeTkhd(x.url, referer);
        if (dims) x.label = tierLabelWH(dims.w, dims.h);
      } else if (/\.m3u8(\?|$)/i.test(x.url)) {
        const r = await req.get(x.url, { headers: { 'User-Agent': UA, Referer: referer }, timeout: 10000, responseType: 'text', validateStatus: () => true });
        const mt = String((r && r.data) || '');
        const res = [...mt.matchAll(/RESOLUTION=(\d+)x(\d+)/gi)];
        if (res.length === 1) x.label = tierLabelWH(parseInt(res[0][1], 10), parseInt(res[0][2], 10));
      }
    } catch (e) { /* 探不到保留站方标 */ }
  }));
}
async function parseStreamData(html, referer) {
  const lines = [];
  const dm = html.match(/stream_data\s*=\s*(\{[\s\S]*?\})\s*;/);
  if (dm) {
    try {
      const data = JSON.parse(dm[1]);
      const tiers = [];
      for (const k of Object.keys(data)) {
        const arr = Array.isArray(data[k]) ? data[k] : [data[k]];
        const u = arr[arr.length - 1];
        if (!u || typeof u !== 'string') continue;
        const hm = k.match(/(\d{3,4})p/i);
        tiers.push({ label: k === 'm3u8' ? 'HLS' : k, h: hm ? parseInt(hm[1], 10) : 0, url: u });
      }
      const hi = tiers.filter((x) => x.h >= 720);
      const use = hi.length ? hi : tiers.slice().sort((a, b) => b.h - a.h).slice(0, 1);
      use.sort((a, b) => b.h - a.h);
      await relabelTiers(use, referer);
      for (const x of use) lines.push([x.label, x.url]);
      const hls = tiers.find((x) => x.label === 'HLS');
      if (hls && !lines.some((l) => l[1] === hls.url)) { await relabelTiers([hls], referer); lines.push([hls.label, hls.url]); }
    } catch (e) { /* 落到 stream_url */ }
  }
  if (!lines.length) {
    const re = /stream_url_([a-z0-9]+)\s*=\s*'([^']+)'/gi;
    let m;
    const tiers = [];
    while ((m = re.exec(html)) !== null) {
      const hm = m[1].match(/(\d{3,4})p/i);
      tiers.push({ label: m[1] === 'm3u8' ? 'HLS' : m[1], h: hm ? parseInt(hm[1], 10) : 0, url: m[2] });
    }
    const hi = tiers.filter((x) => x.h >= 720);
    const use = hi.length ? hi : tiers.slice().sort((a, b) => b.h - a.h).slice(0, 1);
    use.sort((a, b) => b.h - a.h);
    await relabelTiers(use, referer);
    for (const x of use) lines.push([x.label, x.url]);
  }
  return lines;
}
async function streamkeyLines(key, durl) {
  const body = 'id=' + encodeURIComponent(key) + '&data=0';
  // 2026-12-11：XHR 也按真浏览器发全套——旧版缺 Origin 与 Sec-Fetch-*，
  // CF 可能据此拦手机现铸。Referer 是详情页，Origin 是站根。
  const heads = { 'User-Agent': UA, Referer: durl, Origin: 'https://spankbang.com', 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded', Accept: '*/*', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-origin' };
  const tries = [
    async () => { const r = await req.post('https://spankbang.com/api/videos/stream', body, { headers: heads, timeout: 15000, responseType: 'text' }); return String((r && r.data) || ''); },
    async () => { const r = await req.post('https://spankbang.party/api/videos/stream', body, { headers: heads, timeout: 15000, responseType: 'text' }); return String((r && r.data) || ''); },
    async () => { const r = await req.get('https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=sbstream&sk=' + encodeURIComponent(key), { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text', validateStatus: () => true }); return String((r && r.data) || ''); },
  ];
  for (const tr of tries) {
    try {
      const txt = await tr();
      const lines = await parseStreamData(txt, durl);
      if (lines.length) return lines;
    } catch (e) { /* 下一腿 */ }
  }
  return [];
}
const mintCache = new Map();
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const path = durl.replace(/^https?:\/\/[^/]+/, '');
  // 2026-12-11 七修：详情页快照里的 stream_data 签名已过期、且常无
  // data-streamkey，旧解析器见 stream_data 就收、导致 streamkey 现铸
  // 永远跑不到。改严：只收含 data-streamkey 的 HTML（新鲜现铸的钥匙），
  // 快照无钥匙时自动落到现取腿（手机直连详情页取新鲜钥匙）。
  const html = await fetchParsed(path, (h) => ((h.indexOf('data-streamkey') >= 0 || h.indexOf('stream_data') >= 0 || h.indexOf('stream_url_') >= 0) ? h : null));
  if (!html) return null;
  const title = clean((html.match(/<h1[^>]*>([^<]+)</i) || [])[1] || (html.match(/og:title" content="([^"]+)"/i) || [])[1] || 'SpankBang');
  const pic = absPic((html.match(/og:image" content="([^"]+)"/i) || [])[1] || '', 'https://spankbang.com');
  // 快照里的 stream_data 签名已过期，必须先用 streamkey 现铸新鲜地址；
  // 快照 stream_data 只作兜底且逐条探活（探不过丢弃，不回死线）
  let lines = [];
  const key = (html.match(/data-streamkey="([^"]+)"/) || html.match(/streamkey["']?\s*[:=]\s*["']([^"']+)/i) || [])[1] || '';
  if (key) lines = await streamkeyLines(key, durl);
  if (!lines.length) {
    const raw = await parseStreamData(html, durl);
    for (const l of raw) {
      if (/\.mp4(\?|$)/i.test(l[1])) { if (await probeTkhd(l[1], durl)) lines.push(l); }
      else if (/\.m3u8(\?|$)/i.test(l[1])) {
        try {
          const r = await req.get(l[1], { headers: { 'User-Agent': UA, Referer: durl }, timeout: 10000, responseType: 'text', validateStatus: () => true });
          if (r && r.status === 200 && String(r.data || '').indexOf('#EXTM3U') >= 0) lines.push(l);
        } catch (e) { /* 死线丢弃 */ }
      }
    }
  }
  if (!lines.length) {
    // 嵌入页兜底：/{code}/embed/ 结构最简，部分出口可通
    const codeM = path.match(/^\/([a-z0-9]+)\/video\//i);
    if (codeM) {
      const ehtml = await fetchParsed('/' + codeM[1] + '/embed/', (h) => (h.indexOf('stream_data') >= 0 || h.indexOf('stream_url_') >= 0 ? h : null));
      if (ehtml) lines = await parseStreamData(ehtml, durl);
    }
  }
  // 无真实线路时不回假“播放”线：它只是把已失败的现铸再跑一遍，点了一定播不了
  const out = { title, pic, lines };
  if (lines.length && lines[0][1].indexOf('SBKEY:') !== 0) mintCache.set(durl, { ts: Date.now(), out });
  return out;
}
function subAttachLines(lines, durl, title) {
  const vod = { vod_id: durl, vod_name: title, vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$') };
  subRegister([durl], vod);
  return lines;
}

export default function createSpider() {
  return {
    meta: { key: 'py_spankbang', name: 'SpankBang', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => ({
        class: [
          { type_id: 'latest', type_name: '最新' },
          { type_id: 'popular', type_name: '热门' },
          { type_id: 'trending', type_name: '趋势' },
          { type_id: 'jav', type_name: '日本无码' },
          { type_id: 'javunc', type_name: 'JAV无码' },
          { type_id: 'unc', type_name: '无码' },
          { type_id: 'chinese', type_name: '中文' },
          { type_id: 'fourk', type_name: '4K' },
          { type_id: 'cats', type_name: '分类' },
        ],
        filters: {
          cats: [{ key: 'tag', name: '分类', value: [{ n: '全部', v: '' }].concat(TAGS.map((x) => ({ n: x[0], v: x[1] }))) }],
        },
      }));
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const filters = body.filters || body.extend || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const list = await fetchParsed(listPath(id, page, filters), parseCards);
        if (!list || !list.length) {
          return { page, pagecount: page, limit: 40, total: 1, list: [{ vod_id: 'diag', vod_name: '诊断（全腿失败，截图发我）', vod_pic: '', vod_remarks: lastDiag }] };
        }
        return { page, pagecount: page + 1, limit: 40, total: 40, list };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info) {
          const slugName = clean(durl.split('/video/').pop().replace(/\+/g, ' ')) || 'SpankBang';
          return { list: [{ vod_id: durl, vod_name: slugName, vod_play_from: '', vod_play_url: '' }] };
        }
        const shellLines = info.lines.map((l) => [l[0], 'SB:' + durl + '@@' + l[0]]);
        const lines = info.lines.length ? subAttachLines(shellLines, durl, info.title) : [];
        return {
          list: [{
            vod_id: durl,
            vod_name: info.title,
            vod_pic: info.pic,
            vod_play_from: lines.map((l) => l[0]).join('$$$'),
            vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$'),
          }],
        };
      });
      fastify.post('/play', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        let id = String(body.id || '');
        const header = { 'User-Agent': UA, Referer: 'https://spankbang.party/' };
        if (id.indexOf('SB:') === 0) {
          const rest = id.slice(3);
          const at = rest.lastIndexOf('@@');
          const durl = at > 0 ? rest.slice(0, at) : rest;
          const want = at > 0 ? rest.slice(at + 2) : '';
          const info = await resolveDetail(durl);
          const hit = info && (info.lines.find((l) => l[0] === want) || info.lines[0]);
          if (hit) id = hit[1];
        }
        if (id.indexOf('SBKEY:') === 0) {
          const lines = await streamkeyLines(id.slice(6), 'https://spankbang.com/');
          if (lines.length) id = lines[0][1];
        }
        if (/\.m3u8|\.mp4/.test(id)) {
          const subsP = subSearchAll(id).catch(() => []);
          return subAttach({ parse: 0, url: id, header }, subsP);
        }
        return { parse: 0, url: '', header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 40, total: 0, list: [] };
        const path = '/s/' + encodeURIComponent(wd).replace(/%20/g, '+') + '/' + (page > 1 ? page + '/' : '');
        const list = await fetchParsed(path, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 40, total: 40, list: list || [] };
      });
    },
  };
}

// ---------------- 字幕聚合（沿用旧版 Layer A） ----------------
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
const SUB_UA = (typeof UA !== 'undefined' && UA) ? UA : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko)';

function subCleanText(s) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

// subHttp: 状态码不抛错、仅 2xx 给正文、文本恒等变换防自动 JSON 解析, 底层框架 req。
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
    /\bCARIBBEANCOM[- ]?\d{6}[- ]?\d{3}\b/,
    /\bCARIB(?:PR)?[- ]?\d{6,8}\b/,
    /\b1PONDO[- ]?\d{6,8}\b/,
    /\bHEYZO[- ]?\d{3,6}\b/,
    /\b[A-Z]{2,10}[- ]\d{2,8}[A-Z]?\b/,
    /\b[A-Z]{2,10}\d{2,8}[A-Z]?\b/,
  ];
  for (const re of pats) {
    const m = s.match(re);
    if (m) {
      let code = m[0].replace(/\s+/g, '-').replace(/-+/g, '-');
      // Caribbeancom 番号本体是日期码 (022009-991), 字幕源按日期码索引
      if (code.indexOf('CARIBBEANCOM-') === 0) code = code.slice('CARIBBEANCOM-'.length);
      return code;
    }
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
