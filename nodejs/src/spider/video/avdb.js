import req from '../../util/req.js';

const KEY = 'py_avdb';
const NAME = 'Avdb';
const API = 'https://avdbapi.com/api.php/provide/vod';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/604.1.14 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

async function fetchJson(url) {
  try {
    const { data } = await req.get(url, { headers: { 'User-Agent': UA }, timeout: 20000 });
    return typeof data === 'string' ? JSON.parse(data) : data;
  } catch (e) {
    return null;
  }
}

async function home() {
  const s = await fetchJson(API);
  const list = [];
  if (s && s.class) {
    s.class.forEach(r => {
      list.push({ type_id: String(r.type_id), type_name: r.type_name });
    });
  }
  return { class: list };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const id = String(body.id || '');
  let page = parseInt(body.page, 10) || 1;
  if (page <= 0) page = 1;
  const url = `${API}?t=${encodeURIComponent(id)}&ac=detail&pg=${page}`;
  const n = await fetchJson(url);
  const list = [];
  if (n && n.list) {
    n.list.forEach(c => {
      list.push({
        vod_id: String(c.id),
        vod_name: c.name,
        vod_pic: c.poster_url || c.pic || '',
        vod_remarks: c.tag || '',
      });
    });
  }
  return {
    page,
    pagecount: list.length < 20 ? page : 999,
    limit: list.length,
    total: 999 * 20,
    list,
  };
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  const id = String(body.id || '');
  const url = `${API}?ac=detail&ids=${encodeURIComponent(id)}`;
  const info = await fetchJson(url);
  if (!info || !info.list || !info.list[0]) return { list: [] };
  const item = info.list[0];
  let playUrl = '';
  let embedUrl = '';
  try {
    if (item.episodes) {
      // 尝试从 episodes 里找 embed 链接
      const eps = typeof item.episodes === 'string' ? JSON.parse(item.episodes) : item.episodes;
      const serverData = eps.server_data || eps;
      for (const k of Object.keys(serverData)) {
        const v = serverData[k];
        const link = v.link_embed || v.link || '';
        if (!link) continue;
        if (!embedUrl) embedUrl = link;
        let data = '';
        try { const rr = await req.get(link, { headers: { 'User-Agent': UA, 'Referer': 'https://avdbapi.com/' }, timeout: 20000, validateStatus: () => true }); data = rr.data || ''; } catch (e) {}
        if (!data || String(data).indexOf('m3u8') < 0) { try { const sf = await req.get('https://site-fetch.li768435813.workers.dev/?u=' + encodeURIComponent(link), { headers: { 'User-Agent': UA }, timeout: 20000, validateStatus: () => true }); if (sf.data && String(sf.data).indexOf('m3u8') >= 0) data = sf.data; } catch (e) {} }
        let html = String(data || '');
        for (let hop = 0; hop < 3 && html.indexOf('m3u8') < 0; hop++) {
          const im = html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
          if (!im) break;
          let fu = im[1].replace(/&amp;/g, '&');
          if (fu.startsWith('//')) fu = 'https:' + fu;
          try {
            const fr = await req.get(fu, { headers: { 'User-Agent': UA, 'Referer': link }, timeout: 20000 });
            html = String(fr.data || '');
          } catch (e) { break; }
        }
        // 新格式: window.PLAYER_CONFIG = {"m3u8":"https:\/\/helvid.com\/m\/..."}
        let m = html.match(/"m3u8"\s*:\s*"((?:https?:)?\\?\/\\?\/[^"]+?\.m3u8[^"]*)"/);
        if (m && m[1]) {
          playUrl = m[1].replace(/\\\//g, '/').replace(/\\u0026/g, '&');
          if (playUrl.startsWith('//')) playUrl = 'https:' + playUrl;
          break;
        }
        // 旧格式兜底: m3u8:"/play/token_hash?hash=..."
        m = html.match(/m3u8\s*:\s*"((\/play\/token_hash\?hash=[^"]+))"/);
        if (m && m[1]) {
          try { playUrl = new URL(link).origin + m[1]; } catch (e) {}
          break;
        }
      }
    }
  } catch (e) {}
  // 2026-12-11 九修：embed 页（playrandom.click）被 CF 拦（403），m3u8
  // 提不到时详情回空地址、播不了。改：提不到就回 embed 地址本身，play()
  // 嗅探它（播放器网页会话自己取流，手机住宅 IP 可能过 CF）。
  let eps = []; let _frame = '';
  if (!eps.length && embedUrl) { try { const ur = await req.get('https://site-fetch.li768435813.workers.dev/u18?u=' + encodeURIComponent(embedUrl), { headers: { 'User-Agent': UA }, timeout: 15000, validateStatus: () => true }); const uj = typeof ur.data === 'string' ? JSON.parse(ur.data) : ur.data; if (uj && uj.ok) { _frame = uj.frame || ''; let st = uj.streams || []; if (!st.length && uj.frame) st = await streamsFromFrame(uj.frame, uj.cookie); eps = st.map((e) => ({ h: parseInt(e.label, 10) || 0, label: e.label.toUpperCase(), url: e.url })); } } catch (e) {} }
  if (!playUrl && embedUrl) {
    try {
      const server = reqIn && reqIn.server;
      if (server && typeof server.messageToDart === 'function') {
        const sn = await server.messageToDart({ action: 'sniff', opt: { url: embedUrl, timeout: 25000, rule: '(\\.m3u8|helvid\\.com/m/)' } });
        if (sn && sn.url) playUrl = sn.url;
      }
    } catch (e) {}
  }
  if (!eps.length && playUrl && /\.m3u8/.test(playUrl)) {
    try {
      const mr = await req.get(playUrl, { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
      const mt = String(mr.data || '');
      const lines = mt.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].indexOf('#EXT-X-STREAM-INF') !== 0) continue;
        const rm = lines[i].match(/RESOLUTION=(\d+)x(\d+)/);
        const h = rm ? parseInt(rm[2], 10) : 0;
        let u = '';
        for (let j = i + 1; j < lines.length; j++) { const t2 = lines[j].trim(); if (t2 && t2.charAt(0) !== '#') { u = t2; break; } }
        if (!u) continue;
        try { u = new URL(u, playUrl).toString(); } catch (e) {}
        eps.push({ h, label: h ? h + 'p' : '正片', url: u });
      }
      eps.sort((a, b) => b.h - a.h);
      const hi = eps.filter((e) => e.h >= 720);
      if (hi.length) eps = hi;
    } catch (e) {}
  }
  if (!eps.length && embedUrl) { try { const server = reqIn && reqIn.server; if (server && typeof server.messageToDart === 'function') { const sn = await server.messageToDart({ action: 'sniff', opt: { url: embedUrl, timeout: 30000, rule: '(\\.m3u8|helvid\\.com/m/)' } }); if (sn && sn.url) eps = [{ h: 1080, label: '1080P', url: sn.url }]; } } catch (e) {} }
  const vod = {
    vod_id: id,
    vod_name: item.name || id,
    vod_content: '',
    vod_remarks: '',
    vod_pic: item.poster_url || item.pic || '',
    vod_play_from: '1080P$$$720P',
    vod_play_url: ('1080P$avdb:' + encodeURIComponent(embedUrl || playUrl || '') + ':1080P$$$720P$avdb:' + encodeURIComponent(embedUrl || playUrl || '') + ':720P'),
  };
  if (vod.vod_name && vod.vod_play_url) subRegister(id, vod);
  return { list: [vod] };
}

// m3u8 净化代理: helvid 返回的 playlist 带 #U18-CANARY 非标标签，
// MiraPlayer 解析异常导致无法快进/后退。Worker 抓取后去掉该标签再返回。
// 用户在 Cloudflare 部署 avdb-m3u8-clean-worker.js 后，把实际地址填入下面;
// 为空时自动回退直连（保持原行为，不会断播）。
const M3U8_PROXY = '';

async function play(reqIn) {
  const body = reqIn?.body || {};
  const url = String(body.id || '');
  const subsP = subSearchAll(subNormKey(url)).catch(() => []);
  // 2026-12-11 九修：详情提不到 m3u8 时回的是 embed 地址（playrandom.click），
  // 不是 m3u8 直链——play() 须嗅探它（parse:1），不能当直链回 parse:0。
  // 注意: helvid.com 的分片有 Referer 检查，用 helvid.com 做 Referer 会 403
  // 必须用 avdbapi.com 或 upload18.org，或不带 Referer
  let playUrl = url;
  const tm = /^avdb:(.+):(1080P|720P)$/.exec(url);
  if (tm) {
    const embed = decodeURIComponent(tm[1]); const want = tm[2]; let _frame = '';
    // upload18 嵌页经 dfetch 可取，内含签名 iframe；手机直连签名 iframe 嗅探
    try {
      const up = embed.replace('playrandom.click', 'upload18.org');
      const pr = await req.get('https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=' + encodeURIComponent(up), { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
      const im = String(pr.data || '').match(/src="(https:\/\/[^"]*playrandom\.click[^"]+)"/);
      if (im) {
        const frame = im[1].replace(/&amp;/g, '&');
        const server = reqIn && reqIn.server;
        if (server && typeof server.messageToDart === 'function') {
          const sn = await server.messageToDart({ action: 'sniff', opt: { url: frame, timeout: 30000, rule: '(\.m3u8|helvid\.com/m/)' } });
          if (sn && sn.url) {
            const st = await streamsFromFrame(sn.url);
            const hit = st.find((e) => e.label.toUpperCase() === want) || st[0];
            const pu = proxyM3u8Url(reqIn, hit ? hit.url : sn.url, '');
            return subAttach({ parse: 0, url: pu || (hit ? hit.url : sn.url), header: { 'User-Agent': UA } }, subsP);
          }
        }
        return subAttach({ parse: 1, url: frame, header: { 'User-Agent': UA, 'Referer': 'https://upload18.org/' } }, subsP);
      }
    } catch (e) {}
    return subAttach({ parse: 1, url: embed, header: { 'User-Agent': UA, 'Referer': 'https://avdbapi.com/' } }, subsP);
    try { const server = reqIn && reqIn.server; if (server && typeof server.messageToDart === 'function') { const sn = await server.messageToDart({ action: 'sniff', opt: { url: embed, timeout: 30000, rule: '(\.m3u8|helvid\.com/m/)' } }); if (sn && sn.url) { const st = await streamsFromFrame(sn.url); const hit = st.find((e) => e.label.toUpperCase() === want) || st[0]; const pu2 = proxyM3u8Url(reqIn, hit ? hit.url : sn.url, ''); return subAttach({ parse: 0, url: pu2 || (hit ? hit.url : sn.url), header: { 'User-Agent': UA } }, subsP); } } } catch (e) {}
    try { const ur = await req.get('https://site-fetch.li768435813.workers.dev/u18?u=' + encodeURIComponent(embed), { headers: { 'User-Agent': UA }, timeout: 60000, validateStatus: () => true }); const uj = typeof ur.data === 'string' ? JSON.parse(ur.data) : ur.data; if (uj && uj.ok) { let st = uj.streams || []; if (!st.length && uj.frame) st = await streamsFromFrame(uj.frame, uj.cookie); if (st.length) { const hit = st.find((e) => e.label.toUpperCase() === want) || st[0]; const pu = proxyM3u8Url(reqIn, hit.url, ''); return subAttach({ parse: 0, url: pu || hit.url, header: { 'User-Agent': UA } }, subsP); } } } catch (e) {}
    return subAttach({ parse: 1, url: embed, header: { 'User-Agent': UA, 'Referer': 'https://avdbapi.com/' } }, subsP);
  }
  let header = { 'User-Agent': UA };
  if (/\.m3u8(\?|$)/i.test(url)) {
    if (M3U8_PROXY && /helvid\.com\/m\//.test(url)) {
      playUrl = `${M3U8_PROXY}/playlist.m3u8?url=${encodeURIComponent(url)}`;
      // 走自家 Worker，不需要 Referer
      header = { 'User-Agent': UA };
    }
    return subAttach({
      parse: 0,
      url: playUrl,
      header,
    }, subsP);
  }
  return subAttach({
    parse: 1,
    url: playUrl,
    header,
  }, subsP);
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  let page = parseInt(body.page, 10) || 1;
  if (page <= 0) page = 1;
  const wd = String(body.wd || '').trim();
  if (!wd) return { page, pagecount: page, limit: 0, total: 0, list: [] };
  const url = `${API}?ac=detail&wd=${encodeURIComponent(wd)}&pg=${page}`;
  const n = await fetchJson(url);
  const list = [];
  if (n && n.list) {
    n.list.forEach(c => {
      list.push({
        vod_id: String(c.id),
        vod_name: c.name,
        vod_pic: c.poster_url || c.pic || '',
        vod_remarks: c.tag || '',
      });
    });
  }
  return {
    page,
    pagecount: list.length < 20 ? page : 999,
    limit: list.length,
    total: 999 * 20,
    list,
  };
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
      fastify.get('/proxy/m3u8', m3u8Proxy);
    },
  };
}
// 跨源 MissAV（参考已修好源）：按番号取 missav.fans 详情 packed 解档位，走 Vercel/Worker 中转
async function crossMissAV(code) {
  try {
    code = String(code || '').toLowerCase();
    if (!/^[a-z]{2,}-?\d/.test(code)) return [];
    let html = '';
    for (const u of ['https://missav.fans/cn/' + code, 'https://missav-fetch.li768435813.workers.dev/?u=' + encodeURIComponent('https://missav.fans/cn/' + code)]) {
      try { const r = await req.get(u, { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true }); const t = String(r.data || ''); if (t.length > 5000 && t.indexOf('Just a moment') < 0) { html = t; break; } } catch (e) {}
    }
    if (!html) return [];
    const m = html.match(/eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)[\s\S]+?\}\s*\(\s*'([\s\S]+?)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'([\s\S]+?)'[\s\S]+?\)/);
    if (!m) return [];
    let p = m[1]; const a = parseInt(m[2], 10), c = parseInt(m[3], 10), k = m[4].split('|');
    const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n = n % a) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
    for (let i = c - 1; i >= 0; i--) { const key = enc(i); if (k[i]) p = p.split(new RegExp('\\b' + key + '\\b', 'g')).join(k[i]); }
    const urls = p.match(/https?:\/\/[^\s'"<>]+\.m3u8/g) || [];
    const sizeMap = { '1920x1080': '1080p', '1280x720': '720p', '842x480': '480p', '640x360': '360p' };
    const seen = {}, out = [];
    for (const u of urls) {
      const mm = u.match(/\/(1080p|720p|480p|360p|1920x1080|1280x720|842x480|640x360)\/video\.m3u8$/);
      if (!mm) continue;
      const res = sizeMap[mm[1]] || mm[1];
      if (seen[res]) continue; seen[res] = true;
      let pu = u;
      if (/c\.surrit\.com/.test(u)) pu = 'https://missav-cover-vercel-acme-a76e1.vercel.app/api/m3u8?u=' + encodeURIComponent(u) + '&r=' + encodeURIComponent('https://missav.live/');
      else if (/c-surrit\.mrstcdn\.store/.test(u)) pu = 'https://missav-cover-vercel-acme-a76e1.vercel.app/api/m3u8?u=' + encodeURIComponent(u) + '&r=' + encodeURIComponent('https://missav.fans/');
      else pu = 'https://missav-hls.li768435813.workers.dev/m3u8?u=' + encodeURIComponent(u);
      out.push({ label: res.toUpperCase(), url: pu });
    }
    const order = { '1080P': 0, '720P': 1, '480P': 2, '360P': 3 };
    out.sort((x, y) => (order[x.label] || 9) - (order[y.label] || 9));
    return out.filter((e) => e.label === '1080P' || e.label === '720P').length ? out.filter((e) => e.label === '1080P' || e.label === '720P') : out;
  } catch (e) { return []; }
}
function codeOf(s) { const m = String(s || '').toLowerCase().match(/([a-z]{2,})-?(\d{3,})/); return m ? m[1] + '-' + m[2] : ''; }
async function streamsFromFrame(frameUrl, cookie) {
  const hostVariants = [frameUrl,
    frameUrl.replace(/\.(playfree\.(sbs|cyou)|playrandom\.click)\//, '.playfree.sbs/'),
    frameUrl.replace(/\.(playfree\.(sbs|cyou)|playrandom\.click)\//, '.playfree.cyou/'),
    frameUrl.replace(/\.(playfree\.(sbs|cyou)|playrandom\.click)\//, '.playrandom.click/')];
  const uniq = [...new Set(hostVariants)];
  const all = await Promise.all(uniq.map((fv) => streamsFromFrameOne(fv, cookie).catch(() => [])));
  for (const st of all) if (st.length) return st;
  return [];
}
async function streamsFromFrameOne(frameUrl, cookie) {
  try {
    const r = await req.get(frameUrl, { headers: Object.assign({ 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9', 'Referer': 'https://upload18.org/' }, cookie ? { Cookie: cookie } : {}), timeout: 8000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    let html = String(r.data || '');
    if (!/m3u8/.test(html)) {
      try {
        const rr = await req.get('https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=' + encodeURIComponent(frameUrl) + '&r=' + encodeURIComponent('https://upload18.org/'), { headers: { 'User-Agent': UA }, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
        if (rr && rr.data && /m3u8/.test(String(rr.data))) html = String(rr.data);
      } catch (e) {}
    }
    const m = html.match(/"m3u8"\s*:\s*"([^"]+)"/) || html.match(/(https?:\\?\/\\?\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/);
    if (!m) return [];
    const master = m[1].replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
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
function b64url(s) {
  try {
    return Buffer.from(String(s), 'utf8').toString('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch (e) { return ''; }
}

function proxyM3u8Url(reqIn, m3u8Url, referer) {
  try {
    const server = reqIn?.server;
    const dynamic = server?.address?.()?.dynamic || 'js2p://_WEB_';
    const prefix = server?.prefix || ('/spider/' + KEY + '/3');
    return `${dynamic}${prefix}/proxy/m3u8?u=${b64url(m3u8Url)}&r=${b64url(referer || '')}`;
  } catch (e) { return ''; }
}

async function m3u8Proxy(reqIn, reply) {
  const q = reqIn?.query || {};
  const dec = (s) => { try { return Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch (e) { return ''; } };
  const m3u8Url = dec(q.u);
  const referer = dec(q.r);
  if (!m3u8Url) { reply.code(400).send('bad'); return; }
  // helvid 配方（njav 真机版）：只带 iPhone UA、不带 Referer。
  const headers = { 'User-Agent': UA };
  let raw = '';
  try {
    const r = await req.get(m3u8Url, { headers, timeout: 20000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    if (r && r.status >= 200 && r.status < 300 && r.data) raw = typeof r.data === 'string' ? r.data : String(r.data);
  } catch (e) { /* 换通道2 */ }
  if (!raw) {
    try {
      const resp = await fetch(m3u8Url, { headers });
      if (resp && resp.ok) raw = await resp.text();
    } catch (e) { /* ignore */ }
  }
  if (!raw || !raw.includes('#EXTM3U')) { reply.redirect(m3u8Url); return; }
  reply.header('Content-Type', 'application/vnd.apple.mpegurl');
  reply.header('Cache-Control', 'no-cache');
  reply.send(fixM3u8(raw, m3u8Url));
}

function fixM3u8(txt, baseUrl) {
  let out = String(txt || '');
  out = out.replace(/^#U18-CANARY:.*$/gm, '');
  out = out.replace(/^#EXT-X-ALLOW-CACHE:.*$/gm, '');
  out = out.replace(/^#EXT-X-MEDIA-SEQUENCE:\s*\d+\s*$/gm, '#EXT-X-MEDIA-SEQUENCE:0');
  // 相对行补全为绝对地址：播单经本地代理下发，相对行会被播放器按代理地址解析而 400。
  const abs = (u) => {
    try { return new URL(u, baseUrl).toString(); } catch (e) { return u; }
  };
  out = out.split('\n').map((line) => {
    const s = line.trim();
    if (!s) return line;
    if (s.startsWith('#')) {
      if (s.includes('URI="')) return line.replace(/URI="([^"]+)"/g, (a, uri) => 'URI="' + abs(uri) + '"');
      return line;
    }
    return abs(s);
  }).join('\n');
  out = out.replace(/\n{3,}/g, '\n\n');
  return out;
}


