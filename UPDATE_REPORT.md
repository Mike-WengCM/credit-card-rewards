# 信用卡權益自動比對報告（2026-12-11）

## 效期提醒
- ⏳ `ctbc-uniopen` (中國信託 uniopen 聯名卡): 將於 `2026-12-31` 到期（剩 20 天）
- ⏳ `ctbc-linepay-visa` (中國信託 LINE Pay 聯名卡（VISA 無限卡）): 將於 `2026-12-31` 到期（剩 20 天）
- ⏳ `ctbc-linepay-jcb` (中國信託 LINE Pay 聯名卡（JCB 極緻卡）): 將於 `2026-12-31` 到期（剩 20 天）
- ⏳ `ctbc-allme` (中國信託 ALL ME 聯名卡): 將於 `2026-12-31` 到期（剩 20 天）
- ⏳ `fubon-j` (台北富邦 富邦 J 卡): 將於 `2026-12-31` 到期（剩 20 天）
- ⏳ `fubon-digital` (台北富邦 富邦數位生活卡): 將於 `2026-12-31` 到期（剩 20 天）
- ⏳ `ubot-laidian` (聯邦銀行 聯邦賴點卡): 將於 `2026-12-31` 到期（剩 20 天）
- ⏳ `ubot-jihe` (聯邦銀行 聯邦吉鶴卡): 將於 `2026-12-31` 到期（剩 20 天）
- ⏳ `ubot-m` (聯邦銀行 聯邦 M 卡（幸福 M 卡）): 將於 `2026-12-31` 到期（剩 20 天）
- ⏳ `ubot-green` (聯邦銀行 聯邦綠卡): 將於 `2026-12-31` 到期（剩 20 天）

## AI 比對變更摘要
## 變更摘要

- **中國信託 (ctbc-uniopen, ctbc-linepay-visa, ctbc-linepay-jcb, ctbc-allme)**: 官網抓取內容為空，依規則保持現有規則不變，並標註需人工複查。
- **台北富邦 (fubon-j)**: 官網內容確認 2026 年底前權益與新戶活動，常駐權益未變動，維持現狀。
- **台北富邦 (fubon-digital)**: 維持已停發狀態不變。
- **聯邦銀行 (ubot-laidian, ubot-jihe, ubot-m, ubot-linebank, ubot-green)**: 官網抓取發生連線拒絕錯誤（Connection refused），依規則保持各卡現有規則不變，並標註需人工複查。

## 官網來源抓取狀態
- ❌ https://card.ubot.com.tw/（失敗：<urlopen error [Errno 111] Connection refused>）
- ✅ `202` https://www.ctbcbank.com/twrbo/zh_tw/cc_index/cc_product/cc_introduction_index/allme.html（擷取 0 字）
- ✅ `202` https://www.ctbcbank.com/twrbo/zh_tw/cc_index/cc_product/cc_introduction_index/linepay.html（擷取 0 字）
- ✅ `202` https://www.ctbcbank.com/twrbo/zh_tw/cc_index/cc_product/cc_introduction_index/uniopen.html（擷取 0 字）
- ✅ `200` https://www.fubon.com/banking/personal/credit_card/all_card/all_card.htm（擷取 6609 字）
- ✅ `200` https://www.fubon.com/banking/personal/credit_card/all_card/omiyage/omiyage.htm（擷取 12000 字）
