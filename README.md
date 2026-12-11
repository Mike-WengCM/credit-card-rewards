# 個人信用卡回饋查詢 PWA（Credit Card Rewards）

專為個人使用、支援手機離線查詢的信用卡與行動支付回饋查詢 PWA，目標在結帳前 3 秒內找出回饋最高的刷卡／行動支付組合，並整合銀行活動登錄與行事曆提醒功能。

## 目錄結構

```text
.
├── ARCHITECTURE.md                  # 系統架構、查詢引擎與更新管線設計文件
├── data/
│   ├── cards.json                   # 11 張信用卡常駐回饋規則
│   ├── merchants.json               # 常用店家別名、分類與支付限制
│   ├── campaigns.json               # 銀行登錄活動與行動支付平台活動
│   └── schemas/                     # JSON Schema 定義檔（供前端與 AI 更新驗證）
│       ├── cards.schema.json
│       ├── merchants.schema.json
│       └── campaigns.schema.json
└── scripts/
    └── validate_data.py             # 資料格式與關聯一致性驗證腳本
```

## 支援範圍

- **信用卡（3 家銀行、11 張卡）**：中國信託（uniopen、LINE Pay VISA 無限、LINE Pay JCB 極緻、ALL ME）、台北富邦（富邦 J 卡、數位生活卡）、聯邦銀行（賴點卡、吉鶴卡、M 卡、LINE Bank 聯名卡、綠卡）。
- **行動支付（7 種）**：LINE Pay、Pi 拍錢包、街口支付、icash Pay、悠遊付、Google Pay、Samsung Pay（含實體卡與線上刷卡）。

## 資料驗證

```bash
python scripts/validate_data.py
```
