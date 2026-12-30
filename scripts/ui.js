// scripts/ui.js
// 負責建立並注入所有 UI 元素

const NthuCourseHelperUI = {
    // 建立篩選器面板
    createFilterUI(isGePage, isPePage) {
        
        const container = document.createElement('div');
        // 預設為收合狀態
        container.style = 'margin-top: 10px;';
        container.className = 'nthu-helper-container collapsed';

        const geClashCheckbox = isGePage || isPePage
            ? `<label><input type="checkbox" id="nthu-helper-allow-ge-clash"> ${t('允許通識/體育衝堂')}</label>`
            : '';


        container.innerHTML = `
            <div class="nthu-helper-header">
                <h2>NTHU COURSE ASSISTANT</h2>
                ${NthuReleaseNotes.buttonHtml()}
                <button id="nthu-helper-toggle-btn" type="button">${t('展開')}</button>
                <div class="nthu-helper-filter-status">
                    <span id="nthu-helper-visible-count" role="status"></span>
                    <button id="nthu-helper-clear-filters-btn" type="button" hidden>${t('清除篩選')}</button>
                </div>
                <div class="nthu-helper-header-actions">
                    <button id="nthu-helper-open-prefs-btn" type="button" class="btn">${t('偏好設定')}</button>
                    <button id="nthu-helper-open-temp-list-btn" type="button" class="btn">${t('開啟暫存課程清單')}</button>
                    <button id="nthu-helper-save-schedule-btn" type="button" class="btn">${t('儲存課表至擴充功能')}</button>
                    <button id="nthu-helper-refresh-counts-btn" type="button" class="btn">${t('更新即時人數')}</button>
                </div>
            </div>
            ${NthuReleaseNotes.panelHtml()}
            <div class="nthu-helper-content">
                <div class="filters" style="margin-top: 10px;">
                    <input type="text" id="nthu-helper-filter-courseNo" placeholder="${t('篩選科目代碼...')}">
                    <input type="text" id="nthu-helper-filter-name" placeholder="${t('篩選科目名稱...')}">
                    <input type="text" id="nthu-helper-filter-teacher" placeholder="${t('篩選教師姓名...')}">
                    <div class="filter-options">
                      <label><input type="checkbox" id="nthu-helper-hide-clash"> ${t('隱藏衝堂課程')}</label>
                      ${geClashCheckbox}
                      <label><input type="checkbox" id="nthu-helper-allow-xclass-clash"> ${t('允許X-Class衝堂')}</label>
                      <label><input type="checkbox" id="nthu-helper-exclude-early"> ${t('排除早八')}</label>
                    </div>
                    <div class="campus-filter-container">
                        <span class="switch-label">${t('校區')}</span>
                        <div class="campus-options">
                            <label><input type="checkbox" value="main" checked><span>${t('校本部')}</span></label>
                            <label><input type="checkbox" value="nanda" checked><span>${t('南大校區')}</span></label>
                        </div>
                    </div>
                </div>
                <div class="advanced-filters" style="display: flex; gap: 20px; align-items: flex-start; flex-wrap: wrap;">
                    <div class="time-grid-container collapsed">
                        <div class="time-grid-header">
                            <h3>${t('自訂時間篩選')} <button id="nthu-helper-toggle-time-grid-btn" type="button" style="margin-bottom: 5px;">${t('展開')}</button></h3>
                        </div>
                        <div class="time-filter-mode-container">
                              <span class="switch-label">${t('時間篩選模式')}</span>
                              <span class="info-icon">i
                                <span class="tooltip-text tooltip-text-wrap" style="left: 67px;">${t('一般：模糊搜尋，課程只要有任一時段被選中就會顯示，例如點擊 W2 時所有包含 W2 的課程都會顯示。<br>嚴格：課程時間必須與選取的時段完全相同，即只有時間剛好是 W2 的課程會顯示。<br>反向：只顯示上課時間「全部」都落在選取範圍內的課程，含有未選取時段的課程會被排除，例如選取 W1~W7 時，時間為 W1T1 的課程會因為 T1 沒被選取而排除。')}</span>
                            </span>
                              <div class="time-filter-mode-options">
                                  <label><input type="radio" name="nthu-helper-time-filter-mode" value="loose" checked><span>${t('一般')}</span></label>
                                  <label><input type="radio" name="nthu-helper-time-filter-mode" value="strict"><span>${t('嚴格')}</span></label>
                                  <label><input type="radio" name="nthu-helper-time-filter-mode" value="inverse"><span>${t('反向')}</span></label>
                              </div>
                        </div>
                        <div class="nthu-helper-time-grid">${this.createTimeGrid()}
                            <div class="time-grid-legend">
                                <span class="legend-color-box enrolled-slot-normal"></span> ${t('已選課程')}
                                <span class="legend-color-box enrolled-slot-ge"></span> ${t('已選通識')}
                            </div>
                        </div>
                        <div class="time-grid-hint">${t('提示：按住並拖曳，滑鼠劃過的時段都會一併勾選 </br>（起點格未選取為勾選，已選取則為取消）')}</div>
                    </div>
                    ${isGePage ? `
                    <div class="ge-category-filter-container">
                        <div class="ge-category-header">
                            <h3>${t('通識類別篩選')}</h3>
                        </div>
                        <div class="ge-category-options">
                            <label><input type="checkbox" value="核心通識1"> ${t('核心通識 1')}</label>
                            <label><input type="checkbox" value="核心通識2"> ${t('核心通識 2')}</label>
                            <label><input type="checkbox" value="核心通識3"> ${t('核心通識 3')}</label>
                            <label><input type="checkbox" value="核心通識4"> ${t('核心通識 4')}</label>
                            <label><input type="checkbox" value="自然科學領域"> ${t('自然科學領域')}</label>
                            <label><input type="checkbox" value="社會科學領域"> ${t('社會科學領域')}</label>
                            <label><input type="checkbox" value="人文學領域"> ${t('人文學領域')}</label>
                        </div>
                    </div>
                    ` : ''}
                </div>
            </div>
        `;
        return container;
    },
    injectLiveCountColumn(table) {
        // 插入表頭
        const headerRow = table.querySelector('thead tr')
        if (headerRow) {
            const newHeaderCell = document.createElement('td');
            newHeaderCell.width = "8%";
            newHeaderCell.style = "text-decoration:none;  cursor: default;";
            newHeaderCell.innerHTML = '<div align="center" onmouseover="return overlib(\'此欄位查詢系統中的最新選課情況<br>This column queries the latest course selection status in the system<br>\',WIDTH,225,TEXTSIZE,2);" onmouseout="nd();">' + t('即時人數<br>（已選上 / 待亂數）<br>Live Count<br>(Enrolled / To be randomed)') + '</div>';
            newHeaderCell.classList.add('live-count-header'); // 方便添加樣式
            // 插入在「大綱」欄位之前
            headerRow.insertBefore(newHeaderCell, headerRow.cells[headerRow.cells.length - 1]);
        }
        
        // 在每一行課程插入對應的儲存格
        const courseRows = table.querySelectorAll('tbody tr');
        courseRows.forEach(row => {
            if (row.cells.length > 1) { // 確保是課程行
                const courseIdCell = row.cells[1];
                if (courseIdCell) {
                    const courseId = courseIdCell.textContent.trim().replace(/\s+/g, '');
                    const newCell = row.insertCell(row.cells.length - 1); // 插入到倒數第二個位置
                    newCell.align = 'center';
                    newCell.innerHTML = `<div class="live-count-cell" id="count-${courseId}">---</div>`;
                }
            }
        });
    },

    // 建立 7x14 的時間選擇格子
    createTimeGrid() {
        const days = [t('一'), t('二'), t('三'), t('四'), t('五'), t('六'), t('日')];
        let gridHTML = `<div class="time-header"><div></div>${days.map(day => `<div>${day}</div>`).join('')}</div>`;
        const slots = ['1', '2', '3', '4', 'n', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd'];
        slots.forEach((slot, rowIndex) => {
            gridHTML += `<div class="time-row"><div class="time-label">${slot}</div>`;
            for (let day = 1; day <= 7; day++) {
                // data-row 是節次在格子中的列序，拖曳勾選時用來補上被跳過的中間格
                gridHTML += `<div class="time-slot" data-day="${day}" data-slot="${slot}" data-row="${rowIndex}"></div>`;
            }
            gridHTML += '</div>';
        });
        return gridHTML;
    },
    
    // 注入查詢按鈕到課程表格
    injectSearchButtons(table, courses) {
        const rows = table.querySelectorAll('tbody tr');
        rows.forEach((row, index) => {
            if (!courses[index]) return; // 如果該行沒有解析出課程資料，則跳過

            // 只在科目名稱欄位放一顆查詢按鈕即可：點下去的選單本來就同時提供
            // 「課程名稱／教師名稱／課名＋教師」的查詢，教師欄那顆是多餘的，
            // 拿掉可讓數百列的頁面少注入一半的按鈕、降低載入與重繪負擔。
            const nameCell = row.cells[2];
            if (nameCell) {
                nameCell.style.position = 'relative';
                nameCell.appendChild(this.createSearchButton(index));
                nameCell.appendChild(this.createGradeStatsButton(index));
                // 沒有大綱按鈕的課（極少數）就沒東西可以統整
                if (courses[index].syllabusActionArgs) {
                    nameCell.appendChild(this.createSyllabusAIButton(index));
                }
            }
        });
    },

    createSaveScheduleButton() {
        const button = document.createElement('button');
        button.id = 'nthu-helper-save-schedule-btn';
        button.type = 'button';
        button.textContent = t('儲存課表至擴充功能');
        button.className = 'btn'; // 借用頁面現有樣式
        return button;
    },
    
    // 建立單一查詢按鈕
    createSearchButton(index) {
        const button = document.createElement('button');
        button.className = 'nthu-helper-search-btn';
        button.type = 'button'; // 避免觸發 form submit
        button.innerHTML = NthuIcons.svg('search', 12);
        button.title = t('查詢課程評價');
        button.dataset.index = index;
        return button;
    },

    // 建立「歷年成績分佈」查詢按鈕
    createGradeStatsButton(index) {
        const button = document.createElement('button');
        button.className = 'nthu-helper-grade-btn';
        button.type = 'button'; // 避免觸發 form submit
        button.innerHTML = NthuIcons.svg('chart', 12);
        button.title = t('查詢歷年成績分佈（等級制平均值／標準差）');
        button.dataset.index = index;
        return button;
    },

    // 建立「AI 大綱統整」按鈕
    createSyllabusAIButton(index) {
        const button = document.createElement('button');
        button.className = 'nthu-helper-ai-btn';
        button.type = 'button'; // 避免觸發 form submit
        button.innerHTML = NthuIcons.svg('sparkle', 12);
        button.title = t('AI 統整課程大綱（評分方式、作業考試、AI 使用限制…）');
        button.dataset.index = index;
        return button;
    },

    // 顯示查詢選項菜單
    showSearchMenu(x, y, course) {
        const existingMenu = document.getElementById('nthu-helper-search-menu');
        if (existingMenu) existingMenu.remove();

        const menu = document.createElement('div');
        menu.id = 'nthu-helper-search-menu';
        
        const teacherName = course.teacher.split('\n')[0];

        // 初始 HTML 結構
        menu.innerHTML = `
            <div class="menu-title">${t('選擇查詢平台')}</div>
            <ul class="primary-menu">
                <li data-platform="dcard">Dcard</li>
                <li data-platform="nthumods">NTHU MODS</li>
                <li data-platform="opass">${t('歐趴糖 (Opass)')}</li>
                <li data-platform="Google">Google</li>
            </ul>
            <ul class="secondary-menu" style="display: none;"></ul>
        `;
        
        document.body.appendChild(menu);

        // 上方 frame 通常只有幾百 px 高，點靠近底部的課時選單會被切掉，
        // 所以依實際尺寸把位置推回可視範圍。切換到第二層選單後尺寸會變，要重算一次。
        const placeMenu = () => {
            const margin = 8;
            const scrollbar = 16; // innerWidth 含捲軸寬度，右側要多讓一點
            const maxLeft = window.innerWidth - menu.offsetWidth - margin - scrollbar;
            const maxTop = window.innerHeight - menu.offsetHeight - margin;
            menu.style.left = `${Math.max(margin, Math.min(x, maxLeft))}px`;
            menu.style.top = `${Math.max(margin, Math.min(y, maxTop))}px`;
        };
        placeMenu();

        // ---【核心修改】使用單一事件監聽器處理所有點擊 ---
        menu.addEventListener('click', (event) => {
            const clickedLi = event.target.closest('li');
            if (!clickedLi) return;

            const platform = clickedLi.dataset.platform;
            const url = clickedLi.dataset.url;

            // --- 情況一：點擊了平台選項 (第一層) ---
            if (platform) {
                const primaryMenu = menu.querySelector('.primary-menu');
                const secondaryMenu = menu.querySelector('.secondary-menu');
                const menuTitle = menu.querySelector('.menu-title');
                
                let secondaryMenuHTML = `<li class="menu-back-btn">${t('← 返回')}</li>`;

                switch(platform) {
                    case 'dcard':
                        menuTitle.textContent = t('Dcard 搜尋方式');
                        secondaryMenuHTML += `
                            <li data-url="https://www.dcard.tw/search?query=${encodeURIComponent(course.name)}&forum=nthu">${t('查詢：課程名稱')}</li>
                            <li data-url="https://www.dcard.tw/search?query=${encodeURIComponent(teacherName)}&forum=nthu">${t('查詢：教師名稱')}</li>
                            <li data-url="https://www.dcard.tw/search?query=${encodeURIComponent(course.name + ' ' + teacherName)}&forum=nthu">${t('查詢：課名＋教師')}</li>
                        `;
                        break;
                    case 'opass':
                        menuTitle.textContent = t('歐趴糖 搜尋方式');
                        function encodeFor1111OPT(payload) {
                            // 1) JSON -> URI 編碼
                            const uriEncoded = encodeURIComponent(JSON.stringify(payload));

                            // 2) URI 編碼字串 -> bytes，再做 base64
                            const bytes = new TextEncoder().encode(uriEncoded);
                            let binary = "";
                            for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
                            let b64 = btoa(binary);

                            // 3) 轉成 Base64-URL，並去掉 padding
                            return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
                        }
                        const createOpassUrl = (keyword) => {
                            // 建立符合網站 API 的物件
                            const searchParams = { "keyword": keyword, "college_id": 10935223, "type": 0, "order": "-modify_time" };
                            
                            
                            // 【關鍵修正】對整個 JSON 字串進行 URL 編碼
                            const encodedString = encodeFor1111OPT(searchParams);

                            return `https://www.1111opt.com.tw/search-result/${encodedString}`;
                        };
                        secondaryMenuHTML += `
                            <li data-url="${createOpassUrl(course.name)}">${t('查詢：課程名稱')}</li>
                            <li data-url="${createOpassUrl(teacherName)}">${t('查詢：教師名稱')}</li>
                            <li data-url="${createOpassUrl(course.name + ' ' + teacherName)}">${t('查詢：課名＋教師')}</li>
                        `;
                        break;
                    case 'nthumods':
                        menuTitle.textContent = t('NTHU MODS 搜尋方式');
                        secondaryMenuHTML += `
                            <li data-url="https://nthumods.com/zh/courses?nthu_courses%5Bmenu%5D%5Bsemester%5D=&nthu_courses%5Bquery%5D=${encodeURIComponent(course.name)}">${t('查詢：課程名稱')}</li>
                            <li data-url="https://nthumods.com/zh/courses?nthu_courses%5Bmenu%5D%5Bsemester%5D=&nthu_courses%5Bquery%5D=${encodeURIComponent(teacherName)}">${t('查詢：教師名稱')}</li>
                            <li data-url="https://nthumods.com/zh/courses?nthu_courses%5Bmenu%5D%5Bsemester%5D=&nthu_courses%5Bquery%5D=${encodeURIComponent(course.id)}">${t('查詢：科號')}</li>
                        `;
                        break;
                    case 'Google':
                        menuTitle.textContent = t('Google 搜尋方式');
                        secondaryMenuHTML += `
                            <li data-url="https://www.google.com/search?q=${encodeURIComponent(course.name + ' 清大')}">${t('查詢：課程名稱')}</li>
                            <li data-url="https://www.google.com/search?q=${encodeURIComponent(teacherName + ' 清大')}">${t('查詢：教師名')}</li>
                            <li data-url="https://www.google.com/search?q=${encodeURIComponent(course.name + ' ' + teacherName)}">${t('查詢：課名＋教師')}</li>
                        `;
                        break;
                    default:
                        break;
                }
                
                primaryMenu.style.display = 'none';
                secondaryMenu.innerHTML = secondaryMenuHTML;
                secondaryMenu.style.display = 'block';
                placeMenu();
            }
            
            // --- 情況二：點擊了返回按鈕 ---
            else if (clickedLi.classList.contains('menu-back-btn')) {
                const primaryMenu = menu.querySelector('.primary-menu');
                const secondaryMenu = menu.querySelector('.secondary-menu');
                const menuTitle = menu.querySelector('.menu-title');

                secondaryMenu.style.display = 'none';
                primaryMenu.style.display = 'block';
                menuTitle.textContent = t('選擇查詢平台');
                placeMenu();
            }

            // --- 情況三：點擊了最終的查詢連結 ---
            else if (url) {
                window.open(url, '_blank');
                menu.remove();
            }
        });

        // 點擊菜單外部即可關閉
        const closeMenu = (event) => {
            if (!menu.contains(event.target)) {
                menu.remove();
                document.removeEventListener('click', closeMenu);
            }
        };
        setTimeout(() => {
            document.addEventListener('click', closeMenu);
        }, 0);
    },

    // 建立回到最上方按鈕
    createBackToTopButton() {
        const button = document.createElement('button');
        button.id = 'nthu-helper-back-to-top';
        button.type = 'button';
        button.innerHTML = '↑';
        button.title = t('回到最上方');
        return button;
    },

    /**
     * 更新標題列的課程數。面板收合時也看得到，才不會以為被篩掉的課不存在。
     * @param {{ visible: number, total: number }} counts - filterAll 的回傳值
     */
    updateVisibleCount({ visible, total }) {
        const hasHidden = visible < total;
        const label = document.getElementById('nthu-helper-visible-count');
        label.textContent = hasHidden
            ? t('顯示 {visible}／{total} 門', { visible, total })
            : t('共 {total} 門', { total });
        label.classList.toggle('has-hidden', hasHidden);
        document.getElementById('nthu-helper-clear-filters-btn').hidden = !hasHidden;
    },

    /**
     * 把開放資料的註記畫到課程那一列：課名下方標出停開、不可加簽，
     * 「限制」欄最上面用黃字寫出擋修條件。頁面原本看不到條件：
     * 加選系統只在「擋修」欄寫一個 #，預排系統要點「擋修」連結另開視窗。
     * 先用快取、再用新資料時會各跑一次，所以每次都先清掉上一次畫的。
     * @param {Object} course - parseCourseRow 的結果
     * @param {Object} [flag] - NthuOpenData 的註記，沒有註記的課是 undefined
     */
    renderCourseFlags(course, flag = {}) {
        const row = course.element;
        row.querySelectorAll('.nthu-helper-flags, .nthu-helper-prereq').forEach(element => element.remove());

        const labels = [];
        // 預排系統已經在課名後面用紅字寫了停開，不重複標；但英文介面的使用者看不懂那兩個字，照樣要標
        if (flag.stopped && (NthuI18n.isEnglish || !row.cells[2].textContent.includes('停開'))) labels.push(`<span class="stopped">${t('停開')}</span>`);
        if (flag.noExtra) labels.push(`<span>${t('不可加簽')}</span>`);
        if (labels.length) {
            const container = document.createElement('div');
            container.className = 'nthu-helper-flags';
            container.innerHTML = labels.join('');
            row.cells[2].appendChild(container);
        }

        const prereqText = NthuOpenData.prereqText(flag);
        if (prereqText) {
            const prereq = document.createElement('div');
            prereq.className = 'nthu-helper-prereq';
            prereq.textContent = prereqText;
            course.restrictionsCell.prepend(prereq);
        }
    },

    /**
     * 捲到某一門課並標出底色。被篩選條件藏起來的也先顯示出來，
     * 等使用者再動篩選條件時，才照原本的條件重新判斷。
     * 直接跳過去、不用平滑捲動：通識頁兩百多列要捲一秒以上，底色都快消失了才到。
     */
    locateCourse(course) {
        const row = course.element;
        course.pinned = true;
        row.style.display = '';

        let highlightTimer = null;
        const center = () => {
            const rect = row.getBoundingClientRect();
            window.scrollBy(0, rect.top - (window.innerHeight - rect.height) / 2);
            row.classList.add('nthu-helper-located');
            clearTimeout(highlightTimer);
            highlightTimer = setTimeout(() => row.classList.remove('nthu-helper-located'), 2500);
        };
        center();

        // 剛載入的頁面還會陸續填進擋修、標籤和即時人數，上面的列一變高，這一列就被推出畫面。
        // 所以表格大小一變就重新置中，直到使用者自己動手為止
        const observer = new ResizeObserver(center);
        observer.observe(row.closest('table'));
        const userActed = new AbortController();
        ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(type => {
            window.addEventListener(type, () => {
                observer.disconnect();
                userActed.abort();
            }, { passive: true, signal: userActed.signal });
        });
    },

    /**
     * 更新時間格上的已選課程高亮
     * @param {Array<Object>} enrolledCourses
     * @param {HTMLElement} grid - 篩選面板與「全校找課」各有一個時間格，要指定是哪一個
     */
    updateTimeGridHighlights(enrolledCourses, grid) {
        // 先清除所有舊的標記
        grid.querySelectorAll('.time-slot').forEach(slot => {
            slot.classList.remove('enrolled-slot-normal', 'enrolled-slot-ge');
            slot.title = '';
        });

        // 遍歷已選課程並標記
        enrolledCourses.forEach(course => {
            const isGeCourse = course.id.includes('GE') || course.isGe;
            course.time.forEach(timeSlot => {
                const slotElement = grid.querySelector(`.time-slot[data-day="${timeSlot.day}"][data-slot="${timeSlot.slot}"]`);
                if (slotElement) {
                    slotElement.classList.add(isGeCourse ? 'enrolled-slot-ge' : 'enrolled-slot-normal');
                    slotElement.title = NthuI18n.courseName(course);
                }
            });
        });
    },
    /**
     * 【新增】建立單一課程的「暫存」書籤按鈕
     * @param {number} index - 課程在 `courses` 陣列中的索引
     * @param {boolean} isSaved - 該課程是否已被儲存
     * @returns {HTMLLabelElement} - 完整的 <label> 元素
     */
    createBookmarkButton(index, isSaved) {
        const uniqueId = `nthu-helper-bookmark-${index}`;
        const label = document.createElement('label');
        label.className = 'bookmark';
        label.htmlFor = uniqueId;
        label.dataset.index = index;

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = uniqueId;
        input.checked = isSaved;

        // 用 cloneNode 複製已快取的 SVG 範本，避免每一列都重新解析 innerHTML
        // （課程清單動輒上百列時，重複解析會造成載入時的明顯卡頓）。
        const svg = this._getBookmarkSvgTemplate().cloneNode(true);

        label.appendChild(input);
        label.appendChild(svg);
        return label;
    },

    // 延遲建立並快取書籤的 SVG 範本，供 createBookmarkButton 複製使用。
    _bookmarkSvgTemplate: null,
    _getBookmarkSvgTemplate() {
        if (!this._bookmarkSvgTemplate) {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', '15');
            svg.setAttribute('viewBox', '0 0 50 70');
            svg.setAttribute('fill', 'none');
            svg.classList.add('svgIcon');
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', 'M46 62.0085L46 3.88139L3.99609 3.88139L3.99609 62.0085L24.5 45.5L46 62.0085Z');
            path.setAttribute('stroke', 'black');
            path.setAttribute('stroke-width', '7');
            svg.appendChild(path);
            this._bookmarkSvgTemplate = svg;
        }
        return this._bookmarkSvgTemplate;
    },

    /**
     * 整理通識、體育課的志願序輸入框（樣式見 .nthu-helper-priority-cell）。
     * 頁面把「志願序Priority(1~20)」當成預設內容塞在框裡，框一窄就只看得到半個字；
     * 改用 placeholder。原本的 onfocus 每次點進去都會清掉已經填好的數字，一併拿掉。
     * 只改 value 屬性值、不動 HTML 上的 value，parseAddActions 要從那裡讀範圍。
     */
    tidyPriorityInputs(table) {
        table.querySelectorAll('tbody td:first-child input[type="text"]').forEach(input => {
            input.closest('td').classList.add('nthu-helper-priority-cell');
            input.title = input.getAttribute('value') || '';
            input.value = '';
            input.placeholder = t('志願序');
            input.inputMode = 'numeric';
            input.removeAttribute('onfocus');
            input.removeAttribute('onblur');
            input.style.color = '';
        });
    },

    /**
     * 【新增】在所有課程行注入「暫存」書籤按鈕
     * @param {HTMLTableElement} table - 課程表格
     * @param {Array<Object>} savedCourses - 已儲存的課程陣列
     */
    injectBookmarkButtons(table, savedCourses) {
        // 一律正規化後再比：頁面原始碼的科號可能有兩個空格（"11520CS  241001"），
        // 而暫存的科號取自 innerText，連續空格已被合併成一個，直接比對會對不上
        const savedCourseIds = new Set(savedCourses.map(c => NthuCourseParser.normalizeCourseId(c.id)));
        const rows = table.querySelectorAll('tbody tr');

        rows.forEach((row, index) => {
            const courseIdCell = row.cells[1];
            if (!courseIdCell) return;
            const courseId = NthuCourseParser.normalizeCourseId(courseIdCell.textContent);

            if (row.cells.length > 1 && (row.querySelector('input[type="button"]') || row.querySelector('input[type="text"]'))) {
                const firstCell = row.cells[0];
                firstCell.style.position = 'relative'; // 為了定位
                
                const isSaved = savedCourseIds.has(courseId);
                const bookmarkBtn = this.createBookmarkButton(index, isSaved);
                
                firstCell.appendChild(bookmarkBtn);
            }
        });
    },

    /**
     * 【新增】建立浮動的「查看暫存清單」按鈕
     * @returns {HTMLButtonElement} - 浮動按鈕元素
     */
    createSavedListButton() {
        const button = document.createElement('button');
        button.id = 'nthu-helper-saved-list-btn';
        button.type = 'button';
        button.title = t('查看暫存清單');
        button.innerHTML = `
            <div class="spinner-wrapper"></div>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" class="saved-icon">
                <path d="M17.5 2.5H6.5C5.39543 2.5 4.5 3.39543 4.5 4.5V21.5L12 16.5L19.5 21.5V4.5C19.5 3.39543 18.6046 2.5 17.5 2.5Z" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span class="count-badge">0</span>
        `;
        return button;
    },

    // 建立浮動的「全校找課」按鈕
    createCourseFinderButton() {
        const button = document.createElement('button');
        button.id = 'nthu-helper-course-finder-btn';
        button.type = 'button';
        button.title = t('全校找課：依時段、課名、教師或大綱內容查全校的課');
        button.innerHTML = NthuIcons.svg('search', 24);
        return button;
    },

    /**
     * 關鍵字是否含中文（或其他 CJK 字元）。
     * 中文沒有詞界，只能用子字串比對；英文若也用子字串，
     * 搜「GE」就會命中 Intelli(ge)nce、Colle(ge) 這類字中片段。
     */
    _hasCJK(str) {
        return /[㐀-鿿豈-﫿]/.test(str);
    },

    /**
     * 把選項文字切成可比對的英文單字／數字串。
     * 中文字元本身不是 [a-z0-9]，會自動成為分隔符。
     */
    _tokenize(text) {
        return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    },

    /**
     * 單一關鍵字對單一選項的比對，回傳相關度分級（數字越小越相關），不符合回傳 -1。
     *   0 = 系所代碼完全相同     GE   → GE
     *   1 = 系所代碼開頭相符     GE   → GEC / GEU
     *   2 = 名稱有單字從頭相符   ge   → General；中文則為子字串
     *   3 = 出現在名稱任何位置   ge   → IntelliGEnce（只在前三級全無結果時才啟用）
     * @param {string} term - 已轉小寫的單一關鍵字
     */
    _rankOption(term, value, text) {
        const code = value.toLowerCase();
        const name = text.toLowerCase();

        if (code === term) return 0;
        if (code.startsWith(term)) return 1;

        // 中文關鍵字沒有詞界可用，直接子字串比對
        if (this._hasCJK(term)) {
            return name.includes(term) ? 2 : -1;
        }

        if (this._tokenize(name).some(word => word.startsWith(term))) return 2;

        return name.includes(term) ? 3 : -1;
    },

    /**
     * 【新增】讓下拉式選單具有搜尋功能
     * @param {HTMLSelectElement} selectElement - 目標 select 元素。
     *        代碼跟 value 不同時，選項可以用 data-code 指定搜尋用的代碼；
     *        data-keywords 是畫面上沒顯示、但也要搜得到的文字
     * @returns {Function} 用程式改過選項之後要呼叫，讓畫面跟上
     */
    makeSelectSearchable(selectElement) {
        if (!selectElement || selectElement.dataset.enhanced === "true") return;
        
        selectElement.dataset.enhanced = "true";
        selectElement.style.display = 'none';

        // ... (中間建立 DOM 結構的程式碼保持不變: wrapper, trigger, dropdown, searchInput, optionsList) ...
        const wrapper = document.createElement('div');
        wrapper.className = 'nthu-helper-custom-select-wrapper';
        
        const trigger = document.createElement('div');
        trigger.className = 'nthu-helper-select-trigger';
        const selectedOption = selectElement.options[selectElement.selectedIndex];
        trigger.textContent = selectedOption ? selectedOption.text : t('請選擇...');

        const dropdown = document.createElement('div');
        dropdown.className = 'nthu-helper-select-dropdown';

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.className = 'nthu-helper-select-search-input';
        searchInput.placeholder = t('輸入關鍵字搜尋...');

        const optionsList = document.createElement('div');
        optionsList.className = 'nthu-helper-select-options';

        // 3. 填充選項
        const generateOptions = (filterText = '') => {
            optionsList.innerHTML = '';
            let hasMatch = false; // 用於判斷是否有內容

            // 以空白拆成多個關鍵字，每個都要命中（例如「general education」）
            const terms = filterText.trim().toLowerCase().split(/\s+/).filter(Boolean);

            const scored = [];
            Array.from(selectElement.options).forEach((opt, index) => {
                let rank = 0;
                const name = `${opt.text} ${opt.dataset.keywords || ''}`;
                for (const term of terms) {
                    const termRank = this._rankOption(term, opt.dataset.code || opt.value, name);
                    if (termRank === -1) return;          // 任一關鍵字不符就淘汰
                    rank = Math.max(rank, termRank);      // 以最弱的一項代表整體相關度
                }
                scored.push({ opt, index, rank });
            });

            // 只有在「代碼／單字開頭」完全沒有結果時，才退回字中片段的寬鬆比對。
            // 這樣搜「GE」會得到 GE / GEC / GEU，而不會混進
            // AIA（…Intelli(ge)nce Colle(ge)…）這種只是字母剛好連在一起的系所。
            const strict = scored.filter(s => s.rank < 3);
            const results = strict.length > 0 ? strict : scored;

            // 相關度高的排前面；同級維持原本選單的順序
            results.sort((a, b) => a.rank - b.rank || a.index - b.index);

            results.forEach(({ opt, index }) => {
                const text = opt.text;
                const value = opt.value;

                const optionDiv = document.createElement('div');
                optionDiv.className = 'nthu-helper-custom-option';
                optionDiv.textContent = text;
                optionDiv.dataset.value = value;
                optionDiv.dataset.index = index;

                // 標示目前選中的項目 (selected 是指資料庫已選的值)
                if (index === selectElement.selectedIndex) {
                    optionDiv.classList.add('selected');
                }

                // 【新增】如果是搜尋結果的第一項，預設給它 focused (方便直接按 Enter)
                if (!hasMatch) {
                    optionDiv.classList.add('focused');
                }
                hasMatch = true;

                optionDiv.addEventListener('click', () => {
                    selectElement.selectedIndex = index;
                    trigger.textContent = text;
                    dropdown.classList.remove('show');
                    const event = new Event('change', { bubbles: true });
                    selectElement.dispatchEvent(event);
                });

                optionsList.appendChild(optionDiv);
            });

            if (optionsList.children.length === 0) {
                const noMatch = document.createElement('div');
                noMatch.className = 'nthu-helper-no-match';
                noMatch.textContent = t('無符合項目');
                optionsList.appendChild(noMatch);
            }
        };

        generateOptions();

        // 4. 事件綁定

        // ... (trigger 的 click 事件保持不變) ...
        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            document.querySelectorAll('.nthu-helper-select-dropdown.show').forEach(d => {
                if (d !== dropdown) d.classList.remove('show');
            });
            dropdown.classList.toggle('show');
            
            if (dropdown.classList.contains('show')) {
                searchInput.value = '';
                generateOptions(''); 
                setTimeout(() => searchInput.focus(), 50);
                
                // 捲動到 selected 項目
                const selectedEl = optionsList.querySelector('.selected');
                if (selectedEl) {
                    // 同步更新 focused 到 selected 項目上
                    optionsList.querySelectorAll('.focused').forEach(el => el.classList.remove('focused'));
                    selectedEl.classList.add('focused');
                    optionsList.scrollTop = selectedEl.offsetTop - optionsList.offsetTop;
                }
            }
        });

        // 搜尋輸入事件 (保持不變)
        searchInput.addEventListener('input', (e) => {
            generateOptions(e.target.value.trim());
        });

        // 【新增】鍵盤導航事件 (綁定在 input 上，因為焦點在那裡)
        searchInput.addEventListener('keydown', (e) => {
            if (e.isComposing) return; // 注音選字時的 Enter、方向鍵是給輸入法用的
            const visibleOptions = Array.from(optionsList.querySelectorAll('.nthu-helper-custom-option'));
            if (visibleOptions.length === 0) return;

            // 找到目前 focused 的索引
            let focusedIndex = visibleOptions.findIndex(opt => opt.classList.contains('focused'));

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                // 往下移動，若到底則停在最後 (或是循環回到 0 也可以，這裡選停住)
                const nextIndex = focusedIndex < visibleOptions.length - 1 ? focusedIndex + 1 : visibleOptions.length - 1; // 停在最後
                // const nextIndex = (focusedIndex + 1) % visibleOptions.length; // 循環
                updateFocus(visibleOptions, nextIndex);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                // 往上移動
                const prevIndex = focusedIndex > 0 ? focusedIndex - 1 : 0;
                updateFocus(visibleOptions, prevIndex);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                if (focusedIndex !== -1) {
                    visibleOptions[focusedIndex].click(); // 模擬點擊
                    searchInput.blur();
                }
            }
        });

        // 【輔助函式】更新 Focus 狀態與捲動
        function updateFocus(options, index) {
            options.forEach(opt => opt.classList.remove('focused'));
            if (index >= 0 && index < options.length) {
                const target = options[index];
                target.classList.add('focused');
                
                // 自動捲動邏輯
                const containerTop = optionsList.scrollTop;
                const containerBottom = containerTop + optionsList.clientHeight;
                const elemTop = target.offsetTop;
                const elemBottom = elemTop + target.offsetHeight;

                if (elemTop < containerTop) {
                    optionsList.scrollTop = elemTop;
                } else if (elemBottom > containerBottom) {
                    optionsList.scrollTop = elemBottom - optionsList.clientHeight;
                }
            }
        }

        searchInput.addEventListener('click', (e) => {
            e.stopPropagation();
        });

        const closeOnOutsideClick = () => {
            dropdown.classList.remove('show');
            // 視窗裡的選單會隨視窗移除，監聽器也要跟著拆掉
            if (!dropdown.isConnected) document.removeEventListener('click', closeOnOutsideClick);
        };
        document.addEventListener('click', closeOnOutsideClick);

        dropdown.appendChild(searchInput);
        dropdown.appendChild(optionsList);
        wrapper.appendChild(trigger);
        wrapper.appendChild(dropdown);

        if (selectElement.parentNode) {
            selectElement.parentNode.insertBefore(wrapper, selectElement);
        }

        return () => {
            trigger.textContent = selectElement.options[selectElement.selectedIndex]?.text || t('請選擇...');
            // 清單上記的是選項的位置，正開著的話要重列，否則會選到別項
            if (dropdown.classList.contains('show')) generateOptions(searchInput.value);
        };
    },
};