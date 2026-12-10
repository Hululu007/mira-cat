import req from '../../util/req.js';

// JavHDPorn (py_javhdporn) — www.javhdporn.net（WordPress retrotube/kingtube 系）
// 2026-12-08 新增：分类现取导航（版本路径 v<n> 会变）+ 子分类筛选卡 + 女优/片商卡；
// 详情 data-blk 经 dex(postId) 解出 black.html 播放页 → 取 HLS 真实档位；番号挂字幕聚合。
// 取数：直连→dfetch 中转→jina HTML（black.html 机房出口被 Ban，手机直连优先）。

const SITE = 'https://www.javhdporn.net';
const ZH = SITE + '/zh';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}
function absUrl(u) {
  u = t(u).replace(/\\\//g, '/');
  if (!u) return '';
  if (u.indexOf('//') === 0) return 'https:' + u;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.charAt(0) === '/') return SITE + u;
  return SITE + '/' + u;
}
async function fetchOnce(url, referer, jinaHtml) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 25000, responseType: 'text' });
  return typeof r === 'string' ? r : String((r && r.data) || '');
}
async function fetchParsed(url, parser) {
  const legs = [
    () => fetchOnce(url, ZH + '/'),
    () => fetchOnce(DFETCH + encodeURIComponent(url), ''),
    () => fetchOnce('https://r.jina.ai/' + url, '', true),
  ];
  let last = null;
  for (const leg of legs) {
    let html = '';
    try { html = await leg(); } catch (e) { html = ''; }
    if (!html) continue;
    let parsed = null;
    try { parsed = parser(html); } catch (e) { parsed = null; }
    last = parsed;
    const ok = Array.isArray(parsed) ? parsed.length > 0 : !!parsed;
    if (ok) return parsed;
  }
  return last;
}
function parseCards(html) {
  const list = [];
  const seen = {};
  const blocks = String(html || '').split('<article');
  for (let i = 1; i < blocks.length; i++) {
    const blk = blocks[i].slice(0, 6000);
    const hm = blk.match(/href="(https:\/\/www\.javhdporn\.net\/zh\/video\/[^"]+)"[^>]*title="([^"]*)"/i);
    if (!hm) continue;
    const id = hm[1];
    if (seen[id]) continue;
    // 封面：img src 是 data: 占位图，真图在 data-wpsrc(wp.com DMM 代理)/data-lazy-src；
    // video-with-thumbs 卡只有 data-thumbs（DMM 剧照，换 pl.jpg 封面）；再兜底按番号拼 DMM 封面
    let pic = (blk.match(/data-lazy-src="([^"]+)"/i) || [])[1] || '';
    if (!pic) pic = (blk.match(/data-wpsrc="([^"]+)"/i) || [])[1] || '';
    // wp.com 代理 pixhost 图实测 403，改走 pornfhd 镜像（KIDM-698 白封面根因）
    pic = pic.replace(/https?:\/\/i\d\.wp\.com\/img(\d+)\.pixhost\.to\//i, 'https://pics.pornfhd.com/s/img$1/');
    if (!pic) {
      const th = (blk.match(/data-thumbs='([^']+)'/i) || [])[1] || '';
      if (th) pic = th.split(',')[0].replace(/jp-\d+\.jpg/i, 'pl.jpg');
    }
    if (!pic) {
      const im = blk.match(/<img[^>]+src="(https:[^"]+)"/i);
      if (im) pic = im[1];
    }
    if (!pic) {
      const slug = (id.match(/\/video\/([a-z0-9\-]+)/i) || [])[1] || '';
      const code = slug.replace(/-(sub|decensored|indo|uncensored-leak|leaked|english-subbed|chinese-subbed)$/i, '').replace(/-/g, '');
      if (/^[a-z]+\d+$/i.test(code)) pic = 'https://pics.dmm.co.jp/digital/video/' + code.toLowerCase() + '/' + code.toLowerCase() + 'pl.jpg';
    }
    const dur = (blk.match(/class="duration"[^>]*>(?:<i[^>]*><\/i>)?\s*([^<]+)</i) || [])[1] || '';
    seen[id] = true;
    list.push({ vod_id: id, vod_name: clean(hm[2]), vod_pic: absUrl(pic), vod_remarks: clean(dur) });
  }
  return list;
}
function parseNav(html) {
  const cats = [];
  const seen = {};
  const re = new RegExp('href="(https://www\\.javhdporn\.net/zh/(?:v\\d+/)?category/[^"]+)"[^>]*>([^<]{1,24})<', 'gi');
  let m;
  while ((m = re.exec(html)) !== null) {
    const url = m[1];
    const name = clean(m[2]);
    if (!name || seen[url]) continue;
    seen[url] = true;
    const path = url.replace(/^https?:\/\/[^/]+\/zh\/(?:v\d+\/)?category\//, '').replace(/\/$/, '');
    cats.push({ url, name, path });
  }
  return cats;
}
function parseTerms(html, kind) {
  const out = [];
  const seen = {};
  const re = new RegExp('href="(https://www\.javhdporn\.net/zh/(?:v\\d+/)?' + kind + '/([^"/]+)/)"[^>]*>([^<]{0,40})', 'gi');
  let m;
  while ((m = re.exec(html)) !== null) {
    const url = m[1];
    if (seen[url]) continue;
    seen[url] = true;
    let name = clean(m[3]);
    if (!name) {
      const win = html.slice(m.index, m.index + 600);
      name = clean((win.match(/<img[^>]+alt="([^"]+)"/i) || [])[1] || m[2].replace(/-/g, ' '));
    }
    out.push({ name, value: url });
  }
  return out;
}
let navCache = null;
async function loadNav() {
  if (navCache && Date.now() - navCache.ts < 600000) return navCache.data;
  const cats = (await fetchParsed(ZH + '/', parseNav)) || [];
  const seed = [
    ['censored', '有码'], ['uncensored', '无码'], ['amateur', '素人'], ['decensored', '无码破解'],
    ['chinese-subtitle', '中文字幕'], ['subtitle-indonesia', '印尼语字幕'],
  ];
  for (const [slug, name] of seed) {
    if (!cats.some((c) => c.path === slug)) cats.push({ url: ZH + '/category/' + slug + '/', name, path: slug });
  }
  const data = { cats };
  navCache = { ts: Date.now(), data };
  return data;
}
async function loadTerms(kind, indexPath) {
  const all = [];
  const seen = {};
  for (let p = 1; p <= 3; p++) {
    const terms = await fetchParsed(ZH + indexPath + (p > 1 ? 'page/' + p + '/' : ''), (h) => parseTerms(h, kind));
    let added = 0;
    for (const it of terms || []) { if (seen[it.value]) continue; seen[it.value] = true; all.push(it); added++; }
    if (!added) break;
  }
  return all.slice(0, 160);
}
function dex(postId, blk, ver) {
  let suffix = '_0x58fe15';
  if (ver === '1') suffix = 'QxLUF1bgIAdeQX';
  else if (ver === '2') suffix = 'SyntaxError';
  const key = Buffer.from(String(postId) + suffix).toString('base64').split('').reverse().join('');
  const S = [];
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) { j = (j + S[i] + key.charCodeAt(i % key.length)) % 256; const tmp = S[i]; S[i] = S[j]; S[j] = tmp; }
  const c = Buffer.from(blk, 'base64');
  let a = 0; let b = 0; const out = [];
  for (let n = 0; n < c.length; n++) {
    a = (a + 1) % 256; b = (b + S[a]) % 256;
    const tmp = S[a]; S[a] = S[b]; S[b] = tmp;
    out.push(String.fromCharCode(c[n] ^ S[(S[a] + S[b]) % 256]));
  }
  return Buffer.from(Buffer.from(out.join(''), 'binary').toString('utf8'), 'base64').toString();
}
async function fetchBlack(blackUrl, referer) {
  const legs = [
    () => fetchOnce(blackUrl, referer),
    () => fetchOnce(DFETCH + encodeURIComponent(blackUrl), ''),
    () => fetchOnce('https://r.jina.ai/' + blackUrl, '', true),
  ];
  for (const leg of legs) {
    let html = '';
    try { html = await leg(); } catch (e) { html = ''; }
    if (html && html.indexOf('Ban') < 0 && (html.indexOf('m3u8') >= 0 || html.indexOf('.mp4') >= 0 || html.indexOf('video') >= 0)) return html;
  }
  return '';
}
function parseStream(html, base) {
  const lines = [];
  const m3u8s = [];
  const re = /https?:\\?\/\\?\/[^\s"'<>]+\.m3u8[^\s"'<>]*/gi;
  let m;
  while ((m = re.exec(html)) !== null) m3u8s.push(m[0].replace(/\\\//g, '/'));
  const uniq = [...new Set(m3u8s)];
  for (const u of uniq) {
    const h = (u.match(/(\d{3,4})p/i) || [])[1];
    lines.push([h ? h + 'p' : 'HLS', u]);
  }
  if (!lines.length) {
    const mp4 = (html.match(/https?:\\?\/\\?\/[^\s"'<>]+\.mp4[^\s"'<>]*/i) || [])[0];
    if (mp4) lines.push(['MP4', mp4.replace(/\\\//g, '/')]);
  }
  return lines;
}
async function masterLines(master) {
  const lines = [];
  try {
    const r = await req.get(master, { headers: { 'User-Agent': UA, Referer: SITE + '/' }, timeout: 10000, responseType: 'text', validateStatus: () => true });
    const mt = String((r && r.data) || '');
    if (!r || r.status !== 200 || mt.indexOf('#EXTM3U') < 0) return lines;
    const ml = mt.split('\n');
    const vars = [];
    for (let i = 0; i < ml.length; i++) {
      const mm = ml[i].match(/RESOLUTION=(\d+)x(\d+)/i);
      const nl = (ml[i + 1] || '').trim();
      if (nl && nl.charAt(0) !== '#') vars.push({ h: mm ? parseInt(mm[2], 10) : 0, url: new URL(nl, master).href });
    }
    const hi = vars.filter((v) => v.h >= 720);
    const use = hi.length ? hi : vars.slice().sort((a, b) => b.h - a.h).slice(0, 1);
    use.sort((a, b) => b.h - a.h);
    for (const v of use) lines.push([v.h ? v.h + 'p' : 'HLS', master]);
    if (!lines.length) lines.push(['HLS', master]);
  } catch (e) { /* 主单探活失败 */ }
  return lines;
}
const mintCache = new Map();

// 跨源现解（照 SexTB 已验通路子）：本站 black.html 播放服务按出口封禁时，
// 用番号去同族站（javct/javplayer/pubjav）经 f4-sess 现铸 F4 嵌页，再走 sextb-hls Worker /f4 出真实档位线。
const SESS_URL = 'https://f4-sess-acme-a76e1.vercel.app/api/sess';
const F4_WORKER = 'https://sextb-hls.li768435813.workers.dev';
async function sessEmbedFast(u, line) {
  try {
    const r = await req.get(SESS_URL + '?u=' + encodeURIComponent(u) + '&line=' + encodeURIComponent(line), {
      headers: { 'User-Agent': UA, 'Accept': 'application/json' }, timeout: 8000, responseType: 'text', validateStatus: () => true,
    });
    const j = JSON.parse(typeof r === 'string' ? r : String((r && r.data) || ''));
    if (j && j.ok && j.embed) return j.embed;
  } catch (e) { /* 落空 */ }
  return '';
}
function codeVariants(code) {
  const c = String(code || '').toLowerCase();
  if (!c) return [];
  const out = [c];
  if (!/-rm$/.test(c)) out.push(c + '-rm');
  return out;
}
async function crossLines(code, durl) {
  const variants = codeVariants(code);
  if (!variants.length) return [];
  const details = [];
  for (const v of variants) details.push('https://javct.net/v/' + v);
  for (const v of variants) details.push('https://javplayer.org/v/' + v);
  for (const v of variants) details.push('https://pubjav.com/play/' + v);
  let embeds = (await Promise.all(details.map((du) => sessEmbedFast(du, 'F4')))).filter(Boolean);
  embeds = [...new Set(embeds)];
  const lines = [];
  for (const em of embeds.slice(0, 2)) {
    const wu = F4_WORKER + '/f4?u=' + encodeURIComponent(em) + '&r=' + encodeURIComponent(durl);
    try {
      const r = await req.get(wu, { headers: { 'User-Agent': UA }, timeout: 12000, responseType: 'text', validateStatus: () => true });
      const mt = String((r && r.data) || '');
      if (!r || r.status !== 200 || mt.indexOf('#EXTM3U') < 0) continue;
      const ml = mt.split('\n');
      const vars = [];
      for (let i = 0; i < ml.length; i++) {
        const mm = ml[i].match(/RESOLUTION=(\d+)x(\d+)/i);
        const nl = (ml[i + 1] || '').trim();
        if (nl && nl.charAt(0) !== '#') vars.push({ h: mm ? parseInt(mm[2], 10) : 0, url: new URL(nl, wu).href });
      }
      if (vars.length) {
        const hi = vars.filter((v) => v.h >= 720);
        const use = hi.length ? hi : vars.slice().sort((a, b) => b.h - a.h).slice(0, 1);
        use.sort((a, b) => b.h - a.h);
        for (const v of use) lines.push([v.h ? v.h + 'p' : 'HLS', v.url]);
      } else lines.push(['HLS', wu]);
      if (lines.length) break;
    } catch (e) { /* 下一嵌页 */ }
  }
  return lines;
}
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const html = await fetchParsed(durl, (h) => (h.indexOf('data-blk') >= 0 ? h : null));
  if (!html) return null;
  const title = clean(((html.match(/og:title" content="([^"]+)"/i) || [])[1] || (html.match(/<title>([^<]+)/i) || [])[1] || 'JavHDPorn'));
  const pic = absUrl((html.match(/og:image" content="([^"]+)"/i) || [])[1] || '');
  const postId = (html.match(/postid-(\d+)/) || html.match(/"post-(\d+)"/) || [])[1] || '';
  const blk = (html.match(/data-blk="([^"]+)"/) || [])[1] || '';
  const ver = (html.match(/data-ver="([^"]+)"/) || [])[1] || '';
  let lines = [];
  let blackUrl = '';
  if (postId && blk) {
    try { blackUrl = dex(postId, blk, ver); } catch (e) { blackUrl = ''; }
  }
  if (blackUrl && /^https?:\/\//.test(blackUrl)) {
    const black = await fetchBlack(blackUrl, durl);
    if (black) {
      const raw = parseStream(black, blackUrl);
      for (const [name, u] of raw) {
        if (/\.m3u8/.test(u)) {
          const ml = await masterLines(u);
          if (ml.length) { lines = ml; break; }
          lines.push([name, u]);
        } else lines.push([name, u]);
      }
    }
  }
  const codeM = (title + ' ' + durl).match(/([A-Za-z]{2,6})[-_ ]?(\d{2,5})/);
  const code = codeM ? (codeM[1] + '-' + codeM[2]).toLowerCase() : '';
  const xl = code ? await crossLines(code, durl) : [];
  if (xl.length) lines = xl.concat(lines.filter((l) => l[0] !== '站内播放'));
  if (!lines.length && blackUrl) lines.push(['站内播放', blackUrl]);
  const out = { title, pic, lines, blackUrl };
  mintCache.set(durl, { ts: Date.now(), out });
  return out;
}
function subAttachLines(lines, durl, title) {
  const vod = { vod_id: durl, vod_name: title, vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$') };
  subRegister([durl], vod);
  return lines;
}
const seenPages = new Map();
const TAG_CATS = [
  ['huge-butt', '巨尻'], ['butt', '大屁股'], ['big-tits', '巨乳'],
  ['creampie', '中出'], ['mature-woman', '熟女'], ['married-woman', '人妻'],
  ['beautiful-tits', '美乳'],
];
function listUrl(id, page, filters, nav) {
  const p = page > 1 ? 'page/' + page + '/' : '';
  if (id.indexOf('tag:') === 0) return ZH + '/tag/' + id.slice(4) + '/' + p;
  if (id.indexOf('cat:') === 0) {
    const base = id.slice(4);
    const sub = t(filters.sub);
    return (sub || base) + p;
  }
  if (id === 'pornstars') return (t(filters.star) || t(filters._defStar)) + p;
  if (id === 'studios') return (t(filters.studio) || t(filters._defStudio)) + p;
  if (id === 'mostviewed') {
    const first = (nav.cats[0] || {}).url || ZH + '/';
    return first + 'filter/most-viewed/' + p;
  }
  return ZH + '/' + p;
}

export default function createSpider() {
  return {
    meta: { key: 'py_javhdporn', name: 'JavHDPorn', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        const nav = await loadNav();
        const stars = await loadTerms('pornstar', '/pornstars/');
        const studios = await loadTerms('studio', '/studios/');
        const classes = [{ type_id: 'latest', type_name: '最新' }];
        const filters = {};
        const top = nav.cats.filter((c) => c.path.indexOf('/') < 0);
        // 顺序：最新 → 无码破解 → 巨尻/大屁股/巨乳 → 女优/片商 → 其余题材 → 其余导航分类 → 最多观看
        const dec = top.filter((c) => c.path === 'decensored');
        const rest = top.filter((c) => c.path !== 'decensored');
        const ordered = dec.concat(rest);
        let midInserted = false;
        const pushMid = () => {
          for (const tg of TAG_CATS.slice(0, 3)) classes.push({ type_id: 'tag:' + tg[0], type_name: tg[1] });
          if (stars.length) {
            classes.push({ type_id: 'pornstars', type_name: '女优' });
            filters.pornstars = [{ key: 'star', name: '女优', value: stars.map((x) => ({ n: x.name, v: x.value })) }];
          }
          if (studios.length) {
            classes.push({ type_id: 'studios', type_name: '片商' });
            filters.studios = [{ key: 'studio', name: '片商', value: studios.map((x) => ({ n: x.name, v: x.value })) }];
          }
          for (const tg of TAG_CATS.slice(3)) classes.push({ type_id: 'tag:' + tg[0], type_name: tg[1] });
        };
        for (const c of ordered) {
          const tid = 'cat:' + c.url;
          classes.push({ type_id: tid, type_name: c.name });
          const subs = nav.cats.filter((x) => x.path.indexOf(c.path + '/') === 0);
          if (subs.length) {
            filters[tid] = [{ key: 'sub', name: c.name, value: [{ n: '全部', v: '' }].concat(subs.map((x) => ({ n: x.name, v: x.url }))) }];
          }
          if (c.path === 'decensored' && !midInserted) { midInserted = true; pushMid(); }
        }
        if (!midInserted) pushMid();
        classes.push({ type_id: 'mostviewed', type_name: '最多观看' });
        return { class: classes, filters };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const filters = body.filters || body.extend || {};
        for (const fk of ['star', 'studio', 'sub']) { const fv = filters[fk]; if (fv && typeof fv === 'object') filters[fk] = fv.v || fv.value || ''; }
        const nav = await loadNav();
        // 女优/片商未选卡时默认第一张卡的列表（此前空 URL 导致暂无数据）
        if (id === 'pornstars' && !t(filters.star)) {
          const terms = await loadTerms('pornstar', '/pornstars/');
          if (terms.length) filters._defStar = terms[0].value;
        }
        if (id === 'studios' && !t(filters.studio)) {
          const terms = await loadTerms('studio', '/studios/');
          if (terms.length) filters._defStudio = terms[0].value;
        }
        // 2026-12-10：最新不再用首页 /zh/page/N/（首页是 4 个固定分区，翻页只轮换同一池子，
        // 实测 p1+p2+p4+p5 并集仅 63 条，p3 起只剩 1 条新内容）。改由 4 个真分类归档
        // （有码/无码/素人/无码破解，各 24 条/页、跨页 0 重叠）并行取当页、轮换交错+去重，
        // pagecount 按归档是否还有内容给真值。
        if (id === 'latest') {
          const archSlugs = ['censored', 'uncensored', 'amateur', 'decensored'];
          const pp = page > 1 ? 'page/' + page + '/' : '';
          const parts = await Promise.all(archSlugs.map((s) => fetchParsed(ZH + '/category/' + s + '/' + pp, parseCards)));
          const arrs = parts.map((x) => x || []);
          const seenL = new Set();
          const merged = [];
          const maxLen = Math.max.apply(null, arrs.map((a) => a.length).concat([0]));
          for (let i = 0; i < maxLen && merged.length < 48; i++) {
            for (const a of arrs) {
              const it = a[i];
              if (it && !seenL.has(it.vod_id)) { seenL.add(it.vod_id); merged.push(it); }
              if (merged.length >= 48) break;
            }
          }
          const anyItems = arrs.some((a) => a.length > 0);
          return { page, pagecount: anyItems ? page + 1 : page, limit: 30, total: 30, list: merged };
        }
        let list;
        // 大屁股/美乳：站方 FC2 标签（big-ass/beautiful-breasts）只有 FC2 内容，
        // 番号标签（butt/beautiful-tits）才有番号内容；两边合并交错，FC2 保留、番号补上
        if (id === 'tag:butt' || id === 'tag:beautiful-tits') {
          const pair = id === 'tag:butt' ? ['butt', 'big-ass'] : ['beautiful-tits', 'beautiful-breasts'];
          const pp = page > 1 ? 'page/' + page + '/' : '';
          const both = await Promise.all([
            fetchParsed(ZH + '/tag/' + pair[0] + '/' + pp, parseCards),
            fetchParsed(ZH + '/tag/' + pair[1] + '/' + pp, parseCards),
          ]);
          const seenM = new Set();
          list = [];
          const la = both[0] || [], lb = both[1] || [];
          for (let i = 0; i < Math.max(la.length, lb.length); i++) {
            for (const it of [la[i], lb[i]]) {
              if (it && !seenM.has(it.vod_id)) { seenM.add(it.vod_id); list.push(it); }
            }
          }
        } else {
          list = await fetchParsed(listUrl(id, page, filters, nav), parseCards);
        }
        const gk = id + '|' + t(filters.star) + '|' + t(filters.studio) + '|' + t(filters.sub);
        // 首页最新是 4 个固定分区，站方翻页时分区内容轮换重复（实测 p1∩p3 重 11 条），跨页去重
        if (page === 1) seenPages.set(gk, new Set());
        const seenSet = seenPages.get(gk) || new Set();
        if (list && list.length) {
          list = list.filter(it => !seenSet.has(it.vod_id));
          list.forEach(it => seenSet.add(it.vod_id));
          seenPages.set(gk, seenSet);
        }
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 30, total: 30, list: list || [] };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info) {
          return { list: [{ vod_id: durl, vod_name: 'JavHDPorn', vod_play_from: '原页', vod_play_url: '原页$' + durl }] };
        }
        const lines = info.lines.length ? subAttachLines(info.lines, durl, info.title) : [['原页', durl]];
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
        const id = String(body.id || '');
        const header = { 'User-Agent': UA, Referer: SITE + '/' };
        // 跨源 F4 线是 Worker /p 地址（变体清单为 index.txt），不带 .m3u8 后缀，
        // 媒体判定不能只看后缀（旧判定漏检 → 字幕搜索根本没跑）。已登记的集 id
        // （black 嵌页与详情页除外）一律按直出线处理并挂字幕。
        const isEmbedPage = /black\.html/.test(id) || (id.indexOf(SITE) === 0 && /\/video\//.test(id));
        const isMedia = !isEmbedPage && (/\.m3u8|\.mp4|\/p\?u=|\/f4\?u=|sextb-hls|f4splay/i.test(id) || subNameCache.has(subNormKey(id)));
        if (isMedia) {
          const subsP = subSearchAll(id).catch(() => []);
          return subAttach({ parse: 0, url: id, header }, subsP);
        }
        return { parse: 1, url: id, header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 30, total: 0, list: [] };
        const url = ZH + '/' + (page > 1 ? 'page/' + page + '/' : '') + '?s=' + encodeURIComponent(wd);
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 30, total: 30, list: list || [] };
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
