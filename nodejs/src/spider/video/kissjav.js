import req from '../../util/req.js';

// KissJAV (py_kissjav)
// 站点: https://kissjav.li/ (JAV/韩流/IPCAM 站，无反爬)
// 列表: GET /latest-updates/[/N/]  30 条/页
// 分类: GET /categories/{slug}/[/N/]  30 条/页
// 热门: GET /most-popular/?sort_by=video_viewed  (分页 ?page=N 形式，未实测)
// 搜索: GET /search/{kw}/[/N/]  20 条/页
// 详情: GET /video/{id}/{slug}/  解析 video_url Base64 -> mp4 直链
// 播放: get_file mp4 直链，parse:0，带 Referer

const KEY = 'py_kissjav';
const NAME = 'KissJAV';
const SITE = 'https://kissjav.li';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
const REFERER = SITE + '/';

// 分类（2026-12-06 全站核查）：站方 /categories/ 索引只有 8 个真实分类
// （ipcam/toilet 已 404 删除）；另加最新/热门/高分三榜 + 标签/播放列表两索引。
// 注：KVIP 与 Korean Porn、FC2PPV 与 JAV 在站方本身就是同一批内容
// （实测到第 100 页逐条一致），是站方重复分类，非蜘蛛问题。
const CATS = [
  { type_id: 'latest', type_name: '最新' },
  { type_id: 'popular', type_name: '热门' },
  { type_id: 'toprated', type_name: '高分' },
  { type_id: 'vip', type_name: 'KVIP' },
  { type_id: 'jvip', type_name: 'JVIP' },
  { type_id: 'korean-porn', type_name: 'Korean Porn' },
  { type_id: 'korean-bj', type_name: 'Korean BJ' },
  { type_id: 'fc2ppv', type_name: 'FC2PPV' },
  { type_id: 'jav', type_name: 'Uncensored' },
  { type_id: 'myfans', type_name: 'MyFans' },
  { type_id: 'voyeur-jp', type_name: 'VoyeurJP' },
  { type_id: 'tags', type_name: '标签' },
  { type_id: 'playlists', type_name: '播放列表' },
];
const SITE_CATS = ['vip', 'jvip', 'korean-porn', 'korean-bj', 'fc2ppv', 'jav', 'myfans', 'voyeur-jp'];
// 站方标签索引（2026-12-06 实测 23 个，站方无更多页）与播放列表索引前 3 页（48 个）
const TAGS = [["3p", "/tags/3p/"], ["asian", "/tags/asian/"], ["bbc", "/tags/bbc/"], ["big", "/tags/big/"], ["bj", "/tags/bj/"], ["blowjob", "/tags/blowjob/"], ["doggystyle", "/tags/doggystyle/"], ["girl", "/tags/girl/"], ["hong", "/tags/hong/"], ["kong", "/tags/kong/"], ["korean", "/tags/korean/"], ["model", "/tags/model/"], ["sex", "/tags/sex/"], ["tits", "/tags/tits/"], ["港女", "/tags/cf98a830d22519fedd66fbccefa117de/"], ["가슴", "/tags/7649d5656c8fd3a4dfa61219aa873989/"], ["거유", "/tags/2a71387376adbd7289d35e7955920b97/"], ["구교", "/tags/9dd35f4f823e4a7973c31d67b7d18093/"], ["다인종", "/tags/edc1a2002990c9e4a10cf94e948427a6/"], ["섹스", "/tags/6613a2b7da67e5de7f01139e767405de/"], ["오럴", "/tags/81fb5ae62d9abfb3a0533a847a20fe00/"], ["큰", "/tags/c2633baa4e9d8991c7dbbdea15cfa08d/"], ["흑인", "/tags/1f62221e2649d3a6bcc7435049687341/"]];
const PLAYLISTS = [["2025모음", "/playlists/3645/2025/"], ["selfkr", "/playlists/14810/selfkr/"], ["文明舞蹈直播回放", "/playlists/6575/558c048a4f96350ede63ada1475909e9/"], ["11111", "/playlists/2691/1111114/"], ["Ddddd", "/playlists/8073/ddddd6/"], ["국산 몰카", "/playlists/143/22ec3670f00f8cab08ad62a088b5071a/"], ["essence", "/playlists/6151/essence/"], ["暴力诱惑直播回放", "/playlists/6577/86ecc9ebcee2ba460a9d31d44db1459a/"], ["2026모음", "/playlists/10478/20262/"], ["비제이", "/playlists/601/a4f4d6066546049b338888f1185ed011/"], ["한국", "/playlists/6445/f09f971ea75ab04bb5ec265039c9be90/"], ["C2.벗방은", "/playlists/10345/5-olllll/"], ["121212", "/playlists/2928/1212122/"], ["D1.일반꼴", "/playlists/10344/4-yyyyyyy/"], ["default", "/playlists/10041/default3/"], ["12345", "/playlists/8022/1234523/"], ["jp-master", "/playlists/15637/jp-master/"], ["A2.판매은", "/playlists/10343/3-allll/"], ["D2.일반은", "/playlists/12655/13-bj2/"], ["korean", "/playlists/450/korean6/"], ["5g5y5g", "/playlists/1749/5g5y5g/"], ["000 Watch Later", "/playlists/1908/000-watch-later/"], ["Best teens", "/playlists/12088/best-asian-pussy/"], ["F1.strip", "/playlists/10359/10-stri/"], ["aaaaa", "/playlists/13871/aaaaa17/"], ["stripchat", "/playlists/17616/stripchat6/"], ["B5.인플노출", "/playlists/10347/7-omggg/"], ["spread", "/playlists/6196/spread/"], ["cosplay1", "/playlists/17033/cosplay1/"], ["Dddfff", "/playlists/6582/dddfff/"], ["띵작", "/playlists/18556/띵작/"], ["C1.벗방꼴", "/playlists/12656/1452/"], ["맛집", "/playlists/9679/05020fa21ae7a24187d0851a4601c6b1/"], ["은꼴", "/playlists/9310/97a8496e426ef097754dd71bbb96077d/"], ["视听", "/playlists/17871/视听/"], ["おきに", "/playlists/12037/b08de22053f4bd2c0be679112b622820/"], ["ㅇㄴㅇㅁㄴ", "/playlists/1036/9ef75f13169d3159ec4f732169d9a740/"], ["F5.toil", "/playlists/11534/12115/"], ["F4.y/p", "/playlists/10473/11145/"], ["01063361869", "/playlists/13995/4c54fa7a643732192e8d7a501af591ab/"], ["master", "/playlists/5672/master4/"], ["Goingmari", "/playlists/16489/goingmari/"], ["[국산] 양아치 몰카", "/playlists/916/8ed4a4892c32717ecae0296f3605ab4e/"], ["11111", "/playlists/13470/1111141/"], ["kimchi", "/playlists/1263/kimchi/"], ["BJ Dc", "/playlists/17870/bj-dc/"], ["個人撮影", "/playlists/14302/8c534efcbd6b5be8f78b817349a47a84/"], ["sexbj", "/playlists/588/sexbj/"]];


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
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}

function fixPic(u) {
  u = t(u);
  if (!u) return '';
  if (u.startsWith('//')) return 'https:' + u;
  if (u.startsWith('/')) return SITE + u;
  return u;
}

// 双通道: 先框架 req，失败再原生 fetch
async function getHtml(url) {
  const headers = {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.7',
    'Referer': REFERER,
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
  return '';
}

// 解析列表卡片: div.thumb > a[href="/video/{id}/{slug}/" title] > div.img-holder > img[data-original]
// 注意: 详情页 URL 必须带 slug (无 slug 返回 404)，故 vod_id 存完整详情 URL
function parseCards(html) {
  const out = [];
  const seen = new Set();
  const re = /<a\s[^>]*href="(https?:\/\/kissjav\.li\/video\/\d+\/[^"]*\/)"[^>]*>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const durl = m[1];
    const idm = durl.match(/\/video\/(\d+)\//);
    const vid = idm ? idm[1] : durl;
    if (seen.has(vid)) continue;
    seen.add(vid);
    const win = html.slice(m.index, m.index + 1500);
    let titleM = m[0].match(/title="([^"]*)"/);
    if (!titleM) titleM = win.match(/title="([^"]*)"/);
    const imgM = win.match(/data-original="([^"]+)"/) || win.match(/<img[^>]+src="([^"]+)"/);
    out.push({
      vod_id: durl,
      vod_name: titleM ? clean(titleM[1]) : 'KissJAV ' + vid,
      vod_pic: imgM ? fixPic(imgM[1]) : '',
      vod_remarks: '',
    });
  }
  return out;
}

// 分页：站方分页条只露 9 页窗口，旧版按最大链接号算 pagecount 会在第 9 页截断；
// 改为满页（30 条）就给下一页，滑到短页为止（实测分类至少 100 页）。
function buildList(url, page, limit) {
  limit = limit || 30;
  return getHtml(url).then(html => {
    if (!html) return { page, pagecount: page, limit, total: 0, list: [] };
    const list = parseCards(html);
    return { page, pagecount: list.length >= limit ? page + 1 : page, limit, total: list.length, list };
  });
}

function catUrl(tid, page, sort) {
  let base;
  if (tid === 'latest') base = SITE + '/latest-updates/';
  else if (tid === 'popular') base = SITE + '/most-popular/';
  else if (tid === 'toprated') base = SITE + '/top-rated/';
  else base = SITE + '/categories/' + encodeURIComponent(tid) + '/';
  if (page > 1) base += page + '/';
  if (sort && sort !== 'post_date') base += '?sort_by=' + encodeURIComponent(sort);
  return base;
}

async function init(reqIn) {
  return {};
}

async function home(reqIn) {
  const cls = CATS.map(c => ({ type_id: c.type_id, type_name: c.type_name }));
  const filters = {};
  // 站方分类真有排序子维度（实测 video_viewed/most_commented 排序真实变化）→ 筛选小卡片
  const sortGroup = [{ key: 'sort', name: '排序', value: [
    { n: '最新', v: 'post_date' }, { n: '最多观看', v: 'video_viewed' }, { n: '最多评论', v: 'most_commented' },
  ] }];
  for (const tid of SITE_CATS) filters[tid] = sortGroup;
  filters['tags'] = [{ key: 'tag', name: '标签', value: TAGS.map(x => ({ n: x[0], v: x[1] })) }];
  filters['playlists'] = [{ key: 'playlist', name: '播放列表', value: PLAYLISTS.map(x => ({ n: x[0], v: x[1] })) }];
  return { class: cls, filters, list: [] };
}

async function homeVod(reqIn) {
  const html = await getHtml(SITE + '/latest-updates/');
  return { list: parseCards(html) };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = t(body.tid || body.id) || 'latest';
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const f = body.filters || body.extend || {};
  if (tid === 'tags') {
    const tag = t(f.tag) || '/tags/korean/';
    const base = SITE + tag;
    const url = page > 1 ? base + page + '/' : base;
    return buildList(url, page, 30);
  }
  if (tid === 'playlists') {
    const pl = t(f.playlist) || PLAYLISTS[0][1];
    return buildList(SITE + pl, 1, 30);
  }
  const sort = SITE_CATS.includes(tid) ? t(f.sort) : '';
  return buildList(catUrl(tid, page, sort), page, 30);
}

// 从详情页提取 video_url Base64 并解码
function extractMp4(html) {
  const m = html.match(/video_url:\s*'([A-Za-z0-9+/=]+)'/);
  if (!m) return '';
  try {
    const dec = Buffer.from(m[1], 'base64').toString('utf-8');
    if (/^https?:\/\//.test(dec)) return dec;
  } catch (e) { /* ignore */ }
  return '';
}

async function detail(reqIn) {
  const body = reqIn?.body || {};
  let id = t(body.id);
  if (!id) return { list: [] };
  // vod_id 为完整详情 URL (必须带 slug)
  const durl = /^https?:\/\//.test(id) ? id : (SITE + '/video/' + id.replace(/\D/g, '') + '/');
  const vidm = durl.match(/\/video\/(\d+)\//);
  const vid = vidm ? vidm[1] : id;

  const html = await getHtml(durl);
  if (!html) return { list: [] };

  let titleM = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  const name = titleM ? clean(titleM[1]) : 'KissJAV ' + vid;

  let pic = '';
  const picM = html.match(/<meta property="og:image" content="([^"]+)"/);
  if (picM) pic = fixPic(picM[1]);

  let remarks = '';
  const durM = html.match(/itemprop="duration"[^>]*content="PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?"/);
  if (durM) {
    const h = durM[1] ? parseInt(durM[1], 10) : 0;
    const mi = durM[2] ? parseInt(durM[2], 10) : 0;
    const se = durM[3] ? parseInt(durM[3], 10) : 0;
    remarks = h ? `${h}:${String(mi).padStart(2, '0')}:${String(se).padStart(2, '0')}` : `${mi}:${String(se).padStart(2, '0')}`;
  }

  const mp4 = extractMp4(html);
  const flags = mp4 ? ['MP4'] : ['KissJAV'];
  const urls = [`${remarks || '正片'}$${durl}`];

  // 站方详情带 video_categories（如 'FC2PPV, JAV'），作分类显示（站方无 tags/models 数据）
  const vcM = html.match(/video_categories:\s*'([^']*)'/);
  const vodClass = vcM ? vcM[1].split(',').map(x => x.trim()).filter(Boolean).join(' / ') : '';

  return {
    list: [{
      vod_id: durl,
      vod_name: name,
      vod_pic: pic,
      vod_remarks: remarks,
      vod_class: vodClass,
      vod_content: name,
      vod_play_from: flags.join('$$$'),
      vod_play_url: urls.join('$$$'),
    }],
  };
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = t(body.id);
  if (!id) return { parse: 0, url: '' };
  // id 可能是 "正片$https://..." 形式，取 $ 后面的完整 URL
  if (id.includes('$')) id = id.split('$').pop().trim();
  const durl = /^https?:\/\//.test(id) ? id : (SITE + '/video/' + id.replace(/\D/g, '') + '/');
  // 实时请求详情页解析 Base64 (token 可能变化，禁用缓存)
  const html = await getHtml(durl);
  if (!html) return { parse: 0, url: '' };
  const mp4 = extractMp4(html);
  if (!mp4) return { parse: 0, url: '' };
  return {
    parse: 0,
    url: mp4,
    header: { 'User-Agent': UA, 'Referer': REFERER },
  };
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = t(body.wd);
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page, pagecount: page, limit: 20, total: 0, list: [] };
  let url = SITE + '/search/' + encodeURIComponent(wd) + '/';
  if (page > 1) url += page + '/';
  return buildList(url, page, 20);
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
