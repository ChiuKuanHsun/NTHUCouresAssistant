// scripts/parser.js
// 負責從 HTML 頁面解析資料

const NthuCourseParser = {
    // 解析時間代碼 (e.g., "M7M8R6")
    parseTimeCode(timeCode) {
        const dayMap = { 'M': 1, 'T': 2, 'W': 3, 'R': 4, 'F': 5, 'S': 6, 'U': 7 };
        const slots = [];
        // 處理 T1T2F1F2 這種格式
        const regex = /([MTRFWSU])([1-9a-dn])/g;
        let match;
        while ((match = regex.exec(timeCode)) !== null) {
            slots.push({ day: dayMap[match[1]], slot: match[2] });
        }
        return slots;
    },

    // 體育課的科號，開課單位是 PE、PE1（大一體育）、PE3（校隊）
    isPeCourse(id) {
        return /^\d{5}PE/.test(this.normalizeCourseId(id));
    },

    // 依教室判斷校區：教室含 Nanda 字樣者屬南大校區，其餘一律視為校本部
    parseCampus(room) {
        return /nanda/i.test(room) ? 'nanda' : 'main';
    },

    // 解析單個課程行 (row)
    parseCourseRow(row, columnIndexes) {
        // 確保所有必要的索引都存在
        const requiredIndexes = ['id', 'name', 'credit', 'time', 'room', 'teacher', 'restrictions'];
        for (const key of requiredIndexes) {
            if (columnIndexes[key] === undefined) {
                console.warn(`解析課程行失敗：找不到 '${key}' 欄位的索引。`);
                return null;
            }
        }
        
        if (row.cells.length < requiredIndexes.length) return null;

        const courseTitleCellText = row.cells[columnIndexes.name].innerText;
        const restrictionsText = row.cells[columnIndexes.restrictions].innerText;

        const isGeCourse = courseTitleCellText.includes('通識') || 
                            courseTitleCellText.includes('GE course');
                             
        const isXClass = restrictionsText.toUpperCase().includes('X-CLASS');

        // Extract GE Category
        let geCategory = null;
        if (courseTitleCellText.includes('核心通識')) {
             // Extract number 1-6
             const match = courseTitleCellText.match(/核心通識\s*(\d)/);
             if (match) {
                 geCategory = `核心通識${match[1]}`;
             } else if (courseTitleCellText.includes('Core GE courses')) {
                 // Fallback to English if Chinese parsing fails but English is present
                 const matchEn = courseTitleCellText.match(/Core GE courses\s*(\d)/);
                 if (matchEn) {
                     geCategory = `核心通識${matchEn[1]}`;
                 }
             }
        } else if (courseTitleCellText.includes('自然科學領域') || courseTitleCellText.includes('Natural')) {
            geCategory = '自然科學領域';
        } else if (courseTitleCellText.includes('社會科學領域') || courseTitleCellText.includes('Social')) {
            geCategory = '社會科學領域';
        } else if (courseTitleCellText.includes('人文學領域') || courseTitleCellText.includes('Humanities')) {
            geCategory = '人文學領域';
        }

        let syllabusActionArgs = null;

        const syllabusButton = row.cells[row.cells.length - 1].querySelector('input[type="button"][value*="Syllabus"]');
        const geInput = row.cells[0].querySelector('input[type="text"]');

        if (syllabusButton) {
            const onclickAttr = syllabusButton.getAttribute('onclick');
            const matches = onclickAttr.match(/syllabus\((.*?)\)/);
            if (matches && matches[1]) {
                syllabusActionArgs = matches[1].split(',').slice(1).map(arg => arg.trim().replace(/^['"]|['"]$/g, ''));
            }
        }

        const room = row.cells[columnIndexes.room].innerText.trim();

        return {
            id: row.cells[columnIndexes.id].innerText.trim(),
            // 停開的課會在課名後面緊接紅字「停開」，留著會讓成績、評價查詢都找不到
            name: courseTitleCellText.split('\n')[0].trim().replace(/停開$/, ''),
            nameEn: courseTitleCellText.split('\n')[1]?.trim() || '',
            credit: row.cells[columnIndexes.credit].innerText.trim(),
            time: this.parseTimeCode(row.cells[columnIndexes.time].innerText.trim()), 
            room: room,
            campus: this.parseCampus(room),
            teacher: row.cells[columnIndexes.teacher].innerText.trim(),
            isGe: isGeCourse,
            geCategory: geCategory,
            isXClass: isXClass,
            syllabusActionArgs: syllabusActionArgs,
            isGeInput: !!geInput, // 標記這是否為一個需要填志願序的通識課
            element: row,
            restrictionsCell: row.cells[columnIndexes.restrictions]
        };
    },

    /**
     * 【已修改】解析可加選的課程總表，現在會先動態定位欄位。
     * @param {HTMLTableElement} table - 課程的 <table> 元素。
     * @returns {Array<Object|null>} - 課程物件陣列。
     */
    parseCourseTable(table) {
        // --- 【核心修改】動態尋找欄位索引 ---
        const headerCells = table.querySelectorAll('thead tr td');
        const columnIndexes = {};
        headerCells.forEach((cell, index) => {
            const cellText = cell.innerText;
            if (cellText.includes('科號')) columnIndexes.id = index;
            else if (cellText.includes('科目名稱')) columnIndexes.name = index;
            else if (cellText.includes('學分')) columnIndexes.credit = index;
            else if (cellText.includes('時間')) columnIndexes.time = index;
            else if (cellText.includes('教室')) columnIndexes.room = index;
            else if (cellText.includes('教師')) columnIndexes.teacher = index;
            else if (cellText.includes('限制')) columnIndexes.restrictions = index;
        });

        const courses = [];
        const rows = table.querySelectorAll('tbody tr');
        rows.forEach(row => {
            // 檢查是否是有效的課程行
            if (row.cells.length > 1 && (row.querySelector('input[type="button"]') || row.querySelector('input[type="text"]'))) {
                const course = this.parseCourseRow(row, columnIndexes);
                courses.push(course); // 即使是 null 也推入以保持索引對應
            } else {
                courses.push(null); 
            }
        });
        return courses;
    },

    // 把科號正規化成可比對的形式（兩張表的空白數量不一致，例如 "11510GE 168200"）
    normalizeCourseId(id) {
        return (id || '').replace(/\s+/g, '');
    },

    /**
     * 解析已選上／已預排的課程列表 (mainFrame)
     * @param {Document} mainFrameDoc - mainFrame 的 document
     * @param {Set<string>} geCourseIds - 待選表中已知為通識課的科號（已正規化）。
     *        預排系統 (JH761005) 的課名欄只有中文課名，不像加選系統 (JH713005)
     *        會附上「核心通識」「GE course」類別標籤，光看文字永遠判不出是通識，
     *        所以額外拿待選表的科號來比對。
     * @param {Set<string>} xClassCourseIds - 已知為 X-Class 的科號（已正規化）。
     *        預排系統沒有「備註」欄，只能靠這份清單判斷。
     */
    parseEnrolledCourses(mainFrameDoc, geCourseIds, xClassCourseIds) {
        const enrolledTable = mainFrameDoc.getElementById('T1');
        if (!enrolledTable) return [];

        // 動態定位欄位：預排系統只有 9 欄且沒有「備註」，加選系統有 11 欄，
        // 寫死索引會在其中一邊抓錯欄位
        const columnIndexes = {};
        enrolledTable.querySelectorAll('thead tr td, thead tr th').forEach((cell, index) => {
            const cellText = cell.innerText;
            if (cellText.includes('科號')) columnIndexes.id = index;
            else if (cellText.includes('科目名稱')) columnIndexes.name = index;
            else if (cellText.includes('時間')) columnIndexes.time = index;
            else if (cellText.includes('備註')) columnIndexes.note = index;
        });

        // 找不到表頭時退回舊版的固定位置，至少不比原本差
        if (columnIndexes.id === undefined) columnIndexes.id = 1;
        if (columnIndexes.name === undefined) columnIndexes.name = 2;
        if (columnIndexes.time === undefined) columnIndexes.time = 4;

        const minCells = Math.max(columnIndexes.id, columnIndexes.name, columnIndexes.time);
        const enrolledCourses = [];
        const rows = enrolledTable.querySelectorAll('tbody tr');
        rows.forEach(row => {
            // 檢查是否為有效的課程行
            if (row.cells.length > minCells && row.cells[columnIndexes.id].innerText.trim()) {
                const courseId = row.cells[columnIndexes.id].innerText.trim();
                const timeString = row.cells[columnIndexes.time].innerText.trim();
                const courseTitleCellText = row.cells[columnIndexes.name].innerText.trim();

                // 先看課名欄的類別標籤（加選系統有），沒有就拿待選表的科號比對（預排系統）
                const isGeCourse = courseTitleCellText.includes('GE course') ||
                                   courseTitleCellText.includes('通識') ||
                                   (!!geCourseIds && geCourseIds.has(this.normalizeCourseId(courseId)));

                // 先看備註欄（加選系統有），再比對開放資料的 X-Class 科號
                const noteCell = columnIndexes.note === undefined ? null : row.cells[columnIndexes.note];
                const isXClass = (!!noteCell && noteCell.innerText.toUpperCase().includes('X-CLASS')) ||
                                 (!!xClassCourseIds && xClassCourseIds.has(this.normalizeCourseId(courseId)));

                enrolledCourses.push({
                    id: courseId,
                    name: courseTitleCellText.split('\n')[0].trim(),
                    nameEn: courseTitleCellText.split('\n')[1]?.trim() || '',
                    time: this.parseTimeCode(timeString),
                    isGe: isGeCourse,
                    isXClass: isXClass
                });
            }
        });
        return enrolledCourses;
    },
    /**
     * 解析加選系統的已選清單 (JH713005)，包含志願序與退選按鈕的內容。
     * 傳進來的可能是沒有顯示出來的文件，innerText 不會有換行，所以不靠換行切欄位。
     * @param {Document} doc
     * @returns {Array<{id: string, number: number|null, pending: boolean, quit: Object|null, course: Object}>}
     *          id 是正規化後的科號；pending 代表還在等亂數；number 是志願序，沒有的為 null；
     *          quit 是退選要送出的 {action, fields}；course 可以直接放進暫存清單
     */
    parseEnrolledPriorities(doc) {
        const table = doc.getElementById('T1');
        if (!table) return [];
        const columns = {};
        const names = { 科號: 'id', 科目名稱: 'name', 學分: 'credit', 時間: 'time', 教師: 'teacher', 加選方式: 'method', 備註: 'note' };
        table.querySelectorAll('thead tr td, thead tr th').forEach((cell, index) => {
            const key = Object.keys(names).find(name => cell.textContent.includes(name));
            if (key) columns[names[key]] = index;
        });
        if (columns.id === undefined) return [];

        const textOf = (row, key) => (row.cells[columns[key]]?.textContent || '').replace(/\s+/g, ' ').trim();
        return [...table.querySelectorAll('tbody tr')].flatMap(row => {
            const id = this.normalizeCourseId(textOf(row, 'id'));
            if (!id) return [];
            // 備註欄開頭是「通2」「體3」，後面可能還接「Offered in English」等說明
            const note = textOf(row, 'note').match(/^[通體]\s*(\d{1,2})(?!\d)/);
            const onclick = row.querySelector('input[type="button"]')?.getAttribute('onclick') || '';
            const fields = Object.fromEntries([...onclick.matchAll(/form\.(\w+)\.value\s*=\s*(["'])(.*?)\2/g)]
                .map(match => [match[1], match[3]]));
            const nameCell = row.cells[columns.name];
            const rawId = fields.c_key || textOf(row, 'id');
            return [{
                id,
                number: note ? Number(note[1]) : null,
                pending: /未亂數/.test(textOf(row, 'method')),
                quit: fields.c_key ? { action: doc.forms.form1?.getAttribute('action') || 'JH713005.php', fields } : null,
                course: {
                    id: rawId.replace(/\s+/g, ' '),
                    name: (nameCell?.querySelector('[id^="name_ch"]')?.textContent || textOf(row, 'name')).trim(),
                    nameEn: (nameCell?.querySelector('[id^="name_en"]')?.textContent || '').trim(),
                    teacher: textOf(row, 'teacher'),
                    credit: textOf(row, 'credit'),
                    time: this.parseTimeCode(textOf(row, 'time')),
                    syllabusActionArgs: [rawId],
                    needsPriority: !!note
                }
            }];
        });
    },

    /**
     * 讀出選課說明頁 (JH713002) 寫的目前階段，例如
     * 「目前進行階段為：第１次選課　(115年12月28日～115年12月30日) Current Session: 1st Selection」。
     *
     * 同一頁下方的時程表永遠列著每個階段的名稱，所以只能認「目前進行階段為」後面那一段。
     * 這個結果會決定能不能退選，讀到的和預期有任何不同都當作讀不到。
     *
     * @param {Document} doc
     * @returns {{name: string, english: string, start: number, end: number}|null}
     *          name 已轉成半形（「第1次選課」）；start、end 是西元 YYYYMMDD
     */
    parseSelectionStage(doc) {
        const text = (doc.body?.textContent || '').normalize('NFKC').replace(/\s+/g, ' ');
        const parts = text.split('目前進行階段為');
        if (parts.length !== 2) return null;
        const match = parts[1].match(
            /^ ?: ?([^()]{1,30}?) ?\((\d{3})年(\d{1,2})月(\d{1,2})日 ?~ ?(\d{3})年(\d{1,2})月(\d{1,2})日\) ?(?:Current Session: ?([^(]{1,40}))?/);
        if (!match) return null;
        const toDate = (year, month, day) => (Number(year) + 1911) * 10000 + Number(month) * 100 + Number(day);
        return {
            name: match[1],
            english: (match[8] || '').trim(),
            start: toDate(match[2], match[3], match[4]),
            end: toDate(match[5], match[6], match[7])
        };
    },

    /**
     * 讀出一份課程清單裡每門課的加選按鈕。
     * @param {Document} root - 目前頁面，或 fetchDeptDocument 抓回來的清單
     * @returns {Map<string, {args: string[], mode: string|undefined, priorityRange: number[]|null}>}
     *          鍵為正規化後的科號。args 是 checks() 的參數（預排系統 1 個、加選系統 11 個）；
     *          mode 是清單種類（「總錄」「必選修」），checks() 和伺服器都會看它；
     *          priorityRange 是志願序的範圍，不用填志願序的課為 null。
     */
    parseAddActions(root) {
        const mode = root.querySelector('input[name="chks"]')?.value;
        const actions = new Map();
        root.querySelectorAll('#T1 tbody input[type="button"]').forEach(button => {
            const call = (button.getAttribute('onclick') || '').split(/\bchecks\(/)[1];
            if (!call) return;
            // 只取引號裡的內容，不用逗號切：參數本身可能含逗號或括號
            const args = [...call.matchAll(/'([^']*)'|"([^"]*)"/g)].map(match => match[1] ?? match[2]);
            if (!args[0]) return;

            const priorityInput = button.closest('td').querySelector('input[type="text"]');
            // 範圍寫在輸入框的預設文字裡，例如「志願序Priority(1~20)」
            const range = priorityInput && (priorityInput.getAttribute('value') || '').match(/(\d+)\s*~\s*(\d+)/);
            actions.set(this.normalizeCourseId(args[0]), {
                args,
                mode,
                priorityRange: priorityInput ? (range ? [Number(range[1]), Number(range[2])] : [1, 99]) : null
            });
        });
        return actions;
    },

    /**
     * 送出鈕的 onclick 會先把 toChk 設成查詢模式、再改寫 action 才送出表單。
     * 只帶 new_dept 而沒有 toChk，伺服器會原封不動回傳目前系所的清單。
     * 這裡把那個值從 onclick 讀出來，加選與預排系統若有差異也不必改程式碼。
     *
     * 要挑和系所選單同一格的那顆：加選系統還有「Courses offered in English」和必選修的按鈕，
     * 前者排在最前面，拿錯的話不管選哪個系所，回來的都是全校英語授課的清單。
     */
    readDeptQueryFlag(deptSelect) {
        const readFlag = (scope) => {
            for (const button of scope?.querySelectorAll('input[type="button"]') || []) {
                const match = (button.getAttribute('onclick') || '').match(/toChk\.value\s*=\s*['"]([^'"]*)['"]/);
                if (match) return match[1];
            }
            return null;
        };
        return readFlag(deptSelect.closest('td')) ?? '1'; // 後備值：實測兩個系統的系所查詢都是 '1'
    },

    /**
     * 用頁面自己的系所查詢表單，抓某個系所的課程清單。
     *
     * 不寫死 endpoint，直接沿用頁面上的表單來組請求，
     * 加選系統 (JH713004) 與預排系統 (JH761004) 因此共用同一段程式碼，
     * 隱藏欄位（含 ACIXSTORE）由 FormData 自動帶上。
     *
     * @param {HTMLSelectElement} deptSelect - 頁面上的 select[name="new_dept"]
     * @param {string} deptCode - 系所代碼，例如 'CS'
     * @returns {Promise<Document>} 失敗時丟出錯誤
     */
    async fetchDeptDocument(deptSelect, deptCode) {
        // 系所代碼要用選項的原始值：它可能帶尾隨空白（例如 "GE  "），trim 掉伺服器不認
        const option = [...deptSelect.options].find(item => item.value.trim() === deptCode);
        if (!option) {
            throw new Error(`系所選單中找不到 ${deptCode}`);
        }

        const formData = new FormData(deptSelect.form);
        // 篩選面板是插在頁面表單內部的，我們自己的欄位不該一起送出去
        for (const key of [...formData.keys()]) {
            if (key.startsWith('nthu-helper')) formData.delete(key);
        }
        formData.set('new_dept', option.value);
        formData.set('toChk', this.readDeptQueryFlag(deptSelect));

        // 查詢和目前這一頁是同一支程式。不能用 form.action：按過加選之後它會停在加選的端點，
        // 拿來查詢等於又送一次加選。query 也要去掉，裡面的 toChk 會蓋過 body
        const response = await fetch(window.location.href.split('?')[0], { method: 'POST', body: formData });
        if (!response.ok) {
            throw new Error(`伺服器錯誤: ${response.status}`);
        }

        const html = new TextDecoder('big5').decode(await response.arrayBuffer());
        const doc = new DOMParser().parseFromString(html, 'text/html');
        if (!doc.getElementById('T1')) {
            throw new Error('回應中找不到課程表格 T1');
        }
        return doc;
    },

    /**
     * 抓取「通識課程總表」，回傳所有通識課的科號集合。
     *
     * 為什麼需要這個：預排系統 (JH761005) 的已預排課表課名欄只有中文課名，
     * 沒有「核心通識」「GE course」類別標籤，光看文字永遠判不出是不是通識課。
     * 待選表雖然有標籤，但只有停在通識系所時才看得到通識課，切到別的系所就沒了。
     * 所以另外抓一份完整的通識科號當基準，任何頁面都能正確判定。
     *
     * @param {HTMLSelectElement} deptSelect - 頁面上的 select[name="new_dept"]
     * @returns {Promise<Set<string>|null>} 已正規化的科號集合；失敗時回傳 null
     */
    async fetchGeCourseIds(deptSelect) {
        if (!deptSelect || !deptSelect.form) {
            console.warn('找不到系所查詢表單，略過通識科號總表。');
            return null;
        }

        try {
            const table = (await this.fetchDeptDocument(deptSelect, 'GE')).getElementById('T1');

            const columnIndexes = {};
            table.querySelectorAll('thead tr td, thead tr th').forEach((cell, index) => {
                const cellText = cell.textContent;
                if (cellText.includes('科號')) columnIndexes.id = index;
                else if (cellText.includes('科目名稱')) columnIndexes.name = index;
            });
            if (columnIndexes.id === undefined || columnIndexes.name === undefined) {
                throw new Error('回應中找不到「科號」或「科目名稱」欄位');
            }

            const minCells = Math.max(columnIndexes.id, columnIndexes.name);
            const geCourseIds = new Set();
            table.querySelectorAll('tbody tr').forEach(row => {
                if (row.cells.length <= minCells) return;
                const title = row.cells[columnIndexes.name].textContent;
                if (title.includes('通識') || title.includes('GE course')) {
                    const id = this.normalizeCourseId(row.cells[columnIndexes.id].textContent);
                    if (id) geCourseIds.add(id);
                }
            });

            console.log(`通識科號總表：取得 ${geCourseIds.size} 門課。`);
            return geCourseIds;

        } catch (error) {
            console.error('抓取通識科號總表失敗：', error);
            return null;
        }
    },

    /**
     * 透過 POST 請求獲取指定系所的即時選課人數，並解析回傳的 HTML。
     * @param {string} departmentId - 系所代碼 (例如 'CS', 'EE', 'GEC')
     * @returns {Promise<Map<string, {enrolled: number, waiting: number}>>} - 一個 Map，鍵為科號，值為包含已選和待抽人數的物件。
     */
    async fetchAndParseCounts(departmentId) {
        try {
            console.log(`正在為系所 ${departmentId} 獲取即時人數...`);

            const acixstore = window.top.frames['topFrame']?.document.querySelector('input[name="ACIXSTORE"]')?.value;
            if (!acixstore) {
                console.error("無法獲取 ACIXSTORE token。");
                return new Map();
            }

            const formData = new FormData();
            formData.append('ACIXSTORE', acixstore);
            formData.append('select', departmentId);
            formData.append('act', '1');
            formData.append('Submit', 'Submit');

            const url = 'https://www.ccxp.nthu.edu.tw/ccxp/COURSE/JH/7/7.2/7.2.7/JH727002.php';

            const response = await fetch(url, {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                throw new Error(`伺服器錯誤: ${response.status}`);
            }

            const buffer = await response.arrayBuffer();
            const decoder = new TextDecoder('big5');
            const htmlText = decoder.decode(buffer);

            const parser = new DOMParser();
            const doc = parser.parseFromString(htmlText, 'text/html');
            
            const headerCells = doc.querySelectorAll('table.sortable tr.class2 td');
            const columnIndexes = {};
            
            headerCells.forEach((cell, index) => {
                const cellText = cell.innerText;
                if (cellText.includes('科號')) {
                    columnIndexes.id = index;
                } else if (cellText.includes('目前選上人數')) {
                    columnIndexes.enrolled = index;
                } else if (cellText.includes('目前待亂數人數')) {
                    columnIndexes.waiting = index;
                }
            });

            // 檢查是否成功找到所有必要的欄位
            if (columnIndexes.id === undefined || columnIndexes.enrolled === undefined || columnIndexes.waiting === undefined) {
                console.error('無法從回傳的 HTML 中定位必要的欄位標頭。');
                return new Map();
            }
            // --- 修改結束 ---

            const courseRows = doc.querySelectorAll('table.sortable tr.word');
            const countsMap = new Map();

            courseRows.forEach(row => {
                const cells = row.querySelectorAll('td');
                // 使用動態索引來取得資料
                if (cells.length > Math.max(columnIndexes.id, columnIndexes.enrolled, columnIndexes.waiting)) {
                    const courseId = cells[columnIndexes.id].textContent.trim().replace(/\s+/g, '');
                    const enrolledText = cells[columnIndexes.enrolled].textContent.trim();
                    const waitingText = cells[columnIndexes.waiting].textContent.trim();
                    
                    const enrolled = parseInt(enrolledText, 10);
                    const waiting = parseInt(waitingText, 10);

                    if (courseId && !isNaN(enrolled) && !isNaN(waiting)) {
                        countsMap.set(courseId, { enrolled, waiting });
                    }
                }
            });
            
            console.log(`成功解析 ${countsMap.size} 門課程的人數。`);
            return countsMap;

        } catch (error) {
            console.error("抓取或解析即時人數時發生錯誤:", error);
            return new Map();
        }
        
        /*try {
            console.log(`正在從 Cloudflare 獲取靜態課程資料...`);

            // 1. 【防快取技巧】在網址後面加上時間參數，確保每次都抓到最新的，而不是舊的快取
            const baseUrl = 'https://chiukuanhsun.github.io/NTHU-Course-result-template/';
            const url = `${baseUrl}?t=${new Date().getTime()}`;
            const response = await fetch(url, {
                method: 'GET',
                cache: 'no-store'
            });

            if (!response.ok) {
                throw new Error(`網路請求失敗: ${response.status}`);
            }

            const buffer = await response.arrayBuffer();
            
            // 2. 【關鍵修改】手動下載的檔案通常已經是 UTF-8 了
            // 如果這裡用 Big5 解碼 UTF-8 的檔案，出來會全是亂碼，當然找不到欄位
            const decoder = new TextDecoder('utf-8'); 
            const htmlText = decoder.decode(buffer);

            // --- 診斷區塊 (如果出錯，請看 Console 這裡印出什麼) ---
            const parser = new DOMParser();
            const doc = parser.parseFromString(htmlText, 'text/html');
            
            // ---------------------------------------------------

            const headerCells = doc.querySelectorAll('table.sortable tr.class2 td');
            const columnIndexes = {};
            
            headerCells.forEach((cell, index) => {
                // 使用 includes 並且 trim 去除空白，增加容錯率
                const cellText = cell.innerText.trim();
                if (cellText.includes('科號')) {
                    columnIndexes.id = index;
                } else if (cellText.includes('目前選上人數')) {
                    columnIndexes.enrolled = index;
                } else if (cellText.includes('目前待亂數人數')) {
                    columnIndexes.waiting = index;
                }
            });

            // 檢查欄位
            if (columnIndexes.id === undefined || columnIndexes.enrolled === undefined || columnIndexes.waiting === undefined) {
                console.error('【錯誤】無法定位欄位。可能是編碼錯誤或抓錯檔案。');
                console.log('目前偵測到的所有欄位:', Array.from(headerCells).map(c => c.innerText));
                return new Map();
            }

            const courseRows = doc.querySelectorAll('table.sortable tr.word');
            const countsMap = new Map();

            courseRows.forEach(row => {
                const cells = row.querySelectorAll('td');
                if (cells.length > Math.max(columnIndexes.id, columnIndexes.enrolled, columnIndexes.waiting)) {
                    const courseId = cells[columnIndexes.id].textContent.trim().replace(/\s+/g, '');
                    const enrolled = parseInt(cells[columnIndexes.enrolled].textContent.trim(), 10);
                    const waiting = parseInt(cells[columnIndexes.waiting].textContent.trim(), 10);

                    if (courseId && !isNaN(enrolled) && !isNaN(waiting)) {
                        countsMap.set(courseId, { enrolled, waiting });
                    }
                }
            });
            
            console.log(`成功解析 ${countsMap.size} 門課程的人數。`);
            return countsMap;

        } catch (error) {
            console.error("執行過程中發生錯誤:", error);
            return new Map();
        }*/
    }

};