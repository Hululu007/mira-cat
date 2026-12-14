// 123AV（123av.com）— 作者：lai
// 全分类：新发布/热门/最近更新/有码/无码/无码流出/Jable/全部观看 + 类别(全量筛选)/女演员(索引夹)/制作商(全量筛选)/系列(索引夹)
// 详情带演员/类别/制作商/日期/时长；播放现解析（embed /stream），多集逐集解析
import req from '../../util/req.js';

const KEY = 'py_av123';
const NAME = '123AV';
const HOST = 'https://123av.com';
const LANG = 'cn';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
const PAGE_SIZE = 20;

function t(v) {
  return String(v == null ? '' : v).trim();
}

function headers() {
  return {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Referer': HOST + '/' + LANG + '/',
  };
}

async function fetchHtml(path) {
  const url = path.startsWith('http') ? path : HOST + path;
  const { data } = await req.get(url, { headers: headers(), timeout: 20000 });
  return String(data || '');
}

function cfBlocked(html) {
  return html.indexOf('Just a moment') >= 0 || html.indexOf('cf-browser-verification') >= 0;
}

function hiResCover(url) {
  url = t(url);
  if (!url) return '';
  return url.replace(/\/(?:s360|s1080)\//, '/s500/');
}

// 从 REX parseList 移植：card__link + 标题，往前找 card__img 封面，card__dur 时长
function parseList(html) {
  const items = [];
  const seen = {};
  const re = /<a class="card__link" href="(\/(?:cn|en)\/v\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const link = m[1];
    if (seen[link]) continue;
    seen[link] = 1;
    let title = t(m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' '));
    if (!title) title = link.split('/').pop();

    let pic = '';
    let dur = '';
    const windowStart = Math.max(0, m.index - 1200);
    const chunk = html.slice(windowStart, m.index + 20);
    const im = chunk.match(
      /class="card__img"[^>]+src="([^"]+)"|src="([^"]+)"[^>]+class="card__img"/
    );
    if (im) pic = im[1] || im[2] || '';
    if (!pic) {
      const im2 = chunk.match(
        /(?:src|data-src)="(https?:\/\/[^"]+\/(?:s360|s500|s1080)\/[^"]+)"/i
      );
      if (im2) pic = im2[1];
    }
    const dm = chunk.match(/class="card__dur"[^>]*>([^<]+)</);
    if (dm) dur = t(dm[1]);

    items.push({
      vod_id: 'javxx:' + link,
      vod_name: title,
      vod_pic: hiResCover(pic),
      vod_remarks: dur,
    });
  }

  // 兜底：只有封面链接
  if (!items.length) {
    const re2 = /href="(\/(?:cn|en)\/v\/[^"]+)"[\s\S]{0,400}?class="card__img"[^>]+src="([^"]+)"/gi;
    while ((m = re2.exec(html))) {
      if (seen[m[1]]) continue;
      seen[m[1]] = 1;
      items.push({
        vod_id: 'javxx:' + m[1],
        vod_name: m[1].split('/').pop(),
        vod_pic: hiResCover(m[2]),
        vod_remarks: '',
      });
    }
  }
  // 再兜底：card__cover href
  if (!items.length) {
    const re3 = /class="card__cover"[^>]*href="(\/(?:cn|en)\/v\/[^"]+)"[\s\S]{0,500}?class="card__img"[^>]+src="([^"]+)"/gi;
    while ((m = re3.exec(html))) {
      if (seen[m[1]]) continue;
      seen[m[1]] = 1;
      items.push({
        vod_id: 'javxx:' + m[1],
        vod_name: m[1].split('/').pop(),
        vod_pic: hiResCover(m[2]),
        vod_remarks: '',
      });
    }
  }
  return items;
}

function unescapeJsonish(s) {
  s = String(s || '');
  s = s.replace(/\\u0022/g, '"').replace(/\\u0027/g, "'");
  s = s.replace(/\\u003c/gi, '<').replace(/\\u003e/gi, '>');
  let prev;
  do {
    prev = s;
    s = s.replace(/\\\//g, '/');
  } while (s !== prev);
  return s;
}

function extractEmbeds(html) {
  const embeds = [];
  const m = html.match(/player\(\s*JSON\.parse\(\s*(['"])([\s\S]*?)\1\s*\)/);
  if (m) {
    const s = unescapeJsonish(m[2]);
    try {
      const arr = JSON.parse(s);
      if (Array.isArray(arr)) {
        arr.forEach((it) => {
          if (it && it.url) {
            const u = unescapeJsonish(String(it.url));
            let nm = t(it.name);
            if (!nm || /^\d+$/.test(nm)) nm = '线路' + (embeds.length + 1);
            embeds.push({ name: nm, url: u });
          }
        });
      }
    } catch (e) {}
  }
  if (!embeds.length) {
    const em2 = html.match(/https?:\/\/[^"'\\\s]+\/e\/[A-Za-z0-9]+/g) || [];
    em2.forEach((u, i) => {
      embeds.push({ name: '线路' + (i + 1), url: unescapeJsonish(u) });
    });
  }
  return embeds;
}

function playHeadersForEmbed(embedUrl) {
  embedUrl = t(embedUrl);
  let origin = 'https://jav-master-52.site';
  const m = embedUrl.match(/^(https?:\/\/[^/]+)/);
  if (m) origin = m[1];
  return {
    'User-Agent': UA,
    'Referer': origin + '/',
    'Origin': origin,
    'Accept': '*/*',
  };
}

async function resolveStream(embedUrl) {
  embedUrl = t(embedUrl);
  if (!embedUrl) return '';
  const idm = embedUrl.match(/\/e\/([A-Za-z0-9]+)/);
  if (!idm) return '';
  const eid = idm[1];
  const originM = embedUrl.match(/^(https?:\/\/[^/]+)/);
  const origin = originM ? originM[1] : '';
  const streamApi = origin + '/stream?id=' + encodeURIComponent(eid);
  try {
    const { data } = await req.get(streamApi, {
      headers: {
        'User-Agent': UA,
        'Accept': 'application/json, text/plain, */*',
        'Referer': embedUrl,
        'Origin': origin,
      },
      timeout: 20000,
    });
    let body = data;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (e) {
        return '';
      }
    }
    return t((body && body.media && body.media.stream) || (body && body.stream) || '');
  } catch (e) {
    return '';
  }
}

function parsePath(vodId) {
  let link = t(vodId);
  if (link.indexOf('javxx:') === 0) link = link.slice(6);
  if (link.indexOf('http') === 0) {
    const m = link.match(/https?:\/\/[^/]+(\/.*)/);
    if (m) link = m[1];
  }
  return link;
}

async function init() {
  return {};
}

// 分类筛选现取（1 小时缓存）：类别全量 521 + 制作商全量（分页取完），取不到用核心兜底
let taxCache = { ts: 0, genres: null, makers: null, actresses: null, series: null };
const GENRE_FALLBACK = [
  { n: 'Solowork', v: 'genres/solowork' }, { n: '中出', v: 'genres/creampie' },
  { n: '巨乳', v: 'genres/big-tits' }, { n: '已婚女性/家庭主妇', v: 'genres/married-womanhousewife' },
  { n: '业余', v: 'genres/amateur' }, { n: '美丽的女孩', v: 'genres/beautiful-girl' },
  { n: '苗条', v: 'genres/slender' }, { n: '荡妇', v: 'genres/slut' },
  { n: '制服', v: 'genres/uniform' }, { n: '人妻', v: 'genres/married-woman' },
  { n: '熟女', v: 'genres/mature-woman' }, { n: '护士', v: 'genres/nurse' },
  { n: '女仆', v: 'genres/maid' }, { n: '偶像', v: 'genres/idol' },
  { n: '丝袜', v: 'genres/pantyhose' }, { n: '温泉', v: 'genres/hot-spring' },
];
const MAKER_FALLBACK = [
  { n: 'Fc2', v: 'makers/fc2' }, { n: 'S1', v: 'makers/s1' }, { n: 'Moodyz', v: 'makers/moodys' },
  { n: 'Idea Pocket', v: 'makers/idea-pocket' }, { n: 'Prestige', v: 'makers/prestige' },
  { n: 'Madonna', v: 'makers/madonna' }, { n: 'Kawaii', v: 'makers/kawaii' },
  { n: 'Sod Create', v: 'makers/sod-create' }, { n: 'Attackers', v: 'makers/attackers' },
  { n: 'Das!', v: 'makers/das' }, { n: 'Fitch', v: 'makers/fitch' }, { n: 'Wanz Factory', v: 'makers/wanz-factory' },
];

// 演员中文名对照（热门前100，番号桥接核对；表外演员回退英文名）
const ACTRESS_CN = {
  'ai-uehara': '上原亚衣',
  'aika-yamagishi': '山岸逢花',
  'aizawa-miyu': '逢泽美优',
  'akari-minase': '皆濑明里',
  'akari-mitani': '美谷朱里',
  'alice-nanase': '七濑爱丽丝',
  'alice-otsu': '乙爱丽丝',
  'amiri-saito': '斋藤亚美里',
  'angel-moe': '天使萌',
  'anri-okita': '冲田杏梨',
  'aoi-ibuki': '葵伊吹',
  'aozora-hikari': '青空光',
  'arina-hashimoto': '新有菜',
  'asahi-mizuno': '水野朝阳',
  'aya-konami': '凉宫遥香',
  'eimi-fukada': '深田咏美',
  'haruyo-mocha': '春阳萌香',
  'hazuki-noa': '羽月乃苍',
  'hebei-ayaka': '河北彩花',
  'hibiki-ohtsuki': '大槻响',
  'hikaru-miyanishi': '宫西光',
  'hinako-mori': '森日向子',
  'honjo-bell': '本庄铃',
  'honoka-tsujii': '辻井穗香',
  'ichika-hoshimiya': '星宫一花',
  'ichika-matsumoto': '松本一香',
  'jinguji-nao': '神宫寺奈绪',
  'kaede-fua': '枫芙爱',
  'kaede-karen': '枫可怜',
  'kana-momonogi': '桃乃木香奈',
  'kana-morisawa-kanako-iioka': '森泽佳奈',
  'kanna-misaki': '美咲佳奈',
  'karen-yuzuriha': '楪可怜',
  'kasumi-tsukino': '月野香澄',
  'kinoshita-himari-hanazawa-himari': '木下日葵',
  'kominato-yotsuba': '小凑四叶',
  'koyoi-konan': '小宵虎南',
  'kui-sunao': '九井苏娜欧',
  'lima-arai': '新井莉麻',
  'louisa-tsukizuki': '都月琉纱',
  'mai-tsubasa': '翼舞',
  'mary-tachibana': '橘玛丽',
  'meguri-minoshima': '美之岛巡',
  'mei-itsukaichi': '五日市芽衣',
  'mei-miyajima': '宫岛芽衣',
  'mei-satsuki': '沙月芽衣',
  'mei-washio': '鹫尾芽衣',
  'mia-nanasawa': '七泽美亚',
  'mina-kitano': '北野未奈',
  'minami-aizawa': '相泽南',
  'minazuki-hikaru': '皆月光',
  'mitsuha-chiharu': '三叶千春',
  'mitsuri-nagahama': '长滨蜜里',
  'miu-shiramine': '白峰美羽',
  'miura-sakura': '水卜樱',
  'mizubata-asami': '水端麻美',
  'mizuki-yayoi-1': '弥生美月',
  'momo-sakurazora': '樱空桃',
  'momona-koibuchi': '恋渕桃菜',
  'nana-yagi': '八木奈奈',
  'nanami-tina': '七海蒂娜',
  'nanatsumori-riri': '七森莉莉',
  'nao-satsuki-1': '彩月七绪',
  'nene-tanaka': '田中宁宁',
  'nene-yoshitaka': '吉高宁宁',
  'niimura-akari': '新村晶',
  'non-kobana': '小花暖',
  'perfume': '香水纯',
  'poop-1': 'うんぱい',
  'rara-anzai': '安斋拉拉',
  'rei-kamiki': '神木丽',
  'riho-fujimori': '藤森里穗',
  'ririko-kinoshita': '木下凛凛子',
  'rokka-ono': '小野六花',
  'sarina-momonaga': '百永纱里奈',
  'satsuki-ena': '沙月惠奈',
  'sayama-love': '佐山爱',
  'shinoda-yu': '篠田优',
  'shirakami-sakika': '白上咲花',
  'sumire-kuramoto': '仓本菫',
  'suzume-mino': '美乃雀',
  'suzumori-remu': '凉森玲梦',
  'suzumura-airi': '铃村爱里',
  'tour-megu-fujiura': '藤浦惠',
  'tsubaki-sannomiya': '三宫椿',
  'tsukasa-aoi': '葵司',
  'umi-yakake': '八挂海',
  'waka-misono': '美园和花',
  'walnut-sakura': '胡桃樱花',
  'yamate-pear-love': '山手梨爱',
  'yamitsu-rin': '八蜜凛',
  'yua-mikami': '三上悠亚',
  'yui-hatano': '波多野结衣',
  'yui-tenma': '天马唯',
  'yuika-onozaka': '小野坂唯香',
  'yuko-ono': '小野夕子',
  'yumeno-aika': '梦乃爱华',
  'yuna-ogura': '小仓由菜',
  'yuria-yoshine': '吉根由莉爱',
};
function actressCnName(slug, fallback) {
  return ACTRESS_CN[slug] || fallback || slug;
}
function actressSlugOfName(name) {
  const wd = t(name);
  if (!wd) return '';
  for (const slug in ACTRESS_CN) {
    if (ACTRESS_CN[slug] === wd) return slug;
  }
  const low = wd.toLowerCase().replace(/\s+/g, '-');
  if (ACTRESS_CN[low]) return low;
  return '';
}
const ACTRESS_FALLBACK = [
  { n: '神木丽', v: 'actresses/rei-kamiki' }, { n: '枫可怜', v: 'actresses/kaede-karen' },
  { n: '河北彩花', v: 'actresses/hebei-ayaka' }, { n: '桃乃木香奈', v: 'actresses/kana-momonogi' },
  { n: '森日向子', v: 'actresses/hinako-mori' }, { n: '北野未奈', v: 'actresses/mina-kitano' },
];
const SERIES_FALLBACK = [
  { n: '杂技性爱！', v: 'series/sex' }, { n: '豪华电视', v: 'series/luxury-tv' },
];

function parseGenreChips(html) {
  const out = [];
  const seen = {};
  const re = /<a class="gchip" href="\/(?:cn|en)\/genres\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    if (seen[slug]) continue;
    seen[slug] = 1;
    const nm = m[2].match(/class="gchip__name"[^>]*>([^<]+)</i);
    out.push({ n: nm ? t(nm[1]) : slug, v: 'genres/' + slug });
  }
  return out;
}

function parseMakerCards(html) {
  const out = [];
  const seen = {};
  const re = /<a class="mcard" href="\/(?:cn|en)\/makers\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    if (seen[slug]) continue;
    seen[slug] = 1;
    const nm = m[2].match(/class="mcard__name"[^>]*>([^<]+)</i);
    out.push({ n: nm ? t(nm[1]) : slug, v: 'makers/' + slug });
  }
  return out;
}

function maxPageOf(html) {
  let mx = 1;
  const re = /(?:[?&]|&amp;)page=(\d+)/g;
  let m;
  while ((m = re.exec(html))) {
    const n = parseInt(m[1], 10);
    if (n > mx) mx = n;
  }
  return mx;
}

function parseActressChips(html) {
  const out = [];
  const seen = {};
  const re = /<a class="actress__name" href="\/(?:cn|en)\/actresses\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    if (seen[slug]) continue;
    seen[slug] = 1;
    const name = t(m[2].replace(/<[^>]+>/g, ' ')) || slug;
    out.push({ n: actressCnName(slug, name), v: 'actresses/' + slug });
  }
  return out;
}

function parseSeriesChips(html) {
  const out = [];
  const seen = {};
  const re = /<a class="srow" href="\/(?:cn|en)\/series\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1];
    if (seen[slug]) continue;
    seen[slug] = 1;
    const nm = m[2].match(/class="srow__name"[^>]*>([^<]+)</i);
    out.push({ n: nm ? t(nm[1]) : slug, v: 'series/' + slug });
  }
  return out;
}

// 温和分批取多页：每批 4 页、批间停顿，单页失败重试一次；取到一批就回调渐进生效。
// 服务器是单 IP，大批并行会触发站方限流（演员/系列曾因此只剩兜底几位）。
function sleepMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchDimPage(path) {
  for (let i = 0; i < 2; i++) {
    try {
      const html = await fetchHtml(path);
      if (html && !cfBlocked(html)) return html;
    } catch (e) {}
    if (i === 0) await sleepMs(800);
  }
  return '';
}

async function fetchDimPages(dim, parseFn, maxPages, maxItems, onProgress) {
  const out = [];
  const seen = {};
  const add = (html) => {
    if (!html || cfBlocked(html)) return 0;
    let added = 0;
    parseFn(html).forEach((c) => {
      if (!seen[c.v]) { seen[c.v] = 1; out.push(c); added++; }
    });
    return added;
  };
  const emit = () => {
    if (onProgress) onProgress(maxItems ? out.slice(0, maxItems) : out.slice());
  };
  const sep = dim.indexOf('?') >= 0 ? '&' : '?';
  const first = await fetchDimPage('/' + LANG + '/' + dim);
  add(first);
  emit();
  const total = Math.min(maxPageOf(first || ''), maxPages);
  const rest = [];
  for (let p = 2; p <= total; p++) rest.push(p);
  for (let i = 0; i < rest.length; i += 4) {
    if (maxItems && out.length >= maxItems) break;
    const batch = rest.slice(i, i + 4);
    const pages = await Promise.all(batch.map((p) =>
      fetchDimPage('/' + LANG + '/' + dim + sep + 'page=' + p)
    ));
    const added = pages.reduce((n, p) => n + add(p), 0);
    emit();
    // 整批取空多半是被限流：退避久一点再继续，别硬撞
    if (i + 4 < rest.length) await sleepMs(added === 0 ? 2500 : 300);
  }
  return maxItems ? out.slice(0, maxItems) : out;
}

let taxRefreshP = null;

// 只增不减地写入缓存：取到多少先用多少，后台继续补全
function applyDim(key, list) {
  if (list && list.length > (taxCache[key] ? taxCache[key].length : 0)) {
    taxCache[key] = list;
  }
}

async function refreshTaxonomy() {
  // 顺序温和取：类别 → 演员 → 系列 → 制作商，避免并发爆发触发限流
  await fetchDimPages('genres', parseGenreChips, 1, 0, (l) => applyDim('genres', l)).catch(() => {});
  await fetchDimPages('actresses?sort=favorited', parseActressChips, 6, 100, (l) => applyDim('actresses', l)).catch(() => {});
  await fetchDimPages('series', parseSeriesChips, 100, 0, (l) => applyDim('series', l)).catch(() => {});
  await fetchDimPages('makers', parseMakerCards, 40, 0, (l) => applyDim('makers', l)).catch(() => {});
  taxCache.ts = Date.now();
}

function kickTaxRefresh() {
  if (taxRefreshP) return;
  taxRefreshP = refreshTaxonomy().finally(() => { taxRefreshP = null; });
}

function taxIncomplete() {
  return !taxCache.genres || taxCache.genres.length <= 100 ||
    !taxCache.actresses || taxCache.actresses.length <= 6 ||
    !taxCache.series || taxCache.series.length <= 50 ||
    !taxCache.makers || taxCache.makers.length <= 50;
}

// 冷启动：先把类别+演员+系列前6页+制作商前6页等到手（温和分批），其余后台补全；
// 任一维度没补满时，每次进首页都继续补（不再等 6 小时才重试）
async function taxonomyFilters() {
  const now = Date.now();
  if (taxCache.genres) {
    if (taxIncomplete() || now - taxCache.ts >= 21600000) kickTaxRefresh();
    return taxCache;
  }
  taxCache = {
    ts: now,
    genres: GENRE_FALLBACK,
    makers: MAKER_FALLBACK,
    actresses: ACTRESS_FALLBACK,
    series: SERIES_FALLBACK,
  };
  await fetchDimPages('genres', parseGenreChips, 1, 0, (l) => applyDim('genres', l)).catch(() => {});
  await fetchDimPages('actresses?sort=favorited', parseActressChips, 6, 100, (l) => applyDim('actresses', l)).catch(() => {});
  await fetchDimPages('series', parseSeriesChips, 6, 0, (l) => applyDim('series', l)).catch(() => {});
  await fetchDimPages('makers', parseMakerCards, 6, 0, (l) => applyDim('makers', l)).catch(() => {});
  taxCache.ts = Date.now();
  kickTaxRefresh();
  return taxCache;
}

async function home() {
  const tax = await taxonomyFilters();
  return {
    class: [
      { type_id: 'uncensored-leaked', type_name: '无码流出' },
      { type_id: 'new', type_name: '新发布' },
      { type_id: 'hot', type_name: '热门' },
      { type_id: 'recent', type_name: '最近更新' },
      { type_id: 'genres/big-tits', type_name: '巨乳' },
      { type_id: 'genres/big-ass', type_name: '大屁股' },
      { type_id: 'censored', type_name: '有码' },
      { type_id: 'uncensored', type_name: '无码' },
      { type_id: 'jable', type_name: 'Jable' },
      { type_id: 'all-today', type_name: '今日观看' },
      { type_id: 'all-week', type_name: '本周观看' },
      { type_id: 'all-month', type_name: '本月观看' },
      { type_id: 'genres', type_name: '类别' },
      { type_id: 'actresses', type_name: '女演员' },
      { type_id: 'makers', type_name: '制作商' },
      { type_id: 'series', type_name: '系列' },
    ],
    filters: {
      genres: [{ key: 'sub', name: '类别', value: tax.genres }],
      actresses: [{ key: 'sub', name: '女演员', value: tax.actresses }],
      makers: [{ key: 'sub', name: '制作商', value: tax.makers }],
      series: [{ key: 'sub', name: '系列', value: tax.series }],
    },
  };
}



// 详情元数据：watch__info-row 的 dt/dd
function parseInfoRows(html) {
  const rows = {};
  const re = /<div class="watch__info-row">\s*<dt>([^<]+)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
  let m;
  while ((m = re.exec(html))) {
    const key = t(m[1]);
    const links = [];
    const lr = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let lm;
    while ((lm = lr.exec(m[2]))) {
      const name = t(lm[2].replace(/<[^>]+>/g, ' '));
      if (name) links.push({ href: lm[1], name });
    }
    rows[key] = { text: t(m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')), links };
  }
  return rows;
}


async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = String(body.id || body.tid || 'uncensored-leaked');
  const extend = body.filters || body.extend || {};
  const page = Math.max(1, parseInt(body.page, 10) || 1);

  // 类别/女演员/制作商/系列走筛选小卡片：选中卡片取卡片地址，未选默认取该组第一项
  const DIM_DEFAULT = {
    genres: 'genres/solowork',
    actresses: 'actresses/yui-hatano',
    makers: 'makers/fc2',
    series: 'series/sex',
  };
  const sub = extend.sub || '';
  let eff = tid;
  if (tid in DIM_DEFAULT) {
    eff = (sub && sub.startsWith(tid + '/')) ? sub : DIM_DEFAULT[tid];
  } else if (tid === 'all-today') eff = 'all?sort=today';
  else if (tid === 'all-week') eff = 'all?sort=week';
  else if (tid === 'all-month') eff = 'all?sort=month';

  const path = '/' + LANG + '/' + eff;
  const urlPath = page > 1 ? path + (path.indexOf('?') >= 0 ? '&' : '?') + 'page=' + page : path;
  const html = await fetchHtml(urlPath);
  if (cfBlocked(html)) {
    return { page, pagecount: page, limit: PAGE_SIZE, total: 0, list: [], msg: 'Cloudflare 拦截' };
  }
  const list = parseList(html);
  const pc = list.length ? Math.max(maxPageOf(html), page) : page;
  return {
    page,
    pagecount: pc,
    limit: list.length,
    total: pc * PAGE_SIZE,
    list,
  };
}



async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = String(body.wd || '').trim();
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page, pagecount: page, limit: PAGE_SIZE, total: 0, list: [] };
  // 点演员名（中文名或英文名）直接进她的影片列表，分页取完
  const actSlug = actressSlugOfName(wd);
  if (actSlug) {
    const ahtml = await fetchHtml('/' + LANG + '/actresses/' + actSlug + (page > 1 ? '?page=' + page : ''));
    if (!cfBlocked(ahtml)) {
      const alist = parseList(ahtml);
      if (alist.length) {
        return { page, pagecount: 999, limit: alist.length, total: 999 * PAGE_SIZE, list: alist };
      }
    }
  }
  const path =
    '/' + LANG + '/search?keyword=' + encodeURIComponent(wd) + (page > 1 ? '&page=' + page : '');
  const html = await fetchHtml(path);
  if (cfBlocked(html)) {
    return { page, pagecount: page, limit: PAGE_SIZE, total: 0, list: [], msg: 'Cloudflare 拦截' };
  }
  const list = parseList(html);
  return {
    page,
    pagecount: 999,
    limit: list.length,
    total: 999 * PAGE_SIZE,
    list,
  };
}



async function detail(reqIn) {
  const ids = Array.isArray(reqIn?.body?.id) ? reqIn.body.id : [reqIn?.body?.id];
  const list = [];
  for (const rawId of (ids || []).filter(Boolean)) {
    const path = parsePath(rawId);
    if (!path) continue;
    const html = await fetchHtml(path);
    if (cfBlocked(html)) continue;

    // 片名：h1 优先，不要用线路名
    let title = path.split('/').pop() || path;
    const hm = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (hm) title = t(hm[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' '));
    if (!title || title === '1') {
      const og = html.match(/og:title["']\s+content=["']([^"']+)/i);
      if (og) title = t(og[1]);
    }

    let cover = '';
    const bm = html.match(
      /background-image:\s*url\(['"]?(https?:\/\/icdn\.123av\.me\/[^)'"\s]+)/i
    );
    if (bm) cover = bm[1];
    if (!cover) {
      const cm2 = html.match(
        /https?:\/\/icdn\.123av\.me\/img2\/s(?:500|1080)\/[^"'\s\)]+cover\.jpg[^"'\s\)]*/i
      );
      if (cm2) cover = cm2[0];
    }
    if (!cover) {
      const cm3 = html.match(
        /https?:\/\/icdn\.123av\.me\/img2\/s360\/[^"'\s\)]+cover\.jpg[^"'\s\)]*/i
      );
      if (cm3) cover = cm3[0].replace('/s360/', '/s500/');
    }
    cover = t(cover).replace(/[)'"]+$/, '');

    // 每集一个 embed，播放时现解析（流地址带时效 token，不预解析）
    const embeds = extractEmbeds(html);
    const vodPlayUrl = embeds
      .map((e, i) => `${embeds.length > 1 ? '第' + (i + 1) + '集' : '播放'}$${JSON.stringify({ url: e.url, embed: 1 })}`)
      .join('#');

    // 元数据：演员/类别/制作商/日期/时长（点演员名走 App 搜索对应内容）
    const info = parseInfoRows(html);
    const actors = info['演员']
      ? info['演员'].links
          .map((l) => {
            const sm = String(l.href || '').match(/\/actresses\/([^/?#]+)/);
            return sm ? actressCnName(sm[1], l.name) : l.name;
          })
          .join(',')
      : '';
    const classes = []
      .concat(info['类型'] ? info['类型'].links.map((l) => l.name) : [])
      .concat(info['类别'] ? info['类别'].links.map((l) => l.name) : [])
      .join(',');
    const maker = info['制作商'] ? info['制作商'].links.map((l) => l.name).join(',') : '';
    const descParts = [];
    if (info['代码']) descParts.push('代码：' + info['代码'].text);
    if (info['发布日期']) descParts.push('发布日期：' + info['发布日期'].text);
    if (info['时长']) descParts.push('时长：' + info['时长'].text);
    if (maker) descParts.push('制作商：' + maker);
    if (info['标签']) descParts.push('标签：' + info['标签'].text);

    const item = {
      vod_id: 'javxx:' + path,
      vod_name: title,
      vod_pic: cover,
      vod_actor: actors,
      vod_class: classes,
      vod_director: maker,
      vod_year: info['发布日期'] ? info['发布日期'].text.slice(0, 4) : '',
      vod_remarks: info['时长'] ? info['时长'].text : '',
      vod_content: descParts.join('\n'),
      vod_play_from: NAME,
      vod_play_url: vodPlayUrl,
    };
    if (item.vod_name && item.vod_play_url) subRegister(rawId, item);
    list.push(item);
  }
  return { list };
}

async function play(reqIn) {
  const body = reqIn?.body || {};
  const id = String(Array.isArray(body.id) ? body.id[0] : body.id || '');
  const raw = t(id);
  if (!raw) return { parse: 0, url: '' };
  const subsP = subSearchAll(subNormKey(raw)).catch(() => []);

  // 解析 vod_play_url 的 JSON 负载
  let payload = null;
  if (raw.startsWith('{')) {
    try {
      payload = JSON.parse(raw);
    } catch (e) {
      payload = null;
    }
  }

  // 情形1：detail 已 resolve 到 m3u8（带 origin）
  if (payload && payload.url && /\.m3u8(\?|$)/i.test(payload.url)) {
    const origin = t(payload.origin);
    const header = origin
      ? { 'User-Agent': UA, Referer: origin + '/', Origin: origin, Accept: '*/*' }
      : { 'User-Agent': UA, Referer: HOST + '/' + LANG + '/' };
    return subAttach({ parse: 0, url: payload.url, header }, subsP);
  }

  // 情形2：纯 m3u8 字符串（兼容旧格式）
  if (/\.m3u8(\?|$)/i.test(raw)) {
    return subAttach({
      parse: 0,
      url: raw,
      header: { 'User-Agent': UA, Referer: HOST + '/' + LANG + '/' },
    }, subsP);
  }

  // 情形2.5：影片路径（演员/系列夹的集）：取详情页 embed 现解析
  const vpath = parsePath(raw);
  if (/^\/(cn|en)\/v\//.test(vpath)) {
    try {
      const html = await fetchHtml(vpath);
      if (!cfBlocked(html)) {
        const embeds = extractEmbeds(html);
        for (const e of embeds) {
          const s = await resolveStream(e.url);
          if (s) {
            return subAttach({
              parse: 0,
              url: s,
              header: playHeadersForEmbed(e.url),
            }, subsP);
          }
        }
      }
    } catch (e) {}
    return { parse: 0, url: '', message: '未获取到播放地址' };
  }

  // 情形3：仍是 embed 地址则实时解析
  const embedUrl = payload && payload.url ? payload.url : raw;
  const stream = await resolveStream(embedUrl);
  if (!stream) return { parse: 0, url: '', message: '未获取到播放地址' };
  return subAttach({
    parse: 0,
    url: stream,
    header: playHeadersForEmbed(embedUrl),
  }, subsP);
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
    },
  };
}
