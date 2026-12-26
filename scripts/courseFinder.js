// scripts/courseFinder.js
// 「全校找課」：右下角浮動按鈕開出來的視窗。時段、關鍵字、開課單位可以任意組合，
// 有給哪個條件就用哪個，查的是全校的課；頁面上的篩選面板則只管目前這個系所的清單。
//
// 學校自己的「查詢某時段有哪些課」是把點過的節次照順序串成字串（例如 W3W4）去比對，
// 所以先點 W4 再點 W3、或是選了不相鄰的兩節都查不到；點錯不能取消，
// 每查一次要等 3～4 秒，結果還會蓋掉目前的課程清單。
// 這裡改用校方開放資料在本機比對：順序無所謂，條件一變結果就跟著變。
//
// 大綱全文是另一個來源（見 courseArchive.js），要另外下載約 4 MB，而且常見的詞
// 會命中好幾百門課，所以要使用者勾選才搜。它失敗時其他條件照常能查。

const NthuCourseFinder = {
    // 條件存在 sessionStorage：按「前往加選」會換系所、整頁重載，回來再打開要接得上
    KEY: 'nthuHelperCourseFinder',
    EMPTY_FILTERS: { slots: [], keyword: '', unit: '', level: '' },
    PAGE_SIZE: 60,
    DAY_CODES: ['', 'M', 'T', 'W', 'R', 'F', 'S', 'U'],
    START_TIMES: {
        1: '08:00', 2: '09:00', 3: '10:10', 4: '11:10', n: '12:10', 5: '13:20', 6: '14:20',
        7: '15:30', 8: '16:30', 9: '17:30', a: '18:30', b: '19:30', c: '20:30', d: '21:30'
    },

    _data: null,    // 抓過就留著，同一頁重開視窗不用再等
    _context: null, // open() 收到的參數
    _query: null,
    _limit: 0,
    // 目前關鍵字的大綱搜尋：{ key, status: 'loading' | 'done' | 'error', hits, updatedAt, error }
    _syllabus: null,
    _syncUnitSelect: null, // 開課單位的選項重建後，讓可搜尋的選單跟上

    // --- 資料 -------------------------------------------------------------

    async loadData() {
        const { term, courses } = await NthuOpenData.fetchCourses();
        const data = { term, courses: courses.filter(course => !course.stopped) };

        // 官方資料有些課沒寫時間（體育課最多），到課務組平台補。
        // 論文、專題研究本來就沒有固定時間，不用查
        const missing = data.courses.filter(course => !course.time.length && !/論文|專題研究/.test(course.name));
        this.fillTimes(missing);
        return data;
    },

    // 補時間是額外的，不擋住結果：補到了再重畫一次，失敗就維持原樣
    async fillTimes(courses) {
        try {
            const times = await askCourseArchive('COURSE_TIMES', { courseIds: courses.map(course => course.id) });
            courses.forEach(course => {
                course.time = NthuCourseParser.parseTimeCode(times[course.id] || '');
            });
            this.refresh();
        } catch (error) {
            console.error('補齊上課時間失敗：', error);
        }
    },

    loadQuery(defaults) {
        try {
            return { ...defaults, ...JSON.parse(sessionStorage.getItem(this.KEY)) };
        } catch (error) {
            return defaults;
        }
    },

    // 全形英數轉半形、忽略大小寫，用空白或逗號分隔；每個關鍵字都要符合
    keywords() {
        return this._query.keyword.normalize('NFKC').toLowerCase().split(/[\s,、;]+/).filter(Boolean);
    },

    // 讓大綱搜尋跟上目前的關鍵字。打字途中不送出，停下來才查
    syncSyllabus() {
        const keywords = this.keywords();
        if (!this._query.inSyllabus || !keywords.length || !this._data) {
            this._syllabus = null;
            return;
        }
        const key = keywords.join(' ');
        if (this._syllabus?.key === key) return;

        const search = { key, status: 'loading', hits: {} };
        this._syllabus = search;
        setTimeout(async () => {
            if (this._syllabus !== search) return; // 關鍵字又改了
            try {
                Object.assign(search, await askCourseArchive('SYLLABUS_SEARCH', { term: this._data.term, keywords }), { status: 'done' });
            } catch (error) {
                console.error('搜尋課程大綱失敗：', error);
                Object.assign(search, { status: 'error', error: error.message });
            }
            if (this._syllabus === search) this.renderResults();
        }, 300);
    },

    // --- 比對 -------------------------------------------------------------

    /**
     * 找出符合條件的課，沒給的條件就不限制（開課單位另外由 matchesUnit 篩）。
     * @param {Array<Object>} courses - NthuOpenData.buildCourses 的結果
     * @param {Object} query - { slots: ['3-3', '3-4'], keywords, syllabusHits, level, hideClash }
     *        syllabusHits 是大綱裡有關鍵字的課，格式見 CourseArchive.search
     * @param {Array<Object>} enrolled - 已選／已預排的課
     * @param {{ ge: boolean, xClass: boolean }} allow - 允許哪些衝堂
     * @returns {Array<{ course, hits, whole, named, syllabus, taken, clash }>}
     *          依序比：整堂都落在選取時段內、課名教師科號就符合、
     *          大綱裡出現較多次、佔用較多選取的時段
     */
    search(courses, query, enrolled, allow) {
        const selected = new Set(query.slots);
        const enrolledIds = new Set(enrolled.map(item => NthuCourseParser.normalizeCourseId(item.id)));

        const matches = [];
        courses.forEach(course => {
            const hits = course.time.filter(({ day, slot }) => selected.has(`${day}-${slot}`)).length;
            if (selected.size && !hits) return;
            if (query.level && query.level !== course.level) return;
            const named = query.keywords.every(keyword => course.searchText.includes(keyword));
            const syllabus = query.syllabusHits[course.id];
            if (!named && !syllabus) return;

            const taken = enrolledIds.has(course.id);
            const clash = taken ? undefined : enrolled.find(item =>
                NthuCourseFilter.isCourseClashing(course, [item], allow.ge, allow.xClass));
            if (query.hideClash && clash) return;
            matches.push({ course, hits, whole: hits === course.time.length, named, syllabus, taken, clash });
        });
        const count = (match) => match.syllabus ? match.syllabus.count : 0;
        return matches.sort((a, b) =>
            (b.whole - a.whole) || (b.named - a.named) || (count(b) - count(a)) || (b.hits - a.hits));
    },

    // 開課單位選單的值：'' 全部、'ge' 所有通識、'ge:核心通識1' 單一類別、'dept:CS' 系所
    matchesUnit(course, unit) {
        if (!unit) return true;
        if (unit === 'ge') return !!course.geCategory;
        const [type, value] = unit.split(':');
        return type === 'ge' ? course.geCategory === value : course.dept === value;
    },

    // geCategory 是比對用的資料值（「核心通識1」「人文學領域」），只在顯示時翻譯
    geCategoryText(category) {
        const core = category.match(/^核心通識(\d)$/);
        if (core) return t('核心通識{number}', { number: core[1] });
        const names = {
            自然科學領域: t('自然科學領域'),
            社會科學領域: t('社會科學領域'),
            人文學領域: t('人文學領域')
        };
        return names[category] || category;
    },

    // 選課頁的系所選單有「CS 資工系 Department of Computer Science」和「資工系(CS)」兩種寫法，
    // 英文介面只留最後面的英文，沒有英文的就用原文
    deptText(dept) {
        const name = this._context.deptNames.get(dept) || '';
        if (!NthuI18n.isEnglish) return `${dept} ${name}`;
        const english = name.match(/[\u3400-\u9fff]\S*\s+([^\u3400-\u9fff]*[a-z][^\u3400-\u9fff]*)$/i);
        return `${dept} ${english ? english[1] : name}`;
    },

    // 已選課表可能只有中文課名，英文介面用科號到全校資料裡找英文名
    enrolledName({ id, name, nameEn }) {
        const courseId = NthuCourseParser.normalizeCourseId(id);
        const official = this._data.courses.find(course => course.id === courseId);
        return NthuI18n.courseName({ name, nameEn: nameEn || official?.nameEn });
    },

    // --- 視窗 -------------------------------------------------------------

    /**
     * @param {Object} context
     * @param {string} context.term - 頁面的學期代碼；空字串表示無從得知
     * @param {Map<string, string>} context.deptNames - 系所代碼 → 名稱
     * @param {boolean} context.hideClash - 「隱藏衝堂」第一次開啟時的預設值
     * @param {Function} context.readEnrolled - 讀取已選／已預排的課
     * @param {Function} context.readAllowedClash - 回傳 { ge, xClass }
     * @param {Function} context.onGoTo - 前往某門課所在的那一列
     * @param {Function} context.onOpenSyllabus - 開啟大綱，參數為原始科號
     * @param {DOMRect} originRect - 觸發按鈕的位置，用於展開動畫的原點
     */
    async open(context, originRect) {
        NthuCourseModal.close(true);
        this._context = context;
        this._query = this.loadQuery({ ...this.EMPTY_FILTERS, inSyllabus: false, hideClash: context.hideClash });
        this._limit = this.PAGE_SIZE;
        if (this._syllabus?.status === 'error') this._syllabus = null; // 重開視窗就再試一次

        const overlay = document.createElement('div');
        overlay.id = 'nthu-helper-modal-overlay';
        overlay.className = 'opening';
        const content = document.createElement('div');
        content.id = 'nthu-helper-modal-content';
        content.className = 'course-finder-modal';
        content.style.transformOrigin =
            `${originRect.left + originRect.width / 2}px ${originRect.top + originRect.height / 2}px`;
        content.innerHTML = `
            <div class="modal-header">
                <h2>${NthuIcons.svg('search', 18)}${t('全校找課')}</h2>
                <div class="course-finder-summary" role="status"></div>
                <button type="button" class="syllabus-ai-action" data-action="clear">${t('清除條件')}</button>
                <button id="nthu-helper-modal-close">&times;</button>
            </div>
            <div class="course-finder-body">
                <div class="course-finder-grid">${NthuCourseHelperUI.createTimeGrid()}</div>
                <div class="course-finder-main">
                    <div class="grade-stats-controls">
                        <input type="text" class="grade-stats-keyword" data-field="keyword" placeholder="${t('課名、教師或科號')}">
                        <label title="${t('在課程大綱全文裡找關鍵字。第一次使用會下載約 4 MB 的資料，比對在你的電腦上進行')}"><input type="checkbox" data-field="inSyllabus"> ${t('也搜尋大綱')}</label>
                        <select data-field="unit"></select>
                        <select data-field="level" title="${t('依課號判斷：1～4 開頭是大學部，5 以上是研究所')}">
                            <option value="">${t('大學部＋研究所')}</option>
                            <option value="undergraduate">${t('大學部')}</option>
                            <option value="graduate">${t('研究所')}</option>
                        </select>
                        <label><input type="checkbox" data-field="hideClash"> ${t('隱藏衝堂')}</label>
                    </div>
                    <div class="course-finder-results"></div>
                </div>
            </div>
        `;
        overlay.appendChild(content);
        document.body.appendChild(overlay);

        this.setupGrid(content.querySelector('.course-finder-grid'));
        this.showQuery(content);
        this._syncUnitSelect = NthuCourseHelperUI.makeSelectSearchable(content.querySelector('select[data-field="unit"]'));
        content.querySelectorAll('[data-field]').forEach(field => {
            const key = field.dataset.field;
            field.addEventListener(field.type === 'text' ? 'input' : 'change', () => {
                this.update({ [key]: field.type === 'checkbox' ? field.checked : field.value });
            });
        });
        content.addEventListener('click', (event) => {
            const button = event.target.closest('button[data-action]');
            if (button) this.onAction(button);
        });
        content.querySelector('#nthu-helper-modal-close').addEventListener('click', () => NthuCourseModal.close());
        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) NthuCourseModal.close();
        });

        content.querySelector('[data-field="keyword"]').focus({ preventScroll: true });
        this.syncSyllabus();
        this.refresh();
        if (this._data) return;
        try {
            this._data = await this.loadData();
            this.syncSyllabus();
            this.refresh();
        } catch (error) {
            console.error('讀取全校課程失敗：', error);
            this.showMessage(t('讀取全校課程失敗：{error}。請關掉這個視窗再開一次。', { error: error.message }), true);
        }
    },

    // 把目前的條件填回各個控制項。開課單位的選項跟著結果變，由 renderUnitOptions 處理
    showQuery(content) {
        content.querySelectorAll('.time-slot').forEach(cell => {
            cell.classList.toggle('selected', this._query.slots.includes(`${cell.dataset.day}-${cell.dataset.slot}`));
        });
        content.querySelectorAll('[data-field]').forEach(field => {
            const value = this._query[field.dataset.field];
            if (field.type === 'checkbox') field.checked = value;
            else field.value = value;
        });
    },

    setupGrid(grid) {
        grid.querySelectorAll('.time-label').forEach(label => {
            const slot = label.textContent;
            label.innerHTML = `<b>${slot}</b> ${this.START_TIMES[slot]}`;
            label.dataset.slot = slot;
            label.title = t('選取整排');
        });
        grid.querySelectorAll('.time-header div').forEach((header, day) => {
            if (!day) return; // 左上角的空格
            header.dataset.day = day;
            header.title = t('選取整天');
        });

        const commit = () => this.update({
            slots: [...grid.querySelectorAll('.time-slot.selected')].map(cell => `${cell.dataset.day}-${cell.dataset.slot}`)
        });
        setupTimeGridDragSelection(grid, commit);
        // 點星期或節次一次選整天／整排，已經全選時再點一次就取消
        grid.addEventListener('click', (event) => {
            const header = event.target.closest('.time-header [data-day], .time-label');
            if (!header) return;
            const { day, slot } = header.dataset;
            const cells = [...grid.querySelectorAll(`.time-slot${day ? `[data-day="${day}"]` : `[data-slot="${slot}"]`}`)];
            const select = !cells.every(cell => cell.classList.contains('selected'));
            cells.forEach(cell => cell.classList.toggle('selected', select));
            commit();
        });
    },

    onAction(button) {
        const { action, id } = button.dataset;
        if (action === 'clear') {
            this.update(this.EMPTY_FILTERS);
            this.showQuery(button.closest('.course-finder-modal'));
        } else if (action === 'more') {
            this._limit += this.PAGE_SIZE;
            this.renderResults();
        } else {
            const course = this._data.courses.find(item => item.id === id);
            if (action === 'goto') this._context.onGoTo(course);
            if (action === 'syllabus') this._context.onOpenSyllabus(course.rawId);
        }
    },

    update(patch) {
        Object.assign(this._query, patch);
        try {
            sessionStorage.setItem(this.KEY, JSON.stringify(this._query));
        } catch (error) {
            console.warn('找課條件儲存失敗：', error);
        }
        this._limit = this.PAGE_SIZE;
        this.syncSyllabus();
        this.renderResults();
        const results = document.querySelector('.course-finder-results');
        if (results) results.scrollTop = 0;
    },

    // 資料或已選課表變了：重畫時間格上的已選課程與結果。視窗沒開就不做事
    refresh() {
        const grid = document.querySelector('.course-finder-grid');
        if (!grid) return;
        NthuCourseHelperUI.updateTimeGridHighlights(this._context.readEnrolled(), grid);
        this.renderResults();
    },

    showMessage(text, isError = false) {
        const results = document.querySelector('.course-finder-results');
        if (results) results.innerHTML = this.messageHTML(text, isError);
    },

    messageHTML(text, isError = false) {
        return `<div class="grade-stats-message${isError ? ' error' : ''}">${NthuCourseModal.escapeHtml(text)}</div>`;
    },

    renderResults() {
        const content = document.querySelector('.course-finder-modal');
        if (!content) return;
        const { slots, unit, level } = this._query;
        const keywords = this.keywords();
        const summary = content.querySelector('.course-finder-summary');
        content.querySelector('[data-action="clear"]').hidden = !(slots.length || keywords.length || unit || level);
        summary.textContent = '';

        const matches = this._data
            ? this.search(
                this._data.courses,
                { ...this._query, keywords, syllabusHits: this._syllabus?.hits || {} },
                this._context.readEnrolled(),
                this._context.readAllowedClash()
            )
            : [];
        this.renderUnitOptions(content.querySelector('select[data-field="unit"]'), matches);

        if (!slots.length && !keywords.length && !unit) {
            this.showMessage(t('在左邊點選或拖曳想上課的時段，或是輸入關鍵字、挑開課單位，就會列出全校符合的課。'));
            return;
        }
        if (!this._data) {
            this.showMessage(t('正在讀取全校課程…'));
            return;
        }

        const shown = matches.filter(({ course }) => this.matchesUnit(course, unit));
        summary.textContent = slots.length
            ? t('已選 {slots} 節，找到 {count} 門課', { slots: slots.length, count: shown.length })
            : t('找到 {count} 門課', { count: shown.length });
        const emptyMessage = this._syllabus?.status === 'loading' ? '' : this.messageHTML(t('沒有符合條件的課。'));
        content.querySelector('.course-finder-results').innerHTML =
            this.noticesHTML() + (shown.length ? this.tableHTML(shown) : emptyMessage);
    },

    // 結果上方的提示：學期不符、大綱搜尋的進度與失敗原因
    noticesHTML() {
        const notice = (text, isError = false) =>
            `<div class="course-finder-notice${isError ? ' error' : ''}">${NthuCourseModal.escapeHtml(text)}</div>`;
        const notices = [];

        const { term } = this._context;
        if (term && term !== this._data.term) {
            notices.push(notice(t('官方資料目前是 {dataTerm} 學期，和這一頁的 {term} 不同，結果僅供參考。', { dataTerm: this._data.term, term }), true));
        }
        if (this._syllabus?.status === 'loading') {
            notices.push(notice(t('正在搜尋大綱內容…第一次使用要先下載約 4 MB 的資料。')));
        }
        if (this._syllabus?.status === 'error') {
            notices.push(notice(t('大綱搜尋失敗：{error}目前只列出課名、教師或科號符合的課。', { error: this._syllabus.error }), true));
        }
        // 清大的大綱範本有「AI 使用規則」欄位，搜 AI 幾乎每門課都會中
        if (this._syllabus && this.keywords().includes('ai')) {
            notices.push(notice(t('大綱範本本來就有「AI 使用規則」一欄，搜尋「AI」會找到很多不相關的課，建議改用「人工智慧」。')));
        }
        return notices.join('');
    },

    tableHTML(shown) {
        const page = shown.slice(0, this._limit);
        const rows = (matches) => matches.map(match => this.rowHTML(match)).join('');
        const section = (title, whole) => {
            const total = shown.filter(match => match.whole === whole).length;
            const body = rows(page.filter(match => match.whole === whole));
            return body && `<tbody><tr class="course-finder-section"><th colspan="7">${t('{label}（{count}）', { label: title, count: total })}</th></tr>${body}</tbody>`;
        };
        const updated = this._syllabus?.updatedAt ? new Date(this._syllabus.updatedAt) : null;
        return `
            <table class="grade-stats-table">
                <thead><tr><th>${t('時間')}</th><th>${t('課程')}</th><th>${t('教師')}</th><th>${t('教室')}</th><th>${t('學分')}</th><th>${t('人限')}</th><th></th></tr></thead>
                ${this._query.slots.length
                    ? section(t('整堂都在選取的時段內'), true) + section(t('有一部分在選取的時段外'), false)
                    : `<tbody>${rows(page)}</tbody>`}
            </table>
            ${shown.length > page.length
                ? `<button type="button" class="syllabus-ai-action course-finder-more" data-action="more">${t('再顯示 {count} 門', { count: Math.min(this.PAGE_SIZE, shown.length - page.length) })}</button>`
                : ''}
            <div class="grade-stats-hint">
                ${this._query.slots.length
                    ? t('課程資料來源：校方開放資料，每天更新。停開的課，以及華語中心等不在開放資料裡的課不會列出，沒寫上課時間的課也不會。')
                    : t('課程資料來源：校方開放資料，每天更新。停開的課，以及華語中心等不在開放資料裡的課不會列出。')}
                ${updated ? t('大綱來源：{source}，更新於 {date}。', { source: NthuCourseModal.ARCHIVE_SOURCE, date: `${updated.getMonth() + 1}/${updated.getDate()}` }) : ''}
            </div>`;
    },

    rowHTML({ course, syllabus, taken, clash }) {
        const esc = (value) => NthuCourseModal.escapeHtml(value);
        const selected = new Set(this._query.slots);
        const time = course.time.map(({ day, slot }) => {
            const code = this.DAY_CODES[day] + slot;
            return selected.has(`${day}-${slot}`) ? `<b>${code}</b>` : code;
        }).join('');
        const tags = [
            taken ? `<span class="taken">${t('已選')}</span>` : '',
            clash ? `<span class="clash">${t('與「{name}」衝堂', { name: esc(this.enrolledName(clash)) })}</span>` : '',
            course.geCategory ? `<span>${esc(this.geCategoryText(course.geCategory))}</span>` : '',
            course.isXClass ? '<span>X-Class</span>' : '',
            course.noExtra ? `<span>${t('不可加簽')}</span>` : '',
            course.prereq ? `<span title="${esc(NthuOpenData.prereqText(course))}">${t('有擋修')}</span>` : ''
        ].join('');
        const snippets = (syllabus?.snippets || [])
            .map(({ before, hit, after }) => `<span>${esc(before)}<mark>${esc(hit)}</mark>${esc(after)}</span>`)
            .join('');
        return `
            <tr${snippets && ' class="has-snippets"'}>
                <td class="time">${time}</td>
                <td><b>${esc(NthuI18n.courseName(course))}</b> <span class="code">${esc(course.rawId)}</span>
                    ${tags && `<div class="nthu-helper-flags">${tags}</div>`}</td>
                <td>${esc(NthuI18n.isEnglish ? course.teacherEn : course.teacher)}</td>
                <td>${esc(course.room)}</td>
                <td>${esc(course.credit)}</td>
                <td>${esc(course.limit)}</td>
                <td class="actions">
                    ${this._context.deptNames.has(course.dept) ? `<button type="button" class="syllabus-ai-action" data-action="goto" data-id="${esc(course.id)}">${t('前往加選')}</button>` : ''}
                    <button type="button" class="syllabus-ai-action" data-action="syllabus" data-id="${esc(course.id)}">${t('大綱')}</button>
                </td>
            </tr>
            ${snippets && `<tr class="course-finder-snippets"><td colspan="7"><div>${snippets}</div></td></tr>`}`;
    },

    // 門數是還沒套用開課單位的結果，才看得出切過去有幾門
    renderUnitOptions(select, matches) {
        const { unit } = this._query;
        const counts = new Map();
        const add = (value) => counts.set(value, (counts.get(value) || 0) + 1);
        matches.forEach(({ course }) => {
            add(`dept:${course.dept}`);
            if (course.geCategory) {
                add('ge');
                add(`ge:${course.geCategory}`);
            }
        });
        // 目前選的單位沒有符合的課時也要留著，否則選單會自己跳回「全部」
        if (unit && !counts.has(unit)) counts.set(unit, 0);

        // 資料還沒讀到時不寫門數，免得「（0）」看起來像沒有課。
        // keywords 是中文原名：英文介面的選項只有英文，留著才能照樣用中文搜尋
        const option = (value, label, count, keywords, code = '') => {
            const text = this._data ? t('{label}（{count}）', { label, count }) : label;
            const esc = (raw) => NthuCourseModal.escapeHtml(raw);
            return `<option value="${value}" data-code="${code}" data-keywords="${esc(keywords)}">${esc(text)}</option>`;
        };
        const optionsOf = (prefix, toOption) => [...counts.keys()]
            .filter(value => value.startsWith(prefix))
            .sort()
            .map(value => toOption(value, value.slice(prefix.length)))
            .join('');
        select.innerHTML = `
            ${option('', t('全部開課單位'), matches.length, '全部開課單位')}
            ${option('ge', t('所有通識課'), counts.get('ge') || 0, '所有通識課')}
            ${optionsOf('ge:', (value, category) => { // 「人文學領域」這類名稱沒有通識兩個字，補上才搜得到
                const name = this.geCategoryText(category);
                const label = category.includes('通識') ? name : t('通識 {category}', { category: name });
                return option(value, label, counts.get(value), `通識 ${category}`);
            })}
            ${optionsOf('dept:', (value, dept) =>
                option(value, this.deptText(dept), counts.get(value), this._context.deptNames.get(dept) || '', dept))}
        `;
        select.value = unit;
        this._syncUnitSelect();
    }
};
