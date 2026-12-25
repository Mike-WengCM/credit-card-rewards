# 個人信用卡回饋查詢 PWA — 系統架構與製作流程

## 1. 專案目標與範圍

打造一個專為個人使用、支援手機離線查詢的信用卡回饋查詢網頁應用程式（PWA），目標在結帳前 3 秒內找出回饋最高的刷卡組合。

### 支援卡片清單（共 3 家銀行、11 張卡）

#### 中國信託（4 張）
1. uniopen 聯名卡（鈦金卡）
2. LINE Pay 聯名卡（VISA 無限卡）
3. LINE Pay 聯名卡（JCB 極緻卡）
4. ALL ME 聯名卡

#### 台北富邦（2 張）
5. 富邦 J 卡（JCB 晶緻卡，回饋 LINE POINTS）
6. 富邦數位生活卡（鈦金卡）

#### 聯邦銀行（5 張）
7. 聯邦賴點卡
8. 聯邦吉鶴卡
9. 聯邦 M 卡（悠遊鈦商卡，非世界卡）
10. LINE Bank 聯名卡
11. 聯邦綠卡

### 支援行動支付清單（共 7 種，外加實體卡／線上刷卡）
* **掃碼／第三方支付**：LINE Pay、Pi 拍錢包、街口支付、icash Pay、悠遊付
* **感應支付（Android / Samsung）**：Google Pay、Samsung Pay
* **其他**：實體卡、線上輸入卡號（網購）

### 卡片特性考量
* **同卡不同卡等／組織**：須區分發卡組織（VISA / Mastercard / JCB）與卡等（如無限卡、極緻卡、悠遊鈦商卡）。
* **多元回饋幣別**：現金／刷卡金、LINE POINTS、OPENPOINT、Hami Point／P 幣、街口幣、悠遊付回饋金。
* **支付方式與地區綁定**：同一店家在不同支付方式（實體卡、LINE Pay、Pi 拍錢包、街口支付、icash Pay、悠遊付、Google Pay、Samsung Pay）或地區（台灣、日本、韓國、海外）回饋率不同。
* **活動疊加與個人狀態**：結合「銀行登錄活動」與「行動支付平台活動」，區分已登錄／已領券／尚未登錄狀態，並防呆「僅限銀行帳戶扣款」的行動支付活動，避免誤算疊加。

---

## 2. 整體系統架構

採用 **「靜態前端 PWA + JSON 資料檔 + GitHub Actions 半自動更新」** 架構，具備零伺服器成本、查詢極快、支援手機離線使用（出國訊號不佳也能查）等優勢。

```mermaid
flowchart TD
    User["使用者手機 / 電腦（PWA 離線快取）"] --> WebApp["前端 PWA 網頁（Vercel / GitHub Pages）"]
    subgraph Frontend ["前端應用（純前端即時運算）"]
        WebApp --> SearchEngine["搜尋與比價引擎（含活動疊加）"]
        WebApp --> CampaignHub["活動登錄中心（.ics 行事曆提醒）"]
        WebApp --> CardList["卡片總覽 / 權益詳情頁"]
        SearchEngine --> CardsJSON["cards.json（11 張卡常駐規則）"]
        SearchEngine --> MerchantsJSON["merchants.json（店家別名與支付限制）"]
        SearchEngine --> CampaignsJSON["campaigns.json（銀行與行動支付活動）"]
        SearchEngine --> LocalState["localStorage（登錄狀態與個人快閃活動）"]
        CampaignHub --> CampaignsJSON
        CampaignHub --> LocalState
        CardList --> CardsJSON
    end

    subgraph UpdatePipeline ["半自動更新管線（GitHub Actions + AI）"]
        Cron["排程觸發（權益半年 / 固定活動每月或手動）"] --> Fetch["抓取各卡官網權益頁 / PDF"]
        Fetch --> AI["AI 比對新舊 JSON 並產出差異摘要"]
        AI --> PR["自動發 GitHub Pull Request 通知"]
        PR --> Review["人工核對 5 分鐘並 Merge"]
    end

    Review -->|"自動觸發重新部署"| CardsJSON
    Review -->|"自動觸發重新部署"| CampaignsJSON
```

### 建議技術選型
* **前端框架**：React + Vite + Tailwind CSS
* **PWA 離線支援**：`vite-plugin-pwa`
* **資料儲存**：靜態 JSON（`cards.json`、`merchants.json`、`campaigns.json`）＋ 瀏覽器 `localStorage`（個人登錄狀態、自建快閃活動，支援 JSON 匯出／匯入備份）
* **託管與部署**：GitHub + Vercel（或 GitHub Pages），免費方案即可滿足需求
* **半自動更新**：GitHub Actions + Python/Node.js 腳本 + Gemini API

---

## 3. 核心資料架構設計

將資料拆分為「卡片常駐規則」、「店家對照」與「活動登錄與行動支付優惠」三份 JSON，搭配前端 `localStorage` 記錄個人狀態，方便長期維護與擴充。

### 3.1 `cards.json`（卡片與常駐回饋規則）

每張卡包含基本資訊與多條回饋規則（`rules`）：

```json
{
  "id": "ctbc-allme",
  "bank": "中國信託",
  "name": "ALL ME 聯名卡",
  "tier": "鈦金卡",
  "network": "Mastercard",
  "rewardCurrency": "Hami Point / P 幣",
  "validUntil": "2026-12-31",
  "sourceUrl": "https://www.ctbcbank.com/...",
  "excludedCategories": ["超商", "全聯", "繳稅"],
  "rules": [
    {
      "name": "綁定 Pi 拍錢包指定通路",
      "region": ["台灣"],
      "categories": ["指定通路"],
      "merchants": ["PChome 24h", "康是美"],
      "paymentMethods": ["Pi 拍錢包"],
      "rate": 3.0,
      "monthlyCap": 500,
      "requiresRegistration": false,
      "notes": ["需於 Pi 拍錢包內綁定本卡消費"]
    }
  ]
}
```

### 3.2 `merchants.json`（店家別名、分類與支付限制）

解決輸入不同名稱或俗稱都能正確搜尋的問題，並可針對有特殊收款限制的店家標註支援／不支援的支付方式：

```json
[
  {
    "name": "7-ELEVEN",
    "aliases": ["7-11", "小七", "統一超商", "711"],
    "categories": ["超商", "統一集團"],
    "defaultRegion": "台灣",
    "supportedPayments": ["icash Pay", "LINE Pay", "街口支付", "Pi 拍錢包", "悠遊付", "Google Pay", "Samsung Pay", "實體卡"]
  },
  {
    "name": "康是美",
    "aliases": ["COSMED"],
    "categories": ["藥妝", "統一集團"],
    "defaultRegion": "台灣"
  }
]
```

### 3.3 `campaigns.json`（銀行登錄活動與行動支付活動）

統一管理「銀行短期／月度登錄活動」、「行動支付平台活動」與「指定卡 × 指定支付組合活動」：

```json
[
  {
    "id": "linepay-dining-202612",
    "sourceType": "payment",
    "title": "LINE Pay 指定餐飲滿額回饋 5%",
    "bank": null,
    "applicableCardIds": [],
    "paymentMethods": ["LINE Pay"],
    "fundingRequirement": "any",
    "activationType": "coupon",
    "stackable": true,
    "spendPeriod": { "start": "2026-12-01", "end": "2026-12-31" },
    "registration": {
      "required": true,
      "openAt": "2026-12-01T10:00:00+08:00",
      "closeAt": "2026-12-31T23:59:59+08:00",
      "quota": "限量 20,000 張",
      "url": "https://...",
      "appPathHint": "LINE Pay 主頁 > 優惠券"
    },
    "region": ["台灣"],
    "categories": ["餐飲"],
    "merchants": [],
    "minSpend": 300,
    "rate": 5.0,
    "rewardCap": 100,
    "rewardCurrency": "LINE POINTS",
    "notes": ["需先領券並於結帳時套用"]
  }
]
```

* `sourceType`：`card`（銀行／卡片活動）｜`payment`（行動支付平台活動）｜`combo`（指定卡 × 指定支付）
* `fundingRequirement`：`credit_card`（限信用卡）｜`bank_account_only`（限銀行帳戶／儲值金，不與信用卡回饋疊加，改列為獨立選項）｜`any`（不限）
* `activationType`：`none`（免登錄）｜`register`（需登錄）｜`coupon`（需先領券）

### 3.4 `localStorage`（個人狀態與自建快閃活動）

* **個人活動狀態**：記錄每個活動 ID 的狀態（`pending` 未登錄／未領券、`registered` 已登錄／已領券、`skipped` 沒搶到或略過）。
* **個人自建快閃活動**：使用者可在 PWA 內快速新增臨時看到的優惠券或短期活動（同 `campaigns.json` 格式），並提供 JSON 匯出／匯入功能以便換機備份。

---

## 4. 查詢引擎與活動登錄中心

### 4.1 3 秒查詢與比價引擎

當使用者在首頁輸入店家名稱（與選填消費金額）時，前端依序執行以下步驟：

1. **解析使用者輸入**
   * 模糊比對 `merchants.json`，取得店家的「標準名稱」、「所屬分類」、「預設地區」與「支援的支付方式」。
   * 若為未建檔店家，畫面提供**一鍵快選分類**（如：國內一般、餐飲、網購、超商、日本實體、行動支付），確保一定查得到推薦結果。
2. **遍歷 11 張卡與 7 種行動支付計算回饋**
   * 先過濾掉 `excludedCategories` 命中或該店家不支援的支付方式。
   * 將**同一張卡、不同支付方式**拆分為獨立推薦項目（例如區分「實體卡」、「Google Pay / Samsung Pay」、「LINE Pay」、「Pi 拍錢包」、「街口支付」、「icash Pay」、「悠遊付」）。
   * 同時比對 `campaigns.json` 與 `localStorage` 自建活動：
     * 若 `stackable: true` 且 `fundingRequirement` 相容，自動疊加計算 **「原卡回饋 + 活動加碼」**。
     * 若為 `bank_account_only`（如悠遊付／街口限帳戶扣款活動），則獨立列為「行動支付＋銀行帳戶」方案參與排序。
     * 依個人狀態處理：**已登錄／已領券**直接計入排序；**未登錄**可透過開關決定是否納入（或顯示「登錄後最高 X%」提示）；**已過期／沒搶到**自動排除。
   * 若使用者有輸入「消費金額」，套用 `minSpend` 與 `monthlyCap` / `rewardCap` 計算實際回饋金額與有效回饋率。
3. **排序與呈現結果**
   * 依有效回饋率（或實際回饋金額）由高到低排序。
   * 第一名以高亮卡片呈現，清楚標示：**刷哪張卡 + 使用哪種支付方式 + 回饋明細拆解（原卡 % + 活動 %）+ 登錄／領券狀態與注意事項**。

### 4.2 活動登錄中心（獨立分頁）

* **時間軸分組**：依狀態分為「即將開搶」、「開放登錄／領券中」、「已登錄進行中」。
* **快捷操作**：每筆活動提供「開啟登錄網址（或顯示 App 路徑提示）」、「一鍵標記已登錄／略過」、以及 **「一鍵加入手機行事曆（`.ics` 下載／Google Calendar 連結）」**，零後端成本達成搶登錄前響鈴提醒。
* **快速新增活動**：提供輕量表單，讓使用者 10 秒記下在 App 內看到的臨時優惠券或快閃活動。

---

## 5. 更新與維護策略（混合式 Human-in-the-Loop）

由於卡片常駐權益、固定週期活動與 App 內快閃券的變動頻率截然不同，採分層維護以兼顧準確度與低維運成本：

1. **卡片多期權益（`cards.json` `rulesets`）— 每日雜湊快取 + 差異補丁更新**
   * 每張卡改採多期互不重疊的 `rulesets`（`validFrom` ～ `validUntil`），可在年底提前排入新年度規則，跨年當日自動生效。
   * GitHub Actions 每日台灣時間 09:00 執行，透過 `.cache/fetch_cache.json` SHA-256 雜湊比對；網頁未異動時不呼叫 Gemini API，有異動時以 `gemini-3.6-flash` 產出結構化補丁並經程式驗證 `evidence_quote` 原文後才自動發 PR。
   * 支援 `pypdf` PDF 解析與一般無頭 Playwright SPA 渲染；遇 WAF／Bot 防護則誠實標記 `blocked`（絕不繞過），並開立 Issue 建議改以台灣本機 `scripts/run_local_update.ps1` 或人工查閱。
2. **固定週期登錄與支付活動（`campaigns.json`）— 純官方發現層監控 + 人工審核**
   * 透過 `data/sources.json` 僅監控官方銀行與行動支付公告頁（無第三方新聞或論壇），偵測新增官方公告／PDF 與內容異動時自動更新 `📢 官方權益與活動新公告偵測` Issue，由人工確認後再合入 `campaigns.json`。
3. **臨時檔期與 App 內快閃券 — PWA 內自助新增**
   * 如 LINE Pay 每日小店優惠券、街口單日券、百貨臨時滿額，不寫爬蟲硬抓，看到自己會消費的活動再於 PWA 內快速建檔（存於 `localStorage`）。

---

## 6. 製作流程（4 階段推進）

| 階段 | 目標 | 主要工作項目 | 產出成果 |
| :--- | :--- | :--- | :--- |
| **Phase 1：資料與規則定案** | 建立完整且準確的資料基底 | 1. 敲定三份 JSON Schema<br>2. 整理 11 張卡現行規則與官網網址（對應 7 種常用支付）<br>3. 建立常用店家別名與支付限制清單<br>4. 建立初期固定週期活動清單 | `cards.json`<br>`merchants.json`<br>`campaigns.json` |
| **Phase 2：核心網頁與查詢引擎** | 完成核心查詢、活動中心與卡片檢視 | 1. 建立前端專案（React + Vite + Tailwind）<br>2. 實作模糊搜尋、分類快選、金額試算與活動疊加排序引擎<br>3. 製作首頁查詢介面、活動登錄中心（含 `.ics` 行事曆匯出與快速新增）與卡片總覽頁 | 本機可執行的網頁原型 |
| **Phase 3：PWA 化與部署上線** | 讓手機可像 App 般離線使用 | 1. 設定 PWA Manifest、圖示與離線快取<br>2. 部署至 Vercel 或 GitHub Pages<br>3. 加入手機主畫面並實測離線查詢 | 手機隨時可查的正式版 PWA |
| **Phase 4：半年自動更新管線** | 降低長期維護成本 | 1. 撰寫官網抓取與 AI 差異比對腳本<br>2. 設定 GitHub Actions 半年排程與自動發 PR 流程<br>3. 執行一次手動試跑驗證 | 完整的半自動維護機制 |
