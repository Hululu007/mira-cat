// Korean BJ - CatPawOpen JS Spider（2026-10-29 重写版，替代旧 韩国BJ）
// 源站：https://kbjclub.club/（WordPress retrotube 主题，loop-video 卡片）
// 列表：首页 /、分类 /category/<slug>/、翻页 /page/<n>/、搜索 /?s=<kw>
// 详情：详情页 player-6w.php 播放器 → JW setup file: master.txt → 三档变体
// 2026-11-11：新增 wkwk.php 的 Plyr 直链 mp4 提取（<source src>），放 voeDecode
// 之后作最后兜底；此前这类嵌套四步全 miss 只能回落原页。
// 2026-11-11 修正：mp4 提取绝不能放在 voeDecode 之前、绝不能用裸 URL 正则——
// VOE 嵌套页里含 Big Buck Bunny 10 秒测试视频，会被误当成正片，导致“自动”+
// 分辨率档位全丢、只剩单条 10 秒 MP4。另 contentUrl 正则改为大小写不敏感。
//   （自动/1080p/720p/480p）；无 player-6w 时回落 /e/ 嵌套（VOE 解包）或 oct4 嵌套
//   （JW file 为 .php 播放列表，需现取现验）。死链（master 取不到）不推死线，
//   改试下一个嵌套；全部嵌套都死才回落原页。详情不再生成网页播线。
// 速度（相对旧版的主要改动）：详情只解第一条可用线路即停，旧版逐条解全部
//   嵌套（详情页含多个 embed 时要多花数倍请求）；play() 直链直接返回不二次请求。
// txt 链全程 Referer 门禁：master、变体、分片无 Referer 一律 404，
// play() 的 Referer 绝不可去掉（实测：kbjclub/ww1 任一站域 Referer 均 200）。
import req from '../../util/req.js';

const KEY = 'py_koreanbj';
const NAME = 'Korean BJ';
const HOST = 'https://kbjclub.club';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const CHANNELS = {
  home: { name: '最新', path: '/' },
  'korean-bj': { name: 'Korean BJ', path: '/category/korean-bj/' },
  pandatv: { name: 'PandaTV', path: '/category/pandatv/' },
  'afreeca-tv': { name: 'Afreeca TV', path: '/category/afreeca-tv/' },
  onlyfans: { name: 'OnlyFans', path: '/category/onlyfans/' },
  amateur: { name: 'Amateur', path: '/category/amateur-porn/' },
  kpop: { name: 'Kpop Deepfake', path: '/category/kpop-deepfake/' },
  twitch: { name: 'Twitch', path: '/category/twitch/' },
  premium: { name: 'Premium', path: '/category/premium/' },
  stripchat: { name: 'Stripchat', path: '/category/stripchat/' },
  fantrie: { name: 'Fantrie', path: '/category/fantrie/' },
  nude: { name: 'Nude', path: '/category/nude/' },
  pov: { name: 'POV', path: '/category/pov/' },
  masturbating: { name: 'Masturbating', path: '/category/masturbating/' },
  discord: { name: 'Discord', path: '/category/discord/' },
  'big-ass': { name: 'Big Ass', path: '/category/big-ass/' },
  'big-boobs': { name: 'Big Boobs', path: '/category/big-boobs/' },
  chaturbate: { name: 'Chaturbate', path: '/category/chaturbate/' },
  fansly: { name: 'Fansly', path: '/category/fansly/' },
};

function t(v) {
  return String(v == null ? '' : v).trim();
}

function headers(referer) {
  return {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Referer': referer || HOST + '/',
  };
}

function absUrl(u, base) {
  const raw = t(u).replace(/\\\//g, '/').replace(/&amp;/g, '&');
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return 'https:' + raw;
  try {
    return new URL(raw, base || HOST).toString();
  } catch {
    return raw;
  }
}

const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';
// 2026-12-08 真机加载不出内容：手机直连 kbjclub 可能被拦/超时，旧版只有直连+fetch 两腿。
// 改三腿按校验结果验收：直连 → dfetch 中转（白名单已补 kbjclub/voe）→ jina HTML。
async function getText(url, referer, validator) {
  const valid = validator || ((s) => s && s.length > 500 && !/Just a moment|Attention Required|challenges\.cloudflare/i.test(s));
  // 2026-12-10：直连与 dfetch 并行取（此前串行，直连挂起 20 秒才切 dfetch，
  // 详情实测 17–19 秒致手机超时）。直连有效优先，否则用 dfetch；两腿皆无效再串行 jina。
  const runLeg = async (leg) => { try { return await leg(); } catch (e) { return ''; } };
  const directP = runLeg(async () => {
    const { data, status } = await req.get(url, { headers: headers(referer), timeout: 12000, responseType: 'text' });
    const s = String(data || '');
    return status === 200 ? s : '';
  });
  const dfetchP = runLeg(async () => {
    const r = await req.get(DFETCH + encodeURIComponent(url), { headers: { 'User-Agent': UA }, timeout: 15000, responseType: 'text' });
    return String((r && r.data) || '');
  });
  const settled = await Promise.all([directP, dfetchP]);
  let last = '';
  for (const s of settled) {
    if (!s) continue;
    last = s;
    let ok = false;
    try { ok = !!valid(s); } catch (e) { ok = false; }
    if (ok) return s;
  }
  try {
    const r = await req.get('https://r.jina.ai/' + url, { headers: { 'User-Agent': UA, 'x-respond-with': 'html' }, timeout: 20000, responseType: 'text' });
    const s = String((r && r.data) || '');
    if (s) {
      let ok = false;
      try { ok = !!valid(s); } catch (e) { ok = false; }
      if (ok) return s;
      last = s;
    }
  } catch (e) { /* ignore */ }
  return last;
}

function parseList(html) {
  const videos = [];
  if (!html) return videos;
  const seen = new Set();
  const blocks = html.match(/(?:<article[^>]*)?class="[^"]*loop-video[^"]*"[\s\S]{0,1200}/gi) || [];
  for (const block of blocks) {
    const lm = block.match(/href="(https?:\/\/[^"]+\/video\/[^"]+|\/video\/[^"]+)"[^>]*(?:title="([^"]*)")?/i);
    if (!lm) continue;
    const vodId = absUrl(lm[1].split('?')[0]);
    if (!vodId || seen.has(vodId)) continue;
    seen.add(vodId);
    let name = t(lm[2]);
    if (!name) {
      const tm = block.match(/title="([^"]+)"/);
      name = tm ? t(tm[1]) : vodId.replace(/\/$/, '').split('/').pop();
    }
    name = name.replace(/\s*[–\-]\s*KoreanBJ.*$/i, '').replace(/&#8211;/g, '-').replace(/&amp;/g, '&').trim();
    let pic = '';
    const imgRe = /(?:data-src|src)="([^"]+)"/gi;
    let pm;
    while ((pm = imgRe.exec(block)) !== null) {
      const p = pm[1];
      if (/placeholder/i.test(p)) continue;
      if (/\.(jpg|jpeg|png|webp)/i.test(p) || /upload/i.test(p)) {
        pic = absUrl(p);
        break;
      }
    }
    videos.push({
      vod_id: vodId,
      vod_name: name.replace(/\s+/g, ' ').slice(0, 120),
      vod_pic: proxyPic(pic),
      vod_remarks: 'Korean BJ',
    });
  }
  if (videos.length) return videos;
  // 移动版标记兜底：直接抓 /video/ 锚点（手机 UA 页面 loop-video 结构不同）
  const are = /<a[^>]+href="((?:https?:\/\/[^"]+)?\/video\/[^"]+)"[^>]*>([\s\S]{0,400}?)<\/a>/gi;
  let am;
  while ((am = are.exec(html)) !== null) {
    const vodId = absUrl(am[1].split('?')[0]);
    if (!vodId || seen.has(vodId)) continue;
    const inner = am[2] || '';
    const picM = inner.match(/(?:data-src|src)="([^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
    if (!picM) continue;
    seen.add(vodId);
    const titleM = inner.match(/alt="([^"]+)"/i) || inner.match(/title="([^"]+)"/i);
    const name = (titleM ? t(titleM[1]) : vodId.replace(/\/$/, '').split('/').pop()).replace(/\s*[–\-]\s*KoreanBJ.*$/i, '').replace(/&amp;/g, '&');
    videos.push({ vod_id: vodId, vod_name: name.replace(/\s+/g, ' ').slice(0, 120), vod_pic: proxyPic(absUrl(picM[1])), vod_remarks: 'Korean BJ' });
  }
  return videos;
}

// ---------- VOE 解包（/e/ 嵌套回落用） ----------
function rot13(s) {
  return s.replace(/[a-zA-Z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function b64d(x) {
  try {
    let s = String(x).replace(/[^A-Za-z0-9+/=]/g, '');
    s += '='.repeat((-s.length % 4 + 4) % 4);
    return Buffer.from(s, 'base64').toString('utf-8');
  } catch {
    return '';
  }
}

function voeDecode(html) {
  try {
    const m = String(html || '').match(/<script[^>]*type=["']application\/json["'][^>]*>(.*?)<\/script>/s);
    if (!m) return {};
    const blk = t(m[1]);
    let raw = blk;
    try {
      const j = JSON.parse(blk);
      raw = Array.isArray(j) && j.length ? String(j[0]) : blk;
    } catch {
      raw = blk;
    }
    let s = String(raw);
    for (const k of ['@$', '^^', '~@', '%?', '*~', '!!', '#&']) {
      s = s.split(k).join('_');
    }
    s = s.split('_').join('');
    let tt = b64d(rot13(s));
    tt = [...tt].map((c) => String.fromCharCode(c.charCodeAt(0) - 3)).join('');
    tt = b64d([...tt].reverse().join(''));
    const cfg = JSON.parse(tt);
    return cfg && typeof cfg === 'object' ? cfg : {};
  } catch {
    return {};
  }
}

// 详情页嵌套地址提取；player-6w.php 排最前（主链路），其余嵌套作回落。
function extractEmbedUrls(html, pageUrl) {
  const urls = [];
  const seen = new Set();
  const add = (u) => {
    u = absUrl(u, pageUrl);
    if (!u || seen.has(u) || !u.startsWith('http')) return;
    if (/(koreanbj\.club|kbjclub\.club)/i.test(u) && /\/video\//i.test(u) && !/\/e\//i.test(u)) return;
    if (/googletag|\/ads\/|placeholder|\/trailers\/|test-videos/i.test(u)) return;
    if (/\.webm$/i.test(u)) return;
    seen.add(u);
    urls.push(u);
  };
  const h = String(html || '');
  let m;
  const re1 = /"contentUrl"\s*:\s*"([^"]+)"/gi;
  while ((m = re1.exec(h)) !== null) add(m[1].replace(/\\\//g, '/'));
  const re2 = /iframe\.setAttribute\(\s*['"]src['"]\s*,\s*['"]([^'"]+)['"]/g;
  while ((m = re2.exec(h)) !== null) add(m[1]);
  const re3 = /<iframe[^>]+(?:src|data-src)=["']([^"']+)/gi;
  while ((m = re3.exec(h)) !== null) add(m[1]);
  const re4 = /https?:\/\/(?:[a-z0-9\-]+\.)?(?:voe|io\d+storege|streamtape|filemoon)[^"'\s<>]+/gi;
  while ((m = re4.exec(h)) !== null) add(m[0]);
  urls.sort((a, b) => (a.includes('player-6w') ? 0 : 1) - (b.includes('player-6w') ? 0 : 1));
  return urls;
}

async function resolveVoe(embedUrl, referer) {
  // 2026-12-10：kbj.php 嵌页的 MP4 直链就在 url= 参数里，先解参数、不取页——
  // 嵌页取数失败（31cek.xyz 不在 dfetch 白名单、直连亦可能被拦）时不再白白回空。
  const qm0 = String(embedUrl || '').match(/[?&]url=(https?%3A%2F%2F[^&]+)/i)
    || String(embedUrl || '').match(/[?&]url=(https?:\/\/[^&]+\.mp4[^&]*)/i);
  if (qm0) {
    let u0 = qm0[1];
    try { u0 = decodeURIComponent(u0); } catch (e) {}
    u0 = u0.replace(/\\\//g, '/').replace(/&amp;/g, '&');
    if (/^https?:\/\/[^\s"'<>]+\.mp4(\?|$)/i.test(u0) && !/test-videos|bigbuckbunny|big_buck_bunny/i.test(u0)) {
      return { m3u8: '', direct: u0 };
    }
  }
  const html = await getText(embedUrl, referer || HOST + '/', (s) => s && s.length > 500 && !/Just a moment|Attention Required/i.test(s));
  if (!html) return { m3u8: '', direct: '' };
  const hits = html.match(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/g) || [];
  if (hits.length && !/test-videos/i.test(hits[0])) return { m3u8: hits[0], direct: '' };
  const jw = html.match(/jwplayer\([^)]*\)\.setup\(\{\s*file:\s*"([^"]+)"/i);
  if (jw) {
    // JW file 可能是相对地址（如 oct4 的 /embed/ppc*.php），须按嵌套页补全；
    // 扩展名不限（.php 也可能是 HLS 播放列表），由调用方现取现验。
    const u = absUrl(jw[1], embedUrl);
    if (/^https?:\/\//i.test(u)) return { m3u8: u, direct: '' };
  }
  const fms = [...html.matchAll(/file:\s*"([^"]+)"/gi)].map((x) => x[1].replace(/\\\//g, '/'));
  for (const f of fms) {
    let u = f;
    if (u.startsWith('//')) u = 'https:' + u;
    if (/^https?:\/\//i.test(u) && /(master\.txt|\.m3u8|\/hls\d*\/?)/i.test(u) && !/\.vtt$/i.test(u)) {
      return { m3u8: u, direct: '' };
    }
  }
  // trial.php Plyr：var src = "/hdv2/<postid>.m3u8"（2026-12-08 补，此前这类全回落原页）
  const vsM = html.match(/var\s+src\s*=\s*"([^"]+\.m3u8[^"]*)"/i);
  if (vsM) {
    const u = absUrl(vsM[1].replace(/&amp;/g, '&'), embedUrl);
    if (/^https?:\/\//i.test(u)) return { m3u8: u, direct: '' };
  }
  const cfg = voeDecode(html);
  const src = t(cfg.source);
  if (/\.m3u8/i.test(src) || /^https?:\/\//i.test(src)) {
    if (/\.m3u8/i.test(src)) return { m3u8: src, direct: '' };
  }
  const dau = t(cfg.direct_access_url);
  if (/^https?:\/\//i.test(dau)) return { m3u8: '', direct: dau };
  if (/^https?:\/\//i.test(src)) return { m3u8: '', direct: src };
  // 2026-11-11 修正：直链 mp4 只能放在最后兜底（voeDecode 之后）。
  // 教训：之前放在 voeDecode 之前，且用了裸 URL 正则，结果把 VOE 嵌套页里的
  // Big Buck Bunny 10 秒测试视频（test-videos.co.uk/.../Big_Buck_Bunny_1080_10s_5MB.mp4）
  // 当成正片返回，导致原来能出“自动”+分辨率的条目全变成单条 MP4、只播 10 秒。
  // 现在只认两处，且都排除测试视频：
  // (1) <source>/<video> 标签（wkwk.php 的 Plyr 直链；VOE 页没有这种标签，不会被劫持）；
  // (2) 嵌套地址自身的 url= 参数（kbj.php 的 ?url=https://...mp4，页内无 <source> 标签时用）。
  const srcM = html.match(/<(?:source|video)[^>]+src=["']([^"']+\.mp4(?:\?[^"']*)?)["']/i);
  if (srcM) {
    const u = srcM[1].replace(/\\\//g, '/').replace(/&amp;/g, '&');
    if (/^https?:\/\//i.test(u) && !/test-videos|bigbuckbunny|big_buck_bunny/i.test(u)) {
      return { m3u8: '', direct: u };
    }
  }
  const qm = String(embedUrl || '').match(/[?&]url=(https?%3A%2F%2F[^&]+)/i)
    || String(embedUrl || '').match(/[?&]url=(https?:\/\/[^&]+\.mp4[^&]*)/i);
  if (qm) {
    let u = qm[1];
    try { u = decodeURIComponent(u); } catch (e) {}
    u = u.replace(/\\\//g, '/').replace(/&amp;/g, '&');
    if (/^https?:\/\/[^\s"'<>]+\.mp4(\?|$)/i.test(u) && !/test-videos|bigbuckbunny|big_buck_bunny/i.test(u)) {
      return { m3u8: '', direct: u };
    }
  }
  return { m3u8: '', direct: '' };
}

// master 文本解析（清晰度自选）：变体 → 各档位（降序）；无变体返回 []。
function parseMasterText(txt, baseUrl) {
  const out = [];
  const re = /#EXT-X-STREAM-INF:([^\n]*)\n([^\n#][^\n]*)/g;
  let m;
  while ((m = re.exec(txt)) !== null) {
    const attrs = m[1];
    const rel = m[2].trim();
    const rm = attrs.match(/RESOLUTION=(\d+)x(\d+)/i);
    const bm = attrs.match(/BANDWIDTH=(\d+)/i);
    let label = '';
    let hh = 0;
    if (rm) {
      hh = parseInt(rm[2], 10);
      label = hh + 'p';
    } else if (!bm) {
      continue;
    }
    let u = rel;
    try { u = new URL(rel, baseUrl).toString(); } catch {}
    out.push([label, u, hh]);
  }
  out.sort((a, b) => (b[2] || 0) - (a[2] || 0));
  return out;
}

// master 档位展开：取不到（死链，如随机快闪域名已死/被墙）返回 live:false，
// 调用方不得推死线；取到但无变体返回 live:true, vars:[]（单码流，已验可达）。
const IMG_PROXY = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=img&u=';
function proxyPic(u) {
  const s = t(u);
  if (/(^|\/\/)([^/]*\.)?(kbjclub\.club|koreanbj\.club)\//i.test(s) && /\/wp-content\/uploads\//.test(s)) return IMG_PROXY + encodeURIComponent(s);
  return s;
}

// TS 分片探高：扫 start code 找 H.264 SPS，Exp-Golomb 解 pic_height（hdv2 为 PNG 前缀+TS）
function spsHeight(buf) {
  try {
    for (let i = 0; i + 4 < buf.length; i++) {
      if (buf[i] !== 0 || buf[i + 1] !== 0 || buf[i + 2] !== 1) continue;
      const nalType = buf[i + 3] & 0x1f;
      if (nalType !== 7) continue;
      // RBSP 去防竞争字节
      const rbsp = [];
      for (let j = i + 4; j < Math.min(buf.length, i + 200); j++) {
        if (j + 2 < buf.length && buf[j] === 0 && buf[j + 1] === 0 && buf[j + 2] === 3) { rbsp.push(0, 0); j += 2; continue; }
        if (buf[j] === 0 && buf[j + 1] === 0 && buf[j + 2] === 1) break;
        rbsp.push(buf[j]);
      }
      let bitPos = 0;
      const u1 = () => { const v = (rbsp[bitPos >> 3] >> (7 - (bitPos & 7))) & 1; bitPos++; return v; };
      const ue = () => { let z = 0; while (u1() === 0) z++; let v = 1; for (let k = 0; k < z; k++) v = (v << 1) | u1(); return v - 1; };
      const profileIdc = rbsp[0];
      bitPos = 24; // profile(8)+constraint(8)+level(8)
      ue(); // sps id
      if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134].includes(profileIdc)) {
        const chroma = ue();
        if (chroma === 3) u1();
        ue(); ue(); u1();
        if (u1()) { const n = chroma !== 3 ? 8 : 12; for (let k = 0; k < n; k++) { if (u1()) { const size = k < 6 ? 16 : 64; let last = 8, next = 8; for (let j = 0; j < size; j++) { if (next !== 0) { const d = ue(); next = (last + (d % 2 ? (d + 1) / 2 : -d / 2) + 256) % 256; } last = next === 0 ? last : next; } } } }
      }
      ue(); // log2_max_frame_num
      const pocType = ue();
      if (pocType === 0) ue();
      else if (pocType === 1) { u1(); ue(); ue(); const n = ue(); for (let k = 0; k < n; k++) ue(); }
      ue(); // max_num_ref_frames
      u1(); // gaps
      const wMbs = ue() + 1;
      const hMap = ue() + 1;
      const frameMbsOnly = u1();
      if (!frameMbsOnly) u1();
      u1(); // direct_8x8
      let cropL = 0, cropR = 0, cropT = 0, cropB = 0;
      if (u1()) { cropL = ue(); cropR = ue(); cropT = ue(); cropB = ue(); }
      const h = hMap * 16 * (2 - frameMbsOnly) - (cropT + cropB) * 2 * (2 - frameMbsOnly);
      if (h > 100 && h < 5000) return h;
      return 0;
    }
    return 0;
  } catch (e) { return 0; }
}

// 单档无 RESOLUTION 时探真实高度：fMP4 走 tkhd，TS 走 SPS（hdv2 为 PNG 前缀+TS）
async function probeHeight(variantUrl, referer) {
  try {
    const txt = await getText(variantUrl, referer, (s) => s && s.indexOf('#EXTM3U') >= 0);
    if (!txt) return 0;
    let initUrl = '';
    let range = 'bytes=0-65535';
    const mapM = txt.match(/#EXT-X-MAP:URI="([^"]+)"/);
    if (mapM) initUrl = new URL(mapM[1], variantUrl).href;
    else {
      const segLine = txt.split('\n').map((x) => x.trim()).filter((x) => x && x.charAt(0) !== '#')[0];
      if (!segLine) return 0;
      initUrl = new URL(segLine, variantUrl).href;
      const brM = txt.match(/#EXT-X-BYTERANGE:(\d+)@(\d+)/);
      // hdv2 的 Drive 文件带 PNG 前缀，init 在首分片 BYTERANGE 偏移处（3112），不在 0
      if (brM && parseInt(brM[2], 10) > 0) range = 'bytes=' + brM[2] + '-' + (parseInt(brM[2], 10) + 131071);
    }
    const r = await req.get(initUrl, { headers: { 'User-Agent': UA, 'Referer': referer || HOST + '/', 'Range': range }, timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true });
    const buf = r && r.data ? Buffer.from(r.data) : null;
    if (!buf || buf.length < 100) return 0;
    const idx = buf.indexOf('tkhd');
    if (idx < 0) return spsHeight(buf);
    const size = buf.readUInt32BE(idx - 4);
    const w = buf.readUInt32BE(idx - 4 + size - 8) / 65536;
    const h = buf.readUInt32BE(idx - 4 + size - 4) / 65536;
    if (w > 0 && h > 0 && h < 5000) return Math.round(h);
    return 0;
  } catch (e) { return 0; }
}

async function expandMaster(masterUrl, referer) {
  try {
    const txt = await getText(masterUrl, referer, (s) => s && s.indexOf('#EXTM3U') >= 0);
    if (!txt || !txt.includes('#EXTM3U')) return { live: false, vars: [] };
    return { live: true, vars: parseMasterText(txt, masterUrl) };
  } catch {
    return { live: false, vars: [] };
  }
}

// ---------- CatPawOpen API ----------
async function init() {
  return {};
}

async function home() {
  const cls = Object.entries(CHANNELS).map(([k, v]) => ({
    type_id: k,
    type_name: v.name,
  }));
  return { class: cls, filters: {}, list: [] };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = t(body.id) || 'home';
  const pg = Math.max(1, parseInt(body.page, 10) || 1);
  const info = CHANNELS[tid] || CHANNELS.home;
  const path = info.path;
  let url;
  if (path === '/') {
    url = pg === 1 ? HOST + '/' : HOST + '/page/' + pg + '/';
  } else {
    url = HOST + path;
    if (pg > 1) url = url.replace(/\/$/, '') + '/page/' + pg + '/';
  }
  let html = await getText(url);
  if (!html) html = await getText(url);
  const videos = parseList(html);
  const pages = [...(html.matchAll(/\/page\/(\d+)\//g))].map((x) => parseInt(x[1], 10));
  const pagecount = videos.length ? Math.max(pg, ...pages) : pg;
  return {
    list: videos,
    page: pg,
    pagecount,
    limit: 21,
    total: pagecount * 21,
  };
}

async function detail(reqIn) {
  const ids = Array.isArray(reqIn?.body?.id) ? reqIn.body.id : [reqIn?.body?.id];
  const list = [];
  for (const raw of ids.filter(Boolean)) {
    let url = t(raw);
    if (!/^https?:\/\//i.test(url)) url = absUrl(url);
    const html = await getText(url);
    if (!html) {
      list.push({ vod_id: url, vod_name: 'Korean BJ' });
      continue;
    }
    let name = '';
    const tm = html.match(/<title>([^<]+)/i);
    if (tm) {
      name = t(tm[1]).replace(/\s*[|\\\-\–].*$/, '').replace(/&#8211;/g, '-');
    }
    let pic = '';
    const om = html.match(/property=["']og:image["'][^>]*content=["']([^"']+)/i);
    if (om) pic = absUrl(om[1], url);

    const embeds = extractEmbedUrls(html, url);
    const plays = []; // [线名, 地址]，每档一条线（2026-12-08 用户令：不要自动线，只要分辨率线）
    for (const emb of embeds) {
      const { m3u8, direct } = await resolveVoe(emb, url);
      if (m3u8) {
        if (/\.(m3u8|txt)(\?|$)/i.test(m3u8)) {
          const r = await expandMaster(m3u8, emb);
          if (r.live && r.vars.length) {
            const isKbjHost = /(^|\/\/)([^/]*\.)?(kbjclub\.club|koreanbj\.club)\//i.test(m3u8);
            if (isKbjHost) {
              // hdv2：master 带独立音频轨且站方域名手机直连被拦，整单走中转改写（分片 Drive 直连）
              let name = '';
              for (const [lab, u, hh] of r.vars) { if (hh) { name = lab; break; } }
              if (!name) {
                const ph = await probeHeight(r.vars[0][1], emb);
                name = ph ? ph + 'p' : 'HLS';
              }
              plays.push([name, 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=kbjm3u8&u=' + encodeURIComponent(m3u8)]);
              break;
            }
            for (const [lab, u, hh] of r.vars) {
              let name = lab;
              if (!hh) {
                const ph = await probeHeight(u, emb);
                name = ph ? ph + 'p' : 'HLS';
              }
              plays.push([name, u]);
            }
            break;
          }
          if (r.live) {
            const ph = await probeHeight(m3u8, emb);
            plays.push([ph ? ph + 'p' : 'HLS', m3u8]);
            break;
          }
          continue;
        }
        if (/\.mp4(\?|$)/i.test(m3u8)) { plays.push(['MP4', m3u8]); break; }
        const txt = await getText(m3u8, emb, (s) => s && s.indexOf('#EXTM3U') >= 0);
        if (txt && txt.includes('#EXTM3U')) {
          const vars = parseMasterText(txt, m3u8);
          if (vars.length) {
            for (const [lab, u, hh] of vars) {
              let name = lab;
              if (!hh) {
                const ph = await probeHeight(u, emb);
                name = ph ? ph + 'p' : 'HLS';
              }
              plays.push([name, u]);
            }
          } else {
            const ph = await probeHeight(m3u8, emb);
            plays.push([ph ? ph + 'p' : 'HLS', m3u8]);
          }
          break;
        }
        continue;
      }
      if (direct) {
        plays.push(['MP4', direct]);
        break;
      }
    }
    if (!plays.length) plays.push(['原页', url]);

    const seen = new Set();
    const lineNames = [];
    const lineUrls = [];
    for (const [n, u] of plays) {
      if (seen.has(u)) continue;
      seen.add(u);
      lineNames.push(n);
      lineUrls.push(n + '$' + u);
    }
    list.push({
      vod_id: url,
      vod_name: name || 'Korean BJ',
      vod_pic: proxyPic(pic),
      vod_remarks: '',
      vod_content: '',
      vod_play_from: lineNames.join('$$$'),
      vod_play_url: lineUrls.join('$$$'),
    });
  }
  return { list };
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = t(body.id);
  const flag = t(body.flag);
  if (/\$/.test(id)) id = id.split('$').pop().trim();
  const header = { 'User-Agent': UA, Referer: HOST + '/' };
  if (/^\/\//.test(id)) id = 'https:' + id;

  // 旧包缓存的网页播线（新详情不再生成）：仍走 WebView，免得已缓存的旧详情点开就坏。
  if (/[?&]sniff=1\b/.test(id)) {
    const clean = id.replace(/([?&])sniff=1(&|$)/, (m, q, amp) => (amp ? q : ''));
    return { parse: 1, jx: 0, url: clean, header };
  }

  // oct4 的 .php 播放列表（detail 已验其返回 #EXTM3U）：直接当 HLS 流出，
  // 不可再当嵌套页二次解析（它含 /embed/，否则会误入下面的嵌套分支）。
  if (/\.php(\?|$)/i.test(id)) {
    return { parse: 0, jx: 0, url: id, header };
  }

  // HLS 直链（含 master.txt 伪装的 m3u8，及展开出的变体 index-fX-v1-a1.txt）。
  // master 与变体必须带 Referer 才会回 200（无 Referer 回 404），
  // 下面的 header.Referer = HOST + '/' 正好满足；不要把 Referer 去掉。
  if (/\.(m3u8|mp4)(\?|$)/i.test(id) || /master\.txt/i.test(id) || /index-f\d+-v1-a1\.txt/i.test(id) || /^hls$/i.test(flag)) {
    if (/cloudwindow-route|ugc-cdn/i.test(id)) {
      header.Referer = 'https://jeremyparticipantanything.com/';
    }
    return { parse: 0, jx: 0, url: id, header };
  }

  if (/^https?:\/\//i.test(id) && (/\/e\//i.test(id) || /embed/i.test(id))) {
    const { m3u8, direct } = await resolveVoe(id, HOST + '/');
    if (m3u8) {
      header.Referer = id;
      return { parse: 0, jx: 0, url: m3u8, header };
    }
    if (direct) {
      header.Referer = id;
      return { parse: 0, jx: 0, url: direct, header };
    }
    return { parse: 1, jx: 0, url: id, header };
  }

  return { parse: 1, jx: 0, url: id, header };
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = t(body.wd);
  const pg = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page: pg, pagecount: pg, limit: 21, total: 0, list: [] };
  const kw = encodeURIComponent(wd);
  const url = pg === 1 ? HOST + '/?s=' + kw : HOST + '/page/' + pg + '/?s=' + kw;
  const html = await getText(url);
  const list = parseList(html);
  return { list, page: pg, pagecount: pg + 1, limit: 21, total: 9999 };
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
