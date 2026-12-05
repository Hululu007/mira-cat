// XVideos (py_xvideos) — 2026-12-06 重写：分类扩到站方 /c/ 全量 38 个；
// 色情明星改筛选小卡片（48 位，点卡看她的全部作品）；播放解析改走完整
// hls.m3u8 主单（站方 setVideoHLS 给的是 hls_low 低清主单，只有 480/360），
// 按真实变体出 1080p/720p 等清晰度集。频道页视频为 JS 加载、服务端取不到，未做。
import req from '../../util/req.js';

const KEY = 'py_xvideos';
const NAME = 'XVideos';
const SITE = 'https://www.xvideos.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const CATS = [
  ['/new', '最新'],
  ['/c/AI-239', 'AI'],
  ['/c/Amateur-65', '素人'],
  ['/c/Anal-12', '肛交'],
  ['/c/Arab-159', '阿拉伯'],
  ['/c/Asian_Woman-32', '亚洲'],
  ['/c/ASMR-229', 'ASMR'],
  ['/c/Ass-14', '屁股'],
  ['/c/bbw-51', '胖妹'],
  ['/c/Bi_Sexual-62', '双性'],
  ['/c/Big_Ass-24', '大屁股'],
  ['/c/Big_Cock-34', '大屌'],
  ['/c/Big_Tits-23', '巨乳'],
  ['/c/Black_Woman-30', '黑人'],
  ['/c/Blonde-20', '金发'],
  ['/c/Blowjob-15', '口交'],
  ['/c/Brunette-25', '棕发'],
  ['/c/Cam_Porn-58', '直播'],
  ['/c/Creampie-40', '中出'],
  ['/c/Cuckold-237', '绿帽'],
  ['/c/Cumshot-18', '射精'],
  ['/c/Femdom-235', '女性支配'],
  ['/c/Fisting-165', '拳交'],
  ['/c/Fucked_Up_Family-81', '家庭'],
  ['/c/Gangbang-69', '群交'],
  ['/c/Gapes-167', '扩张'],
  ['/c/Indian-89', '印度'],
  ['/c/Interracial-27', '跨种族'],
  ['/c/Latina-16', '拉丁'],
  ['/c/Lesbian-26', '蕾丝'],
  ['/c/Lingerie-83', '内衣'],
  ['/c/Mature-38', '成熟'],
  ['/c/Milf-19', '熟女'],
  ['/c/Oiled-22', '抹油'],
  ['/c/Redhead-31', '红发'],
  ['/c/Solo_and_Masturbation-33', '自慰'],
  ['/c/Squirting-56', '潮吹'],
  ['/c/Stockings-28', '丝袜'],
  ['/c/Teen-13', '少女'],
  ['pornstars', '色情明星'],
];
const STARS = [["Violet Myers", "violet-myers"], ["Riley Reid 1 Model", "riley-reid-1-model"], ["Willow Ryder", "willow-ryder"], ["Vivian Taylor", "vivian-taylor"], ["Abella Danger", "abella-danger"], ["Cory Chase", "cory-chase"], ["Kenzie Reeves", "kenzie-reeves"], ["Mandy Muse", "mandy-muse"], ["Leana Lovings", "leana-lovings"], ["Coco Lovelock", "coco-lovelock"], ["Lexis Star", "lexis-star"], ["Angel Youngs", "angel-youngs"], ["Kali Rose 1", "kali-rose-1"], ["Eliza Ibarra", "eliza-ibarra"], ["Lauren Phillips1", "lauren-phillips1"], ["Lulu Chu", "lulu-chu"], ["Angela White1", "angela-white1"], ["Roxie Sinner", "roxie-sinner"], ["Kayley Gunner", "kayley-gunner"], ["Lana Rhoades", "lana-rhoades"], ["Reallenapaul1", "reallenapaul1"], ["Lexi Luna", "lexi-luna"], ["Charli O", "charli-o"], ["Gabbie Carter", "gabbie-carter"], ["Lily Starfire", "lily-starfire"], ["Jane Wilde", "jane-wilde"], ["Lily Lou", "lily-lou"], ["Sharon Darling", "sharon-darling"], ["Molly Little", "molly-little"], ["Dylann Vox", "dylann-vox"], ["Adriana Chechik", "adriana-chechik"], ["Val Steele", "val-steele"], ["Kira Perez", "kira-perez"], ["Misty Meaner1", "misty-meaner1"], ["Gem Jewels", "gem-jewels"], ["Macy Meadows", "macy-meadows"], ["Abigail Morris", "abigail-morris"], ["Eden Ivy2", "eden-ivy2"], ["Melody Marks", "melody-marks"], ["Emily Willis", "emily-willis"], ["Kira Noir3", "kira-noir3"], ["Jewelz Blu1", "jewelz-blu1"], ["Pennybarber9", "pennybarber9"], ["Chloe Temple", "chloe-temple"], ["Brianna Beach", "brianna-beach"], ["Jenna Starr", "jenna-starr"], ["Hazel Moore", "hazel-moore"], ["Karlee Grey", "karlee-grey"]];

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}

async function getHtml(url, referer) {
  const headers = {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.7',
    'Referer': referer || SITE + '/',
  };
  try {
    const r = await req.get(url, { headers, timeout: 25000, maxRedirects: 10 });
    const data = r && r.data != null ? (typeof r.data === 'string' ? r.data : String(r.data)) : '';
    if (data && data.length > 200) return data;
  } catch (e) { /* 换通道2 */ }
  try {
    const r = await fetch(url, { headers });
    if (r && r.ok) { const txt = await r.text(); if (txt && txt.length > 200) return txt; }
  } catch (e) { /* ignore */ }
  return '';
}

function parseCards(html) {
  const out = [];
  const seen = new Set();
  const re = /<p class="title"><a href="(\/video[^"]+)"[^>]*title="([^"]*)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const durl = SITE + m[1];
    if (seen.has(durl)) continue;
    seen.add(durl);
    const win = html.slice(Math.max(0, m.index - 1400), m.index + 400);
    const imgM = win.match(/data-src="([^"]+)"/) || win.match(/<img[^>]+src="([^"]+)"/);
    const durM = win.match(/class="duration"[^>]*>([^<]+)</);
    out.push({
      vod_id: durl,
      vod_name: clean(m[2]),
      vod_pic: imgM ? imgM[1] : '',
      vod_remarks: durM ? clean(durM[1]) : '',
    });
  }
  return out;
}

function parsePagecount(html, page, listLen) {
  let max = 0;
  const re = /(?:[?&]p=|\/)(\d{1,4})(?:["'&<])/g;
  let m;
  const pager = html.slice(html.indexOf('pagination'));
  const pre = />(?:\d{1,4})</g;
  while ((m = pre.exec(pager)) !== null) max = Math.max(max, parseInt(m[0].slice(1, -1), 10));
  if (max > 0) return max;
  return listLen >= 20 ? page + 1 : page;
}

async function buildList(url, page) {
  const html = await getHtml(url);
  if (!html) return { page, pagecount: page, list: [] };
  const list = parseCards(html);
  return { page, pagecount: parsePagecount(html, page, list.length), list };
}

async function init() { return {}; }

async function home() {
  const cls = CATS.map(c => ({ type_id: c[0], type_name: c[1] }));
  const filters = {
    pornstars: [{ key: 'star', name: '色情明星', value: STARS.map(s => ({ n: s[0], v: s[1] })) }],
  };
  let list = [];
  try {
    const html = await getHtml(SITE + '/new/1');
    list = parseCards(html).slice(0, 30);
  } catch (e) { list = []; }
  return { class: cls, filters, list };
}

async function homeVod() {
  const html = await getHtml(SITE + '/new/1');
  return { list: parseCards(html).slice(0, 30) };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = t(body.tid || body.id) || '/new';
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (tid === 'pornstars') {
    const f = body.filters || body.extend || {};
    let star = t(f.star);
    if (!STARS.some(s => s[1] === star)) star = STARS[0][1];
    const url = SITE + '/pornstars/' + star + (page > 1 ? '?p=' + (page - 1) : '');
    return buildList(url, page);
  }
  const cat = CATS.find(c => c[0] === tid) || CATS[0];
  const url = cat[0] === '/new' ? SITE + '/new/' + page : SITE + cat[0] + (page > 1 ? '/' + (page - 1) : '');
  return buildList(url, page);
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const kw = t(body.wd || body.keyword || '');
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!kw) return { list: [] };
  const url = SITE + '/?k=' + encodeURIComponent(kw) + '&p=' + (page - 1);
  return buildList(url, page);
}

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

async function detail(reqIn) {
  const body = reqIn?.body || {};
  const rawId = String(Array.isArray(body.id) ? body.id[0] : body.id || '');
  if (!rawId) return { list: [] };
  const durl = rawId.startsWith('http') ? rawId : SITE + rawId;
  const html = await getHtml(durl);
  if (!html) return { list: [] };
  const pick = (re) => { const m = html.match(re); return m ? m[1] : ''; };
  const name = clean(pick(/setVideoTitle\(['"]([^'"]+)['"]\)/) || pick(/<title>([^<]+)<\/title>/));
  const pic = pick(/setThumbUrl\(['"]([^'"]+)['"]\)/) || pick(/og:image" content="([^"]+)"/);
  const hlsLow = pick(/setVideoHLS\(['"]([^'"]+)['"]\)/);
  const mp4High = pick(/setVideoUrlHigh\(['"]([^'"]+)['"]\)/);
  const eps = [];
  if (hlsLow) {
    // setVideoHLS 给的是 hls_low 低清主单（只有 480/360）；完整主单同目录 hls.m3u8
    const fullMaster = hlsLow.replace(/hls_low\.m3u8/, 'hls.m3u8');
    let master = await getHtml(fullMaster, durl);
    let vars = variantsOfMaster(master, fullMaster);
    if (!vars.length) {
      master = await getHtml(hlsLow, durl);
      vars = variantsOfMaster(master, hlsLow);
    }
    const hi = vars.filter(v => v.h >= 720);
    const use = hi.length ? hi : vars;
    for (const v of use) eps.push(v.name + '$' + v.url);
    if (!eps.length) eps.push('正片$' + hlsLow);
  }
  if (!eps.length && mp4High) eps.push('MP4$' + mp4High);
  if (!eps.length) eps.push('正片$' + durl);
  const catNames = [];
  const catRe = /href="\/c\/([^"]+)"[^>]*>([^<]+)</g;
  let cm;
  while ((cm = catRe.exec(html)) !== null) {
    const c = CATS.find(x => x[0] === '/c/' + cm[1]);
    const nm = c ? c[1] : clean(cm[2]);
    if (nm && !catNames.includes(nm)) catNames.push(nm);
  }
  const actors = [];
  const acRe = /href="\/pornstars\/([a-z0-9-]+)"/g;
  let am;
  while ((am = acRe.exec(html)) !== null) {
    const s = STARS.find(x => x[1] === am[1]);
    const nm = s ? s[0] : am[1].replace(/-/g, ' ');
    if (nm && !actors.includes(nm)) actors.push(nm);
  }
  const vod = {
    vod_id: durl,
    vod_name: name,
    vod_pic: pic,
    vod_remarks: '',
    vod_class: catNames.slice(0, 8).join(' / '),
    vod_actor: actors.join(' '),
    vod_content: name,
    vod_play_from: 'XVideos',
    vod_play_url: eps.join('#'),
  };
  subRegister([rawId, durl], vod);
  return { list: [vod] };
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  const id = subNormKey(String(body.id || ''));
  const subsP = subSearchAll(id).catch(() => []);
  const headers = { 'User-Agent': UA, 'Referer': SITE + '/' };
  if (/^https?:\/\//.test(id) && /\.m3u8(\?|$)/.test(id)) {
    return subAttach({ parse: 0, url: id, header: headers }, subsP);
  }
  if (/^https?:\/\//.test(id) && /\.mp4(\?|$)/.test(id)) {
    return subAttach({ parse: 0, url: id, header: headers }, subsP);
  }
  // 集 id 不是直链时回详情页现解（取完整主单最高档）
  const durl = id.startsWith('http') ? id : SITE + id;
  const html = await getHtml(durl);
  const pick = (re) => { const m = html.match(re); return m ? m[1] : ''; };
  const hlsLow = pick(/setVideoHLS\(['"]([^'"]+)['"]\)/);
  if (hlsLow) {
    const fullMaster = hlsLow.replace(/hls_low\.m3u8/, 'hls.m3u8');
    const master = await getHtml(fullMaster, durl);
    const vars = variantsOfMaster(master, fullMaster);
    const hi = vars.filter(v => v.h >= 720);
    const use = hi.length ? hi : vars;
    if (use.length) return subAttach({ parse: 0, url: use[0].url, header: headers }, subsP);
    return subAttach({ parse: 0, url: hlsLow, header: headers }, subsP);
  }
  const mp4High = pick(/setVideoUrlHigh\(['"]([^'"]+)['"]\)/);
  if (mp4High) return subAttach({ parse: 0, url: mp4High, header: headers }, subsP);
  return { parse: 0, url: '', message: '播放解析失败' };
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
