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

---

## 目錄結構

```text
.
├── .github/workflows/
│   ├── deploy.yml                   # GitHub Pages 自動資料驗證、Vitest 測試、建置與部署流程（Node 22）
│   └── update-cards.yml             # 每週效期驅動排程／手動觸發信用卡資料更新 PR 與逾期 Issue 流程
├── ARCHITECTURE.md                  # 系統架構、查詢引擎與更新管線設計文件
├── data/
│   ├── cards.json                   # 11 張信用卡常駐回饋規則
│   ├── merchants.json               # 112 家常用店家別名、分類與支付限制
│   ├── brandGroups.json             # 4 個餐飲集團子品牌對應（王品／三商／輕井澤／欣葉集團）
│   ├── campaigns.json               # 15 項銀行登錄與行動支付活動（非新戶，排除電子票證自動加值）
│   └── schemas/                     # JSON Schema 定義檔（嚴格欄位與格式驗證，供前端與 AI 更新使用）
│       ├── cards.schema.json
│       ├── merchants.schema.json
│       ├── campaigns.schema.json
│       └── brandGroups.schema.json
├── public/                          # PWA 圖示（icon.svg、pwa-192x192.png、pwa-512x512.png）
├── scripts/
│   ├── requirements.txt             # Python 更新與驗證腳本相依套件
│   ├── update_cards.py              # 官網並發抓取、到期檢查與分銀行 Gemini AI 比對更新腳本（含單銀行容錯）
│   └── validate_data.py             # 資料格式（FormatChecker）、嚴格 Schema、關聯一致性與連結檢查腳本
└── src/
    ├── engine/
    │   ├── searchEngine.ts          # 預建索引匹配、白名單／排除清單、上限切換、低消過濾與活動疊加引擎
    │   └── searchEngine.test.ts     # Vitest 引擎回歸測試（白名單、自動加值、低消、封頂、時程、非疊加、排序）
    ├── components/
    │   ├── ErrorBoundary.tsx        # 全域錯誤邊界與異常暫存資料清除復原介面
    │   ├── SearchView.tsx           # 3 秒查詢主頁（鍵盤自動完成、常用店家、分類／地區／通路篩選）
    │   ├── search/                  # TopPickCard（含封頂實領明細）、RunnerUpCard
    │   ├── CampaignHubView.tsx      # 活動登錄中心（動態銀行篩選、狀態分頁、備份匯出匯入）
    │   ├── campaigns/               # CampaignCard、QuickAddCampaignModal（含分類與扣款防呆）
    │   └── CardsView.tsx            # 卡片總覽與規則白名單展開檢視
    └── utils/
        ├── date.ts                  # 統一 Asia/Taipei 日期計算
        ├── ics.ts                   # Google 日曆連結與 RFC 5545 .ics 檔案匯出（含 15 分鐘提醒）
        ├── storage.ts               # localStorage 嚴格欄位清洗、網址協定驗證與完整備份匯出匯入
        └── utils.test.ts            # Vitest 日期、行事曆與備份清洗安全測試
```

---

## 支援範圍與核心功能

- **信用卡（3 家銀行、11 張卡）**：
  - **中國信託**：uniopen 聯名卡、LINE Pay VISA 無限卡、LINE Pay JCB 極緻卡、ALL ME 卡
  - **台北富邦**：富邦 J 卡、數位生活卡（停發）
  - **聯邦銀行**：賴點卡、吉鶴卡、M 卡、LINE Bank 聯名卡、綠卡
- **行動支付（7 種，Android 為主）**：LINE Pay、Pi 拍錢包、街口支付、icash Pay、悠遊付、Google Pay、Samsung Pay（含實體卡、線上刷卡；已排除不使用的悠遊卡／一卡通／icash2.0 自動加值）。
- **查詢引擎與顯示功能**：
  - **精準白名單與排除清單**：支援 112 家店家別名、空白／連字號正規化與預建搜尋索引、集團子品牌與集團名稱搜尋（王品／三商／輕井澤／欣葉集團）與 `excludedMerchants` 過濾（已排除不使用的悠遊卡／一卡通／icash2.0 自動加值規則與活動）；僅查分類時亦會顯示指定白名單提示與可展開名單。
  - **時間／星期自動判斷與跨日同步**：支援 `activeSchedule`（偶數日、指定星期、每月指定日），統一依台灣時間（`Asia/Taipei`）與 UTC 日曆星期判斷當日適用性，PWA 回到前景時自動同步跨日狀態，並於查詢條件確實命中時才計算特定日預覽。
  - **精準封頂、低消過濾與排序邏輯**：支援 `capRate` 區分無上限基本回饋與加碼上限（首選卡片亦會標示原卡封頂後實領率）；輸入金額未達 `minSpend` 時自動排除未達門檻之活動，避免誤顯示 `+0%`；多個不可疊加活動 (`stackable: false`) 僅取單一最優；同回饋率時依「無月累積低消（`monthlyMinSpend`）＞無單筆低消（`minSpend`）＞偏好幣別」排序。
  - **流暢無障礙與穩定介面**：**信用卡回饋**與**純錢包／銀行帳戶扣款優惠**分離顯示；支援鍵盤上下選單與外部點擊關閉、清除／重設店家時自動重設地區與通路、切換分頁保留查詢條件、一般 1% 保底卡自動收合、**常用店家紀錄**、零閃爍**深色／淺色模式**，以及 `ErrorBoundary` 異常復原介面。
- **卡片總覽與活動登錄**：
  - **卡片總覽與過期警示**：顯示各卡各通路回饋、可展開之指定店家白名單、月回饋上限與對應刷卡金額上限；若卡片已超過 `validUntil` 且官網尚待更新，將於查詢結果與卡片總覽顯示「權益待更新」警示標籤。
  - **活動登錄中心**：將「待登錄／領券」（與底部紅點數量一致）與「進行中／已登錄」（含免登錄活動）清楚分流，支援動態銀行篩選、「僅顯示需登錄／領券活動」與「顯示已過期」切換；**每週／每月／每季循環登錄活動**於跨週、跨月、跨季時會自動將「已登錄／已略過」重設回「待登錄」；提供官方活動頁與登錄頁連結、一鍵加入 **Google 日曆**與 **`.ics` 提醒檔下載**、10 秒快閃新增（支援消費分類、日期防呆與帳戶扣款支付過濾，含刪除二次確認）與 **JSON 完整備份匯出／匯入**（含完整欄位清洗與原型污染防護）。
- **PWA 更新提示**：採用 `registerType: 'prompt'`，偵測到新版本部署時於畫面顯示「發現新版本」橫幅，支援一鍵套用更新並顯示建置日期。

---

## 執行方式

### 1. 日常使用（手機／電腦瀏覽器）

1. 開啟線上網址：https://mike-wengcm.github.io/credit-card-rewards/
2. 在 Android Chrome 點選選單「**加到主畫面**」或「**安裝應用程式**」，即可作為離線 PWA 使用。
3. 每次推送新資料或程式碼到 `main` 分支，GitHub Actions 會自動執行資料驗證、Vitest 測試、建置並更新線上版。

### 2. 地端資料驗證與 AI 比對更新（Python）

> **說明**：部分銀行官網（例如中國信託、聯邦銀行）會封鎖 GitHub Actions 美國機房 IP，因此建議於**台灣本機環境**執行完整官網比對。

```powershell
# 1. 安裝 Python 相依套件（首次執行）
pip install -r scripts/requirements.txt

# 2. 驗證現有 JSON 資料與 Schema 一致性
python scripts/validate_data.py

# 3. 連同活動／卡片官方連結進行可達性檢查（選用）
python scripts/validate_data.py --check-links

# 4. 僅檢查官網連線與卡片到期日（不呼叫 Gemini、不改檔）
python scripts/update_cards.py --dry-run

# 5. 執行效期驅動 Gemini AI 官網比對（僅查核 14 天內到期或已過期卡片，PowerShell 設定 API Key）
$env:GEMINI_API_KEY="你的_Gemini_API_Key"
python scripts/update_cards.py --only-due

# 6. 強制全量比對全部卡片（忽略效期篩選）
python scripts/update_cards.py
```

若官網權益有實際語意變動，腳本會更新 `data/cards.json` 並產出 `UPDATE_REPORT.md`；若卡片已過期超過 5 天仍未更新，則會產出 `OVERDUE_REPORT.md`（兩者皆已列於 `.gitignore`，不隨程式進入版本庫）。確認無誤後可再次執行驗證並推送：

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

### 4. GitHub Actions 自動排程（Phase 4）

- **效期驅動排程**：`.github/workflows/update-cards.yml` 於每週 **一、四台灣時間 09:00** 自動執行（預設帶 `--only-due`，僅針對 `validUntil` 在 14 天內到期或已過期的卡片抓取官網並呼叫 Gemini API），亦可在 GitHub **Actions** 分頁手動觸發（支援 `dry_run` 與 `check_all` 強制全檢選項）。
- **延遲更新防呆與重試**：若銀行在 1/1 或 7/1 尚未於網頁上架新權益，AI 會保持原 JSON 不變，並在下次排程自動重試直到更新完成；若卡片過期超過 **5 天** 仍未更新，Workflow 會自動建立或更新 `⚠️ 信用卡權益逾期未更新提醒` GitHub Issue。
- **前置設定**：請於 GitHub Repo 的 **Settings > Secrets and variables > Actions** 新增名為 `GEMINI_API_KEY` 的 Repository Secret（使用 `gemini-3.5-flash-lite` 模型）。
- 若比對後有實際權益變動，Workflow 會自動建立 Pull Request 供人工審核合併。
