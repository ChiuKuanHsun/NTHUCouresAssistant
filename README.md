<!-- prettier-ignore -->
<div align="center">

<img src="./icons/icon128.png" alt="" align="center" height="96" />

# 清大選課助手

*在選課系統裡找全校的課、看擋修條件、查歷年成績*

**[安裝 → Chrome 線上應用程式商店](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel)**

[![版本](https://img.shields.io/chrome-web-store/v/amljcdhkpahlpbfniijlgknmdecajoel?style=flat-square&color=3d32a0&label=%E5%95%86%E5%BA%97%E7%89%88%E6%9C%AC)](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel)
[![使用者](https://img.shields.io/chrome-web-store/users/amljcdhkpahlpbfniijlgknmdecajoel?style=flat-square&color=3d32a0&label=%E4%BD%BF%E7%94%A8%E8%80%85)](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel)
[![評分](https://img.shields.io/chrome-web-store/rating/amljcdhkpahlpbfniijlgknmdecajoel?style=flat-square&color=ffc83d&label=%E8%A9%95%E5%88%86)](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel/reviews)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285f4?style=flat-square&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![JavaScript](https://img.shields.io/badge/JavaScript-%E5%85%8D%E7%B7%A8%E8%AD%AF-f7df1e?style=flat-square&logo=javascript&logoColor=black)](#開發)
[![授權](https://img.shields.io/badge/%E6%8E%88%E6%AC%8A-GPL--3.0-3d32a0?style=flat-square)](LICENSE)
[![支持開發](https://img.shields.io/badge/%E6%94%AF%E6%8C%81%E9%96%8B%E7%99%BC-ko--fi-ff5e5b?style=flat-square&logo=kofi&logoColor=white)](https://kuanhsun.pages.dev/support?lang=zh-TW)

[實際畫面](#實際畫面) • [功能](#功能) • [運作方式](#運作方式) • [開始使用](#開始使用) • [怎麼操作](#怎麼操作) • [常見問題](#常見問題)

繁體中文 · [English](README.en.md)

</div>

在清華大學選課系統裡加上找課、篩選和查資料的工具。圈出空堂就能列出全校在那個時段開的課，擋修條件和即時人數直接寫在課程列表上，選課時不用在好幾個網頁之間切換。

它**不會幫你選課或搶課**，加選還是由你自己按。

> [!TIP]
> 找課和搜尋大綱都是先下載公開資料，再**在你的電腦上比對**，你輸入的關鍵字不會送出去。

---

## 實際畫面

<!-- prettier-ignore -->
<div align="center">
  <img src="docs/screenshots/demo-zh.gif" alt="圈出空堂、搜尋大綱內容，再直接跳到那門課" width="800" />
</div>

圈出空堂 → 輸入關鍵字，連大綱內容一起搜尋 → 按「前往加選」，直接跳到那門課所在的系所和位置。

| <img src="docs/screenshots/list-zh.png" width="400"/> | <img src="docs/screenshots/filter-zh.png" width="400"/> |
|:-:|:-:|
| 擋修條件與即時人數 | 依時段篩選，避開已選的課 |
| <img src="docs/screenshots/ai-zh.png" width="400"/> | <img src="docs/screenshots/popup-zh.png" width="280"/> |
| AI 大綱統整 | 點工具列圖示就能看課表 |

> 畫面上的學生是虛構的，教師姓名已遮住，即時人數是模擬數字，AI 摘要是依真實大綱寫的示例。動畫剪掉了第一次搜尋大綱時的下載時間。

---

## 功能

**找課**

- **全校找課** — 時段、課名、教師、科號、開課單位可以任意組合，條件一改，結果就跟著更新
- **搜尋大綱內容** — 例如找大綱裡寫到「分組報告」的課，結果會列出關鍵字前後的文字
- **前往加選** — 自動切到開課系所，捲到那一列並標成黃色

**課程列表上直接看得到**

- **擋修條件** — 寫在限制欄上方，不用另外點開
- **標籤** — 停開、不可加簽
- **即時人數** — 已選上和待亂數的人數

**篩選**

- **隱藏衝堂** — 可以另外允許通識/體育或 X-Class 衝堂
- **多種條件** — 時段、排除早八、科號、課名、教師、校區、通識類別
- **保留條件** — 切換系所後，時段、校區等條件還在；科號、課名和教師會清空
- **系所選單可以打字搜尋** — 中文、英文或系所代碼都行

**查課程資料**

- **歷年成績** — 各學期的平均與標準差
- **歷年開課** — 108 學年度以來哪些學期開過、由誰授課
- **課程評價** — 到 Dcard、NTHU MODS、歐趴糖或 Google 搜尋
- **AI 大綱統整** — 把大綱整理成評分方式、作業與考試、教科書、AI 使用限制等重點，PDF 大綱也可以（需要自備 Gemini API key）
- **PDF 大綱預覽** — 直接在大綱頁上看，不用再點開檔案
- **教師信箱** — 直接顯示在大綱頁上

**課表與暫存**

- **暫存清單** — 先存起來，之後再決定，選課時可以直接從清單加選
- **志願課程（實驗功能）** — 拖曳或直接選號碼排好通識和體育的志願序，一次加選或只加其中一門，大綱也能直接點開。第 1 次選課期間還能改順序，確認後會自動退選再加回；其他階段不會退選任何課，只加選新的。**目前還不穩定，請只在第 1 次選課使用，做完記得核對已選清單**
- **課表** — 儲存後點工具列圖示就能看，不用登入校務系統
- **中英文介面** — 預設跟著瀏覽器語言，也可以自己切換
- **更新通知** — 更新後在面板上列出新功能和修正，按「知道了」就收起來，之後點版本號可以再看

---

## 運作方式

學校的選課系統也能查「某個時段有哪些課」，但它是把你點過的節次照順序接成一串字（例如
`W3W4`）再去比對，所以有不少限制。這裡改成把全校課程資料抓到瀏覽器裡自己比對：

| | 選課系統的時段查詢 | 全校找課 |
|---|---|---|
| 點選順序 | 先點 W4 再點 W3 就查不到 | 沒有影響 |
| 不相鄰的節次 | 查不到 | 可以一起選 |
| 點錯時段 | 不能取消 | 再點一次就取消 |
| 每次查詢 | 等 3～4 秒 | 立即更新 |
| 目前的課程清單 | 被查詢結果蓋掉 | 維持原樣 |

資料來自幾個不同的地方，最後都寫回同一個選課頁：

```
校方開放資料 ───────────► 全校課程的時間、教師、擋修、停開
課務組課程查詢平台 ─────► 大綱全文、歷年開課紀錄
校務資訊系統 ───────────► 即時人數、歷年成績（沿用你已經登入的狀態）
         │
         ▼
   在你的瀏覽器裡比對 ──► 結果寫回選課頁
         │
         ▼
   只有按下「AI 統整」時 ─► 把那一門課的大綱送到 Gemini
```

每個來源各自獨立。其中一個連不上時，只有對應的功能會停用，選課頁本身和其他功能照常運作。

---

## 開始使用

從 [Chrome 線上應用程式商店](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel)
安裝，再照平常的方式進入選課系統，頁面上就會出現「NTHU COURSE ASSISTANT」面板。加選系統和預排系統都能用。

<details>
<summary><b>手動載入</b></summary>

```bash
git clone https://github.com/ChiuKuanHsun/NTHUCouresAssistant.git
```

1. 開啟 `chrome://extensions`，打開右上角的「開發人員模式」
2. 按「載入未封裝項目」，選擇剛才下載的資料夾
3. 重新整理選課頁

已經裝了商店版的話，先把它停用，否則面板會出現兩份。

</details>

### 啟用 AI 大綱統整

這項功能是選用的，沒有設定也不影響其他功能。

1. 到 [Google AI Studio](https://aistudio.google.com/apikey) 建立 API key，可以免費申請
2. 在選課頁的「偏好設定」貼上

預設使用 `gemini-3.5-flash-lite`，可以在同一個地方換成其他模型。看過的摘要會存在你的電腦裡 30 天，重看同一門課不會再用掉額度。

---

## 怎麼操作

| 操作 | 結果 |
|---|---|
| 點右下角的**放大鏡** | 開啟全校找課 |
| 在時間格上**點選或拖曳** | 選取時段；從已選的格子開始拖曳則是取消 |
| 找課結果的**前往加選** | 切到那個系所，捲到那門課 |
| 課名旁的**三個小圖示** | AI 大綱統整、歷年成績、搜尋評價 |
| 每列的**書籤** | 加入暫存清單 |
| 暫存清單的**志願課程** | 拖曳或選號碼排志願序，再按「一鍵加選」，或按某一門的「加選」（只在加選系統出現） |
| 面板上的**更新即時人數** | 抓取這個系所每門課目前的人數 |
| 面板上的**儲存課表至擴充功能** | 之後點工具列圖示就能查看 |

時段篩選有三種模式：

- **一般** — 有任何一節落在你選的時段就顯示
- **嚴格** — 上課時間和你選的完全相同才顯示
- **反向** — 所有上課時間都在你選的範圍內才顯示，適合用來圈空堂

常用的設定，例如一律隱藏衝堂、一律排除南大校區，可以在「偏好設定」裡設成預設值。

---

## 常見問題

**會幫我自動選課或搶課嗎？**
不會。加選、退選都要你自己按，它不會定時或自動送出。志願課程的「一鍵加選」也是按下之後才依序送出，需要退選重加的課會先列出來讓你確認，而且只有學校頁面顯示「第 1 次選課」時才能用，讀不到階段就不會退選。

**會拿到我的帳號密碼嗎？**
不會。它在你登入之後的頁面上運作，不處理登入，也沒有自己的伺服器。詳見[隱私](#隱私)。

**為什麼有些課在全校找課裡找不到？**
停開的課，以及華語中心等不在校方開放資料裡的課不會列出。用時段查詢時，沒有寫上課時間的課也不會出現。

**第一次搜尋大綱為什麼要等一下？**
要先下載這個學期的大綱全文，大約 4 MB。之後就不用再等。

**搜尋「AI」為什麼跑出一堆不相關的課？**
學校的大綱範本本來就有「AI 使用規則」這一欄。改用「人工智慧」會準很多。

**擋修條件和學校寫的不一樣怎麼辦？**
以校務資訊系統為準，並歡迎[回報](https://github.com/ChiuKuanHsun/NTHUCouresAssistant/issues)是哪一門課。

---

## 隱私

- 不收集帳號、密碼或個人資料，開發者不會收到任何使用資料
- 暫存清單、AI 摘要和 API key 只存在你的電腦
- 課表和偏好設定透過 Chrome 同步功能存在你自己的 Google 帳號
- 只有使用 AI 大綱統整時，那門課的大綱才會用你自己的 API key 送到 Google Gemini
- 擴充功能只要求 `storage` 權限，以及選課系統、示範頁和 Gemini API 這三個網站的存取權

---

## 資料來源

| 來源 | 用在哪裡 |
|---|---|
| 清華大學開放資料（`open_course_data.json`） | 全校課程、擋修、停開與不可加簽 |
| [課務組全校課程探索與查詢平台](https://curricul.site.nthu.edu.tw/p/404-1208-318709.php) | 大綱全文、108 學年度以來的開課紀錄 |
| 清華大學校務資訊系統 | 即時人數、歷年成績、課程大綱 |
| [Google Gemini API](https://ai.google.dev/) | AI 大綱統整 |

---

## 開發

原生 JavaScript，沒有框架，也不用編譯。改完程式後，在 `chrome://extensions` 按重新載入，再重新整理選課頁就會生效。

| 檔案 | 內容 |
|---|---|
| `scripts/content.js` | 進入點，把各個模組接到選課頁上 |
| `scripts/courseFinder.js` | 全校找課 |
| `scripts/filter.js`、`filterState.js` | 篩選邏輯，以及切換系所後還原條件 |
| `scripts/openData.js`、`courseArchive.js` | 讀取開放資料與課務組平台 |
| `scripts/parser.js` | 解析選課頁的 HTML、時間代碼與即時人數 |
| `scripts/gradeStats.js` | 歷年成績 |
| `scripts/syllabusAI.js`、`background.js` | AI 大綱統整與 Gemini 請求 |
| `scripts/ui.js`、`modal.js` | 面板、按鈕與視窗 |
| `scripts/i18n.js`、`locales/en.js` | 中英文介面 |
| `scripts/releaseNotes.js` | 更新通知，發新版時要加一筆 |
| `popup/` | 工具列的課表與設定 |
| `store/` | 商店頁的文案與圖片，不會打包進擴充功能 |

歡迎開 issue 或送 pull request。動手之前有兩件事值得先知道：

- **介面文字要用 `t()` 包起來。** 程式裡直接寫中文，英文加在 `scripts/locales/en.js`，以中文原文當 key。漏翻的字串會顯示中文，不會變成空白。
- **選課頁的 HTML 沒有承諾不變。** 解析失敗時要讓原本的頁面照常能用，不要擋住使用者選課。

回報問題時，請附上系所、科號，以及用的是加選系統還是預排系統。截圖前記得遮掉學號和姓名，也不要貼出選課頁的網址，網址裡有你的登入憑證。

---

## 免責聲明

這是個人開發的專案，不是清華大學的官方產品。課程資訊、擋修條件與選課結果，都以校務資訊系統為準。

---

## 授權

[GPL-3.0](LICENSE) · Copyright © 2025–2026 KuanHsun

工具列視窗的齒輪圖示來自 [Lucide](https://lucide.dev)，採用 ISC License。

---

## 支持開發

清大選課助手免費、開源，也沒有廣告。如果它幫你省了一點時間，可以請我喝杯咖啡。

<!-- prettier-ignore -->
<div align="center">
  <a href="https://kuanhsun.pages.dev/support?lang=zh-TW" title="前往贊助頁面">
    <img src="docs/support.jpg" alt="Support KuanHsun" width="520" />
  </a>
</div>
