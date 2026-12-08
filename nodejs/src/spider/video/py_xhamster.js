import req from '../../util/req.js';

// XHamster (py_xhamster) — zh.xhamster.com
// 2026-12-08 新增：最新/热门/分类（站方 203 分类筛选卡快照）；详情 xplayer sources
// 自定义解码（table/key/order + 6 路字节发生器，逆自 xplayer-mobile.js）出真实分辨率线；
// 播放地址绑铸造出口，点播现铸（XH| 壳）；字幕聚合已挂（番号门控）。

const SITE = 'https://zh.xhamster.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';

const CLASSES = [
  { type_id: 'newest', type_name: '最新' },
  { type_id: 'best/daily', type_name: '今日热门' },
  { type_id: 'best/weekly', type_name: '本周热门' },
  { type_id: 'best/monthly', type_name: '本月热门' },
  { type_id: 'best', type_name: '热门' },
  { type_id: 'trending', type_name: '趋势' },
  { type_id: 'vr', type_name: 'VR' },
  { type_id: 'cats', type_name: '分类' },
  { type_id: 'stars', type_name: '模特' },
  { type_id: 'chans', type_name: '频道' },
];

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ');
}
async function fetchOnce(url, jinaHtml) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' };
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 25000, responseType: 'text' });
  return typeof r === 'string' ? r : String((r && r.data) || '');
}
async function fetchParsed(url, parser) {
  const legs = [
    () => fetchOnce(url, false),
    () => fetchOnce('https://r.jina.ai/' + url, true),
    () => fetchOnce(DFETCH + encodeURIComponent(url), false),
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
function parseInitials(html) {
  const m = html.match(/window\.initials\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
}
function findThumbs(j) {
  let found = [];
  const walk = (o, dep) => {
    if (dep > 7 || !o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      if (k === 'videoThumbProps' && Array.isArray(o[k]) && o[k].length > found.length) found = o[k];
      walk(o[k], dep + 1);
    }
  };
  walk(j, 0);
  return found;
}
function parseList(html) {
  const j = parseInitials(html);
  if (!j) return null;
  const thumbs = findThumbs(j);
  if (!thumbs.length) return null;
  const list = [];
  const seen = {};
  for (const it of thumbs) {
    const id = t(it.pageURL || '');
    if (!id || seen[id]) continue;
    seen[id] = true;
    list.push({ vod_id: id, vod_name: clean(it.title || 'XHamster'), vod_pic: t(it.thumbURL || it.imageURL || ''), vod_remarks: '' });
  }
  return list.length ? list : null;
}
// ---- xplayer sources 解码（逆自 xplayer-mobile.js F/Y/B）----
const XDEC = { key: 1237489019, table: 'mK5kEwoGMevnTQcqLdYz-jt394J6xy_10hSIPAROBW8lCUrZiHVDp2gNufsbX7aF', order: [4, 5, 1, 0, 2, 3] };
function xhB(e, tt) { const s = 31 & tt; return ((e << s) | (e >>> (32 - s))) >>> 0; }
function xhY(e, tt) {
  switch (e) {
    case 0: { const s0 = (tt + 0x8164d35d) >>> 0; const s = Math.imul(s0 ^ (s0 >>> 15), 0x37c82373); const r = Math.imul(s ^ (s >>> 13), 0xa4955d1); return [s0, (r ^ (r >>> 16)) & 255]; }
    case 1: { const s0 = (Math.imul(tt, 0xc2569a5d) + 0x299b133) >>> 0; return [s0, ((s0 ^ (s0 >>> 17)) >>> ((s0 >>> 28) + 8)) & 255]; }
    case 2: { const s0 = (tt + 0x697d0bb7) >>> 0; const s = s0 ^ (s0 << 7); return [s0, (Math.imul(s ^ (s >>> 11), 0xfb43a483) >>> 19) & 255]; }
    case 3: { const s0 = (tt + 0xe5939839) >>> 0; const s = ((xhB(s0, 11) ^ s0) + 0x2965c351) >>> 0; return [s0, (Math.imul(s ^ (s >>> 12), 0x228ce65) >>> 21) & 255]; }
    case 4: { const s0 = (Math.imul(tt, 0xaadad1e9) + 0xec5e86a1) >>> 0; return [s0, 255 & xhB((s0 ^ (s0 >>> 13)) >>> 0, 32 - (s0 >>> 27))]; }
    default: { const s0 = (tt + 0xa645b893) >>> 0; const s = Math.imul(s0, 0x6a077c9d); const r = Math.imul(s ^ (s >>> 16), 0xd6ea4269); return [s0, (((r ^ (r >>> 12)) + (s0 >>> 7)) >>> 0 >>> 8) & 255]; }
  }
}
function xhDec(e) {
  if (typeof e !== 'string') return null;
  const tt = XDEC;
  if (0 === e.length || e.length % 4 === 1) return null;
  const r = [];
  for (let n = 0; n < e.length; n += 4) {
    const o = e.slice(n, n + 4);
    let l = 0;
    for (let k = 0; k < 4; k++) {
      const v = k < o.length ? tt.table.indexOf(o[k]) : 0;
      if (v < 0) return null;
      l = (l << 6) | v;
    }
    for (let k = 0; k < o.length - 1; k++) r.push(l >>> (16 - 8 * k) & 255);
  }
  if (!r || r.length <= 5) return null;
  const n = r.length - 4;
  const o = ((r[n] | (r[n + 1] << 8) | (r[n + 2] << 16) | (r[n + 3] << 24)) ^ tt.key) >>> 0;
  const l = tt.order[(Math.imul(o, 0xe8980ba3) >>> 16) % 6];
  let h = (o + tt.key) >>> 0;
  const a = [];
  for (let k = 0; k < n; k++) { const nb = xhY(l, h); h = nb[0]; a.push(r[k] ^ nb[1]); }
  const d = a.slice(0, -1);
  const ok = d.every((b) => b >= 32 && b <= 126) && ((d.reduce((acc, b) => Math.imul(acc ^ b, 0x7b18fb91), tt.key) >>> 24) === a[a.length - 1]);
  return ok ? String.fromCharCode.apply(null, d) : null;
}
function rewriteHost(url, hostMap, mapKey) {
  const rep = hostMap && hostMap[mapKey];
  if (!rep) return url;
  try {
    const u = new URL(url);
    const parts = u.hostname.split('.');
    if (parts.length < 2) return url;
    parts[0] = rep;
    u.hostname = parts.join('.');
    return u.toString();
  } catch (e) { return url; }
}
const mintCache = new Map();
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const parsed = await fetchParsed(durl, (h) => {
    const j = parseInitials(h);
    return j && j.xplayerSettings && j.xplayerSettings.sources ? { j, h } : null;
  });
  if (!parsed) return null;
  const j = parsed.j;
  const title = clean((j.videoHeading && j.videoHeading.title) || (parsed.h.match(/og:title" content="([^"]+)"/) || [])[1] || 'XHamster');
  const pic = (parsed.h.match(/og:image" content="([^"]+)"/) || [])[1] || '';
  let hostMap = null;
  try { hostMap = JSON.parse(xhDec(j.xplayerRev) || 'null'); } catch (e) { hostMap = null; }
  const lines = [];
  const std = (j.xplayerSettings.sources && j.xplayerSettings.sources.standard) || {};
  const h264 = Array.isArray(std.h264) ? std.h264 : [];
  for (const f of h264) {
    const q = t(f.quality || f.label || '');
    if (!q || q === 'auto') continue;
    const u = xhDec(f.url);
    if (u) lines.push([q, rewriteHost(u, hostMap, 'standard.h264.' + q + '.prime')]);
  }
  lines.sort((a, b) => parseInt(b[0], 10) - parseInt(a[0], 10));
  const hi = lines.filter((l) => parseInt(l[0], 10) >= 720);
  const useLines = hi.length ? hi : lines.slice(0, 1);
  const out = { title, pic, lines: useLines };
  mintCache.set(durl, { ts: Date.now(), out });
  return out;
}

export default function createSpider() {
  return {
    meta: { key: 'py_xhamster', name: 'XHamster', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => ({ class: CLASSES, filters: FILTERS }));
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || 'newest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const extend = body.filters || body.extend || {};
        let url;
        if (id === 'cats') {
          const cpath = t(extend.cat || '/categories/asian');
          url = SITE + cpath + (page > 1 ? '/' + page : '');
        } else if (id === 'stars') {
          url = SITE + '/pornstars/' + t(extend.star || 'coco-lovelock') + (page > 1 ? '/' + page : '');
        } else if (id === 'chans') {
          url = SITE + '/channels/' + t(extend.chan || 'brazzers') + (page > 1 ? '/' + page : '');
        } else {
          url = SITE + '/' + id + (page > 1 ? '/' + page : '');
        }
        const list = await fetchParsed(url, parseList);
        const items = list || [];
        return { page, pagecount: items.length ? page + 1 : page, limit: 48, total: 48, list: items };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info) {
          return { list: [{ vod_id: durl, vod_name: 'XHamster', vod_play_from: '', vod_play_url: '' }] };
        }
        const eps = info.lines.map((l) => l[0] + '$XH|' + durl + '|' + l[0]);
        if (eps.length) {
          subRegister([durl], { vod_id: durl, vod_name: info.title, vod_play_url: eps.join('$$$') });
        }
        return {
          list: [{
            vod_id: durl,
            vod_name: info.title,
            vod_pic: info.pic,
            vod_play_from: info.lines.map((l) => l[0]).join('$$$'),
            vod_play_url: eps.join('$$$'),
          }],
        };
      });
      fastify.post('/play', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || '');
        const header = { 'User-Agent': UA, Referer: SITE + '/' };
        if (id.indexOf('XH|') === 0) {
          const parts = id.split('|');
          const durl = parts.slice(1, -1).join('|');
          const q = parts[parts.length - 1];
          const info = await resolveDetail(durl);
          const line = info && (info.lines.find((l) => l[0] === q) || info.lines[0]);
          if (line) {
            const subsP = subSearchAll(id).catch(() => []);
            return subAttach({ parse: 0, url: line[1], header }, subsP);
          }
          return { parse: 1, url: durl, header };
        }
        if (/\.m3u8/.test(id)) return { parse: 0, url: id, header };
        return { parse: 1, url: id, header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 48, total: 0, list: [] };
        const url = SITE + '/search/' + encodeURIComponent(wd) + (page > 1 ? '/' + page : '');
        const list = await fetchParsed(url, parseList);
        const items = list || [];
        return { page, pagecount: items.length ? page + 1 : page, limit: 48, total: 48, list: items };
      });
    },
  };
}

const FILTERS = { cats: [{ key: "cat", name: "分类", value: [{"n":"18 岁印度人","v":"/tags/18-year-old-indian"},{"n":"18 岁的印度妹子","v":"/tags/18-year-old-indian-girl"},{"n":"18 岁的阴户","v":"/tags/18-year-old-pussy"},{"n":"3D 成人动漫","v":"/tags/3d-hentai"},{"n":"不丹人","v":"/categories/bhutanese"},{"n":"丑陋","v":"/categories/ugly"},{"n":"中国人","v":"/categories/chinese"},{"n":"中非人","v":"/categories/central-african"},{"n":"丹麦人","v":"/categories/danish"},{"n":"乌克兰人","v":"/categories/ukrainian"},{"n":"乌兹别克人","v":"/categories/uzbek"},{"n":"乌干达人","v":"/categories/ugandan"},{"n":"乌拉圭人","v":"/categories/uruguayan"},{"n":"乍得人","v":"/categories/chadian"},{"n":"也门人","v":"/categories/yemeni"},{"n":"亚美尼亚人","v":"/categories/armenian"},{"n":"人工智能","v":"/categories/ai"},{"n":"以色列人","v":"/categories/israeli"},{"n":"伊拉克人","v":"/categories/iraqi"},{"n":"伊朗人","v":"/categories/iranian"},{"n":"伯利兹人","v":"/categories/belizean"},{"n":"保加利亚人","v":"/categories/bulgarian"},{"n":"克罗地亚人","v":"/categories/croatian"},{"n":"关岛人","v":"/categories/guamanian"},{"n":"冈比亚人","v":"/categories/gambian"},{"n":"冰岛人","v":"/categories/icelandic"},{"n":"几内亚人","v":"/categories/guinean"},{"n":"几内亚比绍人","v":"/categories/bissau-guinean"},{"n":"刚果（布）人","v":"/categories/congo-brazzaville"},{"n":"刚果（金）人","v":"/categories/congolese"},{"n":"利比亚人","v":"/categories/libyan"},{"n":"利比里亚人","v":"/categories/liberian"},{"n":"加拿大人","v":"/categories/canadian"},{"n":"加纳人","v":"/categories/ghanaian"},{"n":"加蓬人","v":"/categories/gabonese"},{"n":"匈牙利人","v":"/categories/hungarian"},{"n":"北爱尔兰人","v":"/categories/northern-irish"},{"n":"南苏丹人","v":"/categories/south-sudanese"},{"n":"南非人","v":"/categories/south-african"},{"n":"卡塔尔人","v":"/categories/qatari"},{"n":"卢旺达人","v":"/categories/rwandan"},{"n":"卢森堡人","v":"/categories/luxembourg"},{"n":"印尼人","v":"/categories/indonesian"},{"n":"印度人","v":"/categories/indian"},{"n":"危地马拉人","v":"/categories/guatemalan"},{"n":"厄瓜多尔人","v":"/categories/ecuadorian"},{"n":"厄立特里亚人","v":"/categories/eritrean"},{"n":"叙利亚人","v":"/categories/syrian"},{"n":"古巴人","v":"/categories/cuban"},{"n":"台湾人","v":"/categories/taiwanese"},{"n":"吉尔吉斯斯坦人","v":"/categories/kyrgyz"},{"n":"哈萨克人","v":"/categories/kazakh"},{"n":"哥伦比亚人","v":"/categories/colombian"},{"n":"哥斯达黎加人","v":"/categories/costa-rican"},{"n":"喀麦隆人","v":"/categories/cameroonian"},{"n":"土库曼人","v":"/categories/turkmen"},{"n":"土耳其人","v":"/categories/turkish"},{"n":"圣卢西亚人","v":"/categories/saint-lucian"},{"n":"圭亚那人","v":"/categories/guyanese"},{"n":"坦桑尼亚人","v":"/categories/tanzanian"},{"n":"埃及人","v":"/categories/egyptian"},{"n":"埃塞俄比亚人","v":"/categories/ethiopian"},{"n":"基里巴斯人","v":"/categories/kiribati"},{"n":"塔吉克人","v":"/categories/tajik"},{"n":"塞内加尔人","v":"/categories/senegalese"},{"n":"塞尔维亚人","v":"/categories/serbian"},{"n":"塞拉利昂人","v":"/categories/sierra-leonean"},{"n":"塞浦路斯人","v":"/categories/cypriot"},{"n":"墨西哥人","v":"/categories/mexican"},{"n":"多哥人","v":"/categories/togolese"},{"n":"多米尼加人","v":"/categories/dominican"},{"n":"奥兰群岛","v":"/categories/alandic-islands"},{"n":"奥地利人","v":"/categories/austrian"},{"n":"女性色情内容","v":"/categories/porn-for-women"},{"n":"委内瑞拉人","v":"/categories/venezuelan"},{"n":"威尔士人","v":"/categories/welsh"},{"n":"孟加拉人","v":"/categories/bangladeshi"},{"n":"安哥拉人","v":"/categories/angolan"},{"n":"安提瓜人","v":"/categories/antiguan"},{"n":"安道尔人","v":"/categories/andorran"},{"n":"密克罗尼西亚人","v":"/categories/micronesian"},{"n":"尼加拉瓜人","v":"/categories/nicaraguan"},{"n":"尼日利亚人","v":"/categories/nigerian"},{"n":"尼日尔人","v":"/categories/nigerien"},{"n":"尼泊尔人","v":"/categories/nepali"},{"n":"巴勒斯坦人","v":"/categories/palestinian"},{"n":"巴哈马人","v":"/categories/bahamian"},{"n":"巴基斯坦人","v":"/categories/pakistani"},{"n":"巴巴多斯人","v":"/categories/barbadian"},{"n":"巴布亚人","v":"/categories/papuan"},{"n":"巴拉圭人","v":"/categories/paraguayan"},{"n":"巴拿马人","v":"/categories/panamanian"},{"n":"巴林人","v":"/categories/bahraini"},{"n":"巴西人","v":"/categories/brazilian"},{"n":"布基纳法索人","v":"/categories/burkinabe"},{"n":"布隆迪人","v":"/categories/burundian"},{"n":"希腊人","v":"/categories/greek"},{"n":"帕劳人","v":"/categories/palauan"},{"n":"所罗门群岛人","v":"/categories/solomon-island"},{"n":"拉脱维亚人","v":"/categories/latvian"},{"n":"挪威人","v":"/categories/norwegian"},{"n":"捷克人","v":"/categories/czech"},{"n":"摩尔多瓦人","v":"/categories/moldovan"},{"n":"摩洛哥人","v":"/categories/moroccan"},{"n":"斐济人","v":"/categories/fijian"},{"n":"斯威士兰人","v":"/categories/swazi"},{"n":"斯洛文尼亚人","v":"/categories/slovenian"},{"n":"斯里兰卡人","v":"/categories/sri-lankan"},{"n":"新加坡人","v":"/categories/singaporean"},{"n":"新西兰人","v":"/categories/new-zealand"},{"n":"智利人","v":"/categories/chilean"},{"n":"枕头骑乘","v":"/categories/pillow-humping"},{"n":"格林纳达人","v":"/categories/grenadian"},{"n":"格陵兰人","v":"/categories/greenlandic"},{"n":"格鲁吉亚人","v":"/categories/georgian"},{"n":"梵帝冈人","v":"/categories/vatican"},{"n":"比利时人","v":"/categories/belgian"},{"n":"毛里塔尼亚人","v":"/categories/mauritanian"},{"n":"毛里求斯人","v":"/categories/mauritian"},{"n":"汤加人","v":"/categories/tongan"},{"n":"沙特人","v":"/categories/saudi"},{"n":"法国人","v":"/categories/french"},{"n":"法属波利尼西亚人","v":"/categories/french-polynesian"},{"n":"法罗群岛人","v":"/categories/faroese"},{"n":"波兰人","v":"/categories/polish"},{"n":"波多黎各人","v":"/categories/puerto-rican"},{"n":"波斯尼亚人","v":"/categories/bosnian"},{"n":"泰国人","v":"/categories/thai"},{"n":"津巴布韦人","v":"/categories/zimbabwean"},{"n":"洪都拉斯人","v":"/categories/honduran"},{"n":"海地人","v":"/categories/haitian"},{"n":"澳大利亚人","v":"/categories/australian"},{"n":"爱尔兰人","v":"/categories/irish"},{"n":"爱沙尼亚人","v":"/categories/estonian"},{"n":"牙买加人","v":"/categories/jamaican"},{"n":"特立尼达人","v":"/categories/trinidadian"},{"n":"玻利维亚人","v":"/categories/bolivian"},{"n":"瑞典人","v":"/categories/swedish"},{"n":"瑞士人","v":"/categories/swiss"},{"n":"瓜德罗普岛人","v":"/categories/guadeloupean"},{"n":"留尼汪人","v":"/categories/reunionese"},{"n":"白俄罗斯人","v":"/categories/belarusian"},{"n":"百慕大人","v":"/categories/bermudian"},{"n":"直布罗陀人","v":"/categories/gibraltar"},{"n":"科威特人","v":"/categories/kuwaiti"},{"n":"科摩罗人","v":"/categories/comorian"},{"n":"科特迪瓦人","v":"/categories/ivorian"},{"n":"秘鲁人","v":"/categories/peruvian"},{"n":"突尼斯人","v":"/categories/tunisian"},{"n":"立陶宛人","v":"/categories/lithuanian"},{"n":"索托人","v":"/categories/basotho"},{"n":"索马里人","v":"/categories/somali"},{"n":"约旦人","v":"/categories/jordanian"},{"n":"纳米比亚人","v":"/categories/namibian"},{"n":"缅甸人","v":"/categories/burmese"},{"n":"罗马尼亚人","v":"/categories/romanian"},{"n":"美国离岛人","v":"/categories/us-outlying-islands"},{"n":"美属维尔京群岛人","v":"/categories/usvi"},{"n":"老挝人","v":"/categories/lao"},{"n":"肯尼亚人","v":"/categories/kenyan"},{"n":"脱肛","v":"/categories/prolapse"},{"n":"色情作品","v":"/tags/porn"},{"n":"芬兰人","v":"/categories/finnish"},{"n":"苏丹人","v":"/categories/sudanese"},{"n":"苏格兰人","v":"/categories/scottish"},{"n":"苏里南人","v":"/categories/surinamese"},{"n":"英国人","v":"/categories/british"},{"n":"英国帅哥","v":"/categories/english"},{"n":"荷兰人","v":"/categories/dutch"},{"n":"莫桑比克人","v":"/categories/mozambican"},{"n":"菲律宾女人","v":"/categories/filipina"},{"n":"萨尔瓦多人","v":"/categories/salvadoran"},{"n":"萨摩亚人","v":"/categories/samoan"},{"n":"葡萄牙人","v":"/categories/portuguese"},{"n":"蒙古人","v":"/categories/mongolian"},{"n":"西班牙人","v":"/categories/spanish"},{"n":"评分最高","v":"/categories/top"},{"n":"贝宁人","v":"/categories/beninese"},{"n":"财务支配","v":"/categories/financial-domination"},{"n":"赞比亚人","v":"/categories/zambian"},{"n":"越南人","v":"/categories/vietnamese"},{"n":"阿塞拜疆人","v":"/categories/azeri"},{"n":"阿富汗人","v":"/categories/afghan"},{"n":"阿尔及利亚人","v":"/categories/algerian"},{"n":"阿尔巴尼亚人","v":"/categories/albanian"},{"n":"阿曼人","v":"/categories/omani"},{"n":"阿根廷人","v":"/categories/argentinian"},{"n":"阿联酋人","v":"/categories/emiri"},{"n":"阿鲁巴人","v":"/categories/aruban"},{"n":"非色情","v":"/categories/sfw"},{"n":"香港人","v":"/categories/hong-kong"},{"n":"马其顿人","v":"/categories/macedonian"},{"n":"马尔代夫人","v":"/categories/maldivian"},{"n":"马尔加什人","v":"/categories/malagasy"},{"n":"马恩岛人","v":"/categories/manx"},{"n":"马拉维人","v":"/categories/malawian"},{"n":"马来西亚人","v":"/categories/malaysian"},{"n":"马绍尔人","v":"/categories/marshallese"},{"n":"马耳他人","v":"/categories/maltese"},{"n":"马里人","v":"/categories/malian"},{"n":"高棉人","v":"/categories/cambodian"},{"n":"黎巴嫩人","v":"/categories/lebanese"},{"n":"黑山人","v":"/categories/montenegrin"}] }], stars: [{ key: "star", name: "模特", value: [{"n": "可可·洛夫洛克(630)", "v": "coco-lovelock"}, {"n": "Tejashwini(290)", "v": "tejashwini"}, {"n": "米婭·卡莉法(197)", "v": "mia-khalifa"}, {"n": "爱莉克斯之星(224)", "v": "alyx-star"}, {"n": "Polly Yangs(443)", "v": "polly-yangs"}, {"n": "安吉拉·怀特(1249)", "v": "angela-white"}, {"n": "达尼·丹尼尔斯(1078)", "v": "dani-daniels"}, {"n": "Natasha Nice(1538)", "v": "natasha-nice"}, {"n": "Johnny Sins(1009)", "v": "johnny-sins"}, {"n": "Monique Fuentes(421)", "v": "monique-fuentes"}, {"n": "伊丽莎·伊巴拉(702)", "v": "eliza-ibarra"}, {"n": "Tina Nandi(349)", "v": "tina-nandi"}, {"n": "旋律标记(516)", "v": "melody-marks"}, {"n": "Sara Blonde(324)", "v": "sara-blonde"}, {"n": "科里·蔡斯(1230)", "v": "cory-chase"}, {"n": "一分钱的理发师(1034)", "v": "penny-barber"}, {"n": "亚历克斯亚当斯(940)", "v": "alex-adams"}, {"n": "Brianna Beach(714)", "v": "brianna-beach"}, {"n": "Emma Anturin(204)", "v": "emma-anturin"}, {"n": "Kathy Lee(308)", "v": "kathy-lee"}, {"n": "艾米丽·威利斯(761)", "v": "emily-willis"}, {"n": "Danny D(1148)", "v": "danny-d"}, {"n": "Zoya Rathore(152)", "v": "zoya-rathore"}, {"n": "萊利·里德(1548)", "v": "riley-reid"}, {"n": "瓦倫蒂娜·納皮(1302)", "v": "valentina-nappi"}, {"n": "Cherie DeVille(1545)", "v": "cherie-deville"}, {"n": "Lauren Phillips(1554)", "v": "lauren-phillips"}, {"n": "阿贝拉危险(1423)", "v": "abella-danger"}, {"n": "珊妮·粱妮(136)", "v": "sunny-leone"}, {"n": "Tim Deen(901)", "v": "tim-deen"}, {"n": "Mariana Martix(450)", "v": "mariana-martix"}, {"n": "布蕾克·布洛森(660)", "v": "blake-blossom"}, {"n": "Hazel Moore(556)", "v": "hazel-moore"}, {"n": "Brandi Love(927)", "v": "brandi-love"}, {"n": "Sarah Arabic(163)", "v": "sarah-arabic"}, {"n": "Hannah Miller(229)", "v": "hannah-miller"}, {"n": "肯齐·里维斯(895)", "v": "kenzie-reeves"}, {"n": "莱安娜·洛文斯(519)", "v": "leana-lovings"}, {"n": "Jmac(2598)", "v": "jmac"}, {"n": "露露·朱(684)", "v": "lulu-chu"}, {"n": "Jordi El Nino Polla(731)", "v": "jordi-el-nino-polla"}, {"n": "塞伦·德·梅尔(798)", "v": "syren-demer"}, {"n": "莉娜·保羅(885)", "v": "lena-paul"}, {"n": "Cathy Heaven(743)", "v": "cathy-heaven"}, {"n": "Jasmine Sherni(92)", "v": "jasmine-sherni"}, {"n": "Jax Slayher(1592)", "v": "jax-slayher"}, {"n": "莱克西·洛尔(613)", "v": "lexi-lore"}, {"n": "Chanel Preston(1012)", "v": "chanel-preston"}, {"n": "Violet Myers(308)", "v": "violet-myers"}, {"n": "Ava Addams(863)", "v": "ava-addams"}, {"n": "阿比盖尔·莫里斯是(133)", "v": "abigaiil-morris"}, {"n": "玛丽斯卡十世(334)", "v": "mariska-x"}, {"n": "拉娜·羅德斯(543)", "v": "lana-rhoades"}, {"n": "Adriana Chechik(1563)", "v": "adriana-chechik"}, {"n": "迪·威廉姆斯(1096)", "v": "dee-williams"}, {"n": "瑞秋·卡瓦利(712)", "v": "rachael-cavalli"}, {"n": "莱克西-露娜(709)", "v": "lexi-luna"}, {"n": "Julia Ann(2202)", "v": "julia-ann"}, {"n": "里根福克斯(767)", "v": "reagan-foxx"}, {"n": "Sheena Ryder(724)", "v": "sheena-ryder"}] }], chans: [{ key: "chan", name: "频道", value: [{"n": "Brazzers(7191)", "v": "brazzers"}, {"n": "Team Skeet(8592)", "v": "team-skeet"}, {"n": "Love Home Porn(2895)", "v": "love-home-porn"}, {"n": "Pure Taboo(1441)", "v": "pure-taboo"}, {"n": "My pervy family(1111)", "v": "my-pervy-family"}, {"n": "Family Strokes(1516)", "v": "family-strokes"}, {"n": "BLACKED(641)", "v": "blacked-com"}, {"n": "Private Society(811)", "v": "private-society"}, {"n": "Moms Teach Sex(437)", "v": "moms-teach-sex"}, {"n": "Naughty America(3455)", "v": "naughty-america"}, {"n": "Mature NL(9242)", "v": "mature-nl"}, {"n": "Mylf(3163)", "v": "mylf"}, {"n": "NIKS INDIAN(270)", "v": "niks-indian"}, {"n": "18 Virgin Sex(579)", "v": "18-virgin-sex"}, {"n": "New Sensations(2422)", "v": "new-sensations"}, {"n": "OopsFamily(871)", "v": "oops-family"}, {"n": "Pervmom(1335)", "v": "pervmom"}, {"n": "Adult Time(2525)", "v": "adult-time"}, {"n": "EroticOnly(26882)", "v": "eroticonly"}, {"n": "Model Media Asia(1005)", "v": "modelmediaasia"}, {"n": "Family XXX(623)", "v": "family-xxx"}, {"n": "Sis Loves Me(1607)", "v": "sis-loves-me"}, {"n": "VIXEN(702)", "v": "vixen"}, {"n": "Reality Kings(7691)", "v": "reality-kings"}, {"n": "FapHouse(1238891)", "v": "faphouse"}, {"n": "Step Siblings Caught(464)", "v": "step-siblings-caught"}, {"n": "FreeUse(584)", "v": "freeuse"}, {"n": "InkaSex(492)", "v": "inkasex"}, {"n": "CzechAV(828)", "v": "czechav"}, {"n": "Scout 69(9072)", "v": "scout-69"}, {"n": "Trike Patrol(1194)", "v": "trike-patrol"}, {"n": "Touch My Wife(566)", "v": "touch-my-wife"}, {"n": "BrattySis(470)", "v": "brattysis"}, {"n": "Shop Lyfter(902)", "v": "shop-lyfter"}, {"n": "Only Tarts(981)", "v": "only-tarts"}, {"n": "VIP4K(1824)", "v": "vip4k"}, {"n": "Blacked Raw(638)", "v": "blacked-raw"}, {"n": "Mommys Boy(459)", "v": "mommys-boy"}, {"n": "Alfacontent World(19143)", "v": "alfacontent-world"}, {"n": "My Friends Hot Mom channel(710)", "v": "my-friends-hot-mom-channel"}, {"n": "Mommys Girl(2032)", "v": "mommys-girl"}, {"n": "Vintage X(2597)", "v": "vintage-x"}, {"n": "Nubile Films(1005)", "v": "nubile-films"}, {"n": "Hot Guys Fuck(585)", "v": "hot-guys-fuck"}, {"n": "My Family Pies(300)", "v": "my-family-pies"}, {"n": "Jav HD(20670)", "v": "jav-hd"}, {"n": "Tushy(730)", "v": "tushy"}, {"n": "Aunt Judys XXX(1271)", "v": "aunt-judys-xxx"}, {"n": "Lovescape(19)", "v": "lovescape"}, {"n": "Get Your Fix(6198)", "v": "get-your-fix"}, {"n": "Raptor LLC(4464)", "v": "raptor-llc"}, {"n": "Filthy Kings(1199)", "v": "filthy-kings"}, {"n": "Dad Crush(1305)", "v": "dad-crush"}, {"n": "Dogfart Network(3125)", "v": "dogfart-network"}, {"n": "Teen Fidelity(709)", "v": "teen-fidelity"}, {"n": "Fake Hub(4043)", "v": "fake-hub"}, {"n": "Oldje(919)", "v": "oldje"}, {"n": "Dorcel Club(1515)", "v": "dorcel-club"}, {"n": "TukTuk Patrol(513)", "v": "tuktuk-patrol"}, {"n": "John Tron X(937)", "v": "john-tron-x"}] }] };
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
