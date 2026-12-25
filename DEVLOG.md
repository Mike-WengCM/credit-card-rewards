# 開發紀錄（DEVLOG）

本文件記錄專案重大架構演進、資料管線設計決策與實測結果。

---

## 2026-12-25：多期 `rulesets` 架構與回饋活動抓取管線升級

### 背景與評估發現
在 2027 年度權益陸續公告前盤點既有抓取流程（`scripts/update_cards.py` 與 `update-cards.yml`），發現以下限制：
1. **資料無法預先排入新年度規則**：卡片僅有 `validUntil` 單一欄位，無 `validFrom` 與多期規則陣列。
2. **僅抓取產品頁且欠缺發現層**：提前公告多位於官方公告頁／活動專區／PDF；且原本無 `campaigns.json` 的新活動偵測機制。
3. **SPA 與長頁面截斷問題**：實測聯邦銀行 `CardDetail` 與街口活動頁為 SPA（純 `requests` 僅 7～27 字）；富邦 J 卡 `omiyage.htm` 達 44,218 字，超過舊版 30,000 字硬截斷上限；`icashpay.com.tw/advertMessage/index` 已回傳 `404`。
4. **AI 整份重寫風險與參數棄用**：舊版預設 `gemini-3.5-flash-lite` 整份重寫 JSON 易出現非預期改動，且仍傳入 Gemini 3.6／3.5 Flash-Lite 已棄用之 `temperature=0.1`。

### 關鍵決策
1. **多期規則採用 `rulesets` 陣列**：完整支援多段 `[validFrom, validUntil]` 互不重疊期別，並向後相容舊版 `rules`。
2. **嚴格僅使用官方來源**：`data/sources.json` 僅收錄銀行與行動支付官方網站，不引入第三方新聞網站或 PTT。
3. **GitHub Actions 優先、本機備援**：主排程保留在 GitHub Actions（每日 09:00 台灣時間，搭配 SHA-256 快取與 Playwright Chromium）；另提供 `scripts/run_local_update.ps1` 供遭擋銀行於本機按需執行，不預先註冊 Windows 工作排程器。
4. **Gemini 模型確認後升級為 `gemini-3.6-flash`**：
   - 經查詢官方文件：`gemini-3.5-flash` 已棄用並導向 `gemini-3.6-flash`。
   - 官方定價文件確認 **`gemini-3.6-flash` 支援 Free Tier（免費）**（實際即時配額以 Google AI Studio 專案頁面為準，社群實測免費層級約 ~5 RPM / ~20 RPD / ~250K TPM）。
   - 搭配 SHA-256 內容雜湊快取後，平日呼叫量為 **0 次**、換季期亦僅個位數次，再加上預設 13 秒呼叫間隔，免費額度綽綽有餘；若未來遇 `429` 可透過 `GEMINI_MODEL=gemini-3.5-flash-lite` 退回高吞吐輕量模型。
   - 依 Gemini 3.6 規範移除棄用的 `temperature` 參數，改用 `system_instruction` 與 Pydantic JSON Schema 結構化輸出。

### 實作內容
- **Schema 與資料層**：
  - [cards.schema.json](data/schemas/cards.schema.json)：抽離 `definitions.cardRule` 並新增 `definitions.cardRuleset`；透過 `anyOf` 要求 `rulesets` 或舊版 `rules` 擇一。
  - [cards.json](data/cards.json)：11 張卡全數無損遷移至 `rulesets`（`2026-01-01` 起，並維持頂層 `validUntil` 與最大期別一致）。
  - [sources.schema.json](data/schemas/sources.schema.json) 與 [sources.json](data/sources.json)：建立 12 個純官方銀行／行動支付公告與活動發現來源（已過濾無關的申請書／個資／約定條款 PDF）。
  - [validate_data.py](scripts/validate_data.py)：加入 `sources.json` 驗證、`rulesets` 期別起迄檢查、期別內規則名稱唯一、同卡期別不得重疊、頂層 `validUntil` 一致性檢查。
- **前端查詢引擎與介面**：
  - [types.ts](src/types.ts) 與 [date.ts](src/utils/date.ts)：新增 `CardRuleset`、`getCardAllRules`、`resolveCardRuleset`（支援生效期別、下期預告清單、過期回退與未來限定判斷）。
  - [searchEngine.ts](src/engine/searchEngine.ts) 與 [App.tsx](src/App.tsx)：引擎比價、低消差額提示與排程預覽皆依 `today` 自動選取當期 ruleset。
  - [CardsView.tsx](src/components/CardsView.tsx)：顯示「已排入下期」與「尚未生效」徽章，多期別時提供 `[目前]`／`[預告]`／`[歷史]` 切換按鈕，搜尋涵蓋全期別。
  - [TopPickCard.tsx](src/components/search/TopPickCard.tsx) 與 [RunnerUpCard.tsx](src/components/search/RunnerUpCard.tsx)：過期警告改依當期解析結果判斷。
  - [searchEngine.test.ts](src/engine/searchEngine.test.ts) 與 [utils.test.ts](src/utils/utils.test.ts)：新增多期切換、排除項目隨期別變更、過期回退與預告測試。
- **抓取管線與自動化工作流**：
  - [update_cards.py](scripts/update_cards.py)：重寫為整合官方發現層、SHA-256 快取（`.cache/fetch_cache.json`）、`pypdf` PDF 解析、一般無頭 Playwright SPA fallback（無 stealth／無繞過）、Bot/WAF 防護偵測（Radware／HTTP 202 空白／403／CAPTCHA）、關鍵字段落擷取（50,000 字上限）、`gemini-3.6-flash` 差異補丁＋程式驗證 `evidence_quote` 原文核對。
  - [update-cards.yml](.github/workflows/update-cards.yml)：改為每日台灣時間 09:00 執行，加入 `.cache/fetch_cache.json` 與 Playwright Chromium 快取，並依情境自動建立／更新 PR 及三類 Issue（逾期／官方新公告／雲端遭擋來源）。
  - [run_local_update.ps1](scripts/run_local_update.ps1)：提供選用台灣本機輔助執行腳本。
  - [requirements.txt](scripts/requirements.txt)、[requirements-playwright.txt](scripts/requirements-playwright.txt)、[.gitignore](.gitignore)。

### 實測驗證紀錄
- `python scripts/validate_data.py`：通過（11 cards / 11 rulesets / 193 merchants / 15 campaigns / 4 brand groups / 12 official sources）。
- 更新器單元驗證（schema 產生、原文證據比對、Bot 防護偵測、段落擷取、`add_ruleset` 套用、幻覺證據攔截、期別重疊攔截）：全數通過。
- Live `--dry-run --use-playwright` 實測：
  - 卡片官方來源 **9/10 成功**（含全部 5 個聯邦 Vue SPA 頁面以一般 Playwright 渲染成功，富邦 J 卡完整擷取 44,218 字）；`C_AllMe.html` 回傳 HTTP 202 空白挑戰頁，已正確標記 `blocked`。
  - 官方公告發現層 **10/12 成功**（含街口支付 SPA）；中信登錄總覽（HTTP 202）與 icash Pay（Radware Bot Manager 重導）已正確標記 `blocked` 且不繞過。
- 前端 TypeScript／Vitest／Vite 建置：本機未安裝 Node.js，交由推送後 GitHub Actions `deploy.yml` 自動驗證與部署。

### 雲端實際執行與本機備援確認（2026-12-25 晚間）
- `6b83d25` 修正 `searchEngine.test.ts` 中 6 處 mock 卡片未清除繼承 `rulesets` 的問題後，`Deploy PWA to GitHub Pages` 建置與 36 項測試全數通過。
- 手動觸發 `Card Rules Update`（Run `51774076649`）成功並自動建立 Issue #2（官方公告發現層）與 Issue #3（雲端遭擋來源）。
- **雲端 vs 台灣本機可達性盤點**：
  - **台北富邦**（`omiyage.htm`、`all_card.htm`、`benefits.htm`、`cardpromote`）：雲端皆正常抓取。
  - **行動支付**（悠遊付、Pi 拍錢包、LINE Pay、街口支付 SPA、icash Pay）：雲端皆正常抓取（`icashpay.com.tw` 亦在雲端抓到公告連結）。
  - **中國信託**：`C_uniopen.html`、`C_LINEPay.html`、LINE Pay minisite 雲端皆正常；`C_AllMe.html` 與 `cc_service_register.html` 在**雲端與本機一般 Playwright 皆回 HTTP 202 `APP-1053`**，不繞過、採人工查閱。
  - **聯邦銀行（`card.ubot.com.tw`）**：雲端全數 `net::ERR_CONNECTION_REFUSED`（`cardDetail601` 雖因效期至 `2027-07-31` 未列入本次 `--only-due`，但同網域預期亦會被擋）；台灣本機一般 Playwright 全數正常抓取（含吉鶴卡 `116/1/1-116/6/30`）。
- **處置**：僅針對聯邦銀行建立 Windows 工作排程器任務 `CreditCardRewards-UBOT-Update`（每日 `09:10`，以 `powershell.exe -ExecutionPolicy Bypass -File ... -Banks "聯邦銀行" -LogToFile` 執行，不更改系統全域執行原則，輸出寫入 `.cache/local_update.log`）。

### 聯邦吉鶴卡 2027 上半年權益更新（2026-12-25 晚間）
- **盤點聯邦 5 張卡官網狀態**：
  - `cardDetail202`（吉鶴卡）：已公布 `116/1/1-116/6/30`（點擊「注意事項」取得完整條款；另 `activity.ubot.com.tw/2027JiHoCard/index.htm` 的彈窗內文尚留 115 年舊文案，故以 `cardDetail202` 116 年條款為準）。
  - `cardDetail201`（賴點卡）、`cardDetail203`（M 卡）、`cardDetail204`（綠卡）：官網仍顯示 `115` 年度（尚未更新 2027，`2027LaiDianCard/Mcard/GreenCard` 皆回 404）。
  - `cardDetail601`（LINE Bank 聯名卡）：效期原本即涵蓋 `115/8/1-116/7/31`。
- **更新內容**（排除新戶 4% 與 Apple Pay）：
  - `data/cards.json`：保留 2026 年度規則不動，為 `ubot-jihe` 新增 `2027-01-01 ～ 2027-06-30` 期別（含日本日幣 2.5%、國內嚴選日系名店 23 家合計 5%／排除第三方支付、國內 1%、其他海外 1%），並更新頂層 `validUntil` 為 `2027-06-30`。
  - `data/campaigns.json`：新增 5 項 2027 H1/Q1 活動（國內自扣登錄 1%、日本實體自扣登錄 1%、日本實體 Google Pay 滿 NT$100 登錄 2.5%、日本 11 大熱門商店免登錄 3%、國內累積滿 2 萬登錄 2%）。
  - `data/merchants.json`：新增 28 家日本 11 大熱門商店與國內嚴選日系名店（日本超商使用 `海外超商` 分類，避免誤觸台灣 `超商` 排除規則）。
  - `src/engine/searchEngine.test.ts`：新增吉鶴卡 2027 H1 切換回歸測試（日本 7-11 登錄 9%／未登錄 5.5%、LOPIA 6% 排除 LINE Pay）。

---

## 既有里程碑摘要（摘自 Git 歷程）
- **2026-12-16 (`a4202ea` / `66d648e`)**：UI/UX、查詢引擎、行事曆 `RRULE`、193 家店家完整收錄與 PWA 全面優化（含相對路徑與 `__proto__` 測試修正）。
- **2026-12-15 (`cfb81aa` / `fc355b7`)**：循環登錄活動跨期自動重設；效期驅動卡片更新、逾期提醒與過期徽章。
- **2026-12-13**：嚴格 JSON Schema、儲存安全清洗、`ErrorBoundary`、移除電子票證自動加值規則、實體／線上通路過濾與排程預覽。
- **2026-12-11**：完成 Phase 1～3 基礎架構、11 張卡片與品牌集團建檔、GitHub Pages 自動部署與查詢引擎回歸測試。
