import req from '../../util/req.js';

// HornyLeak (py_hornyleak) — hornyleak.tv（KVS 系 OnlyFans 泄漏站）
// 2026-12-08 二修：分类/模特/标签做成顶级分类+筛选小卡片（快照兜底+现取刷新，/home 不阻塞）；
// 播放链：详情 → /embed/<id> → hdplayer.gives/embed/<code> → HLS 主单（真实 RESOLUTION 档位，变体直出）。

const SITE = 'https://www.hornyleak.tv';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DFETCH = 'https://f4-sess-acme-a76e1.vercel.app/api/dfetch?u=';

const SNAP_CATS = [["riding","Riding"],["dildo","Dildo"],["blowjob","BlowJob"],["asian","Asian"],["anal","ANAL"],["masturbation","MASTURBATION"],["doggystyle","DoggyStyle"],["sex","Sex"],["threesome","Threesome"],["bbc","BBC"],["foursome","Foursome"],["try-on-haul","Try On Haul"]];
const SNAP_TAGS = [["amateur","Amateur"],["backshots","Backshots"],["balcony","Balcony"],["bathroom","Bathroom"],["bbc","BBC"],["bdsm","Bdsm"],["beach","Beach"],["big-ass","Big Ass"],["big-boobs","Big Boobs"],["bikini","Bikini"],["blonde","Blonde"],["blowketing","Blowketing"],["british","British"],["brunette","Brunette"],["bwc","BWC"],["car","Car"],["casting","Casting"],["cheating","Cheating"],["cosplay","Cosplay"],["couch","Couch"],["couple-swap","Couple Swap"],["creampie","Creampie"],["cuckold","Cuckold"],["cum-in-face","Cum In Face"],["cum-in-mouth","Cum In Mouth"],["cum-on-ass","Cum on Ass"],["cum-on-boobs","Cum on Boobs"],["cumshot","Cumshot"],["curly","Curly"],["delivery","Delivery"],["double-penetration","Double Penetration"],["dress","Dress"],["face-fucking","Face Fucking"],["fishnet","Fishnet"],["footjob","Footjob"],["free-use","Free Use"],["gangbang","Gangbang"],["glasses","Glasses"],["gta-6","Gta 6"],["gym","Gym"],["hotel","Hotel"],["housewife","Housewife"],["interview","Interview"],["italian","Italian"],["jacuzzi","Jacuzzi"],["kitchen","Kitchen"],["latex","Latex"],["latina","Latina"],["lingerie","Lingerie"],["maid","Maid"],["massage","Massage"],["milf","Milf"],["mirror","Mirror"],["missionary","Missionary"],["moaning","Moaning"],["neighbor","Neighbor"],["nurse","Nurse"],["oily","Oily"],["omegle","Omegle"],["ometv","OmeTV"],["orgy","Orgy"],["outdoor","Outdoor"],["pawg","PAWG"],["petite","Petite"],["poolside","Poolside"],["pov","POV"],["public","Public"],["redhead","Redhead"],["restrained","Restrained"],["sauna","Sauna"],["secretary","Secretary"],["shower","Shower"],["side-fuck","Side Fuck"],["skirt","Skirt"],["solo","Solo"],["squirt","Squirt"],["standing","Standing"],["stepbro","Stepbro"],["stepdad","Stepdad"],["stepmom","Stepmom"],["stepsister","Stepsister"],["stepson","Stepson"],["stockings","Stockings"],["stranger","Stranger"],["swedish","Swedish"],["tan-lines","Tan Lines"],["tattooed","Tattooed"],["teacher","Teacher"],["teen","Teen"],["tits-fuck","Tits Fuck"],["vacation","Vacation"],["yoga","Yoga"]];
const SNAP_MODELS = [["comatozze-porn","Comatozze"],["gattouz0-videos","Gattouz0"],["johnny-sins-porn","Johnny Sins"],["sophieraiin","sophieraiin"],["mia-malkova-porn","Mia Malkova"],["bonnie-blue","Bonnie Blue"],["alanna-pow-porn","Alanna Pow"],["lena-the-plug","Lena The Plug"],["tru-kait","Tru Kait"],["secret-therapy","Secret Therapy"],["arikytsya","Arikytsya"],["ellaalexandraxo","Ellaalexandraxo"],["lillian-phillips","Lillian Phillips"],["iris-rodriguez","Iris Rodriguez"],["frances-bentley","Frances Bentley"],["ruth-lee","Ruth Lee"],["sky-bri-porn","Sky Bri"],["lexis-wilson","Lexis Wilson"],["sisi-rose","Sisi Rose"],["caryn-beaumont","Caryn Beaumont"],["madiiitay","Madiiitay"],["girthmasterr","Girthmasterr"],["raissa-bellini-porn","Raissa Bellini"],["ssamibaby","SsamiBaby"],["elly-clutch-porn","Elly Clutch"],["dan-dangler","Dan Dangler"],["auhneesh-nicole","Auhneesh Nicole"],["hannah-jo","Hannah Jo"],["isabelle-eleanore","Isabelle Eleanore"],["emily-black","Emily Black"],["holly-brougham","Holly Brougham"],["brenda-trindade","Brenda Trindade"],["melissa-stratton","Melissa Stratton"],["jadeteen","Jadeteen"],["elina-lizz","Elina Lizz"],["yasmina-khan","Yasmina Khan"],["kali-roses","Kali Roses"],["angela-white","Angela White"],["seo-ahn","Seo Ahn"],["melztube","Melztube"],["dainty-wilder","Dainty Wilder"],["autumn-falls","Autumn Falls"],["vanessa-bohorquez","Vanessa Bohorquez"],["camilla-araujo","Camilla Araujo"],["mia-monroe","Mia Monroe"],["martina-smeraldi","Martina Smeraldi"],["steffy-moreno","Steffy Moreno"],["brattygbaby","Brattygbaby"],["jackandjill","JackAndJill"],["jakara-mitchell","Jakara Mitchell"],["queen-kalin","Queen Kalin"],["bearuby","Bearuby"],["anna-ralphs","Anna Ralphs"],["kayley-gunner","Kayley Gunner"],["reislin","Reislin"],["vivian-taylor","Vivian Taylor"],["rebecca-mcleod","Rebecca McLeod"],["tanababyxo","Tanababyxo"],["yunadoll","Yunadoll"],["alyx-star","Alyx Star"],["gracewearslace","Gracewearslace"],["autumren","Autumren"],["okichloeo","Okichloeo"],["emily-rinaudo","Emily Rinaudo"],["bronwin-aurora","Bronwin Aurora"],["violet-myers","Violet Myers"],["lilkittylee-porn","Lilkittylee"],["cassie-lenoir","Cassie Lenoir"],["rosie-rider","Rosie Rider"],["angel-youngs","Angel Youngs"],["anissamiller","AnissaMiller"],["mia-melano","Mia Melano"],["briellah","Briellah"],["madison-moores","Madison Moores"],["sweetie-fox","Sweetie Fox"],["scarlettkissesxo","ScarlettKissesXO"],["skylar-blue","Skylar Blue"],["utahjaz","Utahjaz"],["solazola","SolaZola"],["minitinah02","Minitinah02"],["olivia-mae","Olivia Mae"],["jameliz","Jameliz"],["tameeka-kerr","Tameeka Kerr"],["ruby-grant","Ruby Grant"],["zoeneli","Zoeneli"],["zoey-di-giacomo","Zoey Di Giacomo"],["princess-emily","Princess Emily"],["sofia-rodriguez","Sofia Rodriguez"],["alaska-clarke","Alaska Clarke"],["jadehubx","JadehubX"],["lucy-mochi","Lucy Mochi"],["kate-kuray","Kate Kuray"],["kikikattan","Kikikattan"],["blondeadobo","Blondeadobo"],["skylarmaexo","Skylarmaexo"],["abella-danger","Abella Danger"],["eden-ivy","Eden Ivy"],["lil-milk","Lil Milk"],["lena-paul","Lena Paul"],["nefernik","Nefernik"],["sophia-isabella","Sophia Isabella"],["ashley-aoky","Ashley Aoky"],["littlepolishangel","Littlepolishangel"],["lela-sohna","Lela Sohna"],["callmeslooo","Callmeslooo"],["bunny-umi","Bunny Umi"],["koda-monroe","Koda Monroe"],["hope-heaven","Hope Heaven"],["ariana-van-x","Ariana Van X"],["cocoyogi","Cocoyogi"],["lu2hot","Lu2hot"],["hazey-haley","Hazey Haley"],["lanah-cherry","Lanah Cherry"],["hailey-rose","Hailey Rose"],["amber-ajami","Amber Ajami"],["leolulu","Leolulu"],["cam-nair","Cam Nair"],["sharnaxo","Sharnaxo"],["katiana-kay","Katiana Kay"],["daniela-antury","Daniela Antury"],["ambie-bambii","Ambie Bambii"],["ava-nicks","Ava Nicks"],["bambi-brooks","Bambi Brooks"],["csblondebombshell","Csblondebombshell"],["mizukawa-sumire","Mizukawa Sumire"],["ellie-nova","Ellie Nova"],["louisa-rain","Louisa Rain"],["savannah-bond","Savannah Bond"],["lia-engel","Lia Engel"],["breckie-hill","Breckie Hill"],["agatha-vega","Agatha Vega"],["mia-bailey","Mia Bailey"],["lana-rhoades","Lana Rhoades"],["ava-amira","Ava Amira"],["wett-melons","Wett Melons"],["halli-n-lover","Halli N Lover"],["rose-hart","Rose Hart"],["la-petite-ange","La Petite Ange"],["sara-diamante","Sara Diamante"],["badgirl-sandra","Badgirl Sandra"],["layladeline","Layladeline"],["powerpufgalz","Powerpufgalz"],["rikakodesu","Rikakodesu"],["kelsi-monroe","Kelsi Monroe"],["madison-skyy","Madison_Skyy"],["shay-bri","Shay Bri"],["fallonlovexo","Fallonlovexo"],["stella-violet","Stella Violet"],["khloe-knowles","Khloe Knowles"],["kazumi","Kazumi"],["bryce-adams","Bryce Adams"],["therealbrittfit","Therealbrittfit"],["maddie-wren","Maddie Wren"],["sophie-rain","Sophie Rain"],["jessenia-rebecca","Jessenia Rebecca"],["mayseeds","Mayseeds"],["mckinley-richardson","McKinley Richardson"],["camila-elle","Camila Elle"],["daisy-drew","Daisy Drew"],["alpha-luke","Alpha Luke"],["waifumiia","Waifumiia"],["lilylanes","Lilylanes"],["blake-blossom","Blake Blossom"],["jasminx","Jasminx"],["erin-mia-james","Erin Mia James"],["toni-camille","Toni Camille"],["trippie-bri","Trippie Bri"],["cassie2sassy","Cassie2Sassy"],["willow-ryder","Willow Ryder"],["anastangel","Anastangel"],["lilbabymj","Lilbabymj"],["angie-faith","Angie Faith"],["hot4lexi","Hot4lexi"],["julia-lyn","Julia Lyn"],["dani-day","Dani Day"],["cherry-lace","Cherry Lace"],["piper-rockelle","Piper Rockelle"],["gabbie-carter","Gabbie Carter"],["meagan-moore","Meagan Moore"],["lila-geller","Lila Geller"],["lily-alcott","Lily Alcott"],["tami-tsunami","Tami Tsunami"],["kathleen-glawe","Kathleen Glawe"],["emilyrayxo","EmilyRayxo"],["thatyoungblonde","Thatyoungblonde"],["hayley-davies","Hayley Davies"],["eva-elfie","Eva Elfie"],["riley-reid","Riley Reid"],["elle-brooke","Elle Brooke"],["michelle-rabbit","Michelle Rabbit"],["jessy-ren","Jessy Ren"],["carolina-guerrero","Carolina Guerrero"],["lilahanne","Lilahanne"],["morgpie","Morgpie"],["mewslut","MewSlut"],["salarrea","Salarrea"],["sara-retali","Sara Retali"],["emma-lvxx","Emma Lvxx"],["karol-rosado","Karol Rosado"],["desiree-desire","Desiree Desire"],["joseydaniels","Joseydaniels"],["starrysigh","Starrysigh"],["itsmecat","Itsmecat"],["izzy-green","Izzy Green"],["brandy-renee","Brandy Renee"],["vega-thompson","Vega Thompson"],["mckinzie-valdez","Mckinzie Valdez"],["veronica-perasso","Veronica Perasso"],["melody-marks","Melody Marks"],["lexis-star","Lexis Star"],["aeries-steele","Aeries Steele"],["alina-lopez","Alina Lopez"],["nora-rose","Nora Rose"],["miss-lexa","Miss Lexa"],["stefanie-knight","Stefanie Knight"],["nany-palacio","Nany Palacio"],["mikaela-testa","Mikaela Testa"],["zoey-uso","Zoey Uso"],["kbbaby","Kbbaby"],["shirley-musk","Shirley Musk"],["chloe-wildd","Chloe Wildd"],["madison-ivy","Madison Ivy"],["kandjbaby","Kandjbaby"],["nacre-victoire","Nacre Victoire"],["hentaileah","Hentaileah"],["corinna-kopf-porn","Corinna Kopf"],["lola-cheeks","Lola Cheeks"],["gal-ritchie","Gal Ritchie"],["rosaline-dawnx","Rosaline Dawnx"],["violet-grey","Violet Grey"],["emma-spice","Emma Spice"],["chloe-lamb","Chloe Lamb"],["graciebon","Graciebon"],["ruivaisabel","Ruivaisabel"],["arizona-sky","Arizona Sky"],["mckenzi-mason","Mckenzi Mason"],["cynthia-abramson","Cynthia Abramson"],["kittiebabyxxx","KittieBabyXXX"],["kaelee-rene","Kaelee Rene"],["ema-karter","Ema Karter"],["mssethi","MsSethi"],["karli-mergenthaler","Karli Mergenthaler"],["monica-minx","Monica.Minx"],["guesswhox2","GuessWhoX2"],["eimigirl","Eimigirl"],["poppi-louiz","Poppi Louiz"],["vietbunny","Vietbunny"],["belle-olivia","Belle Olivia"],["hanna-miller","Hanna Miller"],["mymyglows","Mymyglows"],["amouranth","Amouranth"],["kattedoll","Kattedoll"],["chloe-chevalier","Chloe Chevalier"],["anya-matusevich","Anya Matusevich"],["luna-lovekiss","Luna Lovekiss"],["nala-fitness","Nala Fitness"],["roxie-sinner","Roxie Sinner"],["theivoryfox","TheIvoryFox"],["sarah-henderson","Sarah Henderson"],["abigaiil-morris","Abigaiil Morris"],["rosaline-dawn","Rosaline Dawn"],["lia-lin","Lia Lin"],["sabrina-cortez","Sabrina Cortez"],["molly-little","Molly Little"],["vivienne-vo","Vivienne Vo"],["paige-insco","Paige Insco"],["darla-pursley","Darla Pursley"],["puertorican-lexy","Puertorican Lexy"],["chloe-yummy","Chloe Yummy"],["lov3lychick","Lov3lychick"],["kassie-walls","Kassie Walls"],["arabella-mia","Arabella Mia"],["anjessiee","Anjessiee"],["rossa-vaxx","Rossa Vaxx"],["kinsley-wyatt","Kinsley Wyatt"],["naomi-soraya","Naomi Soraya"],["chloe-surreal","Chloe Surreal"],["anna-arango","Anna Arango"],["hirawme","Hirawme"],["lilou-danero","Lilou Danero"],["taylor-banks","Taylor Banks"],["rissa-may","Rissa May"],["amber-marie","Amber Marie"],["trixieboo21","TrixieBoo21"],["milamuse","MilaMuse"],["lacamilacruzz","Lacamilacruzz"],["tyler-idol","Tyler Idol"],["ellie-leen","Ellie Leen"],["andreasprivate","AndreasPrivate"],["kera-bear","Kera Bear"],["maddie-price","Maddie Price"],["blondemauigirl","BlondeMauiGirl"],["minililly","MiniLilly"],["jules-ari","Jules Ari"],["lovely-megan20","Lovely_Megan20"],["brunnettebaby","Brunnettebaby"],["veronica-diaz","Veronica Diaz"],["ester-muniz","Ester Muniz"],["forestfaye","ForestFaye"],["beatrice-segreti","Beatrice Segreti"],["angelbaexo","Angelbaexo"],["melanie-marie","Melanie Marie"],["hooneyydeww","Hooneyydeww"],["effycutiexx","Effycutiexx"],["ava-delightt","Ava_delightt"],["veronica-grace","Veronica Grace"],["bunny-una","Bunny Una"],["lasirena69","LaSirena69"],["hellolimoon","HelloLimoon"],["rita-faez","Rita Faez"],["keniamusicr","Keniamusicr"],["demon-mika","Demon Mika"],["chloe-amour","Chloe Amour"],["oliviamaebae","Oliviamaebae"],["honeyy-brooks","Honeyy Brooks"],["mslunarose","MsLunaRose"],["annabella-sinclair","Annabella Sinclair"],["love-lilah","Love Lilah"],["bbyxcherryvip","Bbyxcherryvip"],["urfavbellabby","Urfavbellabby"]];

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
async function fetchOnce(url, referer, jinaHtml, timeout) {
  const headers = { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' };
  if (referer) headers.Referer = referer;
  if (jinaHtml) headers['x-respond-with'] = 'html';
  const r = await req.get(url, { headers, timeout: timeout || 25000, responseType: 'text' });
  return typeof r === 'string' ? r : String((r && r.data) || '');
}
function parseOk(parsed) { return Array.isArray(parsed) ? parsed.length > 0 : !!parsed; }
async function fetchParsed(url, parser) {
  const legs = [
    () => fetchOnce(url, SITE + '/'),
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
    if (parseOk(parsed)) return parsed;
  }
  return last;
}
// 快腿竞速：直连与中转并行，先解析出结果者胜（用于分类枚举与详情链，防 /home 阻塞）
async function fetchRace(url, parser) {
  const tries = [
    fetchOnce(url, SITE + '/', false, 12000).catch(() => ''),
    fetchOnce(DFETCH + encodeURIComponent(url), '', false, 12000).catch(() => ''),
  ];
  const results = await Promise.all(tries);
  let last = null;
  for (const html of results) {
    if (!html) continue;
    let parsed = null;
    try { parsed = parser(html); } catch (e) { parsed = null; }
    if (parseOk(parsed)) return parsed;
    last = parsed;
  }
  if (parseOk(last)) return last;
  return fetchParsed(url, parser);
}
function parseCards(html) {
  const list = [];
  const seen = {};
  const re = /<a[^>]+href="(https:\/\/www\.hornyleak\.tv\/video\/\d+\/[^"]+)"[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const id = m[1];
    if (seen[id]) continue;
    const win = html.slice(m.index, m.index + 2600);
    const title = clean((m[0].match(/title="([^"]+)"/i) || [])[1] || (win.match(/<img[^>]+alt="([^"]+)"/i) || [])[1] || '');
    if (!title) continue;
    // 封面只认卡片第一张 img（视频预览图）；窗口里第二张是模特头像
    // （data-original=/contents/models/...），旧写法全窗先找 data-original 会把头像当封面、全员同图。
    const imgTag = (win.match(/<img[^>]+>/i) || [])[0] || '';
    let pic = (imgTag.match(/src="(https:[^"]+)"/i) || imgTag.match(/data-webp="([^"]+)"/i) || imgTag.match(/data-original="([^"]+)"/i) || [])[1] || '';
    if (/\/contents\/models\//i.test(pic)) pic = '';
    seen[id] = true;
    list.push({ vod_id: id, vod_name: title, vod_pic: absUrl(pic), vod_remarks: '' });
  }
  return list;
}
function parseTax(html, kind) {
  const out = [];
  const seen = {};
  let m;
  if (kind === 'tags') {
    const re = /href="https:\/\/www\.hornyleak\.tv\/tags\/([a-z0-9-]+)\/"[^>]*>([\s\S]{0,120}?)<\/a>/gi;
    while ((m = re.exec(html)) !== null) {
      if (seen[m[1]]) continue;
      seen[m[1]] = true;
      const name = clean(m[2]).replace(/\s*\d+$/, '');
      out.push({ n: name || m[1], v: m[1] });
    }
    return out;
  }
  const seg = kind === 'cats' ? 'categories' : 'models';
  const re = new RegExp('href="https://www\\.hornyleak\\.tv/' + seg + '/([a-z0-9-]+)/"[^>]*?title="([^"]+)"', 'gi');
  while ((m = re.exec(html)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    out.push({ n: clean(m[2]) || m[1], v: m[1] });
  }
  return out;
}
const TAX_PAGES = { cats: 1, tags: 1, models: 12 };
const TAX_BASE = { cats: SITE + '/categories/', tags: SITE + '/tags/', models: SITE + '/models/' };
const TAX_SNAP = {
  cats: SNAP_CATS.map((p) => ({ n: p[1], v: p[0] })),
  tags: SNAP_TAGS.map((p) => ({ n: p[1], v: p[0] })),
  models: SNAP_MODELS.map((p) => ({ n: p[1], v: p[0] })),
};
let taxCache = {};
let taxRefreshing = {};
async function harvestTaxonomy(kind) {
  const base = TAX_BASE[kind];
  const pages = TAX_PAGES[kind];
  const jobs = [];
  for (let p = 1; p <= pages; p++) {
    jobs.push(fetchRace(base + (p > 1 ? p + '/' : ''), (h) => parseTax(h, kind)).catch(() => []));
  }
  const all = [];
  const seen = {};
  const results = await Promise.all(jobs);
  for (const terms of results) {
    for (const it of terms || []) { if (seen[it.v]) continue; seen[it.v] = true; all.push(it); }
  }
  return all.slice(0, 320);
}
function refreshTaxonomy(kind) {
  if (taxRefreshing[kind]) return;
  taxRefreshing[kind] = true;
  harvestTaxonomy(kind).then((data) => {
    if (data && data.length) taxCache[kind] = { ts: Date.now(), data };
  }).catch(() => {}).finally(() => { taxRefreshing[kind] = false; });
}
function taxonomyFor(kind) {
  const hit = taxCache[kind];
  if (!hit || Date.now() - hit.ts > 600000) refreshTaxonomy(kind);
  return hit && hit.data && hit.data.length ? hit.data : TAX_SNAP[kind];
}
function fv(x) { if (x && typeof x === 'object') return t(x.v || x.value || ''); return t(x); }
function listUrl(id, page, filters) {
  const p = page > 1 ? page + '/' : '';
  if (id === 'cats') return fv(filters.cat) ? SITE + '/categories/' + fv(filters.cat) + '/' + p : SITE + '/latest-updates/' + p;
  if (id === 'models') return SITE + '/models/' + (fv(filters.model) || 'comatozze-porn') + '/' + p;
  if (id === 'tags') return fv(filters.tag) ? SITE + '/tags/' + fv(filters.tag) + '/' + p : SITE + '/latest-updates/' + p;
  if (id === 'hot_today') return SITE + '/most-popular/' + p + '?sort_by=video_viewed_today';
  if (id === 'hot_week') return SITE + '/most-popular/' + p + '?sort_by=video_viewed_week';
  if (id === 'hot_month') return SITE + '/most-popular/' + p + '?sort_by=video_viewed_month';
  if (id === 'popular') return SITE + '/most-popular/' + p;
  if (id === 'toprated') return SITE + '/top-rated/' + p;
  return SITE + '/latest-updates/' + p;
}
const mintCache = new Map();
function parseMasterLines(mt, master) {
  if (!mt || mt.indexOf('#EXTM3U') < 0) return null;
  const ml = mt.split('\n');
  const vars = [];
  for (let i = 0; i < ml.length; i++) {
    const mm = ml[i].match(/RESOLUTION=(\d+)x(\d+)/i);
    const nl = (ml[i + 1] || '').trim();
    if (nl && nl.charAt(0) !== '#') vars.push({ w: mm ? parseInt(mm[1], 10) : 0, h: mm ? parseInt(mm[2], 10) : 0, url: new URL(nl, master).href });
  }
  if (vars.length) {
    const hi = vars.filter((v) => v.h >= 720);
    const use = hi.length ? hi : vars.slice().sort((a, b) => b.h - a.h).slice(0, 1);
    use.sort((a, b) => b.h - a.h);
    return use.map((v) => [v.w && v.h && v.w < v.h ? v.w + 'x' + v.h + '竖屏' : (v.h ? v.h + 'p' : 'HLS'), v.url]);
  }
  return [['HLS', master]];
}
// hdplayer 主单令牌绑定铸造出口：整链必须同一出口走完（直连链优先，中转链兜底）
async function playChain(vid, viaRelay) {
  const get = async (url, parser) => {
    let html = '';
    try {
      html = viaRelay
        ? await fetchOnce(DFETCH + encodeURIComponent(url), '', false, 15000)
        : await fetchOnce(url, SITE + '/', false, 15000);
    } catch (e) { html = ''; }
    if (!html) return null;
    try { const p = parser(html); return parseOk(p) ? p : null; } catch (e) { return null; }
  };
  const emb = await get(SITE + '/embed/' + vid, (h) => (h.indexOf('hdplayer') >= 0 ? h : null));
  const hd = emb ? (emb.match(/https:\/\/hdplayer\.gives\/embed\/[A-Za-z0-9]+/) || [])[0] : '';
  if (!hd) return null;
  const ph = await get(hd, (h) => (h.indexOf('sources') >= 0 ? h : null));
  const master = ph ? (ph.match(/file\s*:\s*"(https:[^"]+)"/) || [])[1] : '';
  if (!master) return null;
  let mt = '';
  try {
    const mr = viaRelay
      ? await req.get(DFETCH + encodeURIComponent(master), { headers: { 'User-Agent': UA }, timeout: 12000, responseType: 'text', validateStatus: () => true })
      : await req.get(master, { headers: { 'User-Agent': UA, Referer: hd }, timeout: 10000, responseType: 'text', validateStatus: () => true });
    if (mr && mr.status === 200) mt = String(mr.data || '');
  } catch (e) { mt = ''; }
  return parseMasterLines(mt, master) || [['HLS', master]];
}
async function resolveDetail(durl) {
  const hit = mintCache.get(durl);
  if (hit && Date.now() - hit.ts < 120000) return hit.out;
  const html = await fetchRace(durl, (h) => (h.indexOf('embed/') >= 0 || h.indexOf('og:title') >= 0 ? h : null));
  if (!html) return null;
  const title = clean((html.match(/og:title" content="([^"]+)"/i) || [])[1] || (html.match(/<title>([^<]+)/i) || [])[1] || 'HornyLeak');
  const pic = absUrl((html.match(/og:image" content="([^"]+)"/i) || [])[1] || '');
  const vid = (durl.match(/\/video\/(\d+)\//) || [])[1] || '';
  let lines = [];
  let embedUrl = '';
  if (vid) {
    embedUrl = SITE + '/embed/' + vid;
    lines = (await playChain(vid, false)) || (await playChain(vid, true)) || [];
  }
  const out = { title, pic, lines, embedUrl };
  if (lines.length) mintCache.set(durl, { ts: Date.now(), out });
  return out;
}

export default function createSpider() {
  return {
    meta: { key: 'py_hornyleak', name: 'HornyLeak', type: 3 },
    api: async (fastify) => {
      fastify.post('/init', async () => ({}));
      fastify.post('/home', async () => {
        return {
          class: [
            { type_id: 'latest', type_name: '最新' },
            { type_id: 'hot_today', type_name: '今日热门' },
            { type_id: 'hot_week', type_name: '本周热门' },
            { type_id: 'hot_month', type_name: '本月热门' },
            { type_id: 'popular', type_name: '热门' },
            { type_id: 'toprated', type_name: '高分' },
            { type_id: 'cats', type_name: '分类' },
            { type_id: 'models', type_name: '模特' },
            { type_id: 'tags', type_name: '标签' },
          ],
          filters: {
            cats: [{ key: 'cat', name: '分类', value: taxonomyFor('cats') }],
            models: [{ key: 'model', name: '模特', value: taxonomyFor('models') }],
            tags: [{ key: 'tag', name: '标签', value: taxonomyFor('tags') }],
          },
        };
      });
      fastify.post('/category', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const filters = body.filters || body.extend || {};
        const id = String(body.id || 'latest');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        const list = await fetchParsed(listUrl(id, page, filters), parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 40, total: 40, list: list || [] };
      });
      fastify.post('/detail', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const durl = String(body.id || '');
        const info = await resolveDetail(durl);
        if (!info) {
          return { list: [{ vod_id: durl, vod_name: 'HornyLeak', vod_play_from: '', vod_play_url: '' }] };
        }
        const lines = info.lines;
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
        const header = { 'User-Agent': UA, Referer: 'https://hdplayer.gives/' };
        if (/\.m3u8|\.mp4|\/list\/|\/m3u\//.test(id)) return { parse: 0, url: id, header };
        if (/\/video\/\d+\//.test(id)) {
          const info = await resolveDetail(id);
          if (info && info.lines.length) return { parse: 0, url: info.lines[0][1], header };
        }
        return { parse: 0, url: id, header };
      });
      fastify.post('/search', async (reqIn) => {
        const body = (reqIn && reqIn.body) || {};
        const wd = t(body.wd || '');
        const page = Math.max(1, parseInt(body.page, 10) || 1);
        if (!wd) return { page, pagecount: 1, limit: 40, total: 0, list: [] };
        const url = SITE + '/search/' + encodeURIComponent(wd) + '/' + (page > 1 ? page + '/' : '');
        const list = await fetchParsed(url, parseCards);
        return { page, pagecount: list && list.length ? page + 1 : page, limit: 40, total: 40, list: list || [] };
      });
    },
  };
}
