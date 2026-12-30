# 商店頁面內容

後台要填的東西都在這裡，直接複製貼上。打包 ZIP 時不要把 `store/` 放進去。

## 繁體中文

### 名稱（來自 `_locales/zh_TW`，上傳套件後自動帶入）

清大選課助手 NTHU Course Selection Assistant

### 簡短說明（同上，自動帶入）

在清華大學選課系統裡依時段、課名、教師或大綱內容找全校的課，並顯示擋修條件、即時人數、歷年成績與課程評價。

### 詳細說明

```
清大選課助手在清華大學選課系統裡加上找課、篩選和查資料的工具，選課時不用在好幾個網頁之間來回切換。介面有中文和英文。

【全校找課】
按右下角的放大鏡，在時間格上點選或拖曳你的空堂，就會列出全校在那個時段開的課。
也可以輸入課名、教師或科號，挑開課單位，或搜尋課程大綱的內容，例如「分組報告」。
找到之後按「前往加選」，會直接跳到選課頁裡那門課的位置。

【課程列表直接看得到】
• 擋修條件：寫在限制欄上方，不用另外點開
• 停開、不可加簽的標籤
• 即時人數：已選上和待亂數的人數

【篩選】
• 隱藏和已選課程衝堂的課，可以另外允許通識/體育或 X-Class 衝堂
• 依時段、科號、課名、教師、校區、通識類別篩選，也可以排除早八
• 切換系所後，時段、校區等條件會保留，科號、課名和教師會清空

【查課程資料】
• 歷年成績的平均與標準差
• 108 學年度以來開過哪些學期、由誰授課
• 到 Dcard、NTHU MODS、歐趴糖或 Google 搜尋評價
• AI 大綱統整：把大綱整理成評分方式、作業與考試、AI 使用限制等重點（需要自備 Google Gemini API key，可免費申請）

【課表與暫存清單】
• 把想選的課加入暫存清單，之後再決定
• 志願課程（實驗功能）：拖曳或直接選號碼排好通識和體育的志願序，可以一次加選，也可以只加其中一門。第 1 次選課期間可以改順序，確認後會退選再加回；其他階段不會退選任何課。目前還不穩定，請只在第 1 次選課使用，做完請核對已選清單
• 儲存課表後，點工具列圖示就能查看，不用登入校務系統

【隱私】
• 不收集你的帳號、密碼或個人資料，開發者不會收到任何使用資料。
• 暫存清單和 API key 只存在你的電腦。課表和偏好設定會透過 Chrome 同步功能存到你自己的 Google 帳號。
• 只有使用 AI 大綱統整時，那門課的大綱才會用你自己的 API key 送到 Google Gemini。
• 搜尋大綱時會先下載課程資料，比對在你的電腦上進行，關鍵字不會送出。

課程資料來自清華大學的公開資料與課務組課程查詢平台。本擴充功能由個人開發，並非清華大學官方產品，選課結果請以校務資訊系統為準。

【更新紀錄】
v1.5.2：新增「排除早八」篩選，隱藏有第 1 節（08:00）的課；「允許通識衝堂」改成「允許通識/體育衝堂」，體育課的頁面也能用。
v1.5.1：大綱是 PDF 的課，打開大綱頁就能直接看到內容，不用再點開檔案；換到別的系所或清單時，科號、課名和教師的篩選會自動清空。
v1.5.0：新增志願課程（實驗功能），可以拖曳或選號碼排志願序，一次加選或逐門加選；放大通識、體育課的志願序欄位和加選按鈕；更新後會在面板上列出這次改了什麼。
v1.4.1：修正在預排系統加入書籤的課程，到正式選課時無法從暫存清單直接加選；需要志願序的課會提示填寫。
v1.4.0：新增全校找課、大綱內容搜尋、英文介面；擋修條件直接顯示在課程列表；新增停開與不可加簽標籤、歷年開課紀錄；切換系所後保留篩選條件；開課系所選單可以打字搜尋。
v1.3.0：新增 AI 大綱統整；大綱頁顯示教授信箱。
v1.2.0：可拖曳選擇時段；新增歷年成績分佈查詢。
v1.1.0：新增通識類別篩選。
v1.0.0：首次發布。
```

## English

### Name (from `_locales/en`)

NTHU Course Selection Assistant 清大選課助手

### Short description

Find NTHU courses by time, title, instructor or syllabus, with prerequisites, live counts, past grades and reviews on the page.

### Detailed description

```
NTHU Course Selection Assistant adds course search, filters and course information to the National Tsing Hua University course selection system, so you don't have to switch between several websites while you choose courses. The interface is available in English and Traditional Chinese.

COURSE FINDER
Click the magnifying glass at the bottom right, then click or drag over your free periods to list every course offered at those times.
You can also type a title, instructor or course number, pick a department, or search the text of course syllabi.
"Go to course" takes you straight to that course on the selection page.

SHOWN IN THE COURSE LIST
• Prerequisites, written out above the course limits
• Labels for cancelled courses and courses with no extra selection
• Live counts: students enrolled and students waiting for the lottery

FILTERS
• Hide courses that conflict with your timetable, with exceptions for GE/PE or X-Class courses
• Filter by time, course number, title, instructor, campus and GE category, or leave out 8 a.m. classes
• Time, campus and other filters stay in place when you switch departments; course number, title and instructor are cleared

COURSE INFORMATION
• Average grade and standard deviation from past semesters
• Semesters each course was offered since Fall 2019, and who taught it
• Review searches on Dcard, NTHU MODS, Opass and Google
• AI syllabus summary: grading, assignments, exams and AI policy at a glance (requires your own Google Gemini API key, which is free to create)

TIMETABLE AND SAVED COURSES
• Save courses you are considering and decide later
• Courses by priority (experimental): drag GE and PE courses into order or pick a number for each, then add them all with one press or one at a time. During the 1st Selection you can also change the order, which drops and re-adds them after you confirm. No course is dropped in any other stage. This feature is not stable yet: use it only during the 1st Selection and check your enrolled list afterwards
• Save your timetable and open it from the toolbar without logging in

PRIVACY
• Your account, password and personal data are not collected, and the developer receives no usage data.
• Saved courses and your API key stay on your computer. Your timetable and preferences are stored in your own Google account through Chrome sync.
• A syllabus is sent to Google Gemini only when you use the AI summary, with your own API key.
• Syllabus search downloads the course data first and runs on your computer. Your search terms are not sent anywhere.

Course data comes from National Tsing Hua University's open data and the Division of Curriculum course search. This extension is developed independently and is not an official NTHU product. Please rely on the Academic Information System for your final results.

WHAT'S NEW
v1.5.2: Added a filter that hides 8 a.m. classes. “Allow GE conflicts” is now “Allow GE/PE conflicts” and works on PE course pages too.
v1.5.1: PDF syllabi now show right on the syllabus page, so you don't have to open the file. Course number, title and instructor filters are now cleared when you switch to another course list.
v1.5.0: Added courses by priority (experimental): drag GE and PE courses into order or pick a number for each, then add them all at once or one at a time. The priority box and Add button in the course list are larger. The panel now lists what changed after an update.
v1.4.1: Fixed courses bookmarked during pre-selection that could not be added from the saved list once enrollment opened. Courses that need a priority now ask for one.
v1.4.0: Course finder, syllabus search and English interface. Prerequisites are shown in the course list. Added labels for cancelled courses, past offerings, filters that stay when you switch departments, and a searchable department menu.
```

## 圖片

| 用途 | 尺寸 | 檔案 |
|---|---|---|
| 小型宣傳圖塊 | 440×280 | `store/promo-small-440x280.png` |
| 跑馬燈宣傳圖塊 | 1400×560 | `store/promo-marquee-1400x560.png` |
| 中文螢幕截圖 | 1280×800 | `store/zh-TW/` 1 到 5 |
| 英文螢幕截圖 | 1280×800 | `store/en/` 1 到 5 |

## 權限說明

| 權限 | 理由 |
|---|---|
| `storage` | 儲存使用者的偏好設定、暫存課程清單、課表、AI 摘要與 API key。 |
| `https://www.ccxp.nthu.edu.tw/ccxp/*` | 清華大學選課系統。在頁面上顯示篩選工具，並讀取課程列表、即時人數、歷年成績與大綱。 |
| `https://nthucourseselectiontemplate.pages.dev/*` | 開發者自己的示範頁，沒有清大帳號的人可以在上面試用同樣的功能。 |
| `https://generativelanguage.googleapis.com/*` | 使用者按下 AI 大綱統整時，用使用者自己的 API key 把該門課的大綱送到 Google Gemini。 |

單一用途：協助清華大學學生在選課系統裡尋找、篩選與比較課程。
