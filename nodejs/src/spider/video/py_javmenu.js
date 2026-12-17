import req from '../../util/req.js';

// JavMenu (py_javmenu) — javmenu.com/zh（JAV 资料库站）
// 2026-12-08 新增：分类 有码/无码/减码（薄马赛克）/FC2/欧美/动漫/中文，有码/无码带站方
// 题材筛选卡（filter 页 7/4 组 genre 快照）；详情多线路 data-m3u8 解析真实档位；字幕聚合已挂。

const SITE = 'https://javmenu.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';

// 2026-12-08 用户令：减码放第二位；巨尻/大屁股/巨乳紧随其后；其余按站方真 genre 增补
// （巨尻=巨大屁股131、大屁股=屁股57、巨乳17、无码流出345、无码破解1533、中出18、素人338
// 均为 censored genre 页；熟女619/人妻637/美乳621 为 uncensored genre 页，均已逐个验有内容）。
const GENRE_CLASSES = {
  rm: '/zh/censored/genre/83',
  juyao: '/zh/censored/genre/131',
  dpg: '/zh/censored/genre/57',
  juru: '/zh/censored/genre/17',
  leak: '/zh/censored/genre/345',
  dec: '/zh/censored/genre/1533',
  nakadashi: '/zh/censored/genre/18',
  jukujo: '/zh/uncensored/genre/619',
  hitoduma: '/zh/uncensored/genre/637',
  shirouto: '/zh/censored/genre/338',
  meiru: '/zh/uncensored/genre/621',
};
const CLASSES = [
  { type_id: 'latest', type_name: '最新' },
  { type_id: 'rm', type_name: '减码' },
  { type_id: 'leak', type_name: '无码流出' },
  { type_id: 'dec', type_name: '无码破解' },
  { type_id: 'juyao', type_name: '巨尻' },
  { type_id: 'dpg', type_name: '大屁股' },
  { type_id: 'juru', type_name: '巨乳' },
  { type_id: 'nakadashi', type_name: '中出' },
  { type_id: 'jukujo', type_name: '熟女' },
  { type_id: 'hitoduma', type_name: '人妻' },
  { type_id: 'shirouto', type_name: '素人' },
  { type_id: 'meiru', type_name: '美乳' },
  { type_id: 'censored', type_name: '有码' },
  { type_id: 'uncensored', type_name: '无码' },
  { type_id: 'fc2', type_name: 'FC2' },
  { type_id: 'western', type_name: '欧美' },
  { type_id: 'hanime', type_name: '动漫' },
  { type_id: 'chinese', type_name: '中文' },
];

function t(v) { return String(v == null ? '' : v).trim(); }
function clean(s) {
  return t(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}
async function fetchOnce(url, referer, jinaHtml) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: 25000, responseType: 'text' });
  return typeof r === 'string' ? r : String((r && r.data) || '');
}
async function fetchParsed(url, parser) {
  const legs = [
    () => fetchOnce(url, SITE + '/zh'),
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
  const blocks = html.split(/video-list-item/).slice(1);
  for (const b of blocks) {
    const um = b.match(/href="https:\/\/javmenu\.com\/zh\/([A-Za-z0-9][A-Za-z0-9_-]*[A-Za-z0-9])"/);
    if (!um) continue;
    const code = um[1];
    if (/^(censored|uncensored|western|fc2|hanime|chinese|rank|filter|search|actor|genre|director|series|games|online)$/i.test(code)) continue;
    const id = SITE + '/zh/' + code;
    if (seen[id]) continue;
    let title = clean((b.match(/card-text[^>]*title="([^"]+)"/) || [])[1] || '');
    if (!title) {
      const alt = clean((b.match(/alt="([^"]+)"/) || [])[1] || '');
      if (alt && alt !== 'watermark') title = alt.replace(/\s*-\s*JAV目录大全javmenu\.com\s*$/, '');
    }
    if (!title) title = clean((b.match(/card-title[^>]*>([\s\S]*?)<\/h5>/) || [])[1] || code);
    let pic = (b.match(/data-src="(https:[^"]+)"/) || [])[1] || (b.match(/<img[^>]+src="(https:[^"]+)"/) || [])[1] || '';
    // 2026-12-10：封面宿主是 7+ 个轮换临时域名（pp2.xbp261111.top、666.9989641.xyz、
    // c0.jdbstatic.com 等），手机图片加载器直连部分失败/超时；一律走 dfetch mode=img 代理（2026-12-17：dfetch mode=img 对封面宿主回 400 bad u 全白，改走 dfetch）
    // （透传二进制与 Content-Type，v16 已验真 JPEG）。站方 no_preview.png 占位图置空。
    if (/no_preview\.png/i.test(pic)) pic = '';
    else if (pic) pic = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=img&u=' + encodeURIComponent(pic);
    seen[id] = true;
    list.push({ vod_id: id, vod_name: title, vod_pic: pic, vod_remarks: code });
  }
  return list;
}
function parsePagecount(html) {
  const pages = [...html.matchAll(/\?page=(\d+)/g)].map((m) => parseInt(m[1], 10));
  return pages.length ? Math.max(...pages) : 1;
}
async function masterLines(masterUrl, referer) {
  const out = [];
  try {
    let mt = await fetchOnce(masterUrl, referer);
    if (!mt || mt.indexOf('#EXTM3U') < 0) mt = await fetchOnce(DFETCH + encodeURIComponent(masterUrl), '');
    if (!mt || mt.indexOf('#EXTM3U') < 0) return out;
    const ml = mt.split('\n');
    for (let i = 0; i < ml.length; i++) {
      const mm = ml[i].match(/RESOLUTION=(\d+)x(\d+)/i);
      const bw = ml[i].match(/BANDWIDTH=(\d+)/i);
      const nl = t(ml[i + 1] || '');
      if (nl && nl.charAt(0) !== '#') {
        out.push({ h: mm ? parseInt(mm[2], 10) : 0, bw: bw ? parseInt(bw[1], 10) : 0, url: new URL(nl, masterUrl).href });
      }
    }
    if (!out.length) out.push({ h: 0, bw: 0, url: masterUrl });
  } catch (e) { /* 落空 */ }
  return out;
}
const mintCache = new Map();
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const html = await fetchParsed(durl, (h) => (h.indexOf('data-m3u8') >= 0 || h.indexOf('og:title') >= 0 ? h : null));
  if (!html) return null;
  const title = clean((html.match(/<title>([^<]+)/) || [])[1] || 'JavMenu').replace(/\s*\|\s*世界上最齐全的日本AV资料库.*$/, '');
  // 2026-12-10：详情海报同走 dfetch mode=img 代理（2026-12-17：dfetch mode=img 对封面宿主回 400 bad u 全白，改走 dfetch）（与列表封面同因）；no_preview 置空。
  let pic = (html.match(/poster="([^"]+)"/) || [])[1] || (html.match(/og:image" content="([^"]+)"/) || [])[1] || '';
  if (/no_preview\.png/i.test(pic)) pic = '';
  else if (pic) pic = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?mode=img&u=' + encodeURIComponent(pic);
  const masters = [...new Set([...html.matchAll(/data-m3u8="([^"]+)"/g)].map((m) => m[1]))];
  const allVars = [];
  for (const mu of masters.slice(0, 3)) {
    const vars = await masterLines(mu, durl);
    for (const v of vars) allVars.push(v);
  }
  allVars.sort((a, b) => (b.h - a.h) || (b.bw - a.bw));
  const lines = [];
  const perH = {};
  for (const v of allVars) {
    const label0 = v.h ? v.h + 'p' : 'HLS';
    perH[label0] = (perH[label0] || 0) + 1;
    if (perH[label0] > 2) continue;
    lines.push([perH[label0] > 1 ? label0 + '·线' + perH[label0] : label0, v.url]);
  }
  const hi = lines.filter((l) => parseInt(l[0], 10) >= 720);
  const useLines = hi.length ? hi : lines.slice(0, 1);
  const out = { title, pic, lines: useLines };
  mintCache.set(durl, { ts: Date.now(), out });
  return out;
}
function subAttachLines(lines, durl, title) {
  const vod = { vod_id: durl, vod_name: title, vod_play_url: lines.map((l) => l[0] + '$' + l[1]).join('$$$') };
  subRegister([durl], vod);
  return lines;
}

export default function createSpider() {
  return {
    meta: { key: 'py_javmenu', name: 'JavMenu', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => ({ class: CLASSES, filters: FILTERS }));
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const extend = body.filters || body.extend || {};
        let url;
        if (id === 'latest') url = SITE + '/zh' + (page > 1 ? '?page=' + page : '');
        else if (GENRE_CLASSES[id]) url = SITE + GENRE_CLASSES[id] + '?page=' + page;
        else {
          const gid = t(extend.genre || '');
          url = gid
            ? SITE + '/zh/' + id + '/genre/' + gid + '?page=' + page
            : SITE + '/zh/' + id + '?page=' + page;
        }
        const parsed = await fetchParsed(url, (h) => {
          const cards = parseCards(h);
          return cards.length ? { cards, pc: parsePagecount(h) } : null;
        });
        const list = (parsed && parsed.cards) || [];
        return { page, pagecount: parsed ? Math.max(parsed.pc, page) : page, limit: 48, total: 48, list };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info) {
          return { list: [{ vod_id: durl, vod_name: 'JavMenu', vod_play_from: '', vod_play_url: '' }] };
        }
        const lines = info.lines.length ? subAttachLines(info.lines, durl, info.title) : [];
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
        const header = { 'User-Agent': UA, Referer: SITE + '/zh' };
        if (/\.m3u8/.test(id)) {
          const subsP = subSearchAll(id).catch(() => []);
          return subAttach({ parse: 0, url: id, header }, subsP);
        }
        return { parse: 1, url: id, header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 48, total: 0, list: [] };
        const url = SITE + '/zh/search?wd=' + encodeURIComponent(wd) + '&page=' + page;
        const parsed = await fetchParsed(url, (h) => {
          const cards = parseCards(h);
          return cards.length ? { cards, pc: parsePagecount(h) } : null;
        });
        const list = (parsed && parsed.cards) || [];
        return { page, pagecount: parsed ? Math.max(parsed.pc, page) : page, limit: 48, total: 48, list };
      });
    },
  };
}

const FILTERS = {
  censored: [{"key":"genre","name":"主题","value":[{"n":"其他恋物癖","v":"2"},{"n":"处女","v":"7"},{"n":"性爱","v":"13"},{"n":"淫乱，真实","v":"23"},{"n":"学校作品","v":"33"},{"n":"妄想","v":"34"},{"n":"出轨","v":"51"},{"n":"强奸","v":"52"},{"n":"乱伦","v":"54"},{"n":"温泉","v":"56"},{"n":"M男","v":"63"},{"n":"女同性恋","v":"64"},{"n":"跳舞","v":"75"},{"n":"企画","v":"86"},{"n":"恋物癖","v":"103"},{"n":"恋腿癖","v":"107"},{"n":"恋乳癖","v":"109"},{"n":"恶作剧","v":"111"},{"n":"猎艳","v":"112"},{"n":"运动","v":"128"},{"n":"倒追","v":"130"},{"n":"女同接吻","v":"132"},{"n":"美容院","v":"135"},{"n":"偷窥","v":"145"},{"n":"奴隶","v":"149"},{"n":"白天出轨","v":"157"},{"n":"流汗","v":"160"},{"n":"性骚扰","v":"162"},{"n":"洗澡","v":"165"},{"n":"情侣","v":"173"},{"n":"烂醉如泥的","v":"184"},{"n":"魔鬼系","v":"185"},{"n":"处男","v":"187"},{"n":"残忍画面","v":"196"},{"n":"性感的","v":"200"},{"n":"晒黑","v":"206"},{"n":"双性人","v":"211"},{"n":"全裸","v":"218"},{"n":"正太控","v":"221"},{"n":"触手","v":"234"},{"n":"正常","v":"243"},{"n":"奇异的","v":"244"},{"n":"蛮横娇羞","v":"249"},{"n":"男同性恋","v":"277"},{"n":"韩国","v":"291"},{"n":"偷窥","v":"293"},{"n":"形象俱乐部","v":"300"},{"n":"友谊","v":"305"},{"n":"亚洲","v":"316"},{"n":"暗黑系","v":"318"},{"n":"天赋","v":"323"},{"n":"被外国人干","v":"343"},{"n":"刺青纹身","v":"344"},{"n":"性转换·女体化","v":"1544"},{"n":"黑白配","v":"1547"},{"n":"运动","v":"1555"},{"n":"绝顶高潮","v":"1557"},{"n":"纯欲","v":"1568"}]},{"key":"genre","name":"角色","value":[{"n":"高中女生","v":"1"},{"n":"美少女","v":"5"},{"n":"白人","v":"6"},{"n":"婆婆","v":"16"},{"n":"已婚妇女","v":"20"},{"n":"艺人","v":"27"},{"n":"女大学生","v":"30"},{"n":"偶像","v":"32"},{"n":"姐姐","v":"44"},{"n":"各种职业","v":"47"},{"n":"荡妇","v":"48"},{"n":"母亲","v":"55"},{"n":"女生","v":"67"},{"n":"妓女","v":"70"},{"n":"明星脸","v":"82"},{"n":"新娘，年轻妻子","v":"101"},{"n":"大小姐","v":"105"},{"n":"秘书","v":"108"},{"n":"护士","v":"115"},{"n":"角色扮演者","v":"118"},{"n":"赛车女郎","v":"133"},{"n":"家教","v":"136"},{"n":"黑人演员","v":"137"},{"n":"妹妹","v":"139"},{"n":"寡妇","v":"140"},{"n":"女医生","v":"142"},{"n":"老板娘，女主人","v":"144"},{"n":"女主播","v":"153"},{"n":"女教师","v":"158"},{"n":"其他学生","v":"163"},{"n":"模特儿","v":"169"},{"n":"格斗家","v":"172"},{"n":"展场女孩","v":"188"},{"n":"礼仪小姐","v":"190"},{"n":"女检察官","v":"201"},{"n":"讲师","v":"204"},{"n":"服务生","v":"224"},{"n":"伴侣","v":"233"},{"n":"车掌小姐","v":"237"},{"n":"女儿","v":"245"},{"n":"年轻女孩","v":"246"},{"n":"公主","v":"264"},{"n":"童年朋友","v":"265"},{"n":"飞特族","v":"274"},{"n":"亚洲女演员","v":"282"},{"n":"痴汉","v":"341"},{"n":"妈妈的朋友","v":"1553"},{"n":"老年男性","v":"1567"},{"n":"养女","v":"1569"}]},{"key":"genre","name":"服装","value":[{"n":"眼镜","v":"3"},{"n":"制服外套","v":"4"},{"n":"角色扮演","v":"43"},{"n":"内衣","v":"49"},{"n":"制服","v":"58"},{"n":"水手服","v":"78"},{"n":"泳装","v":"84"},{"n":"裸体围裙","v":"89"},{"n":"和服，丧服","v":"95"},{"n":"女忍者","v":"96"},{"n":"身体意识","v":"99"},{"n":"连裤袜","v":"106"},{"n":"女佣","v":"113"},{"n":"OL","v":"114"},{"n":"猫耳女","v":"116"},{"n":"内衣","v":"125"},{"n":"学校泳装","v":"126"},{"n":"运动短裤","v":"127"},{"n":"迷你裙","v":"129"},{"n":"浴衣","v":"143"},{"n":"女战士","v":"151"},{"n":"校服","v":"154"},{"n":"猥亵穿着","v":"156"},{"n":"紧身衣","v":"177"},{"n":"娃娃","v":"181"},{"n":"萝莉角色扮演","v":"182"},{"n":"女装人妖","v":"192"},{"n":"过膝袜","v":"198"},{"n":"泡泡袜","v":"199"},{"n":"空中小姐","v":"203"},{"n":"旗袍","v":"207"},{"n":"兔女郎","v":"216"},{"n":"女祭司","v":"223"},{"n":"动画人物","v":"230"},{"n":"迷你裙警察","v":"248"},{"n":"修女","v":"270"},{"n":"COSPLAY服饰","v":"297"},{"n":"靴子","v":"1541"},{"n":"高跟鞋","v":"1546"}]},{"key":"genre","name":"体型","value":[{"n":"成熟的女人","v":"15"},{"n":"巨乳","v":"17"},{"n":"萝莉塔","v":"19"},{"n":"无毛","v":"22"},{"n":"屁股","v":"57"},{"n":"高","v":"62"},{"n":"苗条","v":"65"},{"n":"乳房","v":"91"},{"n":"孕妇","v":"92"},{"n":"巨大阴茎","v":"98"},{"n":"胖女人","v":"104"},{"n":"巨大屁股","v":"131"},{"n":"瘦小身型","v":"134"},{"n":"平胸","v":"146"},{"n":"变性者","v":"147"},{"n":"肌肉","v":"166"},{"n":"超乳","v":"217"},{"n":"素人","v":"338"},{"n":"美脚","v":"339"},{"n":"多毛","v":"1564"}]},{"key":"genre","name":"行爲","value":[{"n":"乳交","v":"14"},{"n":"中出","v":"18"},{"n":"多P","v":"24"},{"n":"69","v":"25"},{"n":"淫语","v":"36"},{"n":"女上位","v":"37"},{"n":"自慰","v":"38"},{"n":"放尿","v":"42"},{"n":"颜射","v":"46"},{"n":"足交","v":"61"},{"n":"潮吹","v":"68"},{"n":"按摩","v":"69"},{"n":"口交","v":"72"},{"n":"舔阴","v":"73"},{"n":"肛交","v":"74"},{"n":"手指插入","v":"77"},{"n":"吞精","v":"81"},{"n":"母乳","v":"100"},{"n":"手淫","v":"102"},{"n":"滥交","v":"110"},{"n":"深喉","v":"123"},{"n":"接吻","v":"124"},{"n":"拳交","v":"141"},{"n":"饮尿","v":"195"},{"n":"骑乗位","v":"197"},{"n":"排便","v":"202"},{"n":"食粪","v":"209"},{"n":"剃毛","v":"340"},{"n":"二穴同时挿入","v":"342"},{"n":"两男一女","v":"1538"},{"n":"两女一男","v":"1539"},{"n":"两男两女","v":"1540"},{"n":"打屁股","v":"1551"},{"n":"瑜伽·健身","v":"1556"},{"n":"后入","v":"1565"},{"n":"不穿胸罩","v":"1566"}]},{"key":"genre","name":"玩法","value":[{"n":"凌辱","v":"21"},{"n":"捆绑","v":"29"},{"n":"紧缚","v":"31"},{"n":"跳蛋","v":"39"},{"n":"轮奸","v":"41"},{"n":"玩具","v":"50"},{"n":"监禁","v":"53"},{"n":"SM","v":"60"},{"n":"户外","v":"66"},{"n":"乳液","v":"71"},{"n":"按摩棒","v":"76"},{"n":"羞耻","v":"79"},{"n":"女优按摩棒","v":"90"},{"n":"拘束","v":"93"},{"n":"调教","v":"94"},{"n":"插入异物","v":"120"},{"n":"灌肠","v":"138"},{"n":"药物","v":"155"},{"n":"露出","v":"159"},{"n":"立即口交","v":"170"},{"n":"汽车性爱","v":"171"},{"n":"催眠","v":"176"},{"n":"鸭嘴","v":"179"},{"n":"粪便","v":"180"},{"n":"脱衣","v":"225"},{"n":"子宫颈","v":"232"},{"n":"导尿","v":"315"},{"n":"蒙面・面罩","v":"346"},{"n":"无码破解","v":"1533"},{"n":"假阳具","v":"1548"},{"n":"鼻钩","v":"1550"}]},{"key":"genre","name":"类别","value":[{"n":"精选，综合","v":"8"},{"n":"国外进口","v":"9"},{"n":"4小时以上作品","v":"10"},{"n":"戏剧","v":"11"},{"n":"成人电影","v":"12"},{"n":"介绍影片","v":"26"},{"n":"第一人称摄影","v":"45"},{"n":"首次亮相","v":"80"},{"n":"薄马赛克","v":"83"},{"n":"数位马赛克","v":"85"},{"n":"投稿","v":"87"},{"n":"业余","v":"88"},{"n":"纪录片","v":"97"},{"n":"去背影片","v":"117"},{"n":"独立制作","v":"121"},{"n":"主观视角","v":"148"},{"n":"战斗行动","v":"150"},{"n":"特效","v":"152"},{"n":"16小时以上作品","v":"161"},{"n":"故事集","v":"164"},{"n":"局部特写","v":"168"},{"n":"经典","v":"175"},{"n":"恋爱","v":"178"},{"n":"重印版","v":"189"},{"n":"历史剧","v":"191"},{"n":"写真偶像","v":"194"},{"n":"VR","v":"212"},{"n":"感谢祭","v":"213"},{"n":"3D","v":"227"},{"n":"给女性观众","v":"236"},{"n":"访问","v":"242"},{"n":"教学","v":"250"},{"n":"恐怖","v":"253"},{"n":"西洋片","v":"254"},{"n":"科幻","v":"266"},{"n":"行动","v":"267"},{"n":"综合短篇","v":"271"},{"n":"滑稽模仿","v":"273"},{"n":"男性","v":"280"},{"n":"冒险","v":"284"},{"n":"模拟","v":"285"},{"n":"爱好，文化","v":"292"},{"n":"悬疑","v":"296"},{"n":"R-15","v":"311"},{"n":"美少女电影","v":"312"},{"n":"感官作品","v":"314"},{"n":"触摸打字","v":"325"},{"n":"素人作品","v":"330"},{"n":"HDTV","v":"335"},{"n":"无码流出","v":"345"},{"n":"4K","v":"347"},{"n":"原作改编","v":"1535"},{"n":"单体作品","v":"1552"},{"n":"共演","v":"1554"}]}],
  uncensored: [{"key":"genre","name":"角色","value":[{"n":"二穴同插","v":"503"},{"n":"轮奸","v":"514"},{"n":"女同性恋","v":"525"},{"n":"无套内射","v":"536"},{"n":"69","v":"541"},{"n":"滥交","v":"542"},{"n":"玩具","v":"543"},{"n":"偷窥","v":"544"},{"n":"旅行","v":"545"},{"n":"捆绑","v":"546"},{"n":"按摩","v":"547"},{"n":"其他","v":"548"},{"n":"口爆","v":"549"},{"n":"尿失禁","v":"552"},{"n":"恋物癖","v":"555"},{"n":"乳液","v":"556"},{"n":"与外国人玩","v":"559"},{"n":"立即口交","v":"560"},{"n":"1v1性交","v":"561"},{"n":"淫荡手淫","v":"562"},{"n":"深喉","v":"563"},{"n":"淋浴沐浴","v":"564"},{"n":"M字开腿","v":"565"},{"n":"淫语","v":"566"},{"n":"打手枪","v":"567"},{"n":"足交","v":"568"},{"n":"泡泡浴","v":"569"},{"n":"跳舞","v":"570"},{"n":"背后插入","v":"571"},{"n":"搭讪","v":"572"},{"n":"潮吹","v":"573"},{"n":"妊娠","v":"576"},{"n":"3P","v":"577"},{"n":"迷你裙","v":"578"},{"n":"性奴","v":"579"},{"n":"首次亮相","v":"580"},{"n":"左右口交","v":"581"},{"n":"奥斯曼株式会社","v":"582"},{"n":"女体料理","v":"583"},{"n":"龟甲捆绑","v":"584"},{"n":"颜射","v":"585"},{"n":"站立性交","v":"586"},{"n":"骑乘位","v":"587"},{"n":"背部骑乘位","v":"588"},{"n":"车站性交","v":"589"},{"n":"乳交","v":"590"},{"n":"粉红","v":"591"},{"n":"跳","v":"592"},{"n":"口塞","v":"593"},{"n":"轮奸","v":"594"},{"n":"第一人称视角(POV)","v":"595"},{"n":"口爆/吞精","v":"596"},{"n":"浪叫","v":"597"},{"n":"肛交","v":"598"},{"n":"户外","v":"599"},{"n":"露出","v":"600"},{"n":"公共场所","v":"601"},{"n":"出轨","v":"602"},{"n":"乱伦","v":"603"},{"n":"汽车性爱","v":"604"},{"n":"电车痴汉","v":"605"},{"n":"南国度假地","v":"606"},{"n":"肛交","v":"607"},{"n":"在他人面前","v":"608"},{"n":"假阳具","v":"611"},{"n":"颜面骑乘","v":"612"},{"n":"立即骑乘","v":"613"},{"n":"口交","v":"614"},{"n":"腔镜","v":"615"},{"n":"束缚","v":"618"},{"n":"颜射","v":"629"},{"n":"中出","v":"640"},{"n":"母乳","v":"1536"},{"n":"舔","v":"1542"},{"n":"骑乘位","v":"1562"}]},{"key":"genre","name":"服装","value":[{"n":"女学生","v":"553"},{"n":"姐姐","v":"554"},{"n":"女大学生","v":"557"},{"n":"单纯","v":"574"},{"n":"幼妻","v":"575"},{"n":"M男","v":"609"},{"n":"痴女与M男","v":"610"},{"n":"巨乳爆乳","v":"616"},{"n":"和服","v":"617"},{"n":"熟女","v":"619"},{"n":"美少女","v":"620"},{"n":"美乳","v":"621"},{"n":"痴女","v":"622"},{"n":"白虎","v":"623"},{"n":"美女","v":"624"},{"n":"晒黑","v":"625"},{"n":"苗条","v":"626"},{"n":"贫乳","v":"627"},{"n":"太太","v":"628"},{"n":"卷发","v":"630"},{"n":"美脚","v":"631"},{"n":"漂亮屁股","v":"632"},{"n":"眼镜娘","v":"633"},{"n":"美穴","v":"634"},{"n":"淫乱S女","v":"635"},{"n":"M女","v":"636"},{"n":"人妻","v":"637"},{"n":"素人","v":"638"},{"n":"辣妹","v":"639"},{"n":"精致身材","v":"641"},{"n":"混血美女","v":"642"},{"n":"高挑身材","v":"643"},{"n":"短发","v":"644"},{"n":"变性人","v":"645"},{"n":"肉肉女","v":"646"}]},{"key":"genre","name":"其他","value":[{"n":"女佣","v":"504"},{"n":"婚纱礼服","v":"505"},{"n":"泳装","v":"506"},{"n":"女医生","v":"507"},{"n":"湿透","v":"508"},{"n":"雪白皮肤","v":"509"},{"n":"渔网裤袜","v":"510"},{"n":"播音员","v":"511"},{"n":"萝莉","v":"512"},{"n":"西方时","v":"513"},{"n":"女主角","v":"515"},{"n":"运动装","v":"516"},{"n":"女教师","v":"517"},{"n":"比基尼","v":"518"},{"n":"家庭教师","v":"519"},{"n":"空姐","v":"520"},{"n":"体育Cosplay","v":"521"},{"n":"女子高生制服","v":"550"},{"n":"学校泳装","v":"551"},{"n":"连裤袜","v":"558"},{"n":"角色扮演","v":"647"},{"n":"制服","v":"648"},{"n":"OL","v":"649"},{"n":"护士","v":"650"},{"n":"高跟鞋","v":"1543"},{"n":"人气标题","v":"522"},{"n":"恶搞","v":"523"},{"n":"戏剧","v":"524"},{"n":"店长推荐","v":"526"},{"n":"知名女优","v":"527"},{"n":"最新影片","v":"528"},{"n":"动漫","v":"529"},{"n":"独占影片","v":"530"},{"n":"复古","v":"531"},{"n":"金发","v":"532"},{"n":"写真","v":"533"},{"n":"正在上映","v":"534"},{"n":"怀旧","v":"535"},{"n":"精品收藏","v":"537"},{"n":"DVD已售罄","v":"538"},{"n":"周排名第一的作品","v":"539"},{"n":"2018畅销Top100","v":"540"}]}]
};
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
