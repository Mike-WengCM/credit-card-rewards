# 個人信用卡回饋查詢 PWA（Credit Card Rewards）

專為個人使用（Android 手機為主）、支援離線查詢的信用卡與行動支付回饋查詢 PWA，目標在結帳前 **3 秒內**找出回饋最高的刷卡／行動支付組合，並整合銀行活動登錄、Google 日曆提醒與半年更新管線。

- **線上版（GitHub Pages）**：https://mike-wengcm.github.io/credit-card-rewards/

---

## 目前開發進度（Phase 1 ～ Phase 4 完成 + 引擎與資料持續優化）

| 階段 | 內容 | 狀態 |
| --- | --- | --- |
| **Phase 1：資料結構與驗證** | `cards.json`、`merchants.json`、`campaigns.json`、`brandGroups.json`、JSON Schema 與 `validate_data.py`（支援 `--check-links` 連結檢查，排除新戶限定、補齊排除條款與上限條件） | ✅ 完成 |
| **Phase 2：前端查詢引擎與介面** | React + TypeScript + Tailwind CSS（深色／淺色模式、精準店家與集團子品牌匹配、常用標籤、信用卡／錢包分離顯示、活動中心與備份匯出匯入） | ✅ 完成 |
| **Phase 3：PWA 與 GitHub Pages** | `vite-plugin-pwa` 離線快取與新版更新提示、Android PWA 圖示與 Manifest、`deploy.yml` 自動執行 Vitest 測試與部署至 GitHub Pages | ✅ 完成 |
| **Phase 4：半年半自動更新管線** | `update_cards.py`（Gemini AI 官網比對 + 語意／白名單／排除清單 diff 檢查）與 `update-cards.yml`（每年 1/2、7/2 排程自動發 PR） | ✅ 完成 |
| **近期精準化與體驗優化** | 集團子品牌搜尋、白名單與 `excludedMerchants` 排除清單、`capRate` 精準封頂換算、`activeSchedule` 依台灣時間自動判斷、月累積／單筆低消同率排序、Vitest 回歸測試 | ✅ 完成 |

---

## 目錄結構

```text
.
├── .github/workflows/
│   ├── deploy.yml                   # GitHub Pages 自動測試（Vitest）、建置與部署流程（Node 22）
│   └── update-cards.yml             # 半年排程／手動觸發信用卡資料更新 PR 流程
├── ARCHITECTURE.md                  # 系統架構、查詢引擎與更新管線設計文件
├── data/
│   ├── cards.json                   # 11 張信用卡常駐回饋規則
│   ├── merchants.json               # 36 家常用店家別名、分類與支付限制
│   ├── brandGroups.json             # 4 個餐飲集團子品牌對應（王品／三商／輕井澤／欣葉集團）
│   ├── campaigns.json               # 17 項銀行登錄與行動支付活動（非新戶）
│   └── schemas/                     # JSON Schema 定義檔（供前端與 AI 更新驗證）
│       ├── cards.schema.json
│       ├── merchants.schema.json
│       └── campaigns.schema.json
├── public/                          # PWA 圖示（icon.svg、pwa-192x192.png、pwa-512x512.png）
├── scripts/
│   ├── requirements.txt             # Python 更新與驗證腳本相依套件
│   ├── update_cards.py              # 官網抓取、到期檢查與 Gemini AI 比對更新腳本
│   └── validate_data.py             # 資料格式、關聯一致性與連結檢查腳本（--check-links）
└── src/
    ├── engine/
    │   ├── searchEngine.ts          # 店家／集團匹配、白名單／排除清單、活動疊加與推薦排序引擎
    │   └── searchEngine.test.ts     # Vitest 引擎回歸測試（白名單、排除、封頂、時程、排序）
    ├── components/                  # SearchView、CampaignHubView、CardsView
    └── utils/                       # localStorage 儲存、備份匯出匯入、Google 日曆連結
```

---

## 支援範圍與核心功能

- **信用卡（3 家銀行、11 張卡）**：
  - **中國信託**：uniopen 聯名卡、LINE Pay VISA 無限卡、LINE Pay JCB 極緻卡、ALL ME 卡
  - **台北富邦**：富邦 J 卡、數位生活卡（停發）
  - **聯邦銀行**：賴點卡、吉鶴卡、M 卡、LINE Bank 聯名卡、綠卡
- **行動支付（7 種，Android 為主）**：LINE Pay、Pi 拍錢包、街口支付、icash Pay、悠遊付、Google Pay、Samsung Pay（含實體卡、線上刷卡與自動加值）。
- **查詢引擎與顯示功能**：
  - **精準白名單與排除清單**：依店家別名、集團子品牌（王品／三商／輕井澤／欣葉集團，共 41 個品牌）與 `excludedMerchants` 過濾（例如排除台灣高鐵、屈臣氏不誤套用），僅查分類時亦會顯示指定白名單提示與可展開名單。
  - **時間／星期自動判斷**：支援 `activeSchedule`（偶數日、指定星期、每月指定日），依台灣時間（`Asia/Taipei`）自動判斷當日是否適用活動。
  - **精準封頂與排序邏輯**：支援 `capRate` 區分無上限基本回饋與加碼上限，並計算對應封頂消費金額；同回饋率時依「無月累積低消（`monthlyMinSpend`）＞無單筆低消（`minSpend`）＞偏好幣別」排序。
  - **乾淨分離版面**：**信用卡回饋**與**純錢包／銀行帳戶扣款優惠**分離顯示；一般 1% 保底卡自動收合避免洗版；支援**常用店家紀錄**與**深色／淺色模式**。
- **卡片總覽與活動登錄**：
  - **卡片總覽**：顯示各卡各通路回饋、可展開之指定店家白名單、月回饋上限與對應刷卡金額上限。
  - **活動登錄中心**：依「待登錄／已登錄／略過」分類與銀行／行動支付篩選，底部待登錄徽章自動過濾已過期活動；提供已驗證之官方活動頁與登錄頁連結、一鍵加入 **Google 日曆**提醒、10 秒快閃新增與 **JSON 備份匯出／匯入**。
- **PWA 自動更新提示**：偵測到新版本部署時於畫面顯示「發現新版本」橫幅，支援一鍵套用更新並顯示建置日期。

---

## 執行方式

### 1. 日常使用（手機／電腦瀏覽器）

1. 開啟線上網址：https://mike-wengcm.github.io/credit-card-rewards/
2. 在 Android Chrome 點選選單「**加到主畫面**」或「**安裝應用程式**」，即可作為離線 PWA 使用。
3. 每次推送新資料或程式碼到 `main` 分支，GitHub Actions 會自動執行測試、建置並更新線上版。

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

# 5. 執行完整 Gemini AI 官網比對（PowerShell 設定 API Key）
$env:GEMINI_API_KEY="你的_Gemini_API_Key"
python scripts/update_cards.py
```

若官網權益有實際語意變動，腳本會更新 `data/cards.json` 並產出 `UPDATE_REPORT.md`；確認無誤後可再次執行驗證並推送：

```powershell
python scripts/validate_data.py
git add data/cards.json UPDATE_REPORT.md
git commit -m "chore: update cards from bank pages"
git push
```

### 3. 地端前端開發與測試（選用，需 Node.js 22+）

```bash
npm install
npm test         # 執行 Vitest 查詢引擎回歸測試
npm run dev      # 啟動本機開發伺服器
npm run build    # TypeScript 型別檢查與建置正式版 PWA
```

> 若本機未安裝 Node.js，可僅編輯 `data/*.json` 並用 Python 驗證後 `git push`，交由 GitHub Actions 自動執行 `npm test`、建置與部署。

### 4. GitHub Actions 自動排程（Phase 4）

- **排程**：`.github/workflows/update-cards.yml` 於每年 **1 月 2 日、7 月 2 日** 自動執行，亦可在 GitHub **Actions** 分頁手動觸發（支援 `dry_run` 選項）。
- **前置設定**：請於 GitHub Repo 的 **Settings > Secrets and variables > Actions** 新增名為 `GEMINI_API_KEY` 的 Repository Secret（使用 `gemini-3.5-flash-lite` 模型）。
- 若比對後有實際權益變動，Workflow 會自動建立 Pull Request 供人工審核合併。
