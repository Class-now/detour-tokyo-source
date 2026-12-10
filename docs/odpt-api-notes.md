# ODPT API and related data sources: notes for Detour Tokyo

Accessed 2026-11-10. Sources are listed in each section. "Verified" means read in the official spec or catalogue, or seen in a live response from a keyless endpoint on that date. "Unverified" means we could not confirm it.

How the facts were gathered: the API spec at https://developer.odpt.org/documents is a single-page app, so its text was taken from the bundled page (`/static/js/main.*.js`, the English and Japanese "API仕様" pages, the FAQ, the licence pages and the developer guideline). Dataset and endpoint lists come from the CKAN catalogues (https://ckan.odpt.org, https://ckan.hokonavi.go.jp). The CKAN JSON API on ckan.odpt.org redirects to HTML, so the HTML pages were scraped. Live checks used the keyless `api-public.odpt.org` endpoints for Toei.

---

## 1. Base URLs, authentication, format

| Host | Use | Key |
|---|---|---|
| `https://api.odpt.org/api/v4/` | Data under the 公共交通オープンデータ基本ライセンス (e.g. Tokyo Metro, TWR, Yurikamome) and CC-licensed data | `acl:consumerKey=<developer access token>` (required). A request without a key returns `403 Require acl:consumerKey.` (verified) |
| `https://api-public.odpt.org/api/v4/` | Keyless mirror for open-licence data (CC BY 4.0 / CC0), e.g. all Toei data | none (verified: Toei TrainInformation/Station/Railway/Operator returned 200 without a key) |
| `https://api-challenge.odpt.org/api/v4/` | Data under the 公共交通オープンデータチャレンジ限定ライセンス (JR East, Tokyu, Odakyu, Keio, Seibu, Tobu, Keikyu, Sotetsu, ...) | `acl:consumerKey=<Challenge 2026 dedicated access token>`. This is a separate token issued on the developer site ("チャレンジ2026専用アクセストークン"). CKAN shows it as `acl:consumerKey=[Access_Token_for_Challenge2026]` |

Spec section 1.3.1 (Note), verified:
- Every response is JSON-LD. Each record is an object, and the API always returns an array: an empty array when nothing matches, and an array of one object for a single match.
- Query values must be URI-encoded (e.g. `東京` becomes `%E6%9D%B1%E4%BA%AC`).
- When the output contains an ID property `odpt:xxx`, the API may also add its name as `odpt:xxxTitle`.
- MIME type: `application/json`.

### API styles (spec 1.4 to 1.7)
- **Search:** `GET /api/v4/{rdf:type}?acl:consumerKey=..&PREDICATE=value`, e.g. `/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:TokyoMetro`.
  - Filtering on a string or number property uses the property name. For an array of strings, `prop=value` means "the array contains value". For an object, use `prop.key`, e.g. `odpt:stationTitle.en=Tokyo`. You cannot filter on arrays of objects.
  - OR search uses commas: `dc:title=東京,五反田`. The limit is **10 values** (FAQ); more than that returns an error.
- **Dump:** `GET /api/v4/{rdf:type}.json?acl:consumerKey=..` returns everything for that type through an **HTTP 301 redirect** to a file, so fetch with redirects followed (`curl -L`). Supported types include odpt:Calendar, Operator, Station, StationTimetable, TrainTimetable, TrainType, RailDirection, Railway, RailwayFare, PassengerSurvey and the bus and air types. TrainInformation is not among them.
- **Datapoints:** `GET /api/v4/datapoints/{ucode or owl:sameAs}`, e.g. `/api/v4/datapoints/odpt.Station:TokyoMetro.Ginza.Ueno`. This endpoint can also return `402 Billing required`.
- **Places:** `GET /api/v4/places/{odpt:Station|odpt:BusstopPole}?lat=..&lon=..&radius=0..4000` (WGS84, metres). The usual PREDICATE filters also work here.
- **Files and GTFS:** `/api/v4/files/{Org}/data/{name}.zip` for GTFS zips, and `/api/v4/gtfs/realtime/{feed}` for GTFS-RT (see §4).

### HTTP status codes (spec)
`200` ok, `400` invalid parameter, `401` wrong acl:consumerKey, `403` lacking authority (also returned when the key is missing), `404` no data, `405` method not allowed, `500` server error, `503` unavailable.

### Common fields (spec definitions)
| Field | Type | Notes |
|---|---|---|
| `@context` | string (URL) | Spec example `http://vocab.odpt.org/context_odpt.jsonld`. Live data uses per-type contexts, e.g. `http://vocab.odpt.org/context_odpt_TrainInformation.jsonld` (verified) |
| `@id` | string (URN) | `urn:ucode:_...` or `urn:uuid:...` (live TrainInformation uses `urn:uuid:`) |
| `@type` | string | e.g. `"odpt:Station"` |
| `owl:sameAs` | string (URL-like ID) | Stable ID, e.g. `odpt.Station:Toei.Oedo.Shinjuku`. Use this as our key |
| `dc:date` | xsd:dateTime | Data generation time. The developer guideline §2.1.1 requires showing it to users for dynamic data |
| `dct:valid` | xsd:dateTime | Valid-until time. Guideline §2.1.2: data past `dct:valid` must not be used |
| `odpt:frequency` | integer (seconds) | Update interval on dynamic types such as `odpt:Train` and the bus types. Guideline: refresh at this interval |
| `dc:title` | string | Japanese name |
| `odpt:operator` | string | `owl:sameAs` of an odpt:Operator, e.g. `odpt.Operator:TokyoMetro` |
| `odpt:railway` | string | `owl:sameAs` of an odpt:Railway, e.g. `odpt.Railway:TokyoMetro.Ginza` |

A multilingual object is a plain JSON object keyed by language code. Examples in the spec and in live data have `ja` and `en`. Other keys (`ko`, `zh-Hans`, `zh-Hant`) may exist for some operators (unverified). Live Toei `odpt:trainInformationText` has **only `ja`** (verified 2026-11-10), so English or other languages must come from our own translation.

### Limits / usage terms
- **Result count cap (FAQ):** static data at most 1000 records per response (odpt:BusstopPole at most 10000). Dynamic data has no cap. Responses over the cap are truncated, so narrow the query or use the dump API.
- **OR search:** at most 10 comma-separated values.
- **Request-rate limit:** not documented. The Terms of Use (利用規約 §10 item 8) allow the Center to suspend a user who "placed a considerable workload on the Center" (本センターに著しい負荷をかけて本サービスを利用したとき). We should cache in KV and poll TrainInformation no more often than every 60 s per operator. The 60 s is our own choice, not a documented limit.
- **Registration:** the developer site says approval of a registration takes up to 2 business days.
- **Developer guideline** (公共交通オープンデータ開発者ガイドライン, rev. 2021-07-20), which applies to Basic-licence data:
  - Show `dc:date` for dynamic data and never show data past `dct:valid`.
  - Show the fetch date/time for static data, and update static data within 1 week of an update notice.
  - In the app, show (1) that the data comes from the 公共交通オープンデータセンター, (2) that its accuracy and completeness are not guaranteed, and (3) a developer contact address, so that users do not contact operators directly.
  - Do not modify logos or line colours.
  - **State clearly when text is machine-translated (§5).** This applies to our Workers AI explanations.

Sources: https://developer.odpt.org/documents (API spec, EN/JA), https://developer.odpt.org/faq, https://developer.odpt.org/terms, https://developer.odpt.org/challenge_license, https://developer.odpt.org/challengeinfo, https://developer.odpt.org/api_addendum, https://www.odpt.org/

---

## 2. Types we use

All six types below are from the v4 spec except odpt:StationFacility (see 2.5).

### 2.1 odpt:TrainInformation: train operation status (dynamic)
Endpoint: `GET /api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:TokyoMetro&acl:consumerKey=KEY`
Query params (spec): `acl:consumerKey` (required), `owl:sameAs`, `odpt:operator`, `odpt:railway`.

The spec notes that some lines publish records only during disruptions, while others always return text such as 「平常どおり運転しています」.

| Field | Req. | Type |
|---|---|---|
| `@context`, `@id`, `@type` (`"odpt:TrainInformation"`) | required | string |
| `dc:date` | required | xsd:dateTime |
| `dct:valid` | optional | xsd:dateTime |
| `owl:sameAs` | required | string, e.g. `odpt.TrainInformation:JR-East.Yamanote` |
| `odpt:timeOfOrigin` | required | xsd:dateTime (when the information was first issued) |
| `odpt:operator` | required | odpt:Operator id |
| `odpt:railway` | optional | odpt:Railway id |
| `odpt:trainInformationStatus` | optional | object (multilingual), e.g. `{"ja":"運転見合わせ","en":"Suspended"}`. The example values are ours (unverified) |
| `odpt:trainInformationText` | **required** | object (multilingual), e.g. `{"ja":"現在、平常どおり運転しています。","en":"Running on schedule."}` |
| `odpt:railDirection` | optional | odpt:RailDirection id |
| `odpt:trainInformationArea` | optional | object (multilingual) |
| `odpt:trainInformationKind` | optional | object (multilingual) |
| `odpt:stationFrom` | optional | odpt:Station id |
| `odpt:stationTo` | optional | odpt:Station id |
| `odpt:trainInformationRange` | optional | object (multilingual) |
| `odpt:trainInformationCause` | optional | object (multilingual) |
| `odpt:transferRailways` | optional | array of odpt:Railway id |
| `odpt:resumeEstimate` | optional | xsd:dateTime |

Spec example response (verbatim apart from whitespace):
```json
[{"@context":"http://vocab.odpt.org/context_odpt.json","@id":"urn:ucode:_00001C000000000000010000030C3BE4","@type":"odpt:TrainInformation","dc:date":"2017-12-07T01:25:03+09:00","owl:sameAs":"odpt.TrainInformation:TokyoMetro.Ginza","dct:valid":"2017-12-07T01:30:03+09:00","odpt:timeOfOrigin":"2017-11-21T11:31:00+09:00","odpt:operator":"odpt.Operator:TokyoMetro","odpt:railway":"odpt.Railway:TokyoMetro.Ginza","odpt:trainInformationText":{"ja":"現在、平常どおり運転しています。","en":"Running on schedule."}}]
```
Live Toei (2026-11-10): `owl:sameAs` is `odpt.TrainInformation:Toei.Oedo`, and the text is `{"ja":"現在、１５分以上の遅延はありません。"}` with only `ja`, full-width digits and no status field.

### 2.2 odpt:Railway: line and station order (static)
Endpoint: `GET /api/v4/odpt:Railway?odpt:operator=odpt.Operator:Toei`
Query params: `acl:consumerKey`, `@id`, `owl:sameAs`, `dc:title`, `odpt:operator`, `odpt:lineCode`.

| Field | Req. | Type |
|---|---|---|
| `dc:date` | required | xsd:dateTime |
| `owl:sameAs` | required | e.g. `odpt.Railway:JR-East.Yamanote` |
| `dc:title` | required | string (ja) |
| `odpt:railwayTitle` | optional | object (multilingual) |
| `odpt:kana` | optional | string |
| `odpt:operator` | required | odpt:Operator id |
| `odpt:lineCode` | optional | string, e.g. `"M"`, `"E"` |
| `odpt:color` | optional | string, e.g. `"#CF3366"` (live Toei Oedo) |
| `ug:region` | optional | object (GeoJSON-like, unverified) |
| `odpt:ascendingRailDirection` / `odpt:descendingRailDirection` | optional | odpt:RailDirection id |
| `odpt:stationOrder` | **required** | array of `{ "odpt:index": integer (req.), "odpt:station": odpt:Station id (req.), "odpt:stationTitle": multilingual object (opt.) }` |

Live Toei Oedo example (abridged): `"odpt:lineCode":"E"`, `"odpt:color":"#CF3366"`, `"odpt:railwayTitle":{"en":"Oedo Line","ja":"大江戸線"}`, `"odpt:ascendingRailDirection":"odpt.RailDirection:OuterLoop"`, `"odpt:stationOrder":[{"odpt:index":1,"odpt:station":"odpt.Station:Toei.Oedo.Tochomae","odpt:stationTitle":{"en":"Tochomae","ja":"都庁前"}}, ...]`.

### 2.3 odpt:Station (static)
Endpoint: `GET /api/v4/odpt:Station?odpt:operator=..&odpt:railway=..` (also `/api/v4/places/odpt:Station?lat=&lon=&radius=`)
Query params: `acl:consumerKey`, `@id`, `owl:sameAs`, `dc:title`, `odpt:operator`, `odpt:railway`, `odpt:stationCode`. You can also filter on `odpt:stationTitle.en=...`.

| Field | Req. | Type |
|---|---|---|
| `dc:date` | required | xsd:dateTime |
| `owl:sameAs` | required | e.g. `odpt.Station:JR-East.Yamanote.Tokyo` (one record per station **per railway**) |
| `dc:title` | optional | string (ja) |
| `odpt:stationTitle` | optional | object (multilingual) |
| `odpt:operator` | required | id |
| `odpt:railway` | required | id |
| `odpt:stationCode` | optional | string. Spec example `"JY01"`; live Toei uses a hyphen, e.g. `"E-21"` (verified) |
| `geo:long`, `geo:lat` | optional | number (WGS84) |
| `ug:region` | optional | object |
| `odpt:exit` | optional | array of string |
| `odpt:connectingRailway` | optional | array of odpt:Railway id |
| `odpt:connectingStation` | optional | array of odpt:Station id |
| `odpt:stationTimetable` | optional | array of odpt:StationTimetable id |
| `odpt:passengerSurvey` | optional | array of odpt:PassengerSurvey id |

The live Toei Oedo response had 38 records. The keys seen were `@context, @id, @type, dc:date, dc:title, geo:lat, geo:long, odpt:connectingRailway, odpt:connectingStation, odpt:operator, odpt:passengerSurvey, odpt:railway, odpt:stationCode, odpt:stationTimetable, odpt:stationTitle, owl:sameAs`.

### 2.4 odpt:StationTimetable (static)
Endpoint: `GET /api/v4/odpt:StationTimetable?odpt:station=..`
Query params: `acl:consumerKey`, `@id`, `owl:sameAs`, `odpt:station`, `odpt:railway`, `odpt:operator`, `odpt:railDirection`, `odpt:calendar`, `dc:date`.

| Field | Req. | Type |
|---|---|---|
| `dc:date` | required | xsd:dateTime |
| `dct:issued` | optional | xsd:date |
| `dct:valid` | optional | xsd:dateTime |
| `owl:sameAs` | required | e.g. `odpt.StationTimetable:JR-East.ChuoRapid.Tokyo.Outbound.Weekday` |
| `odpt:operator`, `odpt:railway` | required | id |
| `odpt:railwayTitle`, `odpt:stationTitle` | optional | object |
| `odpt:station`, `odpt:railDirection`, `odpt:calendar` | optional | id |
| `odpt:stationTimetableObject` | **required** | array of objects (below) |
| `odpt:note` | optional | object |

Fields in each `odpt:stationTimetableObject` element (all optional):
- `odpt:arrivalTime` and `odpt:departureTime`: `"HH:MM"` (odpt:Time, 00:00–23:59, so midnight rollover must be inferred)
- `odpt:originStation`, `odpt:destinationStation`, `odpt:viaStation`: arrays of station ids
- `odpt:viaRailway`: array
- `odpt:train`, `odpt:trainNumber`, `odpt:trainType`
- `odpt:trainName`: array of object
- `odpt:trainOwner`
- `odpt:isLast`, `odpt:isOrigin`: boolean
- `odpt:platformNumber`: string
- `odpt:platformName`: object
- `odpt:carComposition`: integer
- `odpt:note`: object

odpt:Calendar values (spec 2.3.1): `odpt.Calendar:Weekday`, `Holiday`, `SaturdayHoliday`, `Sunday` ... `Saturday`, and `odpt.Calendar:Specific.*`.

### 2.5 odpt:StationFacility: NOT in API v4 (important)
- odpt:StationFacility is **not in the v4 API spec**: it is missing from the rdf:type lists, the dump list and the paths.
- `https://api-public.odpt.org/api/v4/odpt:StationFacility?...` returns **404 "There is no rdf:type : StationFacility"** (verified 2026-11-10).
- On `api.odpt.org` we could not test without a key (unverified). The Tokyo Metro CKAN organisation lists 10 datasets (route, station, station timetable, train timetable, train info, fare, passenger survey, GTFS, GTFS-RT alert, images) and **none of them is station facility**.
- The JSON-LD context `http://vocab.odpt.org/context_odpt_StationFacility.jsonld` still exists. It is the legacy Tokyo Metro / ODPT v3 vocabulary and defines:
  - `odpt:barrierfreeFacility`, `ugsrv:categoryName`, `odpt:placeName`, `odpt:locatedAreaName`, `ugsrv:remark`
  - `spac:hasAssistant` (`spac:Assistant`), `spac:isAvailableTo` (`spac:MoverType`), `ug:direction`
  - `ugsrv:serviceStartTime`, `ugsrv:serviceEndTime`, `odpt:operationDay`
  - `odpt:carComposition`, `odpt:carNumber`, `odpt:railDirection`, `odpt:railway`, `odpt:necessaryTime`, `odpt:surroundingArea`

  The legacy record shape is **unverified for v4** and should be treated as historical: `odpt:barrierfreeFacility` items typed `ug:Elevator` / `ug:Escalator` / `ug:Toilet` / `ug:Link` / `ug:Stairs`, with `odpt:serviceDetail`, plus `odpt:platformInformation` items. Field names other than those in the context file above are unverified.
- **Consequence for Detour Tokyo:** step-free information must come from the sources below, not from odpt:StationFacility:
  - **GTFS-Pathways**: Toei Train GTFS-Pathway, CC BY 4.0, public. JR East, challenge-only.
  - **ほこナビ station networks**: the 12 Toei Oedo stations and the JR East 6-station networks (§5).
  - Hand-curated notes, if any.
  - Fixtures named `station-facility.json` should either use the legacy shape and be marked "legacy/unverified", or (recommended) use our own normalised facility schema derived from GTFS-Pathways and ほこナビ.

### 2.6 odpt:Operator
Endpoint: `GET /api/v4/odpt:Operator` (params: `acl:consumerKey`, `@id`, `owl:sameAs`)
Fields:
- `dc:date` (optional)
- `owl:sameAs` (required, e.g. `odpt.Operator:Toei`)
- `dc:title` (optional)
- `odpt:operatorTitle` (optional, multilingual)

Live (keyless): `{"owl:sameAs":"odpt.Operator:Toei","dc:title":"東京都交通局","odpt:operatorTitle":{"en":"Tokyo Metropolitan Bureau of Transportation","ja":"東京都交通局"}}`.
Note: `api-public.odpt.org/api/v4/odpt:Operator?odpt:operator=...` returns `[]` (`odpt:operator` is not a filter for this type).

---

## 3. Which operators are where (Tokyo rail)

From the ckan.odpt.org organisation pages (scraped 2026-11-10), with the licence shown on each dataset:

| Operator (`odpt.Operator:`) | Host | Licence | TrainInformation | Station / Railway / StationTimetable | GTFS / GTFS-RT |
|---|---|---|---|---|---|
| Toei (`Toei`) | **api-public** (also api.odpt.org with key) | **CC BY 4.0** | yes | yes | Toei-Train-GTFS.zip, **Toei-Train-GTFS-Pathway.zip**, RT vehicle/trip_update/alert |
| Tokyo Metro (`TokyoMetro`) | api.odpt.org (key) | 公共交通オープンデータ基本ライセンス | yes | yes | TokyoMetro-Train-GTFS.zip, RT alert |
| TWR / Rinkai (`TWR`) | api.odpt.org | Basic | yes | yes | yes |
| Yurikamome (`Yurikamome`) | api.odpt.org | Basic | **no** | yes | GTFS files |
| MIR / Tsukuba Express (`MIR`) | api.odpt.org | Basic | yes | yes | yes |
| Tama Monorail (`TamaMonorail`) | api.odpt.org | Basic | yes | yes | yes |
| JR East (`JR-East`) | **api-challenge** | **Challenge Limited** (+ JR East specific terms) | via **JR East i-Stations** (`odpt.Operator:jre-is`) on api-challenge, plus GTFS-RT alert `jreis_odpt_train_alert` | Station, Railway, StationTimetable, TrainTimetable, Train, PassengerSurvey | JR-East-Train-GTFS.zip, JR-East-Train-GTFS-Pathway.zip, RT vehicle/trip_update |
| Tokyu (`Tokyu`) | api-challenge | Challenge Limited | yes | yes | — |
| Keio (`Keio`) | api-challenge | Challenge Limited | yes | yes | GTFS + RT |
| Seibu (`Seibu`) | api-challenge | Challenge Limited | yes | yes | — |
| Tobu (`Tobu`) | api-challenge | Challenge Limited | yes | yes | GTFS + RT |
| Keikyu (`Keikyu`) | api-challenge | Challenge Limited | yes | yes | — |
| Odakyu (`Odakyu`) | api-challenge | Challenge Limited | **no** | yes | — |
| Sotetsu (`Sotetsu`) | api-challenge | Challenge Limited | no | yes | GTFS |
| Keisei | — | — | **not found** on ckan.odpt.org (only Keisei Transit Bus) | — | — |

Example endpoints copied from CKAN (key placeholder kept):
- `https://api.odpt.org/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:TokyoMetro&acl:consumerKey=KEY`
- `https://api-public.odpt.org/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:Toei`
- `https://api-challenge.odpt.org/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:Tokyu&acl:consumerKey=CHALLENGE_KEY`
- `https://api-challenge.odpt.org/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:jre-is&acl:consumerKey=CHALLENGE_KEY` (JR East status)

Challenge Limited data can be used only during the challenge (the contest period ends 2027-03-12) and only for works entered in it. The FAQ says there are no plans to keep providing it afterwards. Licence details are in `docs/data-licenses.md`.

Sources: https://ckan.odpt.org/organization/{toei,tokyometro,twr,yurikamome,mir,tamamonorail,jreast,jre-is,jrc,tokyu,keio,seibu,tobu,keikyu,odakyu,sotetsu}, https://challenge2026.odpt.org/, https://challenge2026.odpt.org/ja/opendata.html

---

## 4. GTFS

### 4.1 ODPT-hosted GTFS (relevant for Tokyo)
- **Toei Bus GTFS (CC BY 4.0):**
  - Feed: `https://api-public.odpt.org/api/v4/files/Toei/data/ToeiBus-GTFS.zip` (keyless)
  - Realtime: `https://api-public.odpt.org/api/v4/gtfs/realtime/ToeiBus` (VehiclePosition)
  - Toei Bus is **not** in the gtfs-data.jp repository. A search of all 610 feeds, including the Tokyo (pref 13) filter, found no 東京都交通局 feed.
- **Toei Train GTFS (CC BY 4.0):**
  - `https://api-public.odpt.org/api/v4/files/Toei/data/Toei-Train-GTFS.zip`
  - `.../Toei-Train-GTFS-Pathway.zip` (stations with GTFS-Pathways, which helps step-free routing)
  - RT: `https://api-public.odpt.org/api/v4/gtfs/realtime/toei_odpt_train_{vehicle,trip_update,alert}`
- **Tokyo Metro GTFS (Basic licence, key):** `https://api.odpt.org/api/v4/files/TokyoMetro/data/TokyoMetro-Train-GTFS.zip?acl:consumerKey=KEY`
- **JR East GTFS / GTFS-Pathway (Challenge, challenge key):** `https://api-challenge.odpt.org/api/v4/files/JR-East/data/JR-East-Train-GTFS.zip` and `JR-East-Train-GTFS-Pathway.zip`
- **Members-portal datasets:** `https://api-public.odpt.org/api/v4/files/odpt/{Org}/{Label}.zip?date=current|next|latest|YYYYMMDD`. The metadata list is at `https://members-portal.odpt.org/api/v1/resources?organization=..&license=cc0|ccby4|...&format=gtfs` (spec "APIに関する補足").

### 4.2 GTFS data repository (gtfs-data.jp, run by AIGID)
The endpoints below were taken from the gtfs-data.jp front-end bundle and checked live. No official written API document was found, so parameters other than these are unverified.
- `GET https://api.gtfs-data.jp/v2/feeds` lists all feeds as `{code, message, body:[...]}`. On 2026-11-10 it returned 610 feeds. Fields per feed:
  - `organization_id`, `organization_name`, `feed_id`, `feed_name`, `feed_pref_id`
  - `feed_license`, `feed_license_url`
  - `feed_src_gtfs_current_url`, `feed_src_gtfs_next_url`
  - `real_time{trip_update_url, vehicle_position_url, alert_url}`
  - `latest_feed_start_date`, `latest_feed_end_date`, `feed_is_discontinued`, ...
- `GET https://api.gtfs-data.jp/v2/feeds?pref=13` filters to Tokyo (10 feeds).
- `GET https://api.gtfs-data.jp/v2/files?pref=13` lists files, each with `feed_url`.
- `GET https://api.gtfs-data.jp/v2/organizations/{organization_id}/feeds/{feed_id}` returns one feed's metadata.
- `GET https://api.gtfs-data.jp/v2/organizations/{organization_id}/feeds/{feed_id}/files/feed.zip?rid=current` (or `rid=next`) returns a 302 redirect to a signed S3 URL. Follow redirects.
- Tokyo feeds are community buses (e.g. tachikawacity/kururinbus CC BY 4.0, akishimacity/Abus CC0). There is **no Tokyo rail GTFS** here. The licence is set per feed (`feed_license`).

---

## 5. ほこナビ / 歩行空間ネットワークデータ (MLIT)

- **Catalogue:** ほこナビDP オープンデータカタログサイト, https://ckan.hokonavi.go.jp/ (run by MLIT, 43 datasets). Project site: https://www.hokonavi.go.jp/
- **Format** (歩行空間ネットワークデータ整備仕様, MLIT 2024-07, https://www.mlit.go.jp/sogoseisaku/soukou/content/001757259.pdf): a link/node graph published as CSV (`link.csv`, `node.csv`), GeoJSON and Shapefile. Area datasets use plain UTF-8 CSV. Coordinates are in JGD2011, lat/lon in decimal degrees.
  - **node.csv:** `node_id, lat, lon, floor` (0 = outdoor ground level, mid-levels such as 1.5), `elevation, in_out` (1 outside / 2 boundary / 3 inside), `link1_id..linkN_id`
  - **link.csv** fields, with codes from spec table 3.2:
    - `link_id, start_id, end_id`
    - `distance`: m, one decimal place. Blank for elevator links
    - `rank`: 3 letters S/A/B/C/Z/X for width / slope / step
    - `r_method, maint_date`
    - `rt_struct`: 1 sidewalk separated, 2 not separated, 3 crosswalk, 4 unmarked crossing, 5 underground passage, 6 pedestrian bridge, 7 in-facility passage, 8 other, 99 unknown
    - `route_type`: 1 none of these, 2 moving walkway, 3 level crossing, **4 elevator, 5 escalator, 6 stairs, 7 slope**, 99 unknown
    - `direction`: 1 both ways, 2 start→end, 3 end→start, 99 unknown
    - `width`: 1 <1.0 m, 2 1.0–2.0, 3 2.0–3.0, 4 ≥3.0, 99 unknown
    - `vtcl_slope`: 1 0 %, 2 ≤5 %, 3/4 5–8 % up/down, 5/6 8–18 % up/down, 7/8 >18 % up/down, 99 unknown
    - `lev_diff` (step height): 1 0 cm, 2 ≤2 cm, 3 2–5 cm, 4 5–10 cm, 5 >10 cm, 99 unknown
    - `tfc_signal`, `tfc_s_type`, `brail_tile`
    - `elevator`: 1 none, 2 not barrier-free, 3 wheelchair, 4 visually impaired, 5 both, 99 unknown
    - `roof`
    - `start_time` / `end_time`: HHMM opening hours
    - `stair`: number of steps
    - `handrail`
    - and more: `w_min`, `vSlope_max`, `levDif_max` and so on, each with a lat/lon
- **Tokyo station coverage:**
  - **Toei Oedo Line, 12 stations:** Aoyama-itchome, Akabanebashi, Daimon, Kokuritsu-kyogijo, Shinjuku, Shinjuku-nishiguchi, Tochomae, Azabu-juban, Higashi-shinjuku, Roppongi, Ueno-okachimachi, Yoyogi.
    - Contents: station network data, indoor map (構内地図, GSI 階層別屋内地理空間情報データ仕様書 2019-03) and a PDF overview.
    - Format: zip of CSV, GeoJSON or Shapefile.
    - Example: `https://ckan.hokonavi.go.jp/dataset/2d8ff84b-f110-41ad-b5e5-7b8ec9c6cb45/resource/2879b623-ecb0-46a3-8d67-351f8a7f7353/download/nwd_oedo_shinjuku_csv.zip`.
    - The dataset page says: 「本データセットは、公共交通オープンデータチャレンジ2026 の期間中（2027年3月12日まで）のみの限定公開です。」
    - Licence: 公共データ利用規約(第1.0版) on most of these datasets. Five `mlit_station_oedo_*` datasets show 「ライセンスが提示されていません」.
  - **JR East, 6 stations:** Tokyo, Shinjuku, Ikebukuro, Shibuya, Shinagawa, Takanawa Gateway.
    - Contents: network data, indoor map and GTFS-Pathways.
    - Hosting: ckan.odpt.org organisation `jrc`, files on api-challenge, e.g. `https://api-challenge.odpt.org/api/v4/files/JR-East/data/jrc_nwd_shinjuku_csv.zip?acl:consumerKey=CHALLENGE_KEY`.
    - Licence: **Challenge Limited**.
  - **Area (street-level) networks around stations, PDL1.0:** 東京駅周辺 (`nwd_tokyo`, 2019, link.csv ~4.9k rows), 新宿駅周辺, 池袋駅周辺, 赤羽駅周辺, 上野駅周辺, 大門駅周辺, 千駄ヶ谷駅周辺, 渋谷南部, 千代田区・中央区 (皇居外苑/武道館), 新国立競技場周辺, 有明/国際展示場/東京テレポート/お台場海浜公園/新木場 (江東区・港区), 府中市.
    - Example: `https://ckan.hokonavi.go.jp/dataset/8ef1f4a8-1848-4491-9a87-ac13b706307c/resource/e60c148a-cc2b-442f-854e-3ab8a600fefa/download/link.csv`.
  - Also published: バリアフリー施設等データ（東京都・車椅子使用者対応トイレ）, `facility_tokyo_bf-toilet`.
- **Licence:** the ほこナビDP terms (https://www.hokonavi.go.jp/terms/) say content may be used under 公共データ利用規約（第1.0版） (PDL1.0), which is compatible with CC BY 4.0, and MLIT permits use under CC BY.
  - Credit example: 「出典：歩行空間ナビゲーションデータプラットフォームオープンデータサイト（当該ページのURL）」
  - When modified, state that the data was edited or processed, and do not present it as government-made.
- **MLIT also lists:** Project LINKS (https://www.mlit.go.jp/links/) and PLATEAU (https://www.mlit.go.jp/plateau/). PLATEAU 3D city models on G空間情報センター are PDL1.0, CC BY compatible; copyright belongs to each municipality. Credit example 「出典：国土交通省 PLATEAUウェブサイト（URL）」.

---

## 6. How Detour Tokyo uses these

- **Live status:** the Worker polls odpt:TrainInformation and caches it in KV.
  - Toei comes from api-public with no key.
  - Tokyo Metro, TWR and MIR come from api.odpt.org with `ODPT_CONSUMER_KEY`. Tama Monorail is not polled: it lies west of the build area and has no line in the route network (2026-12-10). Odakyu and Yurikamome return no train information on either host, so the screen shows status for 10 operators while the route network has lines of 12.
  - JR East (`odpt.Operator:jre-is`), Tokyu, Keio, Seibu, Tobu and Keikyu come from api-challenge with the challenge token (`ODPT_CHALLENGE_KEY`).
  - We show `dc:date`, drop records past `dct:valid`, and turn `odpt:trainInformationText` / `Status` / `Cause` / `resumeEstimate` into multilingual explanations with Workers AI. These are labelled as machine-translated, as guideline §5 requires.
- **Station search and graph:** built from odpt:Station (`odpt:stationTitle`, `odpt:stationCode`, `geo:lat/long`, `odpt:connectingRailway/Station`) and odpt:Railway (`odpt:stationOrder`). Travel minutes come from odpt:StationTimetable / GTFS.
- **Step-free:** the sources are:
  - Toei GTFS-Pathway (CC BY 4.0)
  - ほこナビ Oedo station networks (12 stations): `route_type` 4/6/7, `lev_diff`, `elevator`, `floor`
  - JR East station networks (`jrc_nwd_<station>_csv.zip`, challenge-only, in the walking-space network format): elevator floors at Shinjuku, Shibuya, Ikebukuro, Tokyo and Shinagawa. Shown with the source 「JR東日本 駅構内ネットワーク」, not ほこナビ
  - JR East GTFS-Pathway (challenge): platforms and step-free entrances only
  - ほこナビ area networks around stations for street transfers

  Not odpt:StationFacility, which is absent from v4.
- **Data gaps:** transfers whose step-free verdict stays unknown are written to `data/gaps.json` (one row per station and pair of lines, with the reason) and served at `/api/gaps`. Rows are ordered by Project LINKS transport density (2022 `AVERAGE_PASSAGE_AMOUNT_PASSENGER`, the smaller of the two lines; JR East has only a company total, so its lines take the other line's value). `/api/gaps?links=off` gives the order without LINKS (interchanges with the most gaps first). LINKS never changes route ranking.
- **Buses:** Toei Bus GTFS from api-public for alternatives near disrupted rail.
- **Build:** all static data goes through `scripts/build-data.mjs` at deploy time. The licence decisions are in `docs/data-licenses.md`.
