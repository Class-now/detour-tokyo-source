# 応募内容 / Entry — Detour Tokyo

公共交通オープンデータチャレンジ2026。応募締切 2027-01-11 23:59 JST。
ライブ URL: https://detour-tokyo.shotaro-takakura.workers.dev 　問い合わせ先: shotaro.takakura@gmail.com
デモ動画（1分19秒、日英字幕）: https://detour-tokyo.shotaro-takakura.workers.dev/demo.mp4 　紹介資料（PDF 8ページ）: https://detour-tokyo.shotaro-takakura.workers.dev/detour-tokyo-intro.pdf

---

## 日本語

### 作品名
Detour Tokyo（デトゥア・トーキョー）— 電車が止まったとき、段差なしで別の路線へ

### キャッチコピー
電車が止まったとき、段差なしで別の路線へ

### 概要（200字）
国土交通省のほこナビの歩行空間ネットワークデータを運行情報と重ね、東京の駅と駅の間の乗換え578本に、駅の外の道のりの根拠を付けました。うち436本は両端の出口まで段差なしと確かめ、渋谷では約191mの段差なしの道を示します。電車が止まったとき、車いすやベビーカーでも通れると確かめた迂回ルートを最大3本示すWebサービスです。運行情報は8言語で説明し、駅員に見せる案内カードも出せます。

### 概要（100字）
ほこナビの歩行空間データを運行情報と重ね、乗換え578本に道のりの根拠を付けました。電車が止まったとき、車いすやベビーカーでも通れると確かめた迂回ルートを示し、8言語で説明します。

### 解決する社会課題
1. **段差**: 運転見合わせのときに案内される「いつもの迂回路」には、階段しかない乗換えが入っていることがあります。車いす・ベビーカー・大きな荷物の利用者には、速さより通れるかどうかが先です。ところが、別の路線へ移る乗換えに段差のない道があるかは、駅の外の道まで含めると、どの案内にも書かれていません。
2. **言葉**: 運行トラブルの案内は日本語が中心で、事業者ごとに載る場所も書き方も違います。日本語が読めない旅行者や在住外国人は、何が起きていて、いつ戻るのか、どう迂回すればよいかを判断しにくい状況です。
3. **会話**: 駅員に尋ねようにも、言葉が通じないことがあります。混み合った改札で長い説明はできません。

Detour Tokyoはこの3つを1画面で扱います。段差なしを根拠つきで確かめた迂回ルート、8言語の状況の説明と事業者の原文、駅員に見せるカードです。

### 利用データ
| データ | 使い方 |
|---|---|
| ほこナビ 歩行空間ネットワークデータ（国土交通省、公共データ利用規約1.0） | 駅周辺の歩行空間ネットワーク、新宿・東京・池袋・上野・大門などで、別の建物にある駅どうしの乗換えについて、階段・エスカレーター・5cmを超える段差・急な坂を避けた最短の道のりを求め、段差なしの道の長さを根拠として出します。乗換え578本に道のりの根拠が付き、うち436本は両端の出口まで段差なしと確かめました。都営大江戸線12駅の駅構内ネットワークからは、車いす対応エレベーターがどの階とどの階を結ぶか、稼働時間、出入口からホームまで段差なしで行けるかを判定します |
| 歩行空間ネットワークデータ（JR東日本 新宿駅・渋谷駅・池袋駅・東京駅・品川駅。JR東日本コンサルタンツ整備、公共交通オープンデータセンター、チャレンジ限定） | 歩行空間ネットワークデータ整備仕様に沿った駅構内のネットワークから、エレベーターがどの階とどの階を結ぶかを取り出し、5駅13組を乗換えの根拠に出します。新宿2組・渋谷2組・池袋1組・東京7組・品川1組です |
| ODPT列車運行情報`odpt:TrainInformation` | 10事業者の運行情報を使います。都営・東京メトロ・りんかい線・つくばエクスプレスと、チャレンジ限定のJR東日本・東急・京王・西武・東武・京急です。「いま」画面に路線の状況を出し、運転見合わせの区間を経路探索から外し、遅れの分を所要時間に足します。原文をいつも表示し、AIによる多言語の説明を添えます |
| ODPT駅情報`odpt:Station`・路線情報`odpt:Railway`・時刻表・事業者`odpt:Operator` | 12事業者の63路線・914駅で鉄道の網を作ります。上の10事業者に小田急・ゆりかもめを加えた網で、この2社は運行情報の提供が無いため駅と路線だけを使います。多言語の駅名・駅ナンバリング・座標から駅検索と乗換えの候補を作り、時刻表から隣り合う駅の間の標準的な所要分を出します |
| 都営地下鉄GTFS-Pathway（CC BY 4.0）、JR東日本GTFS-Pathway（チャレンジ限定） | ホームと出入口の判定に使います。どの出入口からホームまでエレベーターでつながるかを調べ、駅の出口が段差なしかを決めます |
| 都営バスGTFS（CC BY 4.0） | 止まった区間の近くで鉄道駅の間をつなぐ270系統のバスを、迂回ルートの候補に入れます |
| Project LINKSの鉄道輸送実績・財務関連データ（2025年度）（国土交通省、G空間情報センター、公共データ利用規約1.0） | 路線ごとの輸送密度、1日1kmあたりの平均通過人員の2022年度の値を使います。迂回の順位には使わず、段差なしを確かめられない乗換えを並べる「データの空白」の表の並びに使います。乗り換える2路線の輸送密度の小さいほうを重みにし、多くの人の迂回に効く乗換えを上に出します。たとえば渋谷の田園都市線と東横線の乗換えは、本数だけで並べた順の235位から10位に上がります。 |

すべて公共交通オープンデータセンターの利用規約・開発者ガイドラインに従い、出典・データの時点・問い合わせ先・注意書きをどの画面でも下に表示します。基本ライセンスとチャレンジ限定ライセンスのデータは再配布できないため、リポジトリには含めず、デプロイ時にAPIから作ります。

### 工夫した点
- **路線と路線の間を、段差なしでつなぐ**: 駅の中で階段を避ける案内はすでにあります。Detour Tokyoは路線が止まったその時に、複数の事業者の運行情報と駅の外の道までつなぎ、別の路線へ段差なしで移る道を出します。
- **段差の判定に根拠をつける**: 段差なしの判定には、どのエレベーター・どの出口・何mの道かを添えます。データが無いときは不明と正直に出し、車いすの設定では不明・階段のみの乗換えを含むルートを控えます。控えたルートは「すべて表示」で見られます。
- **ほこナビで乗換えの道を確かめる**: 駅周辺の歩行空間ネットワークで、乗換え578本に道のりの根拠を付け、うち436本は両端の出口まで段差なしと確かめました。大江戸線12駅とJR東日本の新宿・渋谷・池袋・東京・品川では、エレベーターがどの階とどの階を結ぶかも出します。
- **AIに数字を作らせない**: 説明文はWorkers AIのLlama 3.3 70Bが書きますが、時刻・分数などの数字は入力データにあるものだけを許します。入力に無い数字が出たら1回だけ作り直させ、だめなら英語とやさしい日本語の定型文に切り替えます。AIの文には「AIが書いた文」と表示し、事業者の原文を必ず並べます。
- **運行情報の文はデータとして扱う**: 事業者の文を命令ではなくJSONのデータとして渡し、プロンプトインジェクションに備えます。
- **どの言語でも駅を探せる**: 長音記号の有無を問わないローマ字・かな・漢字・中国語や韓国語の駅名・M18のような駅ナンバリングのどれでも、同じ駅にたどり着けるよう正規化しています。
- **アクセシビリティ**: キーボード操作、スクリーンリーダーへの状況変化の読み上げ、状態を色だけでなくアイコンと文字でも表示、文字拡大モード、ダークモード、200%ズームに対応しています。
- **鍵なしでも動く**: キーが無い環境では合成のサンプルデータで全機能が動き、画面に「サンプルデータ」と表示します。自動テストのvitestとPlaywrightの画面テストで確かめています。

### 実データで確かめた結果

同じ区間を、Detour TokyoとGoogleマップで10分以内に続けて測りました。測ったのは2026年12月10日17時10〜13分です。公開版の運行情報では副都心線・有楽町線・横須賀線が遅れ、都営新宿線のダイヤが乱れていました。見合わせの路線は無かったため、遅れた路線を通る3区間を選びました。

| 区間 | 運行情報 | 案内 | ①出た経路 | ②止まった・遅れた区間を通らない | ③段差なしと案内 | ④乗換えごとの根拠が出る |
|---|---|---|---|---|---|---|
| 新宿 → 和光市 | 副都心線・有楽町線 遅れ | Detour Tokyo | 3本 | 3本 | 3本 | 3本 |
| | | Googleマップ | 6本 | 3本 | 6本 | 0本 |
| 東京 → 武蔵小杉 | 横須賀線 遅れ | Detour Tokyo | 3本 | 2本 | 3本 | 2本。残る1本は乗換えなし |
| | | Googleマップ | 1本 | 0本 | 1本 | 乗換えなし |
| 船堀 → 新宿 | 都営新宿線 ダイヤ乱れ | Detour Tokyo | 1本 | 0本 | 1本 | 乗換えなし |
| | | Googleマップ | 6本 | 5本 | 6本 | 0本 |

数え方は両方に同じ規則です。Googleマップはログインなし、出発は今、経路オプションの車椅子対応を入れた状態で、出た経路を③に数えました。Detour Tokyoは車いすの設定で出た経路です。車いすの設定は確かめられない経路を出さないので、Detour Tokyoは乗換えのある経路で③と④が同じになります。乗換えのない経路は④に数えません。Googleマップは経路に実際の遅れの分数を出し、東京から武蔵小杉では横須賀線に「9分の遅れ」と出ました。船堀から新宿では、バスを使う迂回を含めて遅れた区間を通らない経路を5本出しました。同じ区間でDetour Tokyoが出したのは乗換えのない新宿線の1本だけで、運行情報の文に分数が無いときは遅れを15分として足しています。新宿から和光市と東京から武蔵小杉では、遅れた路線を通らない経路をDetour Tokyoが3本と2本出し、どの乗換えにも池袋の段差なしの道約266mのような根拠を付けました。画面写真と生の数字は測った時刻とともに保存しています。

**見合わせのときの例**: 2026年12月10日10時ごろの公開版で、東武東上線が運転を見合わせ、東横線と副都心線が遅れていたときの結果です。

| 区間 | いつもの経路 | 運行情報 | 指定なしの迂回案、上位3本 | 車いすの設定 |
|---|---|---|---|---|
| 新宿 → 和光市 | 埼京線→東上線25分 | 東上線 見合わせ | 3本、42〜43分。どれも乗換えの段差を確かめられない経路 | 上位3本が、段差なしを確かめた3本に入れ替わる。46〜47分 |
| 池袋 → 和光市 | 東上線13分 | 東上線 見合わせ | 3本、30・35・51分。うち段差なし2本 | 段差なしの2本、30・35分。乗換えのない副都心線・有楽町線 |
| 自由が丘 → 池袋 | 東横線→埼京線31分 | 東横線 遅れ15分 | 3本、すべて46分。うち段差なし2本 | 段差なしの3本、46・46・50分。渋谷の乗換えに約191mの段差なしの道 |

新宿から和光市では、指定なしの上位3本はどれも乗換えの段差を確かめられない経路で、車いすの設定では上位3本が段差なしを確かめた3本に入れ替わります。所要は21〜22分延びますが、階段に行き当たって引き返すより、何分長くても通れると確かめた経路を先に出します。所要時間は時刻表の駅間の標準所要分に、遅れの分と乗換えの見込みを足した目安です。

**Project LINKSで変わった結果**: 経路に使う乗換え1,460本のうち、段差なしを確かめられない乗換えは1,024本、駅と路線の組で508組あります。これを不明の組の多い駅から並べると、上位10組はすべて新橋です。Project LINKSの輸送密度で重みを付けると、上位は武蔵小杉の東横線とJR各線の乗換え4組に替わり、本数だけの順の97〜106位から1〜4位に上がります。JR東日本は路線別の値が無いため、東横線の値を使います。両方の路線に値がある組では、渋谷の田園都市線と東横線の乗換えが235位から10位に上がります。

### 事業者・自治体の使い道
1. **駅・鉄道事業者**: 振替輸送の案内で、段差なしと確かめた振替の経路と駅員に見せるカードを、窓口で見せたり掲示したりできます。どのエレベーター・どの出口を通るかまで画面に出るので、案内する側も根拠をその場で確かめられます。
2. **自治体の福祉・観光の窓口**: 車いすやベビーカーの人から「止まっている今、どう行けば通れるか」と聞かれたときに、根拠つきの経路を8言語で答えられます。外国人旅行者の多い観光案内所でも、同じ画面と駅員カードが使えます。
3. **データを整える側**: 「データの空白」の表が、次に歩行空間ネットワークデータを整えると多くの人の迂回に効く乗換えの一覧になります。いま、経路に使う乗換え1,460本のうち段差なしを確かめたのは436本で、確かめられない乗換えが508組あります。 JR東日本の駅構内データも、車いす対応の欄が埋まればそのまま判定に入る作りです。

### 技術構成
- Cloudflare WorkersとTypeScript。APIは`/api/*`、画面は静的ファイルです。「データの空白」の表は`/api/gaps`で全件を返します。
- ODPTへのアクセスはWorkerからだけで、鍵をブラウザに出しません。KVに運行情報を60秒、静的データを24時間、翻訳をキャッシュします。
- Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast`で説明と翻訳をします。
- 経路探索はYenのk最短経路、k=3です。見合わせ区間を除き、遅れをペナルティにし、利用者の設定で乗換えのコストを変えます。
- フロントエンドは素のTypeScriptをesbuildで1ファイルにしています。モバイル優先のPWAです。
- テストはvitest 126件、`tsc --noEmit`、PCとスマートフォン幅でのPlaywrightの画面テストです。画面テストでは、幅375pxの4画面すべてでフッターに出典・データの時点・問い合わせ先・注意書きが出ることも確かめます。

### 今後の展開
- ほこナビの歩行ルートを地図の上に線で描き、エレベーターまでの道順を画面で案内する。
- PLATEAUの地下街モデルで、地下でつながる乗換えを見分ける。
- GTFS-RTのバスの遅れを迂回の所要時間に入れる。
- 駅員・観光案内所の方に使ってもらい、カードの文面を直す。

### 作者
東京の大学で外国語・外国文化を学んでいる学生が、個人で応募しています。

### 問い合わせ先
shotaro.takakura@gmail.com。データ提供者ではなく、こちらにお問い合わせください。

---

## English

### Name
Detour Tokyo — when your Tokyo train stops, a step-free way to another line

### Tagline
When your train stops, a step-free way to another line

### Summary
Detour Tokyo combines the ほこナビ walking-space network data of Japan's Ministry of Land, Infrastructure, Transport and Tourism (MLIT) with live train status, and gives 578 transfers between Tokyo stations evidence for the walk outside the station. For 436 of them both exits are verified step-free; at Shibuya it shows a step-free walk of about 191 m. When a line stops, it shows up to 3 detours verified as passable by wheelchair or stroller, explains the status in 8 languages, and makes a card to show station staff.

### The problem
1. **Steps.** The "usual" detour during a suspension may include a stairs-only transfer. For wheelchair, stroller or luggage users, whether a route is passable matters more than whether it is fastest. Yet no guide says whether the walk to another line, including the street outside, has a step-free path.
2. **Language.** Disruption notices are mostly in Japanese and differ between operators. Visitors and residents who cannot read Japanese struggle to understand what happened, when service resumes and how to get around it.
3. **Talking to staff.** Asking station staff is hard without a shared language, and a crowded gate is no place for a long explanation.

Detour Tokyo handles all three on one screen: detours verified step-free with their evidence, the status explained in 8 languages next to the operator's original, and a card for staff.

### Data used
| Data | How it is used |
|---|---|
| ほこナビ walking-space network data (MLIT, PDL1.0) | Street networks around stations (Shinjuku, Tokyo, Ikebukuro, Ueno, Daimon and more): for transfers between stations in different buildings, the shortest walk avoiding stairs, escalators, steps over 5 cm and steep slopes, shown as the length of the step-free walk. 578 transfers get a walking-route verdict, 436 of them step-free to both exits. Toei Oedo station networks (12 stations): which wheelchair elevators link which floors, their hours, and whether the platform is reachable from an entrance without steps |
| Walking-space network data, JR East Shinjuku, Shibuya, Ikebukuro, Tokyo and Shinagawa stations (prepared by JR East Consultants, ODPT Center, challenge licence) | Station networks in the MLIT walking-space format: which floors each elevator links, 13 elevator links at 5 stations (Shinjuku 2, Shibuya 2, Ikebukuro 1, Tokyo 7, Shinagawa 1), shown as transfer evidence |
| ODPT `odpt:TrainInformation` | Status from 10 operators: Toei, Tokyo Metro, TWR (Rinkai Line), MIR (Tsukuba Express), and challenge-only JR East, Tokyu, Keio, Seibu, Tobu and Keikyu. The Now board; suspended sections are removed from routing and delays are added to travel times. The original text is always shown, with an AI explanation in the user's language |
| ODPT `odpt:Station`, `odpt:Railway`, timetables, `odpt:Operator` | The rail network: 63 lines and 914 stations of 12 operators, the 10 above plus Odakyu and Yurikamome, which publish no train status on ODPT and are used for stations and lines only. Multilingual station names, station codes and coordinates for search and transfers; typical minutes between adjacent stations |
| Toei Train GTFS-Pathway (CC BY 4.0), JR East GTFS-Pathway (challenge) | Platforms and entrances only: which entrances reach the platforms by elevator, deciding whether a station has a step-free exit |
| Toei Bus GTFS (CC BY 4.0) | 270 bus routes linking rail stations near a disruption, as detour candidates |
| Project LINKS railway transport and finance data, FY2025 edition (MLIT, G-Spatial Information Center, PDL1.0) | Transport density per line (average passengers per day per km, FY2022). Not used to rank detours. It orders the "data gaps" table of transfers whose step-free verdict is still unknown: each transfer is weighted by the smaller density of its two lines, so the transfers that would help the most people come first. For example, the Den-en-toshi ⇔ Toyoko transfer at Shibuya moves from 235th, by count alone, to 10th. |

All data is used under the ODPT terms and developer guideline. Credits, data times, the contact address and the disclaimer are at the bottom of every screen. Basic-licence and challenge data may not be redistributed, so it is not in the repository and is built from the API at deploy time.

### Design choices
- **Step-free links between lines.** Guides that avoid stairs inside a station already exist. When a line stops, Detour Tokyo joins several operators' train status with the streets outside the station and shows a step-free way to another line.
- **Step-free verdicts come with evidence.** Each verdict names the elevator, the exit or the length of the walk. Unknown is shown as unknown; the wheelchair profile holds back routes with stairs-only or unknown transfers ("Show all routes" lists them).
- **ほこナビ checks the walk between stations.** Street networks around stations give 578 transfers a walking-route verdict, 436 of them step-free to both exits. The 12 Toei Oedo stations and JR East Shinjuku, Shibuya, Ikebukuro, Tokyo and Shinagawa also show which floors each elevator links.
- **The AI never makes up numbers.** Workers AI (Llama 3.3 70B) writes the explanation, but every number in it must appear in the input. Otherwise it is regenerated once and then replaced by a template (English / easy Japanese). AI text is labelled, and the operator's original is always shown.
- **Operator text is data.** It is passed to the model as JSON, not as instructions, to resist prompt injection.
- **Find a station in any script.** Romaji with or without macrons, kana, kanji, Chinese and Korean names and station codes (e.g. M18) all lead to the same station.
- **Accessibility.** Keyboard use, screen-reader announcements of status changes, status by colour plus icon plus text, large-text mode, dark mode, 200% zoom.
- **Runs without keys.** Without keys, all features run on synthetic sample data labelled as such, checked by vitest and a Playwright smoke test.

### Results on live data

The same trips were measured on Detour Tokyo and Google Maps within 10 minutes of each other. Measured on 10 December 2026, 17:10–17:13 JST. The live status showed delays on the Fukutoshin, Yurakucho and Yokosuka lines and disrupted service on the Toei Shinjuku line. No line was suspended, so three trips through delayed lines were chosen.

| Trip | Status | Service | (1) Routes shown | (2) Avoiding stopped or delayed sections | (3) Shown as step-free | (4) Evidence shown for each transfer |
|---|---|---|---|---|---|---|
| Shinjuku → Wakoshi | Fukutoshin, Yurakucho delayed | Detour Tokyo | 3 | 3 | 3 | 3 |
| | | Google Maps | 6 | 3 | 6 | 0 |
| Tokyo → Musashi-Kosugi | Yokosuka delayed | Detour Tokyo | 3 | 2 | 3 | 2; the other has no transfer |
| | | Google Maps | 1 | 0 | 1 | no transfer |
| Funabori → Shinjuku | Toei Shinjuku disrupted | Detour Tokyo | 1 | 0 | 1 | no transfer |
| | | Google Maps | 6 | 5 | 6 | 0 |

Both were counted with the same rules. Google Maps: not signed in, leaving now, with the wheelchair-accessible route option; its routes count under (3). Detour Tokyo: the wheelchair profile. That profile never shows routes it cannot verify, so (3) and (4) are the same for its routes with a transfer. Routes without a transfer are not counted under (4). Google Maps showed the actual delay on its route (Yokosuka line, "9 min late" from Tokyo to Musashi-Kosugi). From Funabori to Shinjuku it showed 5 routes that avoid the disrupted section, some by bus. For the same trip Detour Tokyo showed one route, the Shinjuku line with no transfer; when the status text gives no minutes, it adds 15 minutes for a delay. From Shinjuku to Wakoshi and from Tokyo to Musashi-Kosugi, Detour Tokyo showed 3 and 2 routes that avoid the delayed lines, each transfer with its evidence, such as a step-free walk of about 266 m at Ikebukuro. Screenshots and raw counts are kept with the time of measurement.

**During a suspension**: the live site on 10 December 2026 around 10:00 JST, with the Tobu Tojo Line suspended and the Toyoko and Fukutoshin lines delayed.

| Trip | Usual route | Status | Top 3 alternatives, no profile | Wheelchair profile |
|---|---|---|---|---|
| Shinjuku → Wakoshi | Saikyo → Tojo, 25 min | Tojo suspended | 3 (42–43 min), none with a verified step-free transfer | The top 3 are replaced by 3 verified step-free routes (46–47 min) |
| Ikebukuro → Wakoshi | Tojo, 13 min | Tojo suspended | 3 (30, 35, 51 min), 2 step-free | 2 step-free (30, 35 min), Fukutoshin and Yurakucho lines with no transfer |
| Jiyugaoka → Ikebukuro | Toyoko → Saikyo, 31 min | Toyoko delayed 15 min | 3 (all 46 min), 2 step-free | 3 step-free (46, 46, 50 min); Shibuya transfer with a step-free walk of about 191 m |

From Shinjuku to Wakoshi, none of the top 3 routes without a profile has a verified step-free transfer; with the wheelchair profile the top 3 are replaced by 3 routes verified step-free. They take 21–22 minutes longer, and the app puts them first on purpose: a route known to be passable beats turning back at a staircase. Times are estimates: timetable minutes between stations plus the reported delay and expected transfer time.

**What Project LINKS changed**: Of the 1,460 transfers used for routing, 1,024 cannot yet be verified step-free (508 station-and-line pairs). Ranked by how many unknown pairs a station has, the top 10 are all at Shimbashi. Weighted by Project LINKS transport density, the top four become the Toyoko ⇔ JR transfers at Musashi-Kosugi, up from 97th–106th to 1st–4th. JR East has no per-line value, so the Toyoko value is used. Among pairs where both lines have a value, the Den-en-toshi ⇔ Toyoko transfer at Shibuya rises from 235th to 10th.

### Uses for operators and local governments
1. **Stations and railway operators.** During substitute transport (振替輸送), staff can show or post the step-free substitute routes and the staff card at the counter. The screen names the elevator and the exit, so staff can check the evidence on the spot.
2. **Local government welfare and tourist desks.** When a wheelchair or stroller user asks how to get through while a line is stopped, the desk can answer with an evidenced route in 8 languages. Tourist information centres can use the same screen and card.
3. **Those who build the data.** The "data gaps" table lists the transfers where new walking-space network data would help the most people. Today 436 of the 1,460 transfers used for routing are verified step-free, and 508 station-and-line pairs cannot yet be verified. JR East's station data feeds the verdict directly as soon as its wheelchair fields are filled in.

### Technology
- Cloudflare Workers (TypeScript); APIs under `/api/*`, static page assets. `/api/gaps` returns the full data-gaps table.
- ODPT is called only from the Worker (the key never reaches the browser). KV caches status for 60 s, static data for 24 h, and translations.
- Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast` for explanation and translation.
- Routing: Yen's k-shortest paths (k = 3), suspended sections removed, delays as penalties, profile-dependent transfer costs.
- Frontend: vanilla TypeScript bundled with esbuild; mobile first, PWA.
- Tests: 126 vitest cases, `tsc --noEmit`, and a Playwright test at desktop and phone widths that also checks the footer (sources, data time, contact, disclaimer) on all four views at 375 px.

### Next steps
- Draw the ほこナビ walking route on a map and guide people to the elevator on screen.
- Use the PLATEAU underground-mall models to tell which transfers connect underground.
- Add bus delays from GTFS-RT to detour times.
- Feedback from station and tourist-information staff on the staff card wording.

### Author
A university student in Tokyo studying foreign languages and cultures, entering solo.

### Contact
shotaro.takakura@gmail.com. Please contact me, not the data providers.
