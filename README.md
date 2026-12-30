# 個人信用卡回饋查詢 PWA（Credit Card Rewards）

專為個人使用（Android 手機為主）、支援離線查詢的信用卡與行動支付回饋查詢 PWA，目標在結帳前 **3 秒內**找出回饋最高的刷卡／行動支付組合，並整合銀行活動登錄、Google 日曆與 `.ics` 提醒及半年更新管線。

- **線上版（GitHub Pages）**：https://mike-wengcm.github.io/credit-card-rewards/

---

## 目前開發進度（Phase 1 ～ Phase 4 完成 + 引擎、介面與自動化持續優化）

| 階段 | 內容 | 狀態 |
| --- | --- | --- |
| **Phase 1：資料結構與驗證** | `cards.json`、`merchants.json`、`campaigns.json`、`brandGroups.json`、四份 JSON Schema 與 `validate_data.py`（強制 Schema 檢查、支援 `--check-links` 並發連結檢查） | ✅ 完成 |
| **Phase 2：前端查詢引擎與介面** | React + TypeScript + Tailwind CSS（零閃爍深色／淺色模式、店家／集團／正規化匹配、鍵盤下拉導覽、分頁狀態保留、Toast 通知、活動中心與完整備份匯出匯入） | ✅ 完成 |
| **Phase 3：PWA 與 GitHub Pages** | `vite-plugin-pwa`（`prompt` 模式離線快取與新版更新提示）、Android PWA 圖示與 Manifest、`deploy.yml` 自動執行資料驗證、Vitest 測試與部署 | ✅ 完成 |
| **Phase 4：效期驅動半自動更新管線** | `update_cards.py`（預設 TLS 驗證、並發抓取與重試、依銀行分批 Gemini AI 比對 + 不可變欄位與官網延遲防呆）與 `update-cards.yml`（每週一、四效期驅動檢查、自動發 PR 與逾期 Issue 提醒） | ✅ 完成 |
| **近期精準化與架構優化** | 統一 `Asia/Taipei` 跨日同步與建置日期、低消門檻精準過濾、店家分類純淨化與預建搜尋索引、`ErrorBoundary` 異常復原、嚴格 JSON Schema (`additionalProperties: false` + `FormatChecker`) 與 Vitest 測試強化 | ✅ 完成 |
| **UI／功能／PWA 全面優化（2026-12）** | 首頁精簡版面與「進階條件」收合、金額快選與「差額解鎖低消」提示、跨幣別明細拆解、首頁一鍵登錄／跳轉活動、週期日曆推算與 `RRULE` 重複提醒、自建活動編輯與固定金額/卡片/地區擴充、卡片搜尋／全部展開／個人隱藏比價、193 家店家完整收錄與全備份還原、`Safe Area` 與離線狀態即時監測 | ✅ 完成 |
| **多期 `rulesets` 與抓取管線全面升級（2026-12-25）** | `cards.json` 改採多期 `rulesets` 自動切換（可預先排入明年規則並於 `CardsView` 切換檢視）；升級為 `gemini-3.6-flash`（免費額度搭配 SHA-256 雜湊快取與 13s 節流，並移除已棄用 `temperature` 參數）；新增純官方 `data/sources.json` 公告發現層、PDF 解析、一般無頭 Playwright SPA 渲染、Bot/WAF 防護偵測不繞過、關鍵字段落擷取與 `evidence_quote` 原文核對補丁；排程改為每日 09:00，雲端遭擋時改開 Issue 並附本機 `run_local_update.ps1` | ✅ 完成 |
| **Stitch UI/UX 全面改版（2026-12-26，採用 1A 淺翠綠首選卡）** | 參考 Google Stitch 審查與 1A 設計方向完成 11 項實作：首頁條件預設收合為單行摘要膠囊、`TopPickCard` 淺色改用淺翠綠微漸層＋`emerald-500` 外框／深色改用翠綠微光漸層與強調框（白名單與備註折疊）、頂部 Header 卡片數可點擊管理隱藏卡、活動狀態切換附底部 **復原 Toast**、`CampaignCard` 改雙欄資訊格＋`1 主 1 次 + ⋯ 更多` 選單、匯入備份前新增覆蓋數量確認對話框、快速新增表單收合進階欄位並補上欄位級錯誤與 `inputMode`、`CardsView` 改扁平 `divide-y` 排版並新增 `CardPickerModal` 首次選卡／批量開關、全站最小字級 ≥ 12px（通知圓點 11px）、WCAG AA 對比、擴大觸控熱區與補齊空狀態重設按鈕 | ✅ 完成 |
| **2027 聯邦全系列權益與更新管線修復（2026-12-29）** | 修復 `update_cards.py`（批次漏填 `proposed_ruleset`／`changes` 時自動改以單卡嚴格非空 Schema 重試、發現層異動頁面與連結併入 AI 上下文與雜湊快取、聯邦 `CardDetail` 自動展開「注意事項」完整條款）與 `run_local_update.ps1` UTF-8 日誌編碼；同步完成聯邦 5 卡（賴點／吉鶴／M 卡／綠卡 2027 新期別與 LINE Bank `tixCraft拓元`、`KKTIX`／保費 1%）及富邦 J 卡 2026「日韓泰」對齊（涵蓋 266 家店家與 23 項活動） | ✅ 完成 |
| **2027 中信／富邦數位／行動支付權益更新（2026-12-30）** | 移除 `ubot-laidian` 排程誤塞重複的偶數日 5% 規則（統一由 `campaigns.json` 控管）；新增 **中信 uniopen 2027 H1**（統一集團加碼月上限調為 300 點、icash Pay 全通路滿 NT$199 加碼 3% 月上限 150 點、月滿 NT$5,000 贈 100 點、國外實體調整為 6%／月上限 400 點）、**中信 LINE Pay VISA/JCB 2027**（海外 5% 改每月 2／20 號登錄且 Q1 加碼上限調為 450 點、點數生活圈改每月 2 號 12:00 登錄並更新 12／11 家名單、新增屈臣氏週五 7%／魚中魚 4%、更新格上 6%／大樹藥局規則）、**中信 ALL ME 2027 H1**、**富邦數位生活卡 2027**、**悠遊付 2027 Q1**（白金上限 300 元＋週五滿百 2% 疊加 5%）與 **街口 2027 H1 5 號會員日**（滿百 30% 上限 50 街口幣）（共 20 期別、275 家店家、31 項活動） | ✅ 完成 |

---

## 目錄結構

```text
.
├── .github/workflows/
│   ├── deploy.yml                   # GitHub Pages 自動資料驗證、Vitest 測試、建置與部署流程（Node 22）
│   └── update-cards.yml             # 每週效期驅動排程／手動觸發信用卡資料更新 PR 與逾期 Issue 流程
├── ARCHITECTURE.md                  # 系統架構、查詢引擎與更新管線設計文件
├── DEVLOG.md                        # 開發紀錄與關鍵決策歷程
├── data/
│   ├── cards.json                   # 11 張信用卡多期 rulesets 回饋規則（20 期別；10/11 張卡已涵蓋 2027）
│   ├── merchants.json               # 275 家常用店家別名、分類與支付限制（完整覆蓋規則與活動白名單）
│   ├── brandGroups.json             # 4 個餐飲集團子品牌對應（王品／三商／輕井澤／欣葉集團）
│   ├── campaigns.json               # 31 項銀行登錄與行動支付活動（含聯邦／中信／悠遊付／街口 2027，非新戶）
│   ├── sources.json                 # 12 個純官方銀行／行動支付公告發現來源（無第三方新聞或論壇）
│   └── schemas/                     # JSON Schema 定義檔（嚴格欄位與格式驗證，供前端與 AI 更新使用）
│       ├── cards.schema.json
│       ├── merchants.schema.json
│       ├── campaigns.schema.json
│       ├── brandGroups.schema.json
│       └── sources.schema.json
├── public/                          # PWA 圖示（icon.svg、pwa-192x192.png、pwa-512x512.png）
├── scripts/
│   ├── requirements.txt             # Python 核心更新、PDF 解析、Pydantic 與驗證套件
│   ├── requirements-playwright.txt  # 選用 Playwright SPA 渲染相依套件
│   ├── run_local_update.ps1         # 雲端遭擋時供台灣本機執行的 PowerShell 輔助腳本
│   ├── update_cards.py              # 官方公告發現層、SHA-256 快取、PDF/SPA 抓取、原文核對補丁更新腳本
│   └── validate_data.py             # 資料格式（FormatChecker）、多期 rulesets 不重疊檢查、嚴格 Schema 與連結檢查腳本
└── src/
    ├── engine/
    │   ├── searchEngine.ts          # 預建索引匹配、白名單／排除清單、上限切換、低消過濾、差額解鎖提示、跨幣別明細與活動疊加引擎
    │   └── searchEngine.test.ts     # Vitest 引擎回歸測試（白名單、低消、差額解鎖、跨幣別、封頂、時程、非疊加、排序）
    ├── components/
    │   ├── CardPickerModal.tsx      # 首次使用引導與批量勾選持有卡片彈窗（依銀行分組、全選／取消）
    │   ├── ErrorBoundary.tsx        # 全域錯誤邊界與異常暫存資料清除復原介面
    │   ├── SearchView.tsx           # 3 秒查詢主頁（單行條件摘要膠囊、鍵盤自動完成、常用店家管理、首次選卡提示、空狀態重設）
    │   ├── search/                  # TopPickCard（1A 淺翠綠／深色翠綠微光、白名單與備註折疊、一鍵登錄）、RunnerUpCard
    │   ├── CampaignHubView.tsx      # 活動登錄中心（tablist 分頁、匯入覆蓋確認對話框、空狀態重設、智慧排序與篩選）
    │   ├── campaigns/               # CampaignCard（雙欄資訊格、1 主 1 次＋⋯ 更多選單）、QuickAddCampaignModal（折疊進階＋欄位驗證）
    │   └── CardsView.tsx            # 卡片總覽（扁平 divide-y 排版、批量選卡入口、全部展開／收合與規則標籤）
    └── utils/
        ├── date.ts                  # 統一 Asia/Taipei 日期計算與週期自動重設
        ├── ics.ts                   # Google 日曆連結與 RFC 5545 .ics 匯出（支援週期下次時間推算與 RRULE 重複提醒）
        ├── storage.ts               # localStorage 嚴格欄位清洗、網址協定驗證、隱藏卡片與完整備份匯出匯入
        └── utils.test.ts            # Vitest 日期、週期行事曆 RRULE 與備份清洗安全測試
```

---

## 支援範圍與核心功能

- **信用卡（3 家銀行、11 張卡）**：
  - **中國信託**：uniopen 聯名卡、LINE Pay VISA 無限卡、LINE Pay JCB 極緻卡、ALL ME 卡
  - **台北富邦**：富邦 J 卡、數位生活卡（停發）
  - **聯邦銀行**：賴點卡、吉鶴卡、M 卡、LINE Bank 聯名卡、綠卡
- **行動支付（7 種，Android 為主）**：LINE Pay、Pi 拍錢包、街口支付、icash Pay、悠遊付、Google Pay、Samsung Pay（含實體卡、線上刷卡；已排除不使用的悠遊卡／一卡通／icash2.0 自動加值）。
- **查詢引擎與顯示功能**：
  - **精準白名單與排除清單**：支援 **275 家**店家別名、空白／連字號正規化與預建搜尋索引（完整覆蓋全部規則與活動白名單）、集團子品牌與集團名稱搜尋（王品／三商／輕井澤／欣葉集團）與 `excludedMerchants` 過濾（已徹底移除不使用的電子票證自動加值規則與型別）；僅查分類時亦會顯示指定白名單提示與可展開名單，查無建檔店家時會主動提示目前套用的分類與地區。
  - **時間／星期自動判斷與跨日同步**：支援 `activeSchedule`（偶數日、指定星期、每月指定日），統一依台灣時間（`Asia/Taipei`）與 UTC 日曆星期判斷當日適用性，PWA 回到前景時自動同步跨日狀態與檢查 Service Worker 更新，並於查詢條件確實命中時才計算特定日預覽。
  - **精準封頂、低消過濾、差額解鎖與跨幣別明細**：支援 `capRate` 區分無上限基本回饋與加碼上限（首選卡片亦會標示原卡封頂後實領率）；輸入金額未達 `minSpend` 時自動排除未達門檻之活動並顯示**「差額解鎖高回饋」**提示（可一鍵套用門檻金額試算）；跨幣別疊加時會於首選卡片與備選卡片拆解顯示各幣別與單位；多個不可疊加活動 (`stackable: false`) 僅取單一最優；同回饋率時依「無月累積低消（`monthlyMinSpend`）＞無單筆低消（`minSpend`）＞偏好幣別」排序。
  - **流暢無障礙與行動優先介面（2026-12-26 Stitch 1A 改版）**：首頁將分類／地區／金額／進階條件預設收合為單行摘要膠囊，`TopPickCard` 淺色採 **1A 淺翠綠微漸層＋`emerald-500` 外框**、深色採 **翠綠微光漸層與強調框**，並將白名單與備註折疊以確保首屏完整呈現；頂部 `X/Y 張卡` 膠囊可直接點擊管理隱藏卡片（不再埋在頁尾）；底部導覽上方浮動 Toast 支援活動狀態切換一鍵 **「復原」**；關鍵輔助文字 ≥ 12px、符合 WCAG AA 對比、擴大觸控熱區至 ≥ 44px 並補齊 `role="tablist"`／`aria-pressed` 與空狀態一鍵重設按鈕。
- **卡片總覽與活動登錄**：
  - **多期權益 `rulesets` 自動切換與預告**：每張卡支援多段互不重疊的 `[validFrom, validUntil]` 規則期別，前端查詢引擎與過期提醒皆依台灣時間自動挑選當期規則；已排入下期規則時於卡片標題顯示「已排入下期」徽章，展開後可點擊切換檢視「目前／預告／歷史」期別（保留對舊版 `rules` 欄位之相容）。
  - **卡片總覽、批量選卡與扁平排版**：支援搜尋銀行／卡名／通路／白名單（涵蓋全期別）、一鍵全部展開／收合與 **「快速勾選持有卡片」批量彈窗**（首次使用亦會於首頁提供非阻塞選卡提示）；展開詳情採扁平 `divide-y` 分隔以減少手機多層嵌套；過期卡明確標註「權益待更新，依原公告試算，建議核對」。
  - **活動登錄中心**：支援關鍵字搜尋、依期限與自建優先智慧排序、動態銀行篩選、「僅顯示需登錄／領券」與「顯示已過期」切換；`CampaignCard` 改採緊湊雙欄資訊格，操作列精簡為 **「標記已登錄」＋「前往登錄」＋「`⋯` 更多」**（收納略過／額滿、重設、活動網站、Google 日曆與 `.ics`）；**每週／每月／每季循環登錄活動**跨期自動重設回「待登錄」；**Google 日曆／`.ics` 匯出**支援 `RRULE` 重複提醒；10 秒快閃支援**新增／編輯**、折疊「進階條件」、欄位級錯誤提示與 `inputMode` 數字鍵盤；匯入 JSON 備份前會先預覽覆蓋數量並二次確認。
- **PWA 更新提示**：採用 `registerType: 'prompt'`，偵測到新版本部署時於畫面顯示「發現新版本」橫幅（支援「立即更新」與「稍後」關閉），離線快取就緒時主動 Toast 提醒並顯示建置日期。

---

## 執行方式

### 1. 日常使用（手機／電腦瀏覽器）

1. 開啟線上網址：https://mike-wengcm.github.io/credit-card-rewards/
2. 在 Android Chrome 點選選單「**加到主畫面**」或「**安裝應用程式**」，即可作為離線 PWA 使用。
3. 每次推送新資料或程式碼到 `main` 分支，GitHub Actions 會自動執行資料驗證、Vitest 測試、建置並更新線上版。

### 2. 地端資料驗證與 AI 比對更新（Python）

> **說明**：部分銀行官網（例如中國信託、聯邦銀行）會封鎖 GitHub Actions 美國機房 IP，因此建議於**台灣本機環境**執行完整官網比對。

```powershell
# 1. 安裝 Python 相依套件（首次執行；若需渲染 SPA 再安裝 Playwright）
pip install -r scripts/requirements.txt
pip install -r scripts/requirements-playwright.txt
playwright install chromium

# 2. 驗證現有 JSON 資料與 Schema 一致性（含 rulesets 期別不重疊檢查）
python scripts/validate_data.py

# 3. 連同活動／卡片／官方來源連結進行可達性檢查（選用）
python scripts/validate_data.py --check-links

# 4. 僅檢查官網連線、SPA 渲染、官方公告發現層與到期日（不呼叫 Gemini、不改檔）
python scripts/update_cards.py --dry-run --use-playwright

# 5. 執行 Gemini AI 差異補丁與原文核對更新（PowerShell 設定 API Key）
$env:GEMINI_API_KEY="你的_Gemini_API_Key"
python scripts/update_cards.py --only-due --use-playwright

# 6. 針對 GitHub Actions 無法抓取的聯邦銀行於本機單獨執行（避開預設指令碼執行原則限制）
powershell -ExecutionPolicy Bypass -File .\scripts\run_local_update.ps1 -Banks "聯邦銀行"

# 7. 強制全量比對全部卡片（加上 --force-ai 可忽略 SHA-256 快取）
python scripts/update_cards.py --check-all --use-playwright
```

若官網權益有**通過程式原文證據核對（`evidence_quote`）**的實際變動，腳本會更新 `data/cards.json`（可新增下期 `rulesets` 而不覆蓋現行規則）並產出 `UPDATE_REPORT.md`；其餘狀態則分別產出 `DISCOVERY_REPORT.md`（官方新公告／未通過證據核對之提案／即將結束活動）、`BLOCKED_REPORT.md`（遭 WAF／Bot 防護或雲端 IP 擋下的來源）與 `OVERDUE_REPORT.md`（逾期超過 5 天未更新的卡片）。上述暫存檔與 `.cache/` 皆已列於 `.gitignore`。確認無誤後可再次執行驗證並推送：

```powershell
python scripts/validate_data.py
git add data/cards.json
git commit -m "chore: update cards from bank pages"
git push
```

### 3. 地端前端開發與測試（選用，需 Node.js 22+）

```bash
npm install
npm test         # 執行 Vitest 查詢引擎與工具模組測試
npm run dev      # 啟動本機開發伺服器
npm run build    # TypeScript 型別檢查與建置正式版 PWA
```

> 若本機未安裝 Node.js，可僅編輯 `data/*.json` 並用 Python 驗證後 `git push`，交由 GitHub Actions 自動執行資料驗證、`npm test`、建置與部署。

### 4. GitHub Actions 自動排程（Phase 4 升級版）

- **每日官方發現與雜湊快取**：`.github/workflows/update-cards.yml` 於**每日台灣時間 09:00** 自動執行（使用 `actions/cache` 保存 `.cache/fetch_cache.json` SHA-256 內容雜湊與 Playwright Chromium），掃描 `data/sources.json` **純官方**公告／活動來源（不納入第三方新聞或論壇），並檢查到期卡片或內容有異動的銀行官網。網頁未變動時**不呼叫 Gemini API**（平常為 0 次）。
- **模型與免費額度策略**：預設模型已由舊版升級為 **`gemini-3.6-flash`**（官方定價頁確認提供 Free Tier；搭配內容雜湊快取與預設 `13` 秒呼叫間隔，日常 0 次、換季期僅個位數次，符合免費額度；可於 Repo Variable `GEMINI_MODEL` 改寫，若遇 429 配額限制可暫切 `gemini-3.5-flash-lite`）。同時已依 Gemini 3.6 規範移除已棄用的 `temperature` 參數，改用 `system_instruction` 與 Pydantic JSON Schema 結構化輸出。
- **補丁＋原文證據驗證與延遲防呆**：AI 改為輸出結構化 `add_ruleset`／`update_ruleset` 補丁與逐字 `evidence_quote`，腳本會以程式驗證原文確實出現在抓到的官網文字（含發現層異動之補充官方公告頁）中；若批次輸出漏填 `proposed_ruleset`／`changes`，會自動改以**單卡嚴格非空 Schema** 重試，未通過核對或期別重疊時**不會自動寫入 `cards.json`**，改於 Issue 提醒人工核對。
- **雲端優先、本機備援**：GitHub Actions 搭配一般無頭 Playwright 可正常抓取台北富邦、中信 `uniopen`/`LINE Pay`（偶發逾時時改於台灣本機抓取）、悠遊付、Pi 拍錢包、LINE Pay、街口支付 SPA 與 icash Pay；實測**聯邦銀行（`card.ubot.com.tw`）**會被雲端拒絕連線（`ERR_CONNECTION_REFUSED`），故於本機以 Windows 工作排程器執行 `scripts/run_local_update.ps1 -Banks "聯邦銀行" -LogToFile`（日誌統一寫為 UTF-8，且自動展開 `CardDetail` 頁面之「注意事項」條款；中信 `C_AllMe.html` 與登錄總覽在雲端與本機皆回 HTTP 202 `APP-1053`，不繞過、採人工查閱）。
- **前置設定**：請於 GitHub Repo 的 **Settings > Secrets and variables > Actions** 新增名為 `GEMINI_API_KEY` 的 Repository Secret（可選 Repository Variable `GEMINI_MODEL` 覆蓋預設模型）。手動觸發支援 `dry_run`、`check_all`、`force_ai` 三種選項。
- 若比對後有通過證據驗證的變更，Workflow 會自動建立 Pull Request 供人工審核合併；官方新公告／到期活動／遭擋來源／逾期卡片則各自自動建立或更新對應 GitHub Issue。
