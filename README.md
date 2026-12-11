# 個人信用卡回饋查詢 PWA（Credit Card Rewards）

專為個人使用（Android 手機為主）、支援離線查詢的信用卡與行動支付回饋查詢 PWA，目標在結帳前 **3 秒內**找出回饋最高的刷卡／行動支付組合，並整合銀行活動登錄、Google 日曆提醒與半年更新管線。

- **線上版（GitHub Pages）**：https://mike-wengcm.github.io/credit-card-rewards/

---

## 目前開發進度（Phase 1 ～ Phase 4 皆已完成）

| 階段 | 內容 | 狀態 |
| --- | --- | --- |
| **Phase 1：資料結構與驗證** | `cards.json`、`merchants.json`、`campaigns.json`、JSON Schema 與 `validate_data.py`（排除新戶限定、補齊排除條款與上限條件） | ✅ 完成 |
| **Phase 2：前端查詢引擎與介面** | React + TypeScript + Tailwind CSS（深色／淺色模式、精準店家匹配、常用標籤、信用卡／錢包分離顯示、活動中心與備份匯出匯入） | ✅ 完成 |
| **Phase 3：PWA 與 GitHub Pages** | `vite-plugin-pwa` 離線快取、Android PWA 圖示與 Manifest、`deploy.yml` 自動部署至 GitHub Pages | ✅ 完成 |
| **Phase 4：半年半自動更新管線** | `update_cards.py`（Gemini AI 官網比對 + 語意 diff 檢查）與 `update-cards.yml`（每年 1/2、7/2 排程自動發 PR） | ✅ 完成 |

---

## 目錄結構

```text
.
├── .github/workflows/
│   ├── deploy.yml                   # GitHub Pages 自動建置與部署流程（Node 22）
│   └── update-cards.yml             # 半年排程／手動觸發信用卡資料更新 PR 流程
├── ARCHITECTURE.md                  # 系統架構、查詢引擎與更新管線設計文件
├── data/
│   ├── cards.json                   # 11 張信用卡常駐回饋規則
│   ├── merchants.json               # 常用店家別名、分類與支付限制
│   ├── campaigns.json               # 銀行登錄活動與行動支付平台活動（非新戶）
│   └── schemas/                     # JSON Schema 定義檔（供前端與 AI 更新驗證）
│       ├── cards.schema.json
│       ├── merchants.schema.json
│       └── campaigns.schema.json
├── public/                          # PWA 圖示（icon.svg、pwa-192x192.png、pwa-512x512.png）
├── scripts/
│   ├── requirements.txt             # Python 更新與驗證腳本相依套件
│   ├── update_cards.py              # 官網抓取、到期檢查與 Gemini AI 比對更新腳本
│   └── validate_data.py             # 資料格式與關聯一致性驗證腳本
└── src/
    ├── engine/searchEngine.ts       # 店家匹配、白名單過濾、活動疊加與推薦排序引擎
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
- **查詢與顯示功能**：
  - 依店家別名與指定白名單精準計算回饋（未列入白名單不誤套用），支援點數／現金偏好排序。
  - **信用卡回饋**與**純錢包／銀行帳戶扣款優惠**分離顯示；一般 1% 保底卡自動收合避免洗版。
  - 支援**常用店家習慣紀錄**、**單筆低消／月上限提示**、**深色／淺色模式**切換。
- **活動登錄與備份**：
  - 分類檢視「待登錄／已登錄／略過」活動，同時提供「活動網站」與「前往登錄」連結及一鍵加入 **Google 日曆**提醒。
  - 支援「10 秒快閃新增」自訂活動與 **JSON 備份匯出／匯入**。

---

## 執行方式

### 1. 日常使用（手機／電腦瀏覽器）

1. 開啟線上網址：https://mike-wengcm.github.io/credit-card-rewards/
2. 在 Android Chrome 點選選單「**加到主畫面**」或「**安裝應用程式**」，即可作為離線 PWA 使用。
3. 每次推送新資料或程式碼到 `main` 分支，GitHub Actions 會自動重新建置並更新線上版。

### 2. 地端資料驗證與 AI 比對更新（Python）

> **說明**：部分銀行官網（例如中國信託、聯邦銀行）會封鎖 GitHub Actions 美國機房 IP，因此建議於**台灣本機環境**執行完整官網比對。

```powershell
# 1. 安裝 Python 相依套件（首次執行）
pip install -r scripts/requirements.txt

# 2. 驗證現有 JSON 資料與 Schema 一致性
python scripts/validate_data.py

# 3. 僅檢查官網連線與卡片到期日（不呼叫 Gemini、不改檔）
python scripts/update_cards.py --dry-run

# 4. 執行完整 Gemini AI 官網比對（PowerShell 設定 API Key）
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

### 3. 地端前端開發（選用，需 Node.js 22+）

```bash
npm install
npm run dev      # 啟動本機開發伺服器
npm run build    # 建置正式版與 PWA Service Worker
```

> 若本機未安裝 Node.js，可僅編輯 `data/*.json` 並用 Python 驗證後 `git push`，交由 GitHub Actions 自動完成前端建置與部署。

### 4. GitHub Actions 自動排程（Phase 4）

- **排程**：`.github/workflows/update-cards.yml` 於每年 **1 月 2 日、7 月 2 日** 自動執行，亦可在 GitHub **Actions** 分頁手動觸發（支援 `dry_run` 選項）。
- **前置設定**：請於 GitHub Repo 的 **Settings > Secrets and variables > Actions** 新增名為 `GEMINI_API_KEY` 的 Repository Secret（使用 `gemini-3.5-flash-lite` 模型）。
- 若比對後有實際權益變動，Workflow 會自動建立 Pull Request 供人工審核合併。
