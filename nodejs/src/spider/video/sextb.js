import req from '../../util/req.js';

// SexTB (py_sextb)
// 2026-12-14 站内版二修（待真机验）：.xyz 进 HOSTS/hostOrder/getHtml/卡片正则——
// 之前详情地址换了 .xyz，但取页仍只认 .cc/.net，ajax 拿的是墙页/错会话，恒转圈；
// 探针 det0 未定义从未跑过已修；play 逐线试、parse:1 不堵后面的线。无跨源兜底。
// 站点: https://sextb.cc / https://sextb.net (JAV 在线站)
// 重要: .net 在部分国家被封锁，站点官方指定备用域名 sextb.cc（首页横幅原话
//       "Some countries have blocked our website, please use a backup domain name: SEXTB.CC")。
//       spider 做双域名 failover: .cc 优先、.net 回退，再失败走 jina reader 兜底。
//       两站结构完全一致。另有 Cloudflare WAF 拦机房 IP（25 字节 "Your request was blocked"）。
// 列表: / (最新) / /genre/{slug}/[/pg-N/]  tray-item 卡片
// 卡片: div.tray-item > a[href="/{code}"] > img.tray-item-thumbnail (封面取 data-src，src 是 default-cover 占位图)
// 详情: GET /{code}  filmId + 服务器列表 (button.btn-player.episode[data-source][data-id]，如 F4/SW/PM/DD/FL/US)
// 播放 (v4): 逐个 embed 宿主在蜘蛛侧解析直链 (parse:0)，嗅探只做最后兜底。
// 2026-11-21 v11（本轮）：(1) 线路顺序 SW 置顶、F4 垫底（f4splay.vip 全网
//   502，host 恢复前播不了）；(2) 嗅探线改走蜘蛛侧 XFS 直解（hls3 > hls2，
//   hls4 永不取），直解失败才回嗅探兜底；(3) 按钮解析放宽（属性任意顺序）；
//   (4) SW 经 /v 回的播单是真 TS（2026-11-21 probe5 全段验过，
//   旧“PNG 诱饵”结论是 Range 探首字节的误判，已作废）。
//       三轮全嗅探真机仍全灭（本站 embed 页在 MiraPlayer 嗅探里起不了播）。
//       线路按宿主分流（优先级 SW > PM > F4 > FL > DD > US > ST > PP）:
//         SW (hglink.to, StreamHG 系): 同代码在 trailerhg.xyz 有 XFS 明文页,
//           纯字符串解包取 links: hls3（无 token 的 master.txt）优先、
//           hls2（带 asn= 网络绑定 token）其次；填了 SEXTB_WORKER 则整链
//           走 Worker /v（铸 token 与拉流同出口）。
//         PM (playmate 系): POST /api/s {c,d:'web'} → sx 直链（无头要求，
//           JavGG 线已真机验证同协议可播）；vidara 系 POST /api/stream。
//         F4 (f4scdn/f4jav): 列表与分片强制 Origin: https://f4scdn.com，
//           播放器不透传 header，端内直链无解 —— 只能走 SEXTB_WORKER 的
//           /f4 全链代理（Worker 内 api/play 取 src + 注入 Origin 改写）。
//           未部署 Worker 时 F4 线路跳过（试其他线路，全灭再嗅探兜底）。
//         FL/DD/其他 XFS 系: 通用解包提取 m3u8/mp4 + 探活通过才返回。
//       每条线路解析都带探活（列表须 #EXTM3U、mp4 须 200/206），
//       探活不过当没解出，继续下一条，避免返回死链堵住后面的机会。
// 播放 (v5, 2026-10-20 晚): v4 真机仍全灭后重排 play 顺序与探活策略。
//       复查证据: 已部署 Worker 的 /f4、/v 全链从 VM 逐跳实测均通（F4
//       3 样本、SW 2 样本直到分片 0x47），所以问题不在链路本身，而在
//       v4 play 的真机执行结构: (1) 默认线路不是最先试，占 70% 的默认
//       F4 排在 SW/PM 两条借线（各含 ajax+探活）之后；(2) Worker 路径
//       被蜘蛛侧探活门控，一次往返抖动/超时即误杀已验通的线路（JavGG
//       的已验证形态是从不探活、直返 Worker 地址，且同机同账号真机
//       可播）；(3) SW 有逐视频死链——只有 hls3/hls2 的视频其 CDN 拦
//       CF 出口（实测 sgkx-010 的 /v 回 502: hls3/hls2 均 403），v4
//       对此无后备。v5: 默认线最先（F4→/f4 直返不探活；SW→/v 快速
//       探活 4s、失败去借 F4）；借线最多 2 条、F4 直返不探活；借来的
//       SW 在 Worker 不通时留蜘蛛内 hls3 直链作最后手段（手机住宅
//       出口可能过 hls3 的 ASN 门禁，不探活、交播放器试）；详情页无
//       播放器标记时换镜像再抓一次（防 DDoS 拦截页毒死整条链）。
// 播放 (v7, 2026-11-07): 上轮（蜘蛛 v6 + Worker v2）已部署仍全线转圈后
//       复查坐实的两处真机执行缺陷（链路本身已逐跳验通，见下）：
//       (1) 字幕预热键与点播键对不上：detail 预热用 eps[0]（形如
//       F4$<durl>@F4），play 侧先剥 $ 前缀与 @hint 再查，键永远
//       对不上 → 预热白做，每次点播都重跑最多 6s 的字幕搜索；
//       play() 在 App 超时内回不来，表现为一直转圈。v7 改用裸
//       详情 URL（vod_id）预热，与 play 侧键一致，共用同一趟。
//       (2) 探活全是 fetch-only：timedFetchBytes 只走原生 fetch，
//       而 App 蜘蛛运行时里全局 fetch 不存在（2026-10-22 JAVSB
//       诊断卡实证：fetch 通道在设备上 0-4ms 秒死）→ SW /v 探活、
//       通用 m3u8/mp4 探活在真机上永远失败，SW 线永不直返 /v、
//       FL/DD 等通用线永不返回直链，最终只剩 hls3 直链/嗅探兜底。
//       v7 探活改走框架 req，fetch 仅作有 fetch 环境的第二通道。
//       F4 默认线仍直返 Worker /f4、不探活；Worker v2 本体零改动。
// 播放 (v8, 2026-11-08): 站方改版导致 v7 全线仍转圈（实测坐实，见 REPORT）：
//       (1) 详情页 #sextb-player 里不再有 iframe（播放器改由 JS 经
//       POST /ajax/player 注入），extractDefaultEmbed 恒为空；(2) ajax
//       须带 pt（详情页 window.__pt，32 hex）+ 与该页同会话的
//       PHPSESSID Cookie，回包 {player_enc, next_pt, next_pk}，player
//       明文须用 __pk 做 XOR 解密；无 pt → E_TOK_LEN，无/错 Cookie →
//       E_SID，旧 pt 重用 → E_TOK_MISS；每次成功轮换 next_pt/next_pk。
//       v7 的 ajax 不带 pt，借线全灭、默认线为空 → play 恒回空地址。
//       v8：详情页同源抓取令牌+Cookie（一次 GET 的响应即令牌会话，
//       另起 GET 取 Cookie 会拿到另一会话、必 E_SID——实测坐实），
//       默认线走 ajax episode=0（站方 player_default 同款），借线
//       共用令牌链，失效时重取详情页换新令牌重试一次。Worker v2 与
//       播放地址形态（parse:0 + Worker 直返）一字未动——Worker 腿
//       已用新解密出的 embed 实测全链通（/f4→/p 1879 片→首分片纯 TS）。
//       另评估过的换思路方案：本地字节代理（24JAV/蘑菇 v2）解不了
//       令牌墙（仍须先拿到 embed）、Worker 侧全解（javcc/chaturbate
//       形态）须用户先部署 v3 且 CF 出口过站方 WAF 未验证、site-fetch
//       腿白名单无 sextb 且同样解不了令牌墙——均不及 v8 直接。
// 播放 (v9, 2026-11-08): v8 VM 全绿、真机仍全线转圈；用户两项鉴别已
//       排除 Worker 腿与站方在手机上的可达性（Safari 直开 Worker /f4
//       可播、.cc/.net 详情页都打得开），断点只剩蜘蛛侧。实测坐实：
//       令牌一次一用——任何一次 ajax（无 Cookie/错 Cookie/正确）都会
//       烧掉该 pt（无 Cookie 发一次再补正确 Cookie 即 E_TOK_MISS）。
//       故 v9 收紧会话配对：(1) 响应无 set-cookie 时清空旧会话，不让
//       上一页的 Cookie 配新令牌；(2) 显式 Cookie 只发与令牌同一响应
//       的那一份，否则不显式带、让 App 的共享 Cookie jar（若有）自己
//       处理——显式发错会话 Cookie 会覆盖 jar 的正确值并烧令牌；
//       (3) refreshTok 只认刷新响应的新会话，无新会话则删掉旧 Cookie
//       头，不拿旧 Cookie 撞新 pt；(4) play 取详情页改 getHtmlPlay：
//       每域名 10s、不走 jina（jina 页无 __pt/__pk、无播放器标记，
//       实测 35,966B 页内 __pt 0 次），直连双域名都失败即早回空。
//       Worker 侧全解（v4）另见 sextb-hls-worker-v4.js，未部署。
// 播放 (v10, 2026-11-08): v9 VM 全绿、真机仍转圈后坐实：App 既不回吐
//       响应头 set-cookie、也不给蜘蛛共享 Cookie jar，蜘蛛侧令牌流在
//       手机上无解（无 Cookie 的 ajax 恒 E_SID、且每次尝试都烧掉 pt）。
//       v4 已部署、/diag 回 ajax:"ok"（CF 出口 POST 腿通）、/resolve
//       真链已逐跳验通。v10 把令牌流整个搬到 Worker 侧：play() 只调
//       /resolve（传详情页地址 + 线路 ep），拿回 Worker 给的地址直接
//       出线；蜘蛛侧 pt/pk/XOR/ajax/Cookie、逐宿主直解、探活全部删除。
//       F4/SW 回 Worker 播放地址（parse:0）；其他宿主回原 embed +
//       sniff:true（parse:1 交播放器嗅探）。分类/列表/搜索/字幕芯未动。
// 实测根因 (2026-10-20 VM 验证): f4 CDN 的 playlist、子列表、每个分片
//       请求都必须带 Origin: https://f4scdn.com 才能 200（UA-only 403、
//       Referer 403）。其官方 api/play?ab=0 能拿签名 src，但 src 的列表与
//       分片同样查 Origin —— 这就是 v1/v2/v3 三轮真机全灭的最后一关。
// 修复史: v1 本地代理透传分片（App 本地桥传二进制失败）、v2 只代理列表
//       靠 play header 补 Origin（播放器不透传）、v3 全线嗅探（本站
//       embed 页嗅探起不了播），三轮真机均无法播放。v4 改逐宿主解析。
const KEY = 'py_sextb';
const NAME = 'SexTB';
const HOSTS = ['https://sextb.cc', 'https://sextb.net', 'https://sextb.xyz'];
const SITE = HOSTS[0];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
const REFERER = SITE + '/';

// SexTB 专用 HLS 代理 Worker 地址（sextb-hls-worker.js，用户手动部署到
// 自己的 Cloudflare 后填这里，如 https://sextb-hls.xxx.workers.dev）。
// 留空 = 未部署: F4 线路无法解析（站方 Origin 墙）、SW 走蜘蛛内解析。
const SEXTB_WORKER = 'https://sextb-hls.li768435813.workers.dev';

// 核心分类 (2026-12-04 v19：按用户令重排 + 全量分类)
// 顺序：最新 / LTX / 无码流出 / 减码 / 大屁股 / 巨乳 / 演员（筛选卡片）/ 其余全部分类
// slug 以 2026-12-04 首页源码为准（big-tits/creampie/reducing-mosaic 三处已换新 slug）；
// 未在首页出现的分类保留 2026-10-20 /genres 版 slug，若点开为空多半是 slug 又换了，报我再对。
const CATS = [
  { type_id: 'latest', type_name: '最新' },
  { type_id: 'ltx', type_name: 'LTX', slug: 'ltx-encode-s69gd8nr' },
  { type_id: 'uncensored-leaked', type_name: '无码流出', slug: 'uncensored-leaked-8iodxgmu' },
  { type_id: 'reducing-mosaic', type_name: '减码', slug: 'reducing-mosaic-jq0v0jfe' },
  { type_id: 'big-asses', type_name: '大屁股', slug: 'big-asses-5wu4ywmm' },
  { type_id: 'huge-butt', type_name: '巨尻' },
  { type_id: 'big-tits', type_name: '巨乳', slug: 'big-tits-31o5h91z' },
  { type_id: 'actress', type_name: '演员' },
  { type_id: 'censored', type_name: '有码', slug: 'censored' },
  { type_id: 'uncensored', type_name: '无码', slug: 'uncensored-dc02d84q' },
  { type_id: 'amateur', type_name: '素人', slug: 'amateur-9yvovjqr' },
  { type_id: 'subtitle', type_name: '中文字幕', slug: 'subtitle' },
  { type_id: 'english-subtitle', type_name: '英字幕', slug: 'english-subtitle-8rpwhwew' },
  { type_id: 'digital-mosaic', type_name: '数码有码', slug: 'digital-mosaic-merf7vyh' },
  { type_id: 'minimal-mosaic', type_name: '低马赛克', slug: 'minimal-mosaic-csskw5dg' },
  { type_id: 'anal', type_name: '肛交', slug: 'anal-i110qb2f' },
  { type_id: 'av-idol', type_name: 'AV偶像', slug: 'av-idol-iehlutfv' },
  { type_id: 'beautiful-girl', type_name: '美少女', slug: 'beautiful-girl-gfj6q48a' },
  { type_id: 'beautiful-pussy', type_name: '美鲍', slug: 'beautiful-pussy-8f77qp0x' },
  { type_id: 'blowjob', type_name: '口交', slug: 'blowjob-6w43evzo' },
  { type_id: 'bondage', type_name: '捆绑', slug: 'bondage-wywuaggb' },
  { type_id: 'bukkake', type_name: '口爆', slug: 'bukkake-x1shvx5k' },
  { type_id: 'cheating-wife', type_name: '人妻', slug: 'cheating-wife-5t8dbpw4' },
  { type_id: 'cosplay', type_name: 'Cosplay', slug: 'cosplay-d5rzeneh' },
  { type_id: 'creampie', type_name: '中出', slug: 'creampie-3zhce80d' },
  { type_id: 'cumshot', type_name: '射精', slug: 'cumshot-6tipk14z' },
  { type_id: 'deep-throat', type_name: '深喉', slug: 'deep-throat-mdtpchzx' },
  { type_id: 'doggy-style', type_name: '后入', slug: 'doggy-style-qvhstnax' },
  { type_id: 'drama', type_name: '剧情', slug: 'drama-77m63t0l' },
  { type_id: 'facials', type_name: '颜射', slug: 'facials-h095hk17' },
  { type_id: 'fc2', type_name: 'FC2', slug: 'fc2' },
  { type_id: 'featured-actress', type_name: '精选女优', slug: 'featured-actress-voyryejw' },
  { type_id: 'lesbian', type_name: '蕾丝', slug: 'lesbian-9akyznh5' },
  { type_id: 'maid', type_name: '女仆', slug: 'maid-vkrzm0oo' },
  { type_id: 'massage', type_name: '按摩', slug: 'massage-0ypm730h' },
  { type_id: 'mature-woman', type_name: '成熟女性', slug: 'mature-woman-pj7rh291' },
  { type_id: 'milf', type_name: '熟女', slug: 'milf-k01m582n' },
  { type_id: 'nurse', type_name: '护士', slug: 'nurse-kor7sr6n' },
  { type_id: 'office-lady', type_name: 'OL', slug: 'office-lady-pjv31x9c' },
  { type_id: 'school-girl', type_name: '学生', slug: 'school-girl-aze0q30d' },
  { type_id: 'squirting', type_name: '潮吹', slug: 'squirting-1t5r5wb9' },
  { type_id: 'teen', type_name: '少女', slug: 'teen-gk3kz0pk' },
  { type_id: 'threesome', type_name: '3P4P', slug: 'threesome--foursome-3r7836if' },
  { type_id: 'voyeur', type_name: '偷拍', slug: 'voyeur-9thq5fr5' },
];

// 女优筛选卡片（2026-12-04 v19：从用户发的首页源码提取，去重 89 位；名字型 slug 优先，hash 型兜底）
const ACTRESSES = [
  { n: "Ai Sayama", v: "ai-sayama" }, { n: "Aika", v: "aika" }, { n: "Airi", v: "airi" }, { n: "Aka Asuka", v: "qhcvgnp21" },
  { n: "Akari", v: "akari" }, { n: "Aki", v: "aki" }, { n: "Aoi", v: "aoi" }, { n: "Aya", v: "aya" },
  { n: "Ayaka", v: "ayaka" }, { n: "Hana", v: "hana" }, { n: "Hana Haruna", v: "hana-haruna" }, { n: "Haru", v: "haru" },
  { n: "HIKARI", v: "hikari" }, { n: "Hikaru", v: "hikaru" }, { n: "Hikaru Nagi", v: "hikaru-nagi" }, { n: "Him", v: "him" },
  { n: "HIMARI", v: "himari" }, { n: "Hina", v: "hina" }, { n: "Hitomi", v: "hitomi-hitomi-tanaka" }, { n: "Ichika", v: "ichika" },
  { n: "Julia", v: "julia" }, { n: "Kaho", v: "kaho" }, { n: "Kana", v: "kana" }, { n: "Kanako Ioka", v: "kanako-ioka" },
  { n: "Kanna", v: "kanna" }, { n: "Kanna Seto", v: "kanna-seto" }, { n: "Karen", v: "karen" }, { n: "Mai", v: "mai" },
  { n: "Maki", v: "maki" }, { n: "Mako", v: "mako" }, { n: "Mako Oda", v: "mako-oda" }, { n: "Mari", v: "mari" },
  { n: "Maria", v: "maria" }, { n: "Marina", v: "marina" }, { n: "Meari Tachibana", v: "kn257tc95" }, { n: "Meguri", v: "meguri" },
  { n: "Mei", v: "mei" }, { n: "Mia", v: "mia" }, { n: "Mina", v: "mina" }, { n: "Mina Kitano", v: "mina-kitano" },
  { n: "Minami", v: "minami" }, { n: "MINAMO", v: "minamo" }, { n: "Mio", v: "mio" }, { n: "Miru", v: "miru" },
  { n: "Miu", v: "miu" }, { n: "Miu Shiromine", v: "miu-shiromine" }, { n: "Miyu", v: "miyu" }, { n: "Momo", v: "momo" },
  { n: "Momoka", v: "momoka" }, { n: "Nagi", v: "nagi" }, { n: "Nana", v: "nana" }, { n: "Nanami", v: "nanami" },
  { n: "Nao", v: "nao" }, { n: "Nao Jinguji", v: "nao-jinguji" }, { n: "Nene", v: "nene" }, { n: "Rara Anzai", v: "rara-anzai" },
  { n: "Rei", v: "rei" }, { n: "Rei Kamiki", v: "rei-kamiki" }, { n: "Rei Kimura", v: "rei-kimura" }, { n: "Reiko", v: "reiko" },
  { n: "Ren", v: "ren--ran" }, { n: "Rena", v: "rena" }, { n: "Rin", v: "rin" }, { n: "Rio", v: "rio" },
  { n: "Riri", v: "riri" }, { n: "Ririko", v: "ririko" }, { n: "Saeko Matsushita", v: "saeko-matsushita" }, { n: "Saika Kawakita", v: "saika-kawakita" },
  { n: "Saki", v: "saki" }, { n: "Sakura", v: "sakura" }, { n: "Sayuri", v: "sayuri" }, { n: "Sayuri Hayama", v: "sayuri-hayama" },
  { n: "Shiori", v: "shiori" }, { n: "Sora", v: "sora" }, { n: "Suzu", v: "suzu" }, { n: "Tina", v: "tina" },
  { n: "Tsukasa Aoi", v: "tsukasa-aoi" }, { n: "Yua", v: "yua" }, { n: "Yua Mikami", v: "yua-mikami" }, { n: "YUI", v: "yui" },
  { n: "Yui Hatano", v: "yui-hatano" }, { n: "Yuka", v: "yuka" }, { n: "Yuki", v: "yuki" }, { n: "Yumi", v: "yumi" },
  { n: "Yumi Kazama", v: "yumi-kazama" }, { n: "Yuna", v: "yuna" }, { n: "Yuri", v: "yuri" }, { n: "Yuri Oshikawa", v: "yuri-oshikawa" },
  { n: "Yuu", v: "yuu" },
];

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

function fixUrl(u) {
  u = t(u);
  if (!u) return '';
  if (u.startsWith('//')) return 'https:' + u;
  if (u.startsWith('/')) return SITE + u;
  if (/^https?:\/\//.test(u)) return u;
  return SITE + '/' + u;
}

// 判断返回内容是否为拦截/验证页 (Cloudflare WAF 拦截、托管挑战等)
// 注意: 正常页面 head 里也含 challenges.cloudflare.com 的 CF 注入脚本，不能用它判定，
// 只认拦截页特有的文案与标题
function isBlockedPage(html) {
  if (!html || typeof html !== 'string') return true;
  if (html.length < 500) return true;
  const head = html.slice(0, 3000);
  if (/Your request was blocked/i.test(head)) return true;
  if (/<title>[^<]*(Just a moment|Attention Required)/i.test(head)) return true;
  if (/Performing security verification/i.test(head)) return true;
  if (/Sorry, you have been blocked/i.test(head)) return true;
  return false;
}

// 把任意本站 URL 拆成 path，候选域名按 [原域名, .cc, .net] 排序
function hostOrder(url) {
  const order = [];
  const m = t(url).match(/^https?:\/\/([^/]+)/i);
  if (m) {
    const h = 'https://' + m[1].toLowerCase();
    if (HOSTS.includes(h)) order.push(h);
  }
  for (const h of HOSTS) if (!order.includes(h)) order.push(h);
  return order;
}

function pathOf(url) {
  const u = t(url);
  const m = u.match(/^https?:\/\/[^/]+(\/.*)$/i);
  if (m) return m[1];
  return u.startsWith('/') ? u : '/' + u;
}

// 带超时的原生 fetch 取文本
async function timedFetchText(url, headers, timeoutMs) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), timeoutMs || 25000);
  try {
    const r = await fetch(url, { headers, signal: ctl.signal });
    if (!r.ok) return '';
    return await r.text();
  } catch (e) {
    return '';
  } finally {
    clearTimeout(to);
  }
}

// 单次取页面 (req 通道 + fetch 通道)，命中拦截页视为失败
async function rawGet(url, headers, timeoutMs) {
  const to = timeoutMs || 25000;
  // 通道1: 框架 req
  try {
    const { data, status } = await req.get(url, { headers, timeout: to });
    if (status === 200 && typeof data === 'string' && !isBlockedPage(data)) {
      return data;
    }
  } catch (e) { /* 换通道2 */ }
  // 通道2: 原生 fetch
  const txt = await timedFetchText(url, headers, to);
  if (txt && !isBlockedPage(txt)) return txt;
  return '';
}

function pageHeaders(referer, extraHeaders) {
  return {
    'User-Agent': UA,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.7',
    'Sec-Fetch-Site': 'none',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Dest': 'document',
    'Referer': referer || REFERER,
    ...(extraHeaders || {}),
  };
}

// 兜底通道: jina reader 取原始 HTML (直连全失败时使用)
async function fetchViaJina(host, path) {
  const jinaUrl = 'https://r.jina.ai/' + host + path;
  const headers = {
    'User-Agent': UA,
    'x-respond-with': 'html',
  };
  try {
    const { data, status } = await req.get(jinaUrl, { headers, timeout: 40000 });
    if (status === 200 && typeof data === 'string' && !isBlockedPage(data)) {
      if (data.includes('tray-item') || data.length > 5000) return data;
    }
  } catch (e) { /* 换 fetch */ }
  const txt = await timedFetchText(jinaUrl, headers, 40000);
  if (txt && !isBlockedPage(txt) && txt.length > 5000) return txt;
  return '';
}

// 多域名 failover 取页面: 逐个域名直连，全失败再逐个域名走 jina 兜底
// 注意: 非本站 URL (如 f4scdn embed 页) 不做域名替换，直接原 URL 请求
async function getHtml(url, extraHeaders) {
  const m = t(url).match(/^https?:\/\/([^/]+)/i);
  const host = m ? m[1].toLowerCase() : '';
  if (!/sextb\.(net|cc|xyz)$/.test(host)) {
    return rawGet(url, pageHeaders(m ? 'https://' + host + '/' : REFERER, extraHeaders));
  }
  const path = pathOf(url);
  // 2026-12-15: detail/play 只走 .xyz（.cc/.net 验证墙，逐个试只烧时间+烧 pt 会话）
  const hosts = /sextb\.xyz/.test(url) ? ['https://sextb.xyz'] : hostOrder(url);
  for (const h of hosts) {
    const html = await rawGet(h + path, pageHeaders(h + '/', extraHeaders));
    if (html) return html;
  }
  for (const h of hosts) {
    const html = await fetchViaJina(h, path);
    if (html) return html;
  }
  return '';
}

// 解析视频卡片: div.tray-item > a[href="/{code}"] > img.tray-item-thumbnail
// 注意: 1) 站点懒加载，真实封面在 data-src，src 是 default-cover.jpg 占位图；
//       2) 卡片 class 带修饰时 (如 "tray-item tray-item-uncensored") 也要匹配，
//          但 tray-item-trailer 预告片块与 tray-item-* 子元素要排除；
//       3) href 域名兼容 .net/.cc。
// 番号缓存（2026-12-06）：sextb 部分标题的地址是乱码 slug（如 mida-385-rm
// 是 /54nsc6hjt），拿 slug 去同族站找片必然 404——跨源现铸全落空、一直转圈
// （能播的 jqj-009-rm 地址正好是番号，所以一直正常）。列表卡片自带真番号
// （tray-item-code），parseCards 时按 vod_id 存下，跨源候选改用真番号拼。
const SX_CODE_CACHE = new Map();
function sxCodePut(durl, code) {
  if (!durl || !code) return;
  SX_CODE_CACHE.set(durl, String(code));
  if (SX_CODE_CACHE.size > 3000) SX_CODE_CACHE.delete(SX_CODE_CACHE.keys().next().value);
}
function parseCards(html) {
  const out = [];
  const seen = new Set();
  const re = /<div class="tray-item(?:\s[^"]*)?">\s*<a\s[^>]*href="(?:https?:\/\/sextb\.(?:net|cc|xyz))?(\/[a-z0-9][a-z0-9\-]{3,40})"[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const path = m[1];
    if (seen.has(path)) continue;
    seen.add(path);
    const win = html.slice(m.index, m.index + 2500);
    // 标题: img alt 属性
    let title = '';
    const altM = win.match(/<img[^>]+alt="([^"]+)"/);
    if (altM) title = clean(altM[1]);
    // 封面: 优先 data-src (懒加载真实地址)
    let pic = '';
    const dsM = win.match(/data-src="(https?:\/\/[^"]+)"/) || win.match(/data-src="(\/\/[^"]+)"/);
    if (dsM && !dsM[1].includes('default-cover')) pic = fixUrl(dsM[1]);
    if (!pic) {
      const srcM = win.match(/<img[^>]+src="(https?:\/\/[^"]+)"/) || win.match(/<img[^>]+src="(\/\/[^"]+)"/);
      if (srcM && !srcM[1].includes('default-cover')) pic = fixUrl(srcM[1]);
    }
    // 番号: div.tray-item-code
    let code = '';
    const cdM = win.match(/tray-item-code">([^<]+)</);
    if (cdM) code = clean(cdM[1]);
    out.push({
      vod_id: fixUrl(path),
      vod_name: title || code || path.replace(/^\//, ''),
      vod_pic: pic,
      vod_remarks: code,
    });
    if (code) sxCodePut(fixUrl(path), code);
  }
  return out;
}

function parsePagecount(html) {
  const nums = [...html.matchAll(/\/pg-(\d+)/g)].map(x => parseInt(x[1], 10)).filter(n => n > 0 && n < 100000);
  return nums.length ? Math.max(...nums) : 1;
}

function catOf(tid) {
  return CATS.find(c => c.type_id === tid) || CATS[0];
}

// 巨尻分类（2026-12-06 用户令加在大屁股后）：站方 genre slug 带随机后缀、
// 机房出口取不到分类索引，现取 /genres 自动找（30 分钟缓存）；找不到时
// 列表回诊断卡，把 butt 相关候选 slug 打出来供坐实。
let HB_CACHE = { slug: '', ts: 0, cands: [] };
async function resolveHugeButtSlug() {
  if (HB_CACHE.slug && Date.now() - HB_CACHE.ts < 30 * 60 * 1000) return HB_CACHE.slug;
  const html = await getHtml(SITE + '/genres').catch(() => '');
  const found = [];
  const re = /<a[^>]*href="\/genre\/([a-z0-9-]+)"[^>]*>([^<]*)/gi;
  let m;
  while ((m = re.exec(html)) !== null) found.push([m[1], t(m[2])]);
  if (!found.length) {
    const re2 = /\/genre\/([a-z0-9-]+)/gi;
    while ((m = re2.exec(html)) !== null) found.push([m[1], '']);
  }
  HB_CACHE.cands = found.filter(x => /butt|ass/i.test(x[0]) || /butt|ass/i.test(x[1])).map(x => x[0]);
  let pick = found.find(x => /huge butt|big butt|giant butt|huge ass/i.test(x[1]));
  if (!pick) pick = found.find(x => /^(huge-butt|big-butt|giant-butt|huge-ass|big-ass)-/.test(x[0]));
  HB_CACHE.slug = pick ? pick[0] : '';
  HB_CACHE.ts = Date.now();
  return HB_CACHE.slug;
}

function catUrl(cat, page) {
  if (cat.type_id === 'latest') {
    return page > 1 ? `${SITE}/pg-${page}` : SITE + '/';
  }
  const slug = cat.slug || cat.type_id;
  if (/^https?:\/\//.test(slug)) return slug;
  const base = slug.includes('/') ? `${SITE}/${slug}` : `${SITE}/genre/${slug}`;
  return page > 1 ? `${base}/pg-${page}` : base;
}

function buildList(url, page, limit) {
  limit = limit || 30;
  return getHtml(url).then(html => {
    if (!html) return { page, pagecount: page, limit, total: 0, list: [] };
    const list = parseCards(html);
    const pc = parsePagecount(html);
    // 列表预热：前 8 条后台现铸跨源嵌页，点进详情/播放直接命中缓存
    for (const it of list.slice(0, 8)) {
      const u = it && it.vod_id ? (/^https?:\/\//.test(it.vod_id) ? it.vod_id : fixUrl(it.vod_id)) : '';
      
    }
    return { page, pagecount: Math.max(pc, page), limit, total: list.length, list };
  });
}

async function init(reqIn) {
  return {};
}

async function home(reqIn) {
  const cls = CATS.map(c => ({ type_id: c.type_id, type_name: c.type_name }));
  const html = await getHtml(SITE + '/');
  // v18：首页不截 30 条，返回全部卡片（首页是多区合集，30 条是人为截断）
  const list = html ? parseCards(html) : [];
  for (const it of list.slice(0, 8)) {
    const u = it && it.vod_id ? (/^https?:\/\//.test(it.vod_id) ? it.vod_id : fixUrl(it.vod_id)) : '';
    
  }
  // v19：演员分类配筛选小卡片（女优 89 位，点卡片切女优看她的全部作品）
  return {
    class: cls,
    filters: {
      actress: [{ key: 'actress', name: '女优', value: ACTRESSES.map(a => ({ n: a.n, v: a.v })) }],
    },
    list,
  };
}

async function category(reqIn) {
  const body = reqIn?.body || {};
  const tid = t(body.tid || body.id) || 'latest';
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const cat = catOf(tid);
  if (cat.type_id === 'huge-butt') {
    const slug = await resolveHugeButtSlug();
    if (!slug) {
      return { page: 1, pagecount: 1, limit: 30, total: 1, list: [{ vod_id: 'diag', vod_name: '巨尻地址没找到（截图发我）', vod_pic: '', vod_remarks: '候选:' + (HB_CACHE.cands.join(',') || '无') }] };
    }
    const base = SITE + '/genre/' + slug;
    return buildList(page > 1 ? base + '/pg-' + page : base, page, 30);
  }
  if (cat.type_id === 'actress') {
    // v19：演员分类——默认显示第一位女优，筛选小卡片切女优（点卡片看该女优全部作品）。
    // 注意：category 回包不带 filter 字段，筛选卡片只由 home() 下发（pornhub 同款做法）。
    const flt = (body && (body.filters || body.extend)) || {};
    let av = flt.actress;
    if (av && typeof av === 'object') av = av.value || av.v || '';
    av = t(av);
    if (!ACTRESSES.some(a => a.v === av)) av = ACTRESSES[0].v;
    const url = page > 1 ? SITE + '/actress/' + av + '/pg-' + page : SITE + '/actress/' + av;
    return buildList(url, page, 30);
  }
  if (cat.type_id === 'latest') {
    // v20 (2026-12-04)：最新可往下翻。第 1 页 = 站方首页全部卡片（去重 62 部）；
    // 第 2 页起 = 三大分类（有码/无码/素人）同页号并行取、交错去重，继续往下翻。
    // （首页本身无翻页，翻页只能靠分类页续；第 1 页与分类第 1 页内容有重叠，
    //  故第 2 页起直接取分类第 2 页，避免重复。）
    if (page === 1) {
      const html = await getHtml(SITE + '/').catch(() => '');
      const list = html ? parseCards(html) : [];
      for (const it of list.slice(0, 8)) {
        const u = it && it.vod_id ? (/^https?:\/\//.test(it.vod_id) ? it.vod_id : fixUrl(it.vod_id)) : '';
        
      }
      return { page: 1, pagecount: list.length ? 2 : 1, limit: list.length || 30, total: list.length, list };
    }
    const cats3 = [catOf('censored'), catOf('uncensored'), catOf('amateur')];
    const htmls = await Promise.all(cats3.map(c => getHtml(catUrl(c, page)).catch(() => '')));
    const per = htmls.map(h => h ? parseCards(h) : []);
    const merged = [];
    const seen = {};
    const maxLen = Math.max(per[0].length, per[1].length, per[2].length);
    for (let i = 0; i < maxLen; i++) {
      for (let j = 0; j < per.length; j++) {
        const it = per[j][i];
        if (it && it.vod_id && !seen[it.vod_id]) { seen[it.vod_id] = true; merged.push(it); }
      }
    }
    for (const it of merged.slice(0, 8)) {
      const u = it && it.vod_id ? (/^https?:\/\//.test(it.vod_id) ? it.vod_id : fixUrl(it.vod_id)) : '';
      
    }
    return { page, pagecount: merged.length ? page + 1 : page, limit: 30, total: merged.length, list: merged };
  }
  return buildList(catUrl(cat, page), page, 30);
}

// 从详情页提取 filmId 和服务器 (episode) 列表
// （2026-11-21 v11：放宽匹配——class 只认 btn-player、data-source/data-id
// 各自取、名字从去标签后的按钮文本取首个 [A-Z0-9]{2,} 词；VIP 按钮跳过）
function extractPlayerInfo(html) {
  let filmId = '';
  const fm = html.match(/filmId\s*[:=]\s*["']?(\d+)/);
  if (fm) filmId = fm[1];
  const episodes = [];
  const re = /<button[^>]*class="[^"]*btn-player[^"]*"[^>]*>([\s\S]{0,200}?)<\/button>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const tag = m[0];
    // VIP 按钮跳过：class 可能是 btn-player-vip（连字符）或 btn-player vip（空格）
    const cm = tag.match(/class="([^"]*)"/i);
    if (cm && /\bvip\b/i.test(cm[1])) continue;
    const sm = tag.match(/data-source="(\d+)"/i);
    const dm = tag.match(/data-id="(\d+)"/i);
    if (!sm || !dm) continue;
    const inner = clean(m[1]);
    const nm = (inner.match(/[A-Z0-9]{2,}/) || [])[0] || '';
    if (!nm || nm === 'VIP') continue;
    // 注意：data-source 是线路/宿主的编号，不是 filmId（v12 前误标为 filmId，
    // 导致 ajax 把它当 filmId 发、站方直接拒掉，全线路转圈；filmId 只能取页面的 filmId）。
    episodes.push({ source: sm[1], episode: dm[1], name: nm });
  }
  return { filmId, episodes };
}

// 令牌提取：详情页 window.__pt/__pk（32 hex）。
function tokensOf(html) {
  const h = String(html || '');
  const pt = (h.match(/__pt\s*[:=]\s*["']([0-9a-fA-F]{16,})["']/) || [])[1] || '';
  const pk = (h.match(/__pk\s*[:=]\s*["']([0-9a-fA-F]{16,})["']/) || [])[1] || '';
  return { pt, pk };
}

// ---------- 设备侧 ajax（2026-11-23 v12）：Worker /ajax 已死 ----------
// 根因：站方现 403 封 Cloudflare 出口——Worker /diag 回 FETCH_FAIL 403，
// Worker /ajax（POST /ajax/player）回 HTTP_403（新鲜 pt/pk 实测）；
// 蜘蛛取详情页提 pt 再调 Worker /ajax 必然空手，play 回 parse:0 空 url
// → 全线路无限转圈。修复：POST /ajax/player 改由设备（手机住宅出口，
// 站方不拦）直发；Worker 只剩 /f4（f4scdn 不拦 CF，实测可取）继续用。
// Cookie：pt 与 PHPSESSID 同会话绑定（无 Cookie/错 Cookie 发 ajax 恒
// E_SID）；详情页直取时顺带从响应头取 set-cookie，POST 时原样带回。
// 响应头取不到时也照发（11-23 Worker 无 Cookie 曾一次通），E_SID/E_TOK
// 时重取详情页换新 pt 再试一轮。
function cookieOf(headers) {
  try {
    if (!headers) return '';
    let raw = '';
    if (typeof headers.getSetCookie === 'function') {
      const arr = headers.getSetCookie();
      if (arr && arr.length) raw = arr.join(', ');
    }
    if (!raw) raw = headers['set-cookie'] || headers['Set-Cookie'] || '';
    if (Array.isArray(raw)) raw = raw.join(', ');
    if (typeof raw !== 'string' || !raw) return '';
    const attrs = { expires: 1, path: 1, domain: 1, 'max-age': 1, samesite: 1, secure: 1, httponly: 1 };
    // 2026-12-16 诊断四版：同名 cookie 后到为准。站方一响应里可能先下旧
    // PHPSESSID 再轮换新值，旧版 seen 保留第一个，拿旧会话配新 pt 必 E_SID。
    const jar = {};
    const re = /([A-Za-z0-9_-]+)=([^;,]+)/g;
    let m;
    while ((m = re.exec(raw)) !== null) {
      const name = m[1];
      if (attrs[name.toLowerCase()]) continue;
      jar[name] = m[2];
    }
    return Object.keys(jar).map((k) => k + '=' + jar[k]).join('; ');
  } catch (e) { return ''; }
}

// 直取详情页，同时拿 Cookie（与 pt 同会话；jina 腿无 Cookie，不走这路）
// 手动跟跳逐跳收 set-cookie 进 jar：axios 自动跟跳只暴露末跳响应头，
// 中间跳的会话 cookie 会丢，pt 与会话对不上时 ajax 被站方拒（全线转圈）。
let SX_DIR = '';
let SX_BLOCKED_UNTIL = 0; // 直连被验证墙拦的判定缓存：期内详情直接回兜底，不再逐腿等超时
let SX_JAR = {}; // 2026-12-18 自愈：成功会话的 cookie 全局留存，下一片/重进种子复用（旧版每片空 jar，CF/PHPSESSID 每次从零，过阵就被拦 NO_HTML）
async function fetchDetailDirect(url, attempt) {
  let path = '/';
  try { const u = new URL(url); path = u.pathname + u.search; } catch (e) { /* 用原样 */ }
  // 2026-12-18 自愈：旧版只试 .xyz 一次就判死。改 .xyz→.cc→.net 逐个试，
  // 一家被拦换下一家；403 不再直接 break 全灭。
  const hosts = attempt ? ['https://sextb.xyz'] : ['https://sextb.xyz', 'https://sextb.cc', 'https://sextb.net'];
  const diags = [];
  for (const host of hosts) {
    const jar = {};
    const jarStr = () => Object.keys(jar).map((k) => k + '=' + jar[k]).join('; ');
    const absorb = (headers) => {
      const ck = cookieOf(headers);
      if (!ck) return;
      for (const pair of ck.split('; ')) {
        const i = pair.indexOf('=');
        if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
      }
    };
    const getOnce = async (cur) => {
      const hd = pageHeaders(host + '/');
      hd['Sec-CH-UA'] = '"Google Chrome";v="128", "Chromium";v="128", "Not;A=Brand";v="24"';
      hd['Sec-CH-UA-Mobile'] = '?0';
      hd['Sec-CH-UA-Platform'] = '"Windows"';
      hd['Upgrade-Insecure-Requests'] = '1';
      const ck = jarStr();
      if (ck) hd['Cookie'] = ck;
      return req.get(cur, {
        headers: hd, timeout: 4500, responseType: 'text',
        transformResponse: [(d) => d], validateStatus: () => true, maxRedirects: 0,
      });
    };
    // 2026-12-23：先暖首页拿新会话再取详情（种子旧 cookie 会毒化致 403，大退重进即犯）
    try { const wr = await getOnce(host + '/'); if (wr) absorb(wr.headers); } catch (e) {}
    let cur = host + path;
    let lastDiag = 'EXC';
    for (let hop = 0; hop < 5; hop++) {
      let r = null;
      try { r = await getOnce(cur); } catch (e) { lastDiag = 'EXC'; break; }
      if (!r) { lastDiag = 'EXC'; break; }
      absorb(r.headers);
      const loc = r.headers && (r.headers.location || r.headers.Location);
      if (loc && r.status >= 300 && r.status < 400) {
        try { cur = new URL(loc, cur).toString(); } catch (e) { break; }
        continue;
      }
      const len = typeof r.data === 'string' ? r.data.length : 0;
      lastDiag = (r.status || 0) + ':' + len + (r.status === 200 && isBlockedPage(r.data) ? ':BLK' : '');
      if (r.status === 200 && typeof r.data === 'string' && !isBlockedPage(r.data)) {
        SX_DIR = host.replace('https://', '') + ':' + lastDiag;
        SX_JAR = Object.assign({}, jar);
        return { html: r.data, cookie: jarStr(), origin: host };
      }
      break;
    }
    diags.push(host.replace('https://', '') + ':' + lastDiag);
  }
  SX_DIR = diags.join(',');
  // 2026-12-18 自愈：三家全灭再空 jar 重试一轮 .xyz（种子 cookie 可能已毒），
  // 还不行才回空；诊断保留每家状态码，不再被 NOSESS 覆盖看不见。
  if (!attempt) {
    const retry = await fetchDetailDirect(url, 1);
    if (retry.html) return retry;
  }
  if (/403/.test(SX_DIR)) SX_BLOCKED_UNTIL = Date.now() + 600000;
  return { html: '', cookie: '', origin: '' };
}

const B64TAB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64ToBytes(b64) {
  let clean = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  while (clean.length % 4) clean += '=';
  const rev = {};
  for (let i = 0; i < B64TAB.length; i++) rev[B64TAB[i]] = i;
  const out = [];
  for (let i = 0; i + 4 <= clean.length; i += 4) {
    const c0 = rev[clean[i]];
    const c1 = rev[clean[i + 1]];
    const c2 = clean[i + 2] === '=' ? 0 : rev[clean[i + 2]];
    const c3 = clean[i + 3] === '=' ? 0 : rev[clean[i + 3]];
    if (c0 == null || c1 == null || c2 == null || c3 == null) return null;
    out.push((c0 << 2) | (c1 >> 4));
    if (clean[i + 2] !== '=') out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (clean[i + 3] !== '=') out.push(((c2 & 3) << 6) | c3);
  }
  return out;
}
// XOR 解密 player_enc（Worker xorDecryptPlayer 同款，纯字符串操作）
function xorDecryptPlayer(enc, key) {
  if (!enc || !key) return '';
  const bytes = b64ToBytes(enc);
  if (!bytes || !bytes.length) return '';
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i] ^ key.charCodeAt(i % key.length));
  return out;
}
function iframeSrc(playerHtml) {
  const html = String(playerHtml || '');
  const em = html.match(/<iframe[^>]+src="(https?:\/\/[^"]+)"/) || html.match(/<iframe[^>]+src="(\/\/[^"]+)"/);
  if (!em) return '';
  return em[1].startsWith('//') ? 'https:' + em[1] : em[1];
}
function embedFromAjaxJson(j, pk) {
  if (!j || j.error) return '';
  if (j.player) return iframeSrc(j.player);
  if (j.player_enc && pk) return iframeSrc(xorDecryptPlayer(j.player_enc, pk));
  return '';
}

// 设备侧 POST /ajax/player（Worker v4Ajax 同款请求体与请求头）
// 每条出口都设诊断阶段：HTTP 码 / CF 挑战页 / 非 JSON / 异常原文
const SX_WORKER = 'https://sextb-hls.li768435813.workers.dev';
async function postAjaxPlayer(origin, filmId, episode, pt, pk, cookie, durl, av) {
  const body = 'episode=' + encodeURIComponent(episode) + '&filmId=' + encodeURIComponent(filmId) + '&pt=' + encodeURIComponent(pt) + '&ts=&av=' + encodeURIComponent(av || '[]');
  const headers = {
    'User-Agent': UA,
    'Referer': durl || (origin + '/'),
    'Origin': origin,
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'Accept': 'application/json, text/javascript, */*; q=0.01',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.7',
    'X-Requested-With': 'XMLHttpRequest',
    'Sec-CH-UA': '"Google Chrome";v="128", "Chromium";v="128", "Not;A=Brand";v="24"',
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': '"Windows"',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Dest': 'empty',
  };
  if (cookie) headers['Cookie'] = cookie;
  // 通道1: req.post（不抛状态码异常，原文判定）
  try {
    const r = await req.post(origin + '/ajax/player', body, { headers, timeout: 8000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true });
    const raw = typeof r.data === 'string' ? r.data : JSON.stringify(r.data || '');
    let j = null;
    try { j = raw ? JSON.parse(raw) : null; } catch (e) { j = null; }
    if (j && j.error) sxStage('AJAX_ERR:' + String(j.code || j.error).slice(0, 24));
    else if (r.status && r.status !== 200) sxStage('AJAX_HTTP:' + r.status);
    else if (!j) sxStage(/just a moment|challenge-platform|cf_chl/i.test(raw) ? 'AJAX_CF' : 'AJAX_HTML:' + raw.length);
    const em = embedFromAjaxJson(j, pk);
    // pt 一次性：成功必轮换 next_pt/next_pk，必须带回给会话缓存，
    // 旧版扔掉轮换令牌，下一条线/下一次点播拿旧 pt 必 E_TOK（能播几分钟又全转圈）
    const rot = { embed: em || '', next_pt: (j && j.next_pt) || '', next_pk: (j && j.next_pk) || '', error: (j && (j.code || j.error)) || '' };
    if (em) sxStage('EMBED_OK');
    else if (j && !j.error) sxStage('NO_EMBED');
    return rot;
  } catch (e) { sxStage('AJAX_EXC:' + String((e && e.message) || e).slice(0, 24)); }
  // 2026-12-15: 删 Worker /ajax 回落——机房出口被站方 403 已坐实，
  // 每条线白等 12 秒，四线串行必超 App 点播时限（转圈主因之一）
  return { embed: '', next_pt: '', next_pk: '', error: 'EXC' };
}

// 诊断阶段标记（2026-12-03）：ajax 各步结果记入 SX_STAGE，detail 探针写进 remarks 供真机截图定位。
let SX_STAGE = '';
let SX_GATE = ''; let SX_GATE_TS = 0; let SX_GATE_URL = '';
let SX_LAST = { url: '', info: '', ts: 0 }; let SX_AV_INFO = '';
// 2026-12-15 诊断二版：每一步都记（旧版只记 ajax 失败，ajax 成功后清掉，
// 解析/分片层转圈时详情什么诊断都没有，他截图坐实）。诊断进标题开头必看。
function sxLast(durl, info) {
  const prev = (SX_LAST.url === durl && Date.now() - SX_LAST.ts < 10 * 60 * 1000) ? SX_LAST.info : '';
  const merged = prev && !prev.includes(info) ? (prev + ' ' + info) : (prev || info);
  SX_LAST = { url: durl, info: merged.slice(-180), ts: Date.now() };
}
const SX_EMBED_CACHE = new Map();
function sxStage(x) { SX_STAGE = x; }
function sxDiag(durl) {
  const d = (SX_LAST.url === durl && Date.now() - SX_LAST.ts < 10 * 60 * 1000) ? SX_LAST.info : '';
  return d || ('NO_CODE dir:' + (SX_DIR || '?') + ' stage:' + (SX_STAGE || '?') + ' av' + (SX_AV_INFO || '?'));
}

// 2026-12-15 会话缓存：详情页 html/cookie/pt/pk/filmId/线路一次取齐存下，
// 每条线 ajax 后用 next_pt/next_pk 轮换更新；点播不再逐线重取详情+暖会话。
const SX_SESS_CACHE = new Map();
// 2026-12-15 Ad blocker 根因：站方 /ajax/player 带 av 广告证明（sxAb.proof()：
// 页面广告脚本 data-spots/data-spot/data-ad 真被浏览器取过才给名单），没证明
// 一天只放 2 部、第三部起 E_ADBLOCK（正对上播两三部后全转圈、有的 Ad blocker）。
// 照站方做法：从详情页抽广告脚本地址、真取一遍，取到的名单作 av 发回。
function adSrcsOf(html, origin) {
  const out = [];
  for (const m of String(html || '').matchAll(/<script\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/data-spots|data-spot|data-ad/i.test(tag)) continue;
    const sm = tag.match(/src="([^"]+)"/i);
    if (!sm) continue;
    try { const u = new URL(sm[1], origin + '/').href; if (!out.includes(u)) out.push(u); } catch (e) { /* ignore */ }
  }
  return out.slice(0, 10);
}
let SX_AV_CACHE = { av: '', ts: 0 }; let SX_AV_PROMISE = null;
async function ensureAv(sess) {
  // 2026-12-17 大退重进 E_ADBLOCK 根因（实测坐实）：popup.js 地址带每会话
  // 哈希（/js/popup.js/<32hex>，同会话不变、换会话必变），av 名单必须与
  // 本次会话详情页的广告脚本逐条一致。旧版全局缓存 30 分钟复用上一会话
  // 的名单，首次进能播、大退重进拿旧哈希恒 E_ADBLOCK（av4/4 也拦）。
  // 改：av 只认当前 sess.html 现抽的名单；不一致就重取，永不跨会话复用。
  const curSrcs = adSrcsOf(sess.html, sess.origin);
  if (sess.av) {
    try { const old = JSON.parse(sess.av); if (old.length === curSrcs.length && old.every((u, i) => u === curSrcs[i])) { SX_AV_INFO = old.length + '/' + curSrcs.length; return sess.av; } } catch (e) {}
    sess.av = '';
  }
  // 2026-12-15 二修：广告脚本全站同一套（实测 mfyd-130-rm/sw-407-rm/dldss-580-rm
  // 四条 src 完全相同，合计约 700KB）。旧版每部详情 4 秒超时重取四条，手机上
  // 常缺一条，av 名单不全被站方判拦截（没证明一天只放 2 部，正对上播几部后
  // 全转圈）。改：完整取到一次后全局缓存 30 分钟复用；12 秒超时；缺的重试
  // 一次；不完整不进全局缓存（下部再取），本部仍发已取到的名单。
  if (SX_AV_CACHE.av && Date.now() - SX_AV_CACHE.ts < 30 * 60 * 1000) {
    try { const old = JSON.parse(SX_AV_CACHE.av); if (old.length === curSrcs.length && old.every((u, i) => u === curSrcs[i])) { sess.av = SX_AV_CACHE.av; SX_AV_INFO = old.length + '/' + curSrcs.length; return sess.av; } } catch (e) {}
    SX_AV_CACHE = { av: '', ts: 0 }; // 上一会话的名单作废，不许再用
  }
  if (SX_AV_PROMISE) { const v = await SX_AV_PROMISE.catch(() => ''); if (v) { sess.av = v; return v; } }
  const work = ensureAvInner(sess);
  SX_AV_PROMISE = work;
  try { return await work; } finally { if (SX_AV_PROMISE === work) SX_AV_PROMISE = null; }
}
async function ensureAvInner(sess) {
  const srcs = adSrcsOf(sess.html, sess.origin);
  const fetchOne = async (u, ms) => {
    try {
      const r = await req.get(u, { headers: { 'User-Agent': UA, 'Referer': sess.origin + '/' }, timeout: ms || 4000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true, maxRedirects: 5 });
      return (r.status && r.status < 400) ? u : '';
    } catch (e) { return ''; }
  };
  let got = await Promise.all(srcs.map((u) => fetchOne(u, 2500))); // 2026-12-16 五版：广告脚本封顶 2.5s+重试 2s，旧版 4+3=7s 吃掉探针/点播预算
  const missing = srcs.filter((u, i) => !got[i]);
  if (missing.length) {
    const retry = await Promise.all(missing.map((u) => fetchOne(u, 2000)));
    got = srcs.map((u, i) => got[i] || retry[missing.indexOf(u)] || '');
  }
  const list = got.filter(Boolean);
  sess.av = JSON.stringify(list); SX_AV_INFO = list.length + '/' + srcs.length;
  if (srcs.length && list.length === srcs.length) SX_AV_CACHE = { av: sess.av, ts: Date.now() };
  return sess.av;
}
async function getSession(durl, force) {
  const hit = SX_SESS_CACHE.get(durl);
  if (!force && hit && Date.now() - hit.ts < 10 * 60 * 1000 && hit.pt) return hit;
  const det = await fetchDetailDirect(durl);
  if (!det.html) {
    // 2026-12-18 自愈：详情一时取不到但有旧会话（哪怕过期）先用旧的，
    // pt 轮换/ajax 自会验真伪；直接判死就是 NO_HTML 全线转圈。
    if (hit && hit.html && hit.pt) return hit;
    return null;
  }
  const { pt, pk } = tokensOf(det.html);
  const { filmId, episodes } = extractPlayerInfo(det.html);
  const sess = { html: det.html, cookie: det.cookie, origin: det.origin || 'https://sextb.xyz', pt, pk, filmId, episodes, ts: Date.now() };
  SX_SESS_CACHE.set(durl, sess);
  if (SX_SESS_CACHE.size > 50) SX_SESS_CACHE.delete(SX_SESS_CACHE.keys().next().value);
  return sess;
}
const SX_AJAX_LOCK = new Map();
const SX_AJAX_INFLIGHT = new Map();
function ajaxEmbed(durl, epName) {
  // 2026-12-16 诊断四版：同片同线在途共用一趟。旧版详情探针 9 秒竞速弃跑后
  // 后台 ajax 还占着锁，点播再排队发第二趟 ajax——烧额度、等锁超时、全 NO_OUT。
  // 现在点播直接接上探针那趟的结果，不重发。
  const key = durl + '@' + String(epName || '').toUpperCase();
  const flying = SX_AJAX_INFLIGHT.get(key);
  if (flying) return flying;
  const work = (async () => {
    const prev = SX_AJAX_LOCK.get(durl) || Promise.resolve();
    let release;
    const mine = new Promise((r) => { release = r; });
    SX_AJAX_LOCK.set(durl, prev.then(() => mine));
    await prev.catch(() => {});
    try { return await ajaxEmbedInner(durl, epName); } finally { release(); }
  })();
  SX_AJAX_INFLIGHT.set(key, work);
  work.catch(() => {}).finally(() => { if (SX_AJAX_INFLIGHT.get(key) === work) SX_AJAX_INFLIGHT.delete(key); });
  return work;
}
async function ajaxEmbedInner(durl, epName) {
  for (let round = 0; round < 2; round++) {
    const sess = await getSession(durl, round > 0);
    if (!sess || !sess.html) {
      sxStage('NO_HTML'); sxLast(durl, (epName || '?') + ':NO_HTML dir:' + (SX_DIR || '?'));
      if (round === 0) continue; // 2026-12-18 自愈：首轮取不到换会话再试，不直接判死
      return '';
    }
    if (!sess.pt) { sxStage('NO_PT'); sxLast(durl, (epName || '?') + ':NO_PT ck' + (sess.cookie ? '1' : '0')); return ''; }
    if (!sess.filmId) { sxStage('NO_FILM'); sxLast(durl, (epName || '?') + ':NO_FILM'); return ''; }
    if (!sess.episodes.length) { sxStage('NO_EP'); sxLast(durl, (epName || '?') + ':NO_EP'); return ''; }
    let ep = null;
    if (epName && epName !== '0' && epName !== '正片') {
      ep = sess.episodes.find((x) => t(x.name).toUpperCase() === String(epName).toUpperCase()) || null;
      // 2026-12-15: 本片没有这条线就直说没有。旧版回落第一条线，
      // 自动落线时会把死线重复试一遍（如 blk-662 无 F4 却又试 SW）。
      if (!ep) { sxLast(durl, epName + ':NO_LINE[' + sess.episodes.map((x) => x.name).join(',') + ']'); return ''; }
    }
    if (!ep) ep = sess.episodes[0];
    if (!ep) return '';
    sxStage('AV_WAIT'); const av = await ensureAv(sess).catch(() => '[]'); sxStage('AJAX_WAIT'); // 五版：超时诊断靠 stage 定位卡在广告还是 ajax
    const rot = await postAjaxPlayer(sess.origin, sess.filmId, ep.episode, sess.pt, sess.pk, sess.cookie, durl, av);
    if (rot.next_pt) { sess.pt = rot.next_pt; if (rot.next_pk) sess.pk = rot.next_pk; sess.ts = Date.now(); }
    if (rot.embed) { sxLast(durl, ep.name + ':EMBED_OK av' + (SX_AV_INFO || '?')); SX_EMBED_CACHE.set(durl + '@' + ep.name, { embed: rot.embed, ts: Date.now() }); return rot.embed; }
    // pt/会话失效才重取详情换新会话；其他错误（线路本身死）不重试烧时间
    if (/E_ADBLOCK/i.test(String(rot.error || '')) && round === 0) {
      // av 与本会话对不上（大退重进旧名单）：清缓存、换新会话现抽 av 重试一次，不直接判死
      SX_AV_CACHE = { av: '', ts: 0 }; SX_SESS_CACHE.delete(durl);
      sxLast(durl, ep.name + ':E_ADBLOCK_RETRY av' + (SX_AV_INFO || '?'));
      continue;
    }
    if (/E_ADBLOCK|E_HUMAN/i.test(String(rot.error || ''))) { SX_GATE = String(rot.error); SX_GATE_TS = Date.now(); SX_GATE_URL = durl; sxLast(durl, ep.name + ':' + String(rot.error) + ' av' + (SX_AV_INFO || '?')); return ''; }
    if (!/E_TOK|E_SID|E_PT/i.test(String(rot.error || SX_STAGE))) { sxLast(durl, ep.name + ':' + String(rot.error || SX_STAGE || 'NO_EMBED') + ' av' + (SX_AV_INFO || '?')); return ''; } // 其他错误重取会话也没用
    SX_SESS_CACHE.delete(durl);
    if (round === 1) sxLast(durl, ep.name + ':' + String(rot.error || SX_STAGE || 'TOKFAIL') + 'x2 av' + (SX_AV_INFO || '?') + ' ck' + (sess.cookie ? '1' : '0'));
  }
  return '';
}

// 线路多集：详情页按钮已含 F4/SW/DD/FL/US 等线路名，按优先级出集
// （2026-11-21 v11：SW 置顶——用户真机确认只有 SW 能播；F4 垫底——
// f4splay.vip host 全网 502，host 恢复前播不了，恢复后不需再推即可播；
// 其余按 FL/DD/ST/PP/US/PM。无按钮时回落正片。）
// 集 id 形如 F4$<durl>@F4，play 剥离 @ 后缀作优先线路提示。
function isF4HostSafe(u) {
  let host = '';
  try { host = new URL(u).hostname; } catch (e) { /* ignore */ }
  return /f4scdn\.com|f4jav\.xyz|f4splay\.vip|f4stream\.com/i.test(host || '');
}
function lineEpisodes(html, durl, diag) {
  const { episodes } = extractPlayerInfo(html);
  const ORDER = { SW: 0, F4: 1, FL: 2, DD: 3, ST: 4, PP: 5, US: 6, PM: 7 };
  const seen = new Set();
  const names = [];
  for (const ep of episodes) {
    const nm = t(ep.name).toUpperCase();
    if (!nm || seen.has(nm)) continue;
    seen.add(nm);
    names.push(nm);
  }
  names.sort((a, b) => (ORDER[a] ?? 90) - (ORDER[b] ?? 90));
  if (!names.length) return `正片$${durl}`;
  return names.map(nm => `${diag ? nm + '·' + diag : nm}$${durl}@${nm}`).join('#');
}


async function detail(reqIn) {
  const body = reqIn?.body || {};
  let id = t(body.id);
  if (!id) return { list: [] };
  const durl = (/^https?:\/\//.test(id) ? id : fixUrl(id)).replace('sextb.cc', 'sextb.xyz').replace('sextb.net', 'sextb.xyz');

  let html = '';
  // 2026-12-15: 详情走 getSession——手动跟跳逐跳收 cookie，html/pt/cookie 同会话；
  // 旧版快速判定裸 GET 不收 cookie，探针再重取一遍，两次会话对不上还烧 pt。
  try {
    const sess = await getSession(durl, false);
    if (sess && sess.html && sess.html.length > 5000 && !isBlockedPage(sess.html) && (sess.html.includes('btn-player') || sess.html.includes('sextb-player'))) {
      html = sess.html;
      SX_DIR = 'DIR';
    } else SX_DIR = 'NOSESS(' + (SX_DIR || '?') + ')'; // 2026-12-18：保留每家状态码，别覆盖成 NOSESS 看不见病根
  } catch (e) { SX_DIR = 'EXC'; }
  if (!html) {
    // 取不到详情 HTML（直连挑战页 + jina 挑战页）：立即回兜底详情，播放走 WebView 嗅探
    const slugM = durl.match(/\/([^/]+)\/?$/);
    // 乱码 slug 标题用列表存下的真番号（显示与字幕都靠它），没有才回 slug 大写
    const code = SX_CODE_CACHE.get(durl) || (slugM ? slugM[1].toUpperCase() : durl);
    const diag0 = sxDiag(durl);
    const vod = {
      vod_id: durl,
      vod_name: '[诊断:' + diag0 + '] ' + code,
      vod_pic: '',
      vod_remarks: '诊断:' + diag0,
      vod_content: '诊断:' + diag0 + ' ' + code,
      vod_play_from: 'SexTB',
      // 线路行保留：点开进站内播放页，在页内选 SW/F4/FL/DD/ST（详情 HTML 被验证墙挡，模块读不到）
      vod_play_url: ['SW', 'F4', 'FL', 'DD', 'ST'].map((n) => n + '$' + durl + '@' + n).join('#'),
    };
    subRegister(id, vod);
    
    return { list: [vod] };
  }

  // 标题
  let name = '';
  const tm = html.match(/<title>([^<]*)<\/title>/);
  if (tm) name = clean(tm[1]).replace(/\s*-\s*SEXTB.*$/i, '').replace(/Free JAV.*$/i, '').trim();
  // 详情标题里提番号存缓存（深链进详情、没经过列表时跨源也有真番号可用）
  if (name) { const dc = subExtractCode(name); if (dc) sxCodePut(durl, dc); }
  // 封面: 优先页面内的 webp poster (cdn001.imggle.net 公开 CDN，直读 200)，
  // 其次 video 标签 poster，再 og:image
  let pic = '';
  const wm = html.match(/data-src="(https?:\/\/cdn001\.imggle\.net\/webp\/poster[^"]+)"/);
  if (wm) pic = wm[1];
  if (!pic) {
    const vm = html.match(/<video[^>]+poster="(https?:\/\/[^"]+)"/);
    if (vm) pic = vm[1];
  }
  if (!pic) {
    const ogm = html.match(/<meta property="og:image" content="([^"]+)"/);
    if (ogm) pic = ogm[1];
  }

  // 诊断探针：走 ajaxEmbed 同会话配对（串行取页+POST，最多两轮），嵌页缓存供 play 复用；
  // 不探 XFS（详情瞬间请求太密会打挂用户 VPN）。备注带 html 来源与阶段。
  // 2026-12-15: 逐线探全部线路（pt 轮换串行，每线一 POST），嵌页全缓存，
  // 点哪条线都直接命中；备注带诊断（哪条线通/不通），真机确认后删。
  // 2026-12-15 二修：详情不再逐线探针。旧版每开一部详情就对每条线发一次
  // /ajax/player（3 线=3 次），点播再逐线试，一部最多近 9 次 ajax；站方
  // /js/sextb.js 明说同 IP 开多部会触发 E_HUMAN 人机验证（ts Turnstile，
  // 正常为空、绝不伪造），探针正是把额度烧掉的主因。详情只出线路行，
  // 点播时逐线现解、验通即停（play 原逻辑不变）。
  // 2026-12-15 诊断版：详情打开即后台预热广告证明（不阻塞详情），点播时多半已缓存；
  // 旧版点播才现取四条广告脚本（12秒×2轮），手机慢时 ajax 还没发 App 已超时转圈。
  try { const s0 = SX_SESS_CACHE.get(durl); if (s0) ensureAv(s0).catch(() => {}); } catch (e) {}
  // 2026-12-16 诊断三版+修法：他截图 SW/F4/FL/DD 全 NO_OUT 且无拦截码——
  // 代码里 NO_OUT 前不记诊断的只有 NO_HTML/NO_PT/NO_FILM/NO_EP/无此线/
  // E_TOK·E_SID 两轮耗尽这几条静默路（E_ADBLOCK/E_HUMAN/HTTP 错误都会记码，
  // 截图没有）。定版时详情逐线探针 ajax 是通的、嵌页缓存供点播；删探针后
  // 点播现发 ajax 全灭。改回只探默认线一条（1 次 ajax，不逐线烧额度），
  // 嵌页缓存点播直用；探失败诊断立刻进标题，不用点播才知道。封顶 9 秒。
  try {
    const firstLine = (lineEpisodes(html, durl).split('#')[0] || '').split('$')[0];
    if (firstLine && firstLine !== '正片') {
      const probeR = await Promise.race([ajaxEmbed(durl, firstLine).catch(() => ''), new Promise((r) => setTimeout(() => r('__PROBE_TIMEOUT__'), 9000))]);
      // 2026-12-16 五版：探针 9 秒竞速超时时旧版直接回详情，sxLast 还没写，
      // 标题诊断为空（他截图坐实）。超时立刻记码，stage 指明卡在哪一步。
      if (probeR === '__PROBE_TIMEOUT__') sxLast(durl, firstLine + ':PROBE_TIMEOUT9s stage:' + (SX_STAGE || '?') + ' av' + (SX_AV_INFO || '?'));
    }
  } catch (e) {}
  const diag = sxDiag(durl); // 2026-12-17 六版：他令诊断加回；自动兜底保留，诊断永不为空
  const playUrl = lineEpisodes(html, durl);
  if (!playUrl) {
    // 页面无线路按钮（验证页变体）：回兜底详情，绝不回空线路（App 会判获取失败）
    const slugM2 = durl.match(/\/([^/]+)\/?$/);
    const code2 = SX_CODE_CACHE.get(durl) || (slugM2 ? slugM2[1].toUpperCase() : durl);
    const vod2 = {
      vod_id: durl,
      vod_name: '[诊断:' + diag + '] ' + (name || code2),
      vod_pic: fixUrl(pic),
      vod_remarks: '诊断:' + diag,
      vod_content: '诊断:' + diag + ' ' + (name || code2),
      vod_play_from: 'SexTB',
      vod_play_url: ['SW', 'F4', 'FL', 'DD', 'ST'].map((n) => n + '$' + durl + '@' + n).join('#'),
    };
    subRegister(id, vod2);
    
    return { list: [vod2] };
  }
  const vod = {
    vod_id: durl,
    vod_name: '[诊断:' + diag + '] ' + (name || durl),
    vod_pic: fixUrl(pic),
    vod_remarks: '诊断:' + diag,
    vod_content: '诊断:' + diag + ' ' + (name || ''),
    vod_play_from: 'SexTB',
    vod_play_url: playUrl,
  };
  subRegister(id, vod);
  return { list: [vod] };
}

// v10: play 只调 Worker /resolve（令牌流整个搬到 Worker 侧）。
// req 通道优先（App 蜘蛛运行时无全局 fetch），fetch 仅作第二通道。
// /resolve 回包：{ok:true, url, host:'f4'|'sw'|'other', line, sniff?}
//   F4/SW → Worker 播放地址；其他宿主 → 原 embed + sniff:true。
// 失败回包：{ok:false, error:'BAD_U'|'FETCH_FAIL'|'NO_PT'|'NO_LINE'|'NO_EMBED'|...}。
// ===== shared XFS helpers (spider-side, req-based; Worker /v 同款逻辑) =====
// Worker /v 从 CF 出口取某些 XFS 嵌页播单会 502（hls3 525 / hls2 403 ASN 绑定 /
// embed 页 403）：失败是出口问题，不是嵌页死了。手机住宅出口直接取嵌页、
// 解包取 hls3（无 token）优先、hls2 其次，优先验播单含 #EXTM3U；
// 验不过回直链原地址（/v 已实测 502）；hls4 永不取
// （诱饵播单，见 2026-11-15 定论）。解包是纯字符串操作，不用 eval。
// 注意：不用 Range 探首字节——StreamHG 分片常带 70 字节假 PNG 头再接真 TS，
// Range 取首字节必看成 PNG；整取播单文本验 #EXTM3U 才是有效探活。
function jsUnescapeSingle(s) {
  return s.replace(/\\(.)/g, (m, c) => {
    if (c === 'n') return '\n';
    if (c === 'r') return '\r';
    if (c === 't') return '\t';
    return c;
  });
}
function unpackDeanEdwards(html) {
  const m = html.match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\}\s*\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/);
  if (!m) return '';
  let p = jsUnescapeSingle(m[1]);
  const a = parseInt(m[2], 10);
  const c = parseInt(m[3], 10);
  const k = jsUnescapeSingle(m[4]).split('|');
  const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n % a) > 35 ? String.fromCharCode((n % a) + 29) : (n % a).toString(36));
  let i = c;
  while (i--) {
    if (k[i]) {
      const word = k[i];
      p = p.replace(new RegExp('\\b' + enc(i) + '\\b', 'g'), () => word);
    }
  }
  return p;
}
function extractXfsLinks(text) {
  const links = {};
  for (const m of text.matchAll(/"hls(\d+)"\s*:\s*"([^"]+)"/g)) {
    links['hls' + m[1]] = m[2];
  }
  if (!Object.keys(links).length) {
    const f = text.match(/"file"\s*:\s*"(https?:[^"]+?\.m3u8[^"]*)"/) || text.match(/(https?:\/\/[^\s"'\\]+\.m3u8[^\s"'\\]*)/);
    if (f) links.hls2 = f[1];
  }
  return links;
}
// 取 XFS 嵌页直链：hls3 > hls2（hls4 永不取）；优先验播单含 #EXTM3U。
// 验播单失败时回 hls2（dramiyos 稳定 CDN）/ hls3 原地址，不回 Worker /v：
//   /v 对这类嵌页已实测 502（CF 出口取播单 hls3 525 / hls2 403），回 /v 必死；
//   直链在手机稳定 IP 下仍有机会（验播单失败可能是瞬时网络问题）。
//   注意：VM 出口按连接轮换 IP，token 恒对不上，验播单在 VM 侧恒败
//   （2026-11-21 实测：同进程背靠背取 embed→hls2 仍 403），属 VM 局限，
//   直解腿只能真机定性。
async function resolveXfsDirect(embedUrl, referer) {
  let eu = embedUrl;
  try {
    const uu = new URL(eu);
    if (/(^|\.)hglink\.to$/i.test(uu.hostname)) { uu.hostname = 'trailerhg.xyz'; eu = uu.href; }
  } catch (e) { /* ignore */ }
  let page = '';
  try {
    const r = await req.get(eu, { headers: { 'User-Agent': UA, 'Referer': referer || '', 'Accept': 'text/html,*/*' }, timeout: 10000, responseType: 'text', transformResponse: [(d) => d] });
    if (r.status === 200 && typeof r.data === 'string') page = r.data;
  } catch (e) { return ''; }
  if (!page) return '';
  const unpacked = unpackDeanEdwards(page);
  const links = extractXfsLinks(unpacked || page);
  // 2026-12-15 深探：只验播单不够（blk-662 嵌页/播单都在、分片死，旧版未验通也
  // 直接返回 SW，根本不试 FL/DD/ST）。播单→变体→首分片，剥假 PNG 头后查
  // TS 同步字节 0x47（或 ftyp），验通才算 verified；未验通的只作最后兜底。
  let eorg2 = '';
  try { eorg2 = new URL(eu).origin; } catch (e) { /* ignore */ }
  const probeHd = { 'User-Agent': UA, 'Referer': eu, 'Accept': '*/*' };
  if (eorg2) probeHd['Origin'] = eorg2; // 与代理 fetchBytesH 同头，深探过=代理取得动
  const fetchText = async (u) => {
    const r = await req.get(u, { headers: probeHd, timeout: 8000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true, maxRedirects: 5 });
    return (r.status === 200 && typeof r.data === 'string' && r.data.includes('#EXTM3U')) ? r.data : '';
  };
  const segOk = async (plUrl, plText) => {
    let mediaUrl = plUrl, media = plText;
    if (media.includes('#EXT-X-STREAM-INF')) {
      const vars = [];
      const lines = media.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i].startsWith('#EXT-X-STREAM-INF')) continue;
        const bw = parseInt((lines[i].match(/BANDWIDTH=(\d+)/) || [])[1] || '0', 10);
        const nxt = (lines[i + 1] || '').trim();
        if (nxt && !nxt.startsWith('#')) vars.push({ bw, u: nxt });
      }
      vars.sort((a, b) => b.bw - a.bw);
      if (!vars.length) return false;
      try { mediaUrl = new URL(vars[0].u, plUrl).href; } catch (e) { return false; }
      media = await fetchText(mediaUrl).catch(() => '');
      if (!media) return false;
    }
    // key/init 段取不到=播单看着好也播不了，有就必须验
    for (const km of media.matchAll(/URI="([^"]+)"/g)) {
      try {
        const ku = new URL(km[1], mediaUrl).href;
        const kr = await req.get(ku, { headers: probeHd, timeout: 6000, responseType: 'arraybuffer', validateStatus: () => true, maxRedirects: 5 });
        if (!kr.data || (kr.status !== 200 && kr.status !== 206) || !kr.data.length) return false;
      } catch (e) { return false; }
    }
    const segLines = media.split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith('#'));
    if (!segLines.length) return false;
    const segLine = segLines[Math.min(1, segLines.length - 1)]; // 验第二分片，防首片是诱饵/预告
    let segUrl = '';
    try { segUrl = new URL(segLine, mediaUrl).href; } catch (e) { return false; }
    try {
      const r = await req.get(segUrl, { headers: Object.assign({}, probeHd, { 'Range': 'bytes=0-262143' }), timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true, maxRedirects: 5 });
      if (!r.data || (r.status !== 200 && r.status !== 206)) return false;
      const buf = Buffer.isBuffer(r.data) ? r.data : Buffer.from(r.data);
      const ts = stripPngPrefix(buf);
      if (ts.length > 188 && ts[0] === 0x47 && ts[188] === 0x47) return true;
      if (buf.length > 8 && buf.toString('latin1', 4, 8) === 'ftyp') return true;
      return false;
    } catch (e) { return false; }
  };
  let fallback = '';
  for (const key of ['hls3', 'hls2']) {
    const raw = links[key];
    if (!raw) continue;
    let abs = '';
    try { abs = new URL(raw, eu).href; } catch (e) { continue; }
    if (!fallback) fallback = abs;
    try {
      const pl = await fetchText(abs);
      if (pl && await segOk(abs, pl)) return { url: abs, verified: true };
    } catch (e) { /* 下一条 */ }
  }
  return fallback ? { url: fallback, verified: false } : { url: '', verified: false };
}


async function resolveViaWorker(durl, ep) {
  const u = SEXTB_WORKER + '/resolve?u=' + encodeURIComponent(durl) + '&ep=' + encodeURIComponent(ep || '0');
  const headers = { 'User-Agent': UA, 'Accept': 'application/json' };
  try {
    const { data, status } = await req.get(u, { headers, timeout: 10000 });
    if (status === 200 && data != null) {
      if (typeof data === 'string') {
        try { return JSON.parse(data); } catch (e) { return null; }
      }
      return data;
    }
  } catch (e) { /* 换 fetch 通道 */ }
  try {
    const txt = await timedFetchText(u, headers, 10000);
    if (txt) {
      try { return JSON.parse(txt); } catch (e) { return null; }
    }
  } catch (e) { /* fallthrough */ }
  return null;
}


// ---- v14 本地 HLS 代理（SW/XFS 线）----
// 直链行在真机一直转圈：播放器取分片时不带嵌页 Referer/Origin、或不跟 CDN 跳转。
// 改由蜘蛛本地代理取播单+分片（手机出口、带全头、跟跳转），播放器只连本地地址。
function b64url(s) {
  return Buffer.from(String(s || ''), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s) {
  return Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}
function proxyPlayUrl(reqIn, targetUrl, embedUrl, cookie) {
  try {
    const server = reqIn?.server;
    const dynamic = server?.address?.()?.dynamic || 'js2p://_WEB_';
    const prefix = server?.prefix || ('/spider/' + KEY + '/3');
    return `${dynamic}${prefix}/proxy/m3u8?u=${b64url(targetUrl)}&r=${b64url(embedUrl || '')}${cookie ? '&c=' + b64url(cookie) : ''}`;
  } catch (e) { return ''; }
}
// F4 长片短分片映射（2026-12-06）：变体播单 1700+ 行、500KB+ 时手机拉不动——
// mida-385-rm 2020 行、miab-678-rm 1784 行播不了，同链 1405/1441 行能播；sess、
// /f4、/p、分片逐跳全通，唯一差的就是播单长度。变体播单经本地代理改写时分片行
// 改短 id（/proxy/s/<id>.ts），上游地址存内存映射，播放器只跟本机说话。
// （v9 紧凑播单曾用无状态 token 路由，回滚收场；本机映射是有状态的另一条路。）
// 上限 20000 条（约 8 部长片），超了按先进先出清最早的。
const SX_SEG_MAP = new Map();
let SX_SEG_SEQ = 0;
function sxSegPut(u, r) {
  const id = 'x' + (++SX_SEG_SEQ).toString(36);
  SX_SEG_MAP.set(id, { u, r });
  if (SX_SEG_MAP.size > 20000) { const k = SX_SEG_MAP.keys().next().value; SX_SEG_MAP.delete(k); }
  return id;
}
async function fetchBytesH(url, embedUrl, timeoutMs, cookie) {
  let eorg = '';
  try { eorg = new URL(embedUrl).origin; } catch (e) { /* ignore */ }
  const hd = { 'User-Agent': UA, 'Referer': embedUrl || '', 'Accept': '*/*' };
  if (eorg) hd['Origin'] = eorg;
  if (cookie) hd['Cookie'] = cookie;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await req.get(url, { headers: hd, timeout: timeoutMs || 30000, responseType: 'arraybuffer', maxRedirects: 5, validateStatus: () => true });
      if (r.status >= 200 && r.status < 300 && r.data) return { buf: Buffer.from(r.data), finalUrl: (r.request && r.request.res && r.request.res.responseUrl) || url };
    } catch (e) { /* 重试，落空走 302 降级 */ }
  }
  return null;
}
// 剥掉分片开头的 PNG 占位头（24jav 同款：首字节非 0x47 时找首个 188 对齐同步点）
function stripPngPrefix(buf) {
  if (!buf || !buf.length) return buf;
  if (buf[0] === 0x47) return buf;
  for (let off = 0; off + 376 < buf.length; off++) {
    if (buf[off] === 0x47 && buf[off + 188] === 0x47 && buf[off + 376] === 0x47) {
      return buf.subarray(off);
    }
  }
  return buf;
}
// 改写清单（24jav 先例式）：master 的 variant 行与 URI 行走查询串 /proxy/m3u8?u=&r=；
// 媒体清单分片行走路径段 /proxy/<b64u>/<b64r>.ts（过 ffmpeg 分片后缀白名单）。
// 按 isMaster 判定，不看扩展名（StreamHG variant 地址常无 .m3u8 后缀，
// 旧版按扩展名判定会把 variant 当分片改写，播放器解析不出）。
function rewriteSxM3u8(raw, playlistUrl, selfBase, embed, cookie) {
  const isMaster = String(raw).includes('#EXT-X-STREAM-INF');
  // 2026-12-06：Worker 来的媒体播单（F4 变体）分片行改短 id——原行是 250 字
  // 的 Worker /s 地址，2020 行就是 500KB+；短 id 行约 30 字，整单 60KB 内。
  const shortSeg = !isMaster; // 2026-12-15: 所有媒体播单分片行短 id（旧版仅 F4 Worker，长片 SW/FL 播单几百 KB 拉不动）
  const cEnc = cookie ? '&c=' + b64url(cookie) : '';
  const lines = String(raw).split(/\r?\n/);
  const out = lines.map((line) => {
    const s2 = line.trim();
    if (!s2) return line;
    if (s2.startsWith('#')) {
      if (s2.includes('URI="')) {
        return line.replace(/URI="([^"]+)"/g, (m, uri) => {
          try {
            const abs = new URL(uri, playlistUrl).toString();
            return `URI="${selfBase}/proxy/m3u8?u=${b64url(abs)}&r=${b64url(embed || '')}${cEnc}"`;
          } catch (e) { return m; }
        });
      }
      return line;
    }
    try {
      const abs = new URL(s2, playlistUrl).toString();
      if (isMaster) return `${selfBase}/proxy/m3u8?u=${b64url(abs)}&r=${b64url(embed || '')}${cEnc}`;
      if (shortSeg) return `${selfBase}/proxy/s/${sxSegPut(abs, embed || '')}.ts`;
      return `${selfBase}/proxy/${b64url(abs)}/${b64url(embed || '-')}.ts${cookie ? '?c=' + b64url(cookie) : ''}`;
    } catch (e) { return line; }
  });
  return out.join('\n');
}
async function sxProxy(request, reply) {
  const q = request?.query || {};
  let uEnc = q.u || '';
  let rEnc = q.r || '';
  let cEnc = q.c || '';
  if (!uEnc) {
    // 2026-12-06：短分片 id（/proxy/s/<id>.ts）——先查映射取上游地址，再走下面同一条取流路。
    const rawPath0 = String((request?.raw && request.raw.url) || request?.url || '').split('?')[0];
    const sm = rawPath0.match(/\/proxy\/s\/([A-Za-z0-9]+)\.ts$/);
    if (sm) {
      const hit = SX_SEG_MAP.get(sm[1]);
      if (hit) { uEnc = b64url(hit.u); rEnc = hit.r ? b64url(hit.r) : ''; }
    }
  }
  if (!uEnc) {
    const wild = request?.params && request.params['*'];
    let segs = [];
    if (wild) segs = String(wild).split('/').filter(Boolean);
    else {
      const rawPath = String((request?.raw && request.raw.url) || request?.url || '').split('?')[0];
      const pi = rawPath.indexOf('/proxy/');
      if (pi >= 0) segs = rawPath.slice(pi + 7).split('/').filter(Boolean);
    }
    if (segs.length && segs[segs.length - 1].endsWith('.ts')) segs[segs.length - 1] = segs[segs.length - 1].slice(0, -3);
    if (segs.length) { uEnc = segs[0]; rEnc = segs[1] || ''; }
  }
  if (!uEnc) { reply.code(400).send('missing u'); return; }
  let target = '';
  let embed = '';
  let cookie = '';
  try {
    target = unb64url(uEnc);
    embed = rEnc && rEnc !== '-' ? unb64url(rEnc) : '';
    cookie = cEnc ? unb64url(cEnc) : '';
  } catch (e) { reply.code(400).send('bad u'); return; }
  if (!/^https?:\/\//.test(target)) { reply.code(400).send('bad u'); return; }
  const host = request.headers && request.headers.host;
  const selfBase = host ? `http://${host}/spider/${KEY}/3` : '';
  try {
    const got = await fetchBytesH(target, embed, 30000, cookie);
    if (!got || !got.buf.length) { reply.redirect(target); return; }
    const head = got.buf.subarray(0, Math.min(got.buf.length, 16)).toString('utf8');
    if (head.trimStart().startsWith('#EXTM3U')) {
      reply.header('Content-Type', 'application/vnd.apple.mpegurl');
      reply.header('Cache-Control', 'no-cache');
      const out = rewriteSxM3u8(got.buf.toString('utf8'), got.finalUrl, selfBase, embed, cookie);
      reply.send(out);
      return;
    }
    const ts = stripPngPrefix(got.buf);
    const isTs = ts.length > 188 && ts[0] === 0x47 && ts[188] === 0x47;
    const isFtyp = got.buf.length > 8 && got.buf.toString('latin1', 4, 8) === 'ftyp';
    if (!isTs && !isFtyp) { // EXT-X-KEY 等小文件原样回，别冒充 TS
      reply.header('Content-Type', 'application/octet-stream');
      reply.header('Cache-Control', 'no-cache');
      reply.send(got.buf);
      return;
    }
    const range = request?.headers && request.headers.range;
    const m = range ? String(range).match(/bytes=(\d+)-(\d*)/) : null;
    reply.header('Content-Type', isFtyp && !isTs ? 'video/mp4' : 'video/mp2t');
    reply.header('Cache-Control', 'no-cache');
    reply.header('Accept-Ranges', 'bytes');
    if (m) {
      const start = Math.min(parseInt(m[1], 10) || 0, ts.length);
      const end = m[2] ? Math.min(parseInt(m[2], 10), ts.length - 1) : ts.length - 1;
      if (start <= end) {
        reply.code(206);
        reply.header('Content-Range', 'bytes ' + start + '-' + end + '/' + ts.length);
        reply.send(ts.subarray(start, end + 1));
        return;
      }
    }
    reply.send(ts);
  } catch (e) {
    try { reply.redirect(target); } catch (e2) { /* 已发送则忽略 */ }
  }
}

// ---------- F4 设备侧解析（Worker /f4 同款链，手机出口；Worker 验不过时兜底）----------
function f4OriginOf(embedUrl) {
  try {
    const h = new URL(embedUrl).hostname;
    if (/(^|\.)f4scdn\.com$/i.test(h) || /(^|\.)f4jav\.xyz$/i.test(h) || /(^|\.)f4splay\.vip$/i.test(h)) return 'https://f4stream.com';
    return new URL(embedUrl).origin;
  } catch (e) { return 'https://f4stream.com'; }
}
async function resolveF4Direct(embedUrl, durl) {
  let page = '';
  let finalUrl = embedUrl;
  let ckEmbed = '';
  try {
    const r = await req.get(embedUrl, {
      headers: { 'User-Agent': UA, 'Referer': durl || '', 'Accept': 'text/html,*/*' },
      timeout: 12000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true, maxRedirects: 5,
    });
    if (r.status === 200 && typeof r.data === 'string') {
      page = r.data;
      finalUrl = (r.request && r.request.res && r.request.res.responseUrl) || embedUrl;
      ckEmbed = cookieOf(r.headers);
    }
  } catch (e) { return null; }
  if (!page) return null;
  const idM = page.match(/data-video-id="([^"]+)"/) || page.match(/\/api\/play\/([0-9a-fA-F-]{36})/);
  if (!idM) return null;
  const origin = f4OriginOf(finalUrl);
  let embed2 = finalUrl;
  try { const eu = new URL(finalUrl); eu.protocol = 'https:'; eu.host = new URL(origin).host; embed2 = eu.href; } catch (e) { /* keep */ }
  const ref = encodeURIComponent(durl || embed2);
  for (const qq of ['?ab=0&sb=1&r=' + ref, '?ab=0&n=1&sb=1&r=' + ref]) {
    try {
      const hd = { 'User-Agent': UA, 'Referer': embed2, 'Origin': origin, 'Accept': 'application/json' };
      if (ckEmbed) hd['Cookie'] = ckEmbed;
      const r = await req.get(origin + '/api/play/' + idM[1] + qq, {
        headers: hd, timeout: 10000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true,
      });
      if (r.status !== 200) continue;
      const j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      if (j && j.src && /^https?:\/\//.test(j.src)) {
        const ckApi = cookieOf(r.headers);
        const cookie = [ckEmbed, ckApi].filter(Boolean).join('; ');
        return { src: j.src, embed: embed2, cookie };
      }
    } catch (e) { /* 下一试 */ }
  }
  return null;
}

// ---------- DD（DoodStream 系）设备侧解析 ----------
function isDoodHost(u) {
  let host = '';
  try { host = new URL(u).hostname; } catch (e) { /* ignore */ }
  return /(^|\.)(dood\.[a-z]+|dsvplay\.com|doodstream\.[a-z]+|playmogo\.com)$/i.test(host || '');
}
async function resolveDoodDirect(embedUrl, referer) {
  let page = '';
  let finalUrl = embedUrl;
  try {
    const r = await req.get(embedUrl, {
      headers: { 'User-Agent': UA, 'Referer': referer || '', 'Accept': 'text/html,*/*' },
      timeout: 12000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true, maxRedirects: 5,
    });
    if (r.status === 200 && typeof r.data === 'string') {
      page = r.data;
      finalUrl = (r.request && r.request.res && r.request.res.responseUrl) || embedUrl;
    }
  } catch (e) { return ''; }
  if (!page) return '';
  const pm = page.match(/\/pass_md5\/[^'"]+/) || page.match(/pass_md5\/[^'"]+/);
  if (!pm) return '';
  let host = '';
  try { host = new URL(finalUrl).origin; } catch (e) { return ''; }
  const passPath = pm[0].startsWith('/') ? pm[0] : '/' + pm[0];
  const token = passPath.split('/').pop();
  try {
    const r = await req.get(host + passPath, {
      headers: { 'User-Agent': UA, 'Referer': finalUrl, 'Accept': '*/*' },
      timeout: 10000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true,
    });
    if (r.status === 200 && typeof r.data === 'string' && /^https?:\/\//.test(r.data.trim())) {
      const rand = Math.random().toString(36).slice(2, 12);
      return r.data.trim() + rand + '?token=' + token + '&expiry=' + Date.now();
    }
  } catch (e) { /* fallthrough */ }
  return '';
}

// 跨源现解：SexTB 详情被验证墙锁死时，用番号 slug 去同族站（javct/javplayer）
// 经 f4-sess 会话配对现铸嵌页（sess 三站已验通），再走本模块 playFromEmbed 解析腿。
const SESS_URL = 'https://f4-sess-acme-a76e1.vercel.app/api/sess';
async function sessEmbed(u, line) {
  // sess 现铸偶发失败（中转取同族站详情抖动）：失败重试一次，F4 候选不因一次抖动整轮落空
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await req.get(SESS_URL + '?u=' + encodeURIComponent(u) + '&line=' + encodeURIComponent(line), {
        headers: { 'User-Agent': UA, 'Accept': 'application/json' }, timeout: 12000,
        responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true,
      });
      const j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      if (j && j.ok && j.embed) return j.embed;
      if (j && j.error === 'NO_LINE') return '';
    } catch (e) { /* 重试 */ }
  }
  return '';
}
// 快波现铸：单次 6 秒，不重试——冷启动播放不等慢腿
async function sessEmbedFast(u, line) {
  try {
    const r = await req.get(SESS_URL + '?u=' + encodeURIComponent(u) + '&line=' + encodeURIComponent(line), {
      headers: { 'User-Agent': UA, 'Accept': 'application/json' }, timeout: 6000,
      responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true,
    });
    const j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    if (j && j.ok && j.embed) return j.embed;
  } catch (e) { /* 落空 */ }
  return '';
}
function slugOf(durl) {
  const m = String(durl).match(/\/([^/]+)\/?$/);
  return m ? m[1].toLowerCase() : '';
}
function slugVariantsFrom(s) {
  const slug = String(s || '').toLowerCase();
  if (!slug) return [];
  const out = [slug];
  let base = slug;
  while (/-(rm|ltx|sub|leak|uncensored|english|chinese)$/i.test(base)) base = base.replace(/-(rm|ltx|sub|leak|uncensored|english|chinese)$/i, '');
  if (base !== slug) out.push(base);
  if (!/-rm$/i.test(slug)) out.push(slug + '-rm');
  if (base !== slug && !out.includes(base + '-rm')) out.push(base + '-rm');
  return out;
}
function slugVariants(durl) {
  return slugVariantsFrom(slugOf(durl));
}
// 候选嵌页按 F4 优先排序：每轮线路对全部候选详情并行现铸；结果缓存 10 分钟，
// 详情打开时后台预热，点播放时直接命中缓存（解决首次解析慢）
const SX_CROSS_CACHE = new Map();
async function crossEmbeds(durl, hint) {
  const hit = SX_CROSS_CACHE.get(durl);
  // 2026-12-06 修竞态: 预热在途时先等在途结果, 不能先回空 list——
  // 旧序 (先查 ts 回 list) 让详情预热未完时点播放直接拿到 [], 整轮跨源被跳过只剩嗅探转圈。
  if (hit && hit.pending) return hit.pending;
  if (hit && Date.now() - hit.ts < 600000) return hit.list;
  const p = (async () => {
    // 候选种子：真番号优先（乱码 slug 标题靠它），slug 兜底；两组变体合并去重
    const slug = slugOf(durl);
    const code = (SX_CODE_CACHE.get(durl) || '').toLowerCase();
    const variants = [];
    const addV = (v) => { if (v && !variants.includes(v)) variants.push(v); };
    if (code) for (const v of slugVariantsFrom(code)) addV(v);
    for (const v of slugVariantsFrom(slug)) addV(v);
    if (!variants.length) return [];
    const details = [];
    for (const v of variants) details.push('https://javct.net/v/' + v);
    let base = code || slug;
    while (/-(rm|ltx|sub|leak|uncensored|english|chinese)$/i.test(base)) base = base.replace(/-(rm|ltx|sub|leak|uncensored|english|chinese)$/i, '');
    details.push('https://javplayer.org/v/' + base);
    details.push('https://javplayer.org/v/' + base + '-rm');
    details.push('https://pubjav.com/play/' + base);
    details.push('https://pubjav.com/play/' + base + '-rm');
    const primary = details.slice(0, details.length - 2);
    const secondary = details.slice(details.length - 2);
    const found = [];
    const collect = (rs) => { for (const em of rs) if (em && !found.includes(em)) found.push(em); };
    // F4 分波：快站先行（6 秒单次），落空才轮 PubJav，再落空才带重试补一波
    // （2026-12-06 首中即返曾试过：先到的嵌页未必是想要的那条，选错即丢 F4；
    // 回到收齐再按详情序取的稳妥版，主波本就并行，最慢也不过 6 秒。）
    collect(await Promise.all(primary.map((du) => sessEmbedFast(du, 'F4'))));
    if (!found.length) collect(await Promise.all(secondary.map((du) => sessEmbedFast(du, 'F4'))));
    if (!found.length) collect(await Promise.all(primary.map((du) => sessEmbed(du, 'F4'))));
    if (!found.length) {
      for (const line of ['SW', 'FL', 'DD', 'ST']) {
        collect(await Promise.all(details.map((du) => sessEmbedFast(du, line))));
        if (found.length) break;
      }
    }
    return found.slice(0, 4);
  })();
  SX_CROSS_CACHE.set(durl, { ts: Date.now(), pending: p, list: [] });
  const list = await p;
  // 空结果不缓存：一次抖动落空不锁死 10 分钟
  if (list.length) SX_CROSS_CACHE.set(durl, { ts: Date.now(), list });
  else SX_CROSS_CACHE.delete(durl);
  return list;
}

  
async function play(reqIn) {
  const body = reqIn?.body || {};
  let id = t(body.id);
  if (!id) return { parse: 0, url: '' };
  // id 可能是 "正片$https://..." 形式，取 $ 后面的完整 URL
  if (id.includes('$')) id = id.split('$').pop().trim();
  // 线路多集的 @F4/@SW 后缀：先剥离作 /resolve 的 ep 参数，再算 durl
  let hint = '';
  const hm = id.match(/@([A-Za-z0-9]+)$/);
  if (hm) { hint = hm[1].toUpperCase(); id = id.slice(0, -hm[0].length); }
  const subsP = subSearchAll(subNormKey(id)).catch(() => []);
  if (/\.m3u8(\?|$)/i.test(id)) {
    return subAttach({ parse: 0, url: id, header: { 'User-Agent': UA } }, subsP);
  }
  const durl = (/^https?:\/\//.test(id) ? id : fixUrl(id)).replace('sextb.cc', 'sextb.xyz').replace('sextb.net', 'sextb.xyz');
  const uaHead = { 'User-Agent': UA };

  function isF4Host(u) {
  let host = '';
  try { host = new URL(u).hostname; } catch (e) { /* ignore */ }
  return /f4scdn\.com|f4jav\.xyz|f4splay\.vip|f4stream\.com/i.test(host || '');
}

// v11（2026-11-23）：/resolve 已死，改走 Worker /ajax（见 ajaxEmbed）。
  // F4 嵌页 → Worker /f4（已修 sb=1 + embed Origin，全链 200）；
  // 其他宿主 → 蜘蛛侧 XFS 直解（手机出口取嵌页解包，hls3 > hls2，不取 hls4）；
  // 直解无链可解时回嗅探兜底（parse:1）。
  async function tryResolve(ep) {
    let embed = '';
    const cached = SX_EMBED_CACHE.get(durl + '@' + ep); // 只认本线缓存，旧版拿 hint 线嵌页冒充其他线，落线等于没落
    if (cached && Date.now() - cached.ts < 10 * 60 * 1000) embed = cached.embed;
    if (!embed) embed = await ajaxEmbed(durl, ep);
    if (!embed) return null;
    return playFromEmbed(embed);
  }


// ST（Streamtape）：javideo 已真机证通的 robotlink 拼装复现，旧版无此腿、ST 恒落嗅探转圈
function resolveRobotlink(html) {
  const s2 = String(html || '');
  for (const el of ['robotlink', 'botlink', 'ideoolink']) {
    const re = new RegExp("getElementById\\('" + el + "'\\)\\.innerHTML\\s*=\\s*'([^']*)'\\s*(?:\\+\\s*\\(\\s*'([^']*)'\\s*\\)\\s*((?:\\.substring\\(\\d+\\))*))?");
    const m = s2.match(re);
    if (!m) continue;
    let out = m[1];
    if (m[2]) {
      let d = m[2];
      for (const sm of m[3].matchAll(/\.substring\((\d+)\)/g)) d = d.substring(parseInt(sm[1], 10));
      out += d;
    }
    out = out.replace(/^\/\//, 'https://').replace(/^\//, 'https:/');
    if (/get_video\?/.test(out)) return out;
  }
  return '';
}
async function resolveStapeDirect(embedUrl, referer) {
  try {
    const r = await req.get(embedUrl, { headers: { 'User-Agent': UA, 'Referer': referer || '', 'Accept': 'text/html,*/*' }, timeout: 10000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true, maxRedirects: 5 });
    if (r.status === 200 && typeof r.data === 'string') return resolveRobotlink(r.data);
  } catch (e) { /* fallthrough */ }
  return '';
}

// 播单深探：播单→最高变体→key→第二分片，头与代理一致，验通才算 verified
async function probePlaylist(plUrl, referer, cookie) {
  const hd = { 'User-Agent': UA, 'Referer': referer || '', 'Accept': '*/*' };
  try { hd['Origin'] = new URL(referer).origin; } catch (e) { /* ignore */ }
  if (cookie) hd['Cookie'] = cookie;
  const getT = async (u) => {
    const r = await req.get(u, { headers: hd, timeout: 8000, responseType: 'text', transformResponse: [(d) => d], validateStatus: () => true, maxRedirects: 5 });
    return (r.status === 200 && typeof r.data === 'string' && r.data.includes('#EXTM3U')) ? { text: r.data, finalUrl: (r.request && r.request.res && r.request.res.responseUrl) || u } : null;
  };
  try {
    let cur = await getT(plUrl);
    if (!cur) return false;
    if (cur.text.includes('#EXT-X-STREAM-INF')) {
      const vars = [];
      const lines = cur.text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i].startsWith('#EXT-X-STREAM-INF')) continue;
        const bw = parseInt((lines[i].match(/BANDWIDTH=(\d+)/) || [])[1] || '0', 10);
        const nxt = (lines[i + 1] || '').trim();
        if (nxt && !nxt.startsWith('#')) vars.push({ bw, u: nxt });
      }
      vars.sort((a, b) => b.bw - a.bw);
      if (!vars.length) return false;
      cur = await getT(new URL(vars[0].u, cur.finalUrl).href);
      if (!cur) return false;
    }
    for (const km of cur.text.matchAll(/URI="([^"]+)"/g)) {
      const kr = await req.get(new URL(km[1], cur.finalUrl).href, { headers: hd, timeout: 6000, responseType: 'arraybuffer', validateStatus: () => true, maxRedirects: 5 });
      if (!kr.data || (kr.status !== 200 && kr.status !== 206) || !kr.data.length) return false;
    }
    const segs = cur.text.split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith('#'));
    if (!segs.length) return false;
    const segUrl = new URL(segs[Math.min(1, segs.length - 1)], cur.finalUrl).href;
    const r = await req.get(segUrl, { headers: Object.assign({}, hd, { 'Range': 'bytes=0-262143' }), timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true, maxRedirects: 5 });
    if (!r.data || (r.status !== 200 && r.status !== 206)) return false;
    const buf = Buffer.isBuffer(r.data) ? r.data : Buffer.from(r.data);
    const ts = stripPngPrefix(buf);
    return (ts.length > 188 && ts[0] === 0x47 && ts[188] === 0x47) || (buf.length > 8 && buf.toString('latin1', 4, 8) === 'ftyp');
  } catch (e) { return false; }
}
async function probeMp4(u, referer) {
  try {
    const r = await req.get(u, { headers: { 'User-Agent': UA, 'Referer': referer || '', 'Range': 'bytes=0-262143' }, timeout: 8000, responseType: 'arraybuffer', validateStatus: () => true, maxRedirects: 5 });
    if (!r.data || (r.status !== 200 && r.status !== 206) || r.data.length < 1024) return false;
    const buf = Buffer.isBuffer(r.data) ? r.data : Buffer.from(r.data);
    return buf.toString('latin1', 4, 8) === 'ftyp' || buf[0] === 0x47;
  } catch (e) { return false; }
}
async function playFromEmbed(embed) {
    if (isF4Host(embed)) {
      // 2026-12-15: F4 先设备侧直解（resolveF4Direct 早备好却从未接入）+深探，
      // 不通再 Worker /f4+深探；两路都未验通标 _verified=false 让 play 试下一条线，
      // 旧版未验直接返回，F4 死时整部转圈、FL/DD/ST 轮不到。
      const fd = await resolveF4Direct(embed, durl).catch(() => null);
      if (fd && fd.src) {
        const ok = await probePlaylist(fd.src, fd.embed, fd.cookie);
        const pu = proxyPlayUrl(reqIn, fd.src, fd.embed, fd.cookie);
        const o = await subAttach({ parse: 0, url: pu || fd.src, header: uaHead }, subsP);
        o._verified = !!ok;
        if (ok) return o;
        var f4Fallback = o;
      }
      const wu = SEXTB_WORKER + '/f4?u=' + encodeURIComponent(embed) + '&r=' + encodeURIComponent(durl);
      const wok = await probePlaylist(wu, embed, '');
      const pu2 = proxyPlayUrl(reqIn, wu, embed);
      const o2 = await subAttach({ parse: 0, url: pu2 || wu, header: uaHead }, subsP);
      o2._verified = !!wok;
      if (wok || typeof f4Fallback === 'undefined') return o2;
      return f4Fallback;
    }
    if (isDoodHost(embed)) {
      const mp4 = await resolveDoodDirect(embed, durl);
      if (mp4) {
        let eorg = '';
        try { eorg = new URL(embed).origin; } catch (e) { /* ignore */ }
        const o = await subAttach({ parse: 0, url: mp4, header: { 'User-Agent': UA, 'Referer': eorg + '/' } }, subsP);
        o._verified = await probeMp4(mp4, eorg + '/');
        return o;
      }
      // DD 无 pass_md5（验证墙）时别再走 XFS 解包白等，直接回嗅探行让 play 试下一条线
      return subAttach({ parse: 1, jx: 0, url: embed, header: { 'User-Agent': UA, 'Referer': durl } }, subsP);
    }
    if (/streamtape\./i.test(embed)) {
      const gv = await resolveStapeDirect(embed, durl);
      if (gv) {
        const o = await subAttach({ parse: 0, url: gv, header: { 'User-Agent': UA, 'Referer': embed } }, subsP);
        o._verified = await probeMp4(gv, embed);
        return o;
      }
      return subAttach({ parse: 1, jx: 0, url: embed, header: { 'User-Agent': UA, 'Referer': durl } }, subsP);
    }
    const dx = await resolveXfsDirect(embed, durl);
    const direct = dx && dx.url;
    if (direct) {
      // v14：走蜘蛛本地代理（播单+分片由蜘蛛带嵌页头取，播放器只连本地）
      const pu = proxyPlayUrl(reqIn, direct, embed);
      if (pu) { const o = await subAttach({ parse: 0, url: pu, header: uaHead }, subsP); o._verified = !!dx.verified; return o; }
      let eorg = '';
      try { eorg = new URL(embed).origin; } catch (e) { /* ignore */ }
      const hd = { 'User-Agent': UA, 'Referer': embed };
      if (eorg) hd['Origin'] = eorg;
      const o2 = await subAttach({ parse: 0, url: direct, header: hd }, subsP); o2._verified = !!dx.verified; return o2;
    }
    return subAttach({ parse: 1, jx: 0, url: embed, header: { 'User-Agent': UA, 'Referer': durl } }, subsP);
  }

  const ep0 = hint || '0';
  // 跨源优先：本站详情被验证墙锁死，ajax 链串行取数久且必败，冷启动先走跨源现铸
  try {
    for (let round = 0; round < 2; round++) {
      if (round > 0) SX_CROSS_CACHE.delete(durl);
      const cems = await crossEmbeds(durl, hint);
      for (const cem of cems) {
        const out = await playFromEmbed(cem);
        if (out && out.parse === 0 && out.url) { sxStage('CROSS_OK'); return out; }
      }
      if (!cems.length && round > 0) break;
    }
    sxStage('CROSS_EMBED_FAIL');
  } catch (e) { /* 落到 ajax/嗅探 */ }
  // 详情探针已证直取被 CF JS 验证拦（DIR 403）时，ajax 链必败，直接嗅探省时间
  if (!/sextb\.xyz:403/.test(SX_DIR || '')) {
    const lineSeq = [];
    const sess0 = SX_SESS_CACHE.get(durl);
    const actual = (sess0 && sess0.episodes && sess0.episodes.length)
      ? sess0.episodes.map((x) => t(x.name).toUpperCase()).filter(Boolean)
      : ['SW', 'F4', 'FL', 'DD', 'ST'];
    // 点哪条先试哪条，死自动落下一条；只试本片真有的线（含 PP/US/PM，旧版漏试）
    for (const ln of [ep0, 'SW', 'F4', 'FL', 'DD', 'ST', 'PP', 'US', 'PM'].concat(actual)) {
      if (ln && ln !== '0' && (ln === ep0 || actual.includes(ln)) && !lineSeq.includes(ln)) lineSeq.push(ln);
    }
    if (!lineSeq.length) lineSeq.push(ep0);
    let sniffOut = null;
    let fallbackOut = null;
    let lineTimedOut = false;
    const playStart = Date.now(); // 总预算：逐线深探串行无上限时 App 先超时=所有内容转圈，fallback 永远回不去
    for (let round = 0; round < 2; round++) {
      if (round > 0) { // 全线未验通：嵌页可能过期，清缓存重铸再逐线深验一轮
        for (const k of Array.from(SX_EMBED_CACHE.keys())) if (k.startsWith(durl + '@')) SX_EMBED_CACHE.delete(k);
        fallbackOut = null;
      }
      for (const ln of lineSeq) {
        if (SX_GATE && SX_GATE_URL === durl && Date.now() - SX_GATE_TS < 60 * 1000) break; // E_ADBLOCK/E_HUMAN：其余线同判，逐线重试只烧额度
        // 单线封顶 14 秒：一条线深探（嵌页+播单+变体+密钥+分片）慢时不拖死整部
        const out = await Promise.race([
          tryResolve(ln).catch(() => null),
          new Promise((r) => setTimeout(() => r('__TIMEOUT__'), 14000)),
        ]);
        if (out === '__TIMEOUT__') {
          sxLast(durl, ln + ':TIMEOUT14s'); lineTimedOut = true;
          // 2026-12-16 自动兜底恢复（他 katu-079 点 SW 转圈、点 F4 能播）：
          // 单线超时不再停试，继续下一条，哪条验通停哪条。后台那趟还占
          // ajax 锁时下一条的 ajax 会排队，但嵌页已缓存的线不走 ajax；
          // 总预算 26 秒封顶，超了才回已有兜底，不拖到 App 超时。
          if (Date.now() - playStart > 26000) break;
          continue;
        }
        else {
          let host = '';
          try { host = out && out.url ? new URL(out.url).hostname : ''; } catch (e) { host = 'local'; }
          sxLast(durl, ln + ':' + (!out ? 'NO_OUT' : out._verified ? 'VERIFIED' : out.parse === 0 && out.url ? 'UNVERIFIED' : 'SNIFF') + (host ? '@' + host : ''));
          if (out && out.parse === 0 && out.url && out._verified === true) { delete out._verified; return out; }
          if (out && out.parse === 0 && out.url && !fallbackOut) fallbackOut = out;
          if (out && !sniffOut) sniffOut = out;
        }
        // 2026-12-16：未验通的点选线只作兜底，不再等超 12 秒就早退回它
        // （katu-079 SW 未验通早退、F4 轮不到，真机转圈）。继续逐线找
        // 验通的；总预算 26 秒封顶，超了才回兜底。
        if (fallbackOut && Date.now() - playStart > 26000) break;
        if (!fallbackOut && sniffOut && Date.now() - playStart > 26000) break;
      }
      // 已有未验通兜底线就不再整轮重铸重探（旧版两轮全线深探，
      // 死线越多等越久，App 先超时转圈）；无兜底才清缓存重铸一轮。
      if (fallbackOut || lineTimedOut) break;
    }
    if (fallbackOut) { delete fallbackOut._verified; return fallbackOut; }
    if (sniffOut) return sniffOut;
  }
  // CF JS 验证墙兜底：WebView 嗅探详情页——真浏览器过验证后页内自动加载默认线嵌页，
  // 嗅探规则同时认媒体地址与嵌页 host；嗅到嵌页就设备侧直解（F4/DD/SW 解析腿都在），
  // 嗅到媒体地址直接播。站内播放页（parse:1）在本 App 会被直接判加载失败，不再用。
  sxLast(durl, 'SNIFFING');
  if (SX_GATE && SX_GATE_URL === durl && Date.now() - SX_GATE_TS < 60 * 1000) return { parse: 0, url: '' };
  try {
    let sniffer = null;
    for (const sh of ['sextb.xyz', 'sextb.cc', 'sextb.net']) {
      sniffer = await reqIn.server.messageToDart({
        action: 'sniff',
        opt: { url: durl.replace('sextb.xyz', sh).replace(/\/(?=[^/]+$)/, '/e/'), timeout: 25000, rule: 'http((?!http).){12,}?(\\.(m3u8|mp4)|f4scdn|f4stream|streamwish|swish|dood|playmogo|filemoon|streamtape|vidhide|hglink|hgcloud)' },
      });
      if (sniffer && sniffer.url) break;
      sxLast(durl, 'SNIFF0:' + sh);
    }
    if (sniffer && sniffer.url) {
      let shost = '';
      try { shost = new URL(sniffer.url).hostname; } catch (e) { /* ignore */ }
      const sref = (sniffer.headers && (sniffer.headers['referer'] || sniffer.headers['Referer'])) || durl;
      if (/\.(m3u8|mp4)(\?|$)/i.test(sniffer.url)) {
        sxStage('SNIFF_OK:' + shost);
        if (/\.m3u8/i.test(sniffer.url)) {
          const pu = proxyPlayUrl(reqIn, sniffer.url, sref);
          if (pu) return subAttach({ parse: 0, url: pu, header: uaHead }, subsP);
        }
        return subAttach({ parse: 0, url: sniffer.url, header: { 'User-Agent': UA, 'Referer': sref } }, subsP);
      }
      sxStage('SNIFF_EMBED:' + shost);
      const out = await playFromEmbed(sniffer.url);
      if (out) return out;
    } else {
      sxStage('SNIFF0');
    }
  } catch (e) { sxStage('SNIFF_EXC'); }
  return { parse: 0, url: '' };
}

async function search(reqIn) {
  const body = reqIn?.body || {};
  const wd = t(body.wd);
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  if (!wd) return { page, pagecount: page, limit: 30, total: 0, list: [] };
  let url = SITE + '/search/' + encodeURIComponent(wd);
  if (page > 1) url += '/pg-' + page;
  return buildList(url, page, 30);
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
    // v7: 预热键必须与 play() 的 subSearchAll 键一致（裸详情 URL）。
    // 旧版用 eps[0]（形如 F4$<durl>@F4），play 侧先剥 $ 前缀与 @hint
    // 再查，键永远对不上 → 预热白做，每次点播都重跑最多 6s 的字幕
    // 搜索，play() 在 App 超时内回不来。vod_id 即 play 侧的裸 durl。
    const warmKey = vod.vod_id ? String(vod.vod_id) : (eps[0] || '');
    if (warmKey) subWarm(warmKey);
  } catch (e) { /* 字幕登记失败不影响详情 */ }
}

// play 侧挂载: 仅当结果带非空 url 且字幕有命中时才加 subs 键。
const SX_SUBS_RACE = new WeakMap();
async function subAttach(res, subsP) {
  try {
    // 2026-12-06：字幕 1.5 秒 race——subSearchAll 最长 6 秒，裸等会拖 play() 返回；
    // 字幕是加分项，播放地址是主线（javrate 同款修法）。
    // 2026-12-15: race 结果按 subsP 缓存，逐线试时只等一次，不再每条线白等 1.5 秒。
    let raceP = SX_SUBS_RACE.get(subsP);
    if (!raceP) {
      raceP = Promise.race([subsP, new Promise((r) => setTimeout(r, 1500)).then(() => null)]);
      SX_SUBS_RACE.set(subsP, raceP);
    }
    const subs = await raceP;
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
      fastify.post('/category', category);
      fastify.post('/detail', detail);
      fastify.post('/play', play);
      fastify.get('/proxy/*', sxProxy);
      fastify.get('/proxy/m3u8', sxProxy);
      fastify.post('/search', search);
    },
  };
}
