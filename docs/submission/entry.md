# 応募内容 / Entry — Detour Tokyo

公共交通オープンデータチャレンジ2026。応募締切 2027-01-11 23:59 JST。
ライブ URL: https://detour-tokyo.shotaro-takakura.workers.dev 　問い合わせ先: shotaro.takakura@gmail.com
デモ動画（1分56秒、日英字幕）: https://detour-tokyo.shotaro-takakura.workers.dev/demo.mp4 　紹介資料（PDF 8ページ）: https://detour-tokyo.shotaro-takakura.workers.dev/detour-tokyo-intro.pdf

---

## 日本語

### 作品名
Detour Tokyo（デトゥア・トーキョー）— 電車が止まったとき、段差なしで別の路線へ

### キャッチコピー
電車が止まったとき、段差なしで別の路線へ

### 概要（200字）
ほこナビの歩行空間データを運行情報と重ね、東京とその周辺の22か所の乗換え駅で乗換え456本に段差なしの道を見つけました。うち新宿のJRと大江戸線の20本は、両端の駅の出入口までJR東日本のGTFS-Pathwayとほこナビの駅構内データで確かめました。電車が止まったとき根拠のある迂回ルートを最大3本示し、出口が未確認の駅は駅員に尋ねる一文をカードに添えます。運行情報は8言語で説明します。

### 概要（100字）
ほこナビの歩行空間データを運行情報と重ね、東京とその周辺22駅で乗換え456本に段差なしの道を見つけ、新宿の20本は両端の出口まで確かめました。止まると根拠つきの迂回ルートを示し、8言語で説明します。

### 解決する社会課題
1. **段差**: 運転見合わせのときに案内される「いつもの迂回路」には、階段しかない乗換えが入っていることがあります。車いす・ベビーカー・大きな荷物の利用者には、速さより通れるかどうかが先です。ところが、別の路線へ移る乗換えに段差のない道があるかは、駅の外の道まで含めると、どの案内にも書かれていません。
2. **言葉**: 運行トラブルの案内は日本語が中心で、事業者ごとに載る場所も書き方も違います。日本語が読めない旅行者や在住外国人は、何が起きていて、いつ戻るのか、どう迂回すればよいかを判断しにくい状況です。
3. **会話**: 駅員に尋ねようにも、言葉が通じないことがあります。混み合った改札で長い説明はできません。

Detour Tokyoはこの3つを1画面で扱います。乗換えごとに段差の根拠と確かめた範囲を示す迂回ルート、8言語の状況の説明と事業者の原文、駅員に見せるカードです。

### 利用データ
| データ | 使い方 |
|---|---|
| ほこナビ 歩行空間ネットワークデータ（国土交通省、公共データ利用規約1.0） | 駅周辺の歩行空間ネットワークで、違う事業者の駅どうしの乗換えについて、階段・エスカレーター・5cmを超える段差・急な坂を避けた最短の道のりを求め、段差なしの道の長さを根拠として出します。22の駅のまとまりの乗換え456本で段差なしの道が見つかりました。都営大江戸線12駅の駅構内ネットワークからは、車いす対応エレベーターがどの階とどの階を結ぶか、稼働時間、出入口からホームまで段差なしで行けるかを判定します |
| 都営地下鉄GTFS-Pathway（CC BY 4.0）、JR東日本GTFS-Pathway（チャレンジ限定） | 駅ごと・路線ごとに、どの出入口からホームまで段差なしでつながるかを調べます。ほこナビの道の両端の駅それぞれに、その事業者のこのデータか駅構内ネットワークで段差なしの出入口があるときだけ「段差なし」と判定します。JR東日本どうしの乗換えは、駅の中で2つのホームが段差なしでつながるかをこのデータで確かめ、6駅の60本を段差なしにしました |
| 歩行空間ネットワークデータ（JR東日本 新宿駅・渋谷駅・池袋駅・東京駅・品川駅。JR東日本コンサルタンツ整備、公共交通オープンデータセンター、チャレンジ限定） | 歩行空間ネットワークデータ整備仕様に沿った駅構内のネットワークから、エレベーターがどの階とどの階を結ぶかを取り出し、5駅13組を乗換えの根拠に並べて出します。車いす対応の欄は判定には使っていません |
| ODPT列車運行情報`odpt:TrainInformation` | 10事業者の運行情報を使います。都営・東京メトロ・りんかい線・つくばエクスプレスと、チャレンジ限定のJR東日本・東急・京王・西武・東武・京急です。「運行状況」画面に路線の状況を出し、運転見合わせの区間を経路探索から外し、遅れの分を所要時間に足します。原文をいつも表示し、AIによる多言語の説明を添えます |
| ODPT駅情報`odpt:Station`・路線情報`odpt:Railway`・時刻表・事業者`odpt:Operator` | 12事業者の63路線・914駅で鉄道の網を作ります。上の10事業者に小田急・ゆりかもめを加えた網で、この2社は運行情報の提供が無いため駅と路線だけを使います。多言語の駅名・駅ナンバリング・座標から駅検索と乗換えの候補を作り、時刻表から隣り合う駅の間の標準的な所要分を出します |
| 都営バスGTFS（CC BY 4.0） | 止まった区間の近くで鉄道駅の間をつなぐ270系統のバスを、迂回ルートの候補に入れます |
| Project LINKSの鉄道輸送実績・財務関連データ（2025年度）（国土交通省、G空間情報センター、公共データ利用規約1.0） | 路線ごとの輸送密度、1日1kmあたりの平均通過人員の2022年度の値を使います。迂回の順位には使わず、両端まで段差なしと確かめられない乗換えを並べる「データの空白」の表の並びに使います。乗り換える2路線の輸送密度の小さいほうを重みにし、多くの人の迂回に効く乗換えを上に出します。たとえば渋谷の田園都市線と東横線の乗換えは、本数だけで並べた順の182位から26位に上がります。 |

PLATEAUは今回使っていません。軽く取れる地下街モデルには段差やエレベーターの属性が無く、乗換えの段差の判定を変える根拠にならないためです。

すべて公共交通オープンデータセンターの利用規約・開発者ガイドラインに従い、出典・データの時点・問い合わせ先・注意書きをどの画面でも下に表示します。基本ライセンスとチャレンジ限定ライセンスのデータは再配布できないため、リポジトリには含めず、デプロイ時にAPIから作ります。

### 工夫した点
- **路線と路線の間を、段差なしでつなぐ**: 駅の中で階段を避ける案内はすでにあります。Detour Tokyoは路線が止まったその時に、複数の事業者の運行情報と駅の外の道までつなぎ、別の路線へ段差なしで移る道を出します。
- **確かめた範囲どおりに言い分ける**: 乗換えの判定は4つです。ほこナビの道が段差なしで、両端の駅それぞれに段差なしの出入口がデータにあるものだけを「段差なし」と呼びます。出入口のデータは、JR東日本と都営のGTFS-Pathwayと、大江戸線はほこナビの駅構内ネットワークです。画面にはJR側の出入口の名前と、大江戸線側の地上からホームまでの段差なしの経路を、事業者の名前つきで添えます。片方の駅の出口がデータに無いものは「道は段差なし・東武鉄道 東上線の池袋駅の出口は未確認」のように事業者と路線つきの別の印にし、駅員に見せるカードに「東武鉄道 東上線の池袋駅の出口にエレベーターがあるか教えてください」の一文を足します。同じ名前の駅が並ぶ池袋や渋谷でも、どちらの駅か分かります。同じ事業者どうしの改札の中の乗換えには駅の外の道を当てず、その駅のGTFS-Pathwayで2つのホームが段差なしでつながるときだけ「段差なし」、無ければ「不明」です。バス停までの道のデータも無いので、バスへの乗り継ぎは段差なしとは言いません。段差の判定は乗換えが対象で、乗る駅・降りる駅の出入口は含みません。そのため乗換えのない経路には段差の印を付けず、結果の下と「このアプリについて」にこの範囲を書いています。
- **ほこナビで乗換えの道を確かめる**: 駅周辺の歩行空間ネットワークで、乗換え456本に段差なしの道が見つかりました。両端の出口まで確かめた「段差なし」は、新宿のJR5路線と、大江戸線の新宿駅・新宿西口駅の間の20本です。道は大江戸線の新宿駅へ約211〜261m、新宿西口駅へ約586mです。片側の出口が未確認のものは194本です。JR東日本どうしの乗換えは、新宿・東京・品川・池袋・渋谷・高輪ゲートウェイの6駅でGTFS-Pathwayの駅の中の経路から60本を段差なしと確かめました。範囲は、段差なしの道の456本が22か所の乗換え駅、片側確認の194本が新宿・東京・渋谷・池袋・御徒町・浜松町・代々木・東新宿の8か所、両端確認の20本が新宿の1か所で、本数は乗換えの向きごとに数えています。大江戸線12駅とJR東日本の新宿・渋谷・池袋・東京・品川では、エレベーターがどの階とどの階を結ぶかも出します。
- **AIに数字を作らせない**: 説明文はWorkers AIのLlama 3.3 70Bが書きますが、時刻・分数などの数字は入力データにあるものだけを許します。入力に無い数字が出たら1回だけ作り直させ、だめなら定型文に切り替えます。経路が無いときや、段差なしと確かめた乗換えが経路に無いときに、エレベーターや段差なしを言う文も同じように捨てます。日本語・中国語以外の言語の文に漢字やかなが混じったときも捨て、やさしい日本語で遅れだけのときは初めから定型文にします。AIの文には「AIが書いた文」と表示し、事業者の原文を必ず並べます。
- **運行情報の文はデータとして扱う**: 事業者の文を命令ではなくJSONのデータとして渡し、プロンプトインジェクションに備えます。
- **どの言語でも駅を探せる**: 長音記号の有無を問わないローマ字・かな・漢字・中国語や韓国語の駅名・M18のような駅ナンバリングのどれでも、同じ駅にたどり着けるよう正規化しています。
- **8言語の中身**: 説明の8言語は英語、やさしい日本語、中国語の簡体字と繁体字、韓国語、ベトナム語、タイ語、スペイン語です。画面はこれにふつうの日本語を加えた9つで、日本語のブラウザではふつうの日本語で開き、やさしい日本語は言語の選択から選べます。
- **アクセシビリティ**: キーボード操作、スクリーンリーダーへの状況変化の読み上げ、状態を色だけでなくアイコンと文字でも表示、文字拡大モード、ダークモード、200%ズームに対応しています。
- **鍵なしでも動く**: キーが無い環境では合成のサンプルデータで全機能が動き、画面に「サンプルデータ」と表示します。自動テストのvitestとPlaywrightの画面テストで確かめています。

### 実データで確かめた結果

同じ区間を、Detour TokyoとGoogleマップで続けて測りました。測ったのは2026年12月11日6時49〜50分で、公開版の運行情報では副都心線と有楽町線が遅れていました。区間は、Detour Tokyoのいつもの経路がこの遅れに当たる3つです。

| 区間 | 運行情報 | 案内 | ①表示経路 | ②運休・遅延区間を回避 | ③a Googleマップの車椅子対応で表示 | ③b Detour Tokyoで全乗換えの段差なしを確認 | ④全乗換えの根拠を表示 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 池袋 → 東新宿 | 副都心線 遅れ | Detour Tokyo | 3本 | 3本 | — | 3本 | 3本 |
|  |  | Googleマップ | 1本 | 0本 | 1本 | — | 0本 |
| 和光市 → 新宿三丁目 | 副都心線 遅れ | Detour Tokyo | 3本 | 2本 | — | 0本 | 2本 |
|  |  | Googleマップ | 6本 | 3本 | 6本 | — | 0本 |
| 豊洲 → 市ケ谷 | 有楽町線 遅れ | Detour Tokyo | 3本 | 0本 | — | 0本 | 2本 |
|  |  | Googleマップ | 1本 | 0本 | 1本 | — | 0本 |

③aは、Googleマップで車椅子対応を選んだときに表示された全経路の本数です。ログインせず、出発時刻は「今」にしました。③bは、Detour Tokyoの車いす設定で表示された経路のうち、乗換えがあり、すべての乗換えで段差なしを確かめた本数です。④は、乗換えがあり、すべての乗換えで根拠が表示された経路の本数です。片側の出口が未確認でも、道などの根拠が表示された乗換えは④に含みます。

Detour Tokyoでは、和光市から新宿三丁目、豊洲から市ケ谷で、それぞれ直通1本と片側の出口が未確認の経路2本が出ました。直通は遅れている路線を使い、乗る駅と降りる駅の段差は未確認です。Googleマップの池袋から東新宿、豊洲から市ケ谷も各1本が直通で、③aに含まれます。

池袋から東新宿では、Googleマップは遅れている副都心線の1本を出し、Detour Tokyoは副都心線を使わない3本を出しました。3本とも新宿でJRから大江戸線へ乗り換え、ほこナビの段差なしの道（埼京線からは約211m）と、両方の駅の段差なしの出入口を画面に出します。和光市から新宿三丁目では、遅れた区間を通らない経路をGoogleマップが3本、Detour Tokyoが2本出しました。豊洲から市ケ谷では、どちらも有楽町線を使わない経路を出していません。生の数字は測った時刻とともに保存しています。

**見合わせのときの例**: 2026年12月10日10時ごろ、東武東上線が運転を見合わせ、東横線と副都心線が遅れていました。このときの運行情報を、判定を直した後のデータ（2026年12月11日2時34分）に入れて引き直した結果です。東上線は全線の見合わせとして計算しています。

| 区間 | いつもの経路 | 運行情報 | 指定なしの迂回案、上位3本 | 車いすの設定 |
|---|---|---|---|---|
| 自由が丘 → 池袋 | 東横線→埼京線31分 | 東横線 遅れ15分 | 3本、43〜44分。大井町線→目黒線→山手線で、大岡山・目黒・恵比寿の乗換えはどれも段差が分からない | 3本、46〜50分。渋谷で東横線からJRへ約191mの段差なしの道。JR側の出入口はデータで確認、東急側は未確認として駅員カードで尋ねる |
| 新宿 → 和光市 | 埼京線→東上線25分 | 東上線 見合わせ | 3本、32〜34分。池袋で有楽町線へ約223〜244mの段差なしの道、東京メトロ側の出口は未確認 | 同じ3本 |
| 池袋 → 和光市 | 東上線13分 | 東上線 見合わせ | 3本、20・30・36分。36分の1本は地下鉄赤塚の乗換えの段差が分からない | 乗換えのない有楽町線・副都心線の2本、20・30分 |

自由が丘から池袋では、指定なしの上位3本はどれも乗換えの段差が分からない経路で、車いすの設定では、乗換えの道が段差なしと分かっている3本に入れ替わります。所要は3〜6分延びますが、階段に行き当たって引き返すより、何分長くても乗換えの道が段差なしと分かっている経路を先に出します。どの3本も東急側の出口は未確認と画面に出し、駅員に見せるカードに尋ねる一文を添えます。所要時間は時刻表の駅間の標準所要分に、遅れの分と乗換えの見込みを足した目安です。

**Project LINKSで変わった結果**: 経路に使う乗換え1,460本のうち、両端まで段差なしと確かめられない乗換えは、片側確認の194本と不明の1,186本を合わせた1,380本、駅と路線の組で666組あります。これを不明の組の多い駅から並べると、上位10組はすべて東京・大手町です。Project LINKSの輸送密度で重みを付けると、上位は渋谷と武蔵小杉の東横線とJR各線の乗換え7組に替わり、本数だけの順の154〜285位から1〜7位に上がります。どれも道は段差なしで、東急の駅の出口のデータが無い乗換えです。JR東日本は路線別の値が無いため、東横線の値を使います。両方の路線に値がある組では、渋谷の田園都市線と東横線の乗換えが182位から26位に上がります。

### 事業者・自治体の使い道
1. **駅・鉄道事業者**: 振替輸送の案内で、段差なしと確かめた振替の経路と駅員に見せるカードを、窓口で見せたり掲示したりできます。どのエレベーター・どの出口を通るかまで画面に出るので、案内する側も根拠をその場で確かめられます。
2. **自治体の福祉・観光の窓口**: 車いすやベビーカーの人から「止まっている今、どう行けば通れるか」と聞かれたときに、根拠つきの経路を8言語で答えられます。外国人旅行者の多い観光案内所でも、同じ画面と駅員カードが使えます。
3. **データを整える側**: 「データの空白」の表が、次に歩行空間ネットワークデータや駅の出入口のデータを整えると多くの人の迂回に効く乗換えの一覧になります。いま、ほこナビで段差なしの道がある456本のうち、両端の出口まで確かめられたのは20本です。東京メトロの駅の出入口のデータが開けば86本、京王電鉄で28本、都営の新宿駅（新宿線）・大手町駅（三田線）と西武鉄道でそれぞれ20本が、両端まで確かめられるようになります。JR東日本の駅構内データも、車いす対応の欄が埋まればそのまま判定に入る作りです。

### 技術構成
- Cloudflare WorkersとTypeScript。APIは`/api/*`、画面は静的ファイルです。「データの空白」の表は`/api/gaps`で全件を返します。
- ODPTへのアクセスはWorkerからだけで、鍵をブラウザに出しません。KVに運行情報を60秒、静的データを24時間、翻訳をキャッシュします。
- Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast`で説明と翻訳をします。
- 経路探索はYenのk最短経路、k=3です。見合わせ区間を除き、遅れをペナルティにし、利用者の設定で乗換えのコストを変えます。
- フロントエンドは素のTypeScriptをesbuildで1ファイルにしています。モバイル優先のPWAです。
- テストはvitest 160件、`tsc --noEmit`、PCとスマートフォン幅でのPlaywrightの画面テストです。画面テストでは、幅375pxの4画面すべてでフッターに出典・データの時点・問い合わせ先・注意書きが出ることも確かめます。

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
Detour Tokyo combines the ほこナビ walking-space network data of Japan's Ministry of Land, Infrastructure, Transport and Tourism (MLIT) with live train status, and finds a step-free street walk for 456 transfers at 22 interchanges in and around Tokyo. For 20 of them, between JR and the Toei Oedo Line at Shinjuku, JR East's GTFS-Pathway and the ほこナビ station network of the Oedo Line also show a step-free exit at both stations. When a line stops, it shows up to 3 detours with the evidence for each transfer; where one station's exit is not in the data, the card for station staff asks about it. The status is explained in 8 languages.

### The problem
1. **Steps.** The "usual" detour during a suspension may include a stairs-only transfer. For wheelchair, stroller or luggage users, whether a route is passable matters more than whether it is fastest. Yet no guide says whether the walk to another line, including the street outside, has a step-free path.
2. **Language.** Disruption notices are mostly in Japanese and differ between operators. Visitors and residents who cannot read Japanese struggle to understand what happened, when service resumes and how to get around it.
3. **Talking to staff.** Asking station staff is hard without a shared language, and a crowded gate is no place for a long explanation.

Detour Tokyo handles all three on one screen: detours with the step-free evidence for each transfer and how far it was verified, the status explained in 8 languages next to the operator's original, and a card for staff.

### Data used
| Data | How it is used |
|---|---|
| ほこナビ walking-space network data (MLIT, PDL1.0) | Street networks around stations: for transfers between stations of different operators, the shortest walk avoiding stairs, escalators, steps over 5 cm and steep slopes, shown as the length of the step-free walk. 456 transfers at 22 interchanges have a step-free walk. Toei Oedo station networks (12 stations): which wheelchair elevators link which floors, their hours, and whether the platform is reachable from an entrance without steps |
| Toei Train GTFS-Pathway (CC BY 4.0), JR East GTFS-Pathway (challenge) | Per station and per line, which entrances reach the platforms without steps. A transfer is called step-free only when both stations at the ends of the ほこナビ walk have such an exit in their own operator's data. Between JR East lines, it shows whether two platforms are joined without steps inside the station: 60 transfers at six stations |
| Walking-space network data, JR East Shinjuku, Shibuya, Ikebukuro, Tokyo and Shinagawa stations (prepared by JR East Consultants, ODPT Center, challenge licence) | Station networks in the MLIT walking-space format: which floors each elevator links, 13 elevator links at 5 stations (Shinjuku 2, Shibuya 2, Ikebukuro 1, Tokyo 7, Shinagawa 1), listed as transfer evidence. The wheelchair fields are not used for the verdict |
| ODPT `odpt:TrainInformation` | Status from 10 operators: Toei, Tokyo Metro, TWR (Rinkai Line), MIR (Tsukuba Express), and challenge-only JR East, Tokyu, Keio, Seibu, Tobu and Keikyu. The Now board; suspended sections are removed from routing and delays are added to travel times. The original text is always shown, with an AI explanation in the user's language |
| ODPT `odpt:Station`, `odpt:Railway`, timetables, `odpt:Operator` | The rail network: 63 lines and 914 stations of 12 operators, the 10 above plus Odakyu and Yurikamome, which publish no train status on ODPT and are used for stations and lines only. Multilingual station names, station codes and coordinates for search and transfers; typical minutes between adjacent stations |
| Toei Bus GTFS (CC BY 4.0) | 270 bus routes linking rail stations near a disruption, as detour candidates |
| Project LINKS railway transport and finance data, FY2025 edition (MLIT, G-Spatial Information Center, PDL1.0) | Transport density per line (average passengers per day per km, FY2022). Not used to rank detours. It orders the "data gaps" table of transfers not yet verified step-free at both ends: each transfer is weighted by the smaller density of its two lines, so the transfers that would help the most people come first. For example, the Den-en-toshi ⇔ Toyoko transfer at Shibuya moves from 182nd, by count alone, to 26th. |

PLATEAU is not used: its underground-mall models carry no step or elevator attributes, so they cannot change a step-free verdict.

All data is used under the ODPT terms and developer guideline. Credits, data times, the contact address and the disclaimer are at the bottom of every screen. Basic-licence and challenge data may not be redistributed, so it is not in the repository and is built from the API at deploy time.

### Design choices
- **Step-free links between lines.** Guides that avoid stairs inside a station already exist. When a line stops, Detour Tokyo joins several operators' train status with the streets outside the station and shows a step-free way to another line.
- **Say only what was verified.** There are four verdicts. "Step-free" is used only when the ほこナビ walk is step-free and each station at its ends has a step-free exit in the data: JR East's or Toei's GTFS-Pathway, or the ほこナビ station network of the Oedo Line. The screen names the JR exits and shows the Oedo Line's step-free path from street to platform, each with the operator's name. When one station's exit is not in the data, the transfer is marked like "walk step-free, the exit of Ikebukuro Station (Tobu Railway Tojo Line) is not confirmed", and the staff card asks whether that exit has an elevator, so same-named stations such as Ikebukuro and Shibuya are told apart. A change between two lines of one operator, inside the fare gates, never gets a street walk: it is step-free only when that station's GTFS-Pathway joins the two platforms without steps, and unknown otherwise. No data covers the walk to a bus stop, so a change to a bus is never called step-free. Only transfers are checked, not the entrances of the stations where the trip starts and ends, so a route without a transfer gets no step-free mark; the results and the About page say so.
- **ほこナビ checks the walk between stations.** Street networks around stations find a step-free walk for 456 transfers. 20 of them, between five JR lines and the Oedo Line's Shinjuku and Shinjuku-nishiguchi stations, are verified to the exits at both ends (a walk of about 211–261 m to Shinjuku, about 586 m to Shinjuku-nishiguchi); for 194 one exit is not yet in the data. Between JR East lines, JR East's GTFS-Pathway shows a step-free path between the platforms for 60 transfers at six stations (Shinjuku, Tokyo, Shinagawa, Ikebukuro, Shibuya, Takanawa Gateway). In scope: the 456 step-free walks are at 22 interchanges, the 194 one-side transfers at 8 (Shinjuku, Tokyo, Shibuya, Ikebukuro, Okachimachi, Hamamatsucho, Yoyogi, Higashi-Shinjuku), and the 20 verified at both ends at Shinjuku only; transfers are counted per direction. The 12 Toei Oedo stations and JR East Shinjuku, Shibuya, Ikebukuro, Tokyo and Shinagawa also show which floors each elevator links.
- **The AI never makes up numbers.** Workers AI (Llama 3.3 70B) writes the explanation, but every number in it must appear in the input. Otherwise it is regenerated once and then replaced by a template. The same happens when it speaks of elevators or step-free access without a route, or for a route with no transfer proven step-free, and when Japanese script appears in a language that has none; easy Japanese with delays only always uses the template. AI text is labelled, and the operator's original is always shown.
- **Operator text is data.** It is passed to the model as JSON, not as instructions, to resist prompt injection.
- **Find a station in any script.** Romaji with or without macrons, kana, kanji, Chinese and Korean names and station codes (e.g. M18) all lead to the same station.
- **The 8 languages.** Explanations come in English, easy Japanese, Simplified and Traditional Chinese, Korean, Vietnamese, Thai and Spanish. The screen adds standard Japanese, the default for Japanese browsers; easy Japanese stays in the language menu.
- **Accessibility.** Keyboard use, screen-reader announcements of status changes, status by colour plus icon plus text, large-text mode, dark mode, 200% zoom.
- **Runs without keys.** Without keys, all features run on synthetic sample data labelled as such, checked by vitest and a Playwright smoke test.

### Results on live data

The same trips were measured on Detour Tokyo and Google Maps one after the other, on 11 December 2026, 06:49–06:50 JST. The live status showed delays on the Fukutoshin and Yurakucho lines. The three trips are ones whose usual Detour Tokyo route runs on a delayed line.

| Trip | Status | Service | (1) Routes shown | (2) Avoiding suspended or delayed sections | (3a) Shown by Google Maps with wheelchair accessibility selected | (3b) All transfers verified step-free by Detour Tokyo | (4) Evidence shown for every transfer |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ikebukuro → Higashi-shinjuku | Fukutoshin delayed | Detour Tokyo | 3 | 3 | — | 3 | 3 |
|  |  | Google Maps | 1 | 0 | 1 | — | 0 |
| Wakoshi → Shinjuku-sanchome | Fukutoshin delayed | Detour Tokyo | 3 | 2 | — | 0 | 2 |
|  |  | Google Maps | 6 | 3 | 6 | — | 0 |
| Toyosu → Ichigaya | Yurakucho delayed | Detour Tokyo | 3 | 0 | — | 0 | 2 |
|  |  | Google Maps | 1 | 0 | 1 | — | 0 |

(3a) counts every route Google Maps displayed with the wheelchair-accessible option selected, using “Leave now” while signed out. (3b) counts routes shown with the Detour Tokyo wheelchair profile that have at least one transfer and verified step-free paths for all transfers. (4) counts routes with at least one transfer and evidence shown for every transfer. That evidence can include a step-free path even when the exit at one end is unverified.

For Wakoshi to Shinjuku-sanchome and Toyosu to Ichigaya, Detour Tokyo showed one direct route and two routes with an unverified exit at one end on each trip. Each direct route uses the delayed line. Step-free access at the boarding and alighting stations is unverified. Google Maps showed one direct route each for Ikebukuro to Higashi-shinjuku and Toyosu to Ichigaya, and both are included in (3a).

From Ikebukuro to Higashi-shinjuku, Google Maps showed one route on the delayed Fukutoshin line; Detour Tokyo showed 3 routes that avoid it. All three change from JR to the Oedo Line at Shinjuku, and the screen shows the ほこナビ step-free walk (about 211 m from the Saikyo line) and a step-free exit at each station. From Wakoshi to Shinjuku-sanchome, Google Maps showed 3 routes avoiding the delayed section and Detour Tokyo 2. From Toyosu to Ichigaya, neither showed a route without the Yurakucho line. Raw counts are kept with the time of measurement.

**During a suspension**: around 10:00 JST on 10 December 2026 the Tobu Tojo Line was suspended and the Toyoko and Fukutoshin lines were delayed. That status was replayed on the data after the verdict fix (built 11 December 2026, 02:34 JST), with the whole Tojo Line suspended.

| Trip | Usual route | Status | Top 3 alternatives, no profile | Wheelchair profile |
|---|---|---|---|---|
| Jiyugaoka → Ikebukuro | Toyoko → Saikyo, 31 min | Toyoko delayed 15 min | 3 (43–44 min), Oimachi → Meguro → Yamanote; the transfers at Ookayama, Meguro and Ebisu are all unknown | 3 (46–50 min), Toyoko to JR at Shibuya with a step-free walk of about 191 m; the JR exit is in the data, the Tokyu exit is not, and the staff card asks about it |
| Shinjuku → Wakoshi | Saikyo → Tojo, 25 min | Tojo suspended | 3 (32–34 min), to the Yurakucho Line at Ikebukuro by a step-free walk of about 223–244 m; the Tokyo Metro exit is not confirmed | The same 3 |
| Ikebukuro → Wakoshi | Tojo, 13 min | Tojo suspended | 3 (20, 30, 36 min); the 36-min route has an unknown transfer at Chikatetsu-Akatsuka | 2 with no transfer (20, 30 min), Yurakucho and Fukutoshin lines |

From Jiyugaoka to Ikebukuro, none of the top 3 routes without a profile has a transfer known to be step-free; with the wheelchair profile they are replaced by 3 routes whose transfer walk is known to be step-free. They take 3–6 minutes longer, and the app puts them first on purpose: a route whose transfer walk is known to be step-free beats turning back at a staircase. All three say the Tokyu exit is not confirmed, and the staff card asks about it. Times are estimates: timetable minutes between stations plus the reported delay and expected transfer time.

**What Project LINKS changed**: Of the 1,460 transfers used for routing, 1,380 are not yet verified step-free at both ends: 194 confirmed on one side and 1,186 unknown, in 666 station-and-line pairs. Ranked by how many unknown pairs a station has, the top 10 are all at Tokyo–Otemachi. Weighted by Project LINKS transport density, the top seven become the Toyoko ⇔ JR transfers at Shibuya and Musashi-Kosugi, up from 154th–285th to 1st–7th. Each has a step-free street walk but no exit data on the Tokyu side. JR East has no per-line value, so the Toyoko value is used. Among pairs where both lines have a value, the Den-en-toshi ⇔ Toyoko transfer at Shibuya rises from 182nd to 26th.

### Uses for operators and local governments
1. **Stations and railway operators.** During substitute transport (振替輸送), staff can show or post the step-free substitute routes and the staff card at the counter. The screen names the elevator and the exit, so staff can check the evidence on the spot.
2. **Local government welfare and tourist desks.** When a wheelchair or stroller user asks how to get through while a line is stopped, the desk can answer with an evidenced route in 8 languages. Tourist information centres can use the same screen and card.
3. **Those who build the data.** The "data gaps" table lists the transfers where new walking-space network data or station exit data would help the most people. Of the 456 transfers with a step-free walk, 20 are verified to the exits at both ends today. If Tokyo Metro published its station exit data, 86 more could be verified at both ends; Keio 28, Toei's Shinjuku (Shinjuku Line) and Otemachi (Mita Line) stations and Seibu 20 each. JR East's station data feeds the verdict directly as soon as its wheelchair fields are filled in.

### Technology
- Cloudflare Workers (TypeScript); APIs under `/api/*`, static page assets. `/api/gaps` returns the full data-gaps table.
- ODPT is called only from the Worker (the key never reaches the browser). KV caches status for 60 s, static data for 24 h, and translations.
- Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast` for explanation and translation.
- Routing: Yen's k-shortest paths (k = 3), suspended sections removed, delays as penalties, profile-dependent transfer costs.
- Frontend: vanilla TypeScript bundled with esbuild; mobile first, PWA.
- Tests: 160 vitest cases, `tsc --noEmit`, and a Playwright test at desktop and phone widths that also checks the footer (sources, data time, contact, disclaimer) on all four views at 375 px.

### Next steps
- Draw the ほこナビ walking route on a map and guide people to the elevator on screen.
- Use the PLATEAU underground-mall models to tell which transfers connect underground.
- Add bus delays from GTFS-RT to detour times.
- Feedback from station and tourist-information staff on the staff card wording.

### Author
A university student in Tokyo studying foreign languages and cultures, entering solo.

### Contact
shotaro.takakura@gmail.com. Please contact me, not the data providers.
