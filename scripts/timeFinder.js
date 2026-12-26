// scripts/timeFinder.js
// 「依時段找課」：右下角浮動按鈕開出來的視窗，一次查全校。
//
// 學校自己的「查詢某時段有哪些課」是把點過的節次照順序串成字串（例如 W3W4）去比對，
// 所以先點 W4 再點 W3、或是選了不相鄰的兩節都查不到；點錯不能取消，
// 每查一次要等 3～4 秒，結果還會蓋掉目前的課程清單。
// 這裡改用校方開放資料在本機比對：順序無所謂，選取一變結果就跟著變。

const NthuTimeFinder = {
    // 條件存在 sessionStorage：按「前往加選」會換系所、整頁重載，回來再打開要接得上
    KEY: 'nthuHelperTimeFinder',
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

    // --- 比對 -------------------------------------------------------------

    /**
     * 找出上課時間碰到選取時段的課。
     * @param {Array<Object>} courses - NthuOpenData.buildCourses 的結果
     * @param {Object} query - { slots: ['3-3', '3-4'], keyword, level, hideClash }
     * @param {Array<Object>} enrolled - 已選／已預排的課
     * @param {{ ge: boolean, xClass: boolean }} allow - 允許哪些衝堂
     * @returns {Array<{ course, hits, whole, taken, clash }>}
     *          整堂都落在選取時段內的排前面，其次是佔用選取時段越多的越前面
     */
    search(courses, query, enrolled, allow) {
        const selected = new Set(query.slots);
        const keywords = query.keyword.toLowerCase().split(/\s+/).filter(Boolean);
        const enrolledIds = new Set(enrolled.map(item => NthuCourseParser.normalizeCourseId(item.id)));

        const matches = [];
        courses.forEach(course => {
            const hits = course.time.filter(({ day, slot }) => selected.has(`${day}-${slot}`)).length;
            if (!hits) return;
            if (query.level && query.level !== course.level) return;
            if (!keywords.every(keyword => course.searchText.includes(keyword))) return;

            const taken = enrolledIds.has(course.id);
            const clash = taken ? undefined : enrolled.find(item =>
                NthuCourseFilter.isCourseClashing(course, [item], allow.ge, allow.xClass));
            if (query.hideClash && clash) return;
            matches.push({ course, hits, whole: hits === course.time.length, taken, clash });
        });
        return matches.sort((a, b) => (b.whole - a.whole) || (b.hits - a.hits));
    },

    // 開課單位選單的值：'' 全部、'ge' 所有通識、'ge:核心通識1' 單一類別、'dept:CS' 系所
    matchesUnit(course, unit) {
        if (!unit) return true;
        if (unit === 'ge') return !!course.geCategory;
        const [type, value] = unit.split(':');
        return type === 'ge' ? course.geCategory === value : course.dept === value;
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
        this._query = this.loadQuery({ slots: [], keyword: '', unit: '', level: '', hideClash: context.hideClash });
        this._limit = this.PAGE_SIZE;

        const overlay = document.createElement('div');
        overlay.id = 'nthu-helper-modal-overlay';
        overlay.className = 'opening';
        const content = document.createElement('div');
        content.id = 'nthu-helper-modal-content';
        content.className = 'time-finder-modal';
        content.style.transformOrigin =
            `${originRect.left + originRect.width / 2}px ${originRect.top + originRect.height / 2}px`;
        content.innerHTML = `
            <div class="modal-header">
                <h2>${NthuIcons.svg('clock', 18)}依時段找課</h2>
                <div class="time-finder-summary" role="status"></div>
                <button type="button" class="syllabus-ai-action" data-action="clear">清除時段</button>
                <button id="nthu-helper-modal-close">&times;</button>
            </div>
            <div class="time-finder-body">
                <div class="time-finder-grid">${NthuCourseHelperUI.createTimeGrid()}</div>
                <div class="time-finder-main">
                    <div class="grade-stats-controls">
                        <input type="text" class="grade-stats-keyword" data-field="keyword" placeholder="課名、教師或科號">
                        <select data-field="unit"></select>
                        <select data-field="level" title="依課號判斷：1～4 開頭是大學部，5 以上是研究所">
                            <option value="">大學部＋研究所</option>
                            <option value="undergraduate">大學部</option>
                            <option value="graduate">研究所</option>
                        </select>
                        <label><input type="checkbox" data-field="hideClash"> 隱藏衝堂</label>
                    </div>
                    <div class="time-finder-results"></div>
                </div>
            </div>
        `;
        overlay.appendChild(content);
        document.body.appendChild(overlay);

        this.setupGrid(content.querySelector('.time-finder-grid'));
        this._syncUnitSelect = NthuCourseHelperUI.makeSelectSearchable(content.querySelector('select[data-field="unit"]'));
        content.querySelectorAll('[data-field]').forEach(field => {
            const key = field.dataset.field;
            if (field.type === 'checkbox') field.checked = this._query[key];
            else field.value = this._query[key];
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

        this.refresh();
        if (this._data) return;
        try {
            this._data = await this.loadData();
            this.refresh();
        } catch (error) {
            console.error('讀取全校課程失敗：', error);
            this.showMessage(`讀取全校課程失敗：${error.message}。請關掉這個視窗再開一次。`, true);
        }
    },

    setupGrid(grid) {
        grid.querySelectorAll('.time-slot').forEach(cell => {
            cell.classList.toggle('selected', this._query.slots.includes(`${cell.dataset.day}-${cell.dataset.slot}`));
        });
        grid.querySelectorAll('.time-label').forEach(label => {
            const slot = label.textContent;
            label.innerHTML = `<b>${slot}</b> ${this.START_TIMES[slot]}`;
            label.dataset.slot = slot;
            label.title = '選取整排';
        });
        grid.querySelectorAll('.time-header div').forEach((header, day) => {
            if (!day) return; // 左上角的空格
            header.dataset.day = day;
            header.title = '選取整天';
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
            document.querySelectorAll('.time-finder-grid .time-slot').forEach(cell => cell.classList.remove('selected'));
            this.update({ slots: [] });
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
            console.warn('時段查詢條件儲存失敗：', error);
        }
        this._limit = this.PAGE_SIZE;
        this.renderResults();
        const results = document.querySelector('.time-finder-results');
        if (results) results.scrollTop = 0;
    },

    // 資料或已選課表變了：重畫時間格上的已選課程與結果。視窗沒開就不做事
    refresh() {
        const grid = document.querySelector('.time-finder-grid');
        if (!grid) return;
        NthuCourseHelperUI.updateTimeGridHighlights(this._context.readEnrolled(), grid);
        this.renderResults();
    },

    showMessage(text, isError = false) {
        const results = document.querySelector('.time-finder-results');
        if (!results) return;
        results.innerHTML = `<div class="grade-stats-message${isError ? ' error' : ''}"></div>`;
        results.firstElementChild.textContent = text;
    },

    renderResults() {
        const content = document.querySelector('.time-finder-modal');
        if (!content) return;
        const { slots, unit } = this._query;
        const summary = content.querySelector('.time-finder-summary');
        content.querySelector('[data-action="clear"]').hidden = !slots.length;
        summary.textContent = '';

        const matches = this._data && slots.length
            ? this.search(this._data.courses, this._query, this._context.readEnrolled(), this._context.readAllowedClash())
            : [];
        // 系所的門數要算「還沒套用開課單位」的結果，才看得出切過去有幾門
        this.renderUnitOptions(content.querySelector('select[data-field="unit"]'), matches);

        if (!slots.length) {
            this.showMessage('在左邊點選或拖曳想上課的時段，會列出全校在這些時段的課。');
            return;
        }
        if (!this._data) {
            this.showMessage('正在讀取全校課程…');
            return;
        }

        const shown = matches.filter(({ course }) => this.matchesUnit(course, unit));
        summary.textContent = `已選 ${slots.length} 節，找到 ${shown.length} 門課`;
        if (!shown.length) {
            this.showMessage('沒有符合條件的課。');
            return;
        }

        const page = shown.slice(0, this._limit);
        const section = (title, whole) => {
            const total = shown.filter(match => match.whole === whole).length;
            const rows = page.filter(match => match.whole === whole).map(match => this.rowHTML(match)).join('');
            return rows && `<tbody><tr class="time-finder-section"><th colspan="7">${title}（${total}）</th></tr>${rows}</tbody>`;
        };
        const { term } = this._context;
        const staleTerm = term && term !== this._data.term
            ? `<div class="grade-stats-message error">官方資料目前是 ${this._data.term} 學期，和這一頁的 ${term} 不同，結果僅供參考。</div>`
            : '';
        content.querySelector('.time-finder-results').innerHTML = `
            ${staleTerm}
            <table class="grade-stats-table">
                <thead><tr><th>時間</th><th>課程</th><th>教師</th><th>教室</th><th>學分</th><th>人限</th><th></th></tr></thead>
                ${section('整堂都在選取的時段內', true)}
                ${section('有一部分在選取的時段外', false)}
            </table>
            ${shown.length > page.length
                ? `<button type="button" class="syllabus-ai-action time-finder-more" data-action="more">再顯示 ${Math.min(this.PAGE_SIZE, shown.length - page.length)} 門</button>`
                : ''}
            <div class="grade-stats-hint">資料來源：校方開放資料，每天更新。停開、沒寫上課時間的課，以及華語中心等不在開放資料裡的課不會列出。</div>
        `;
    },

    rowHTML({ course, taken, clash }) {
        const esc = (value) => NthuCourseModal.escapeHtml(value);
        const selected = new Set(this._query.slots);
        const time = course.time.map(({ day, slot }) => {
            const code = this.DAY_CODES[day] + slot;
            return selected.has(`${day}-${slot}`) ? `<b>${code}</b>` : code;
        }).join('');
        const tags = [
            taken ? '<span class="taken">已選</span>' : '',
            clash ? `<span class="clash">與「${esc(clash.name)}」衝堂</span>` : '',
            course.geCategory ? `<span>${esc(course.geCategory)}</span>` : '',
            course.isXClass ? '<span>X-Class</span>' : '',
            course.noExtra ? '<span>不可加簽</span>' : '',
            course.prereq ? `<span title="${esc(course.prereq)}">有擋修</span>` : ''
        ].join('');
        return `
            <tr>
                <td class="time">${time}</td>
                <td><b>${esc(course.name)}</b> <span class="code">${esc(course.rawId)}</span>
                    ${tags && `<div class="nthu-helper-flags">${tags}</div>`}</td>
                <td>${esc(course.teacher)}</td>
                <td>${esc(course.room)}</td>
                <td>${esc(course.credit)}</td>
                <td>${esc(course.limit)}</td>
                <td class="actions">
                    ${this._context.deptNames.has(course.dept) ? `<button type="button" class="syllabus-ai-action" data-action="goto" data-id="${esc(course.id)}">前往加選</button>` : ''}
                    <button type="button" class="syllabus-ai-action" data-action="syllabus" data-id="${esc(course.id)}">大綱</button>
                </td>
            </tr>`;
    },

    renderUnitOptions(select, matches) {
        const { unit, slots } = this._query;
        // 還沒選時段時不寫門數，免得「（0）」看起來像沒有課
        const count = (value) => slots.length
            ? `（${matches.filter(({ course }) => this.matchesUnit(course, value)).length}）`
            : '';
        const option = (value, label, code = '') =>
            `<option value="${value}" data-code="${code}">${NthuCourseModal.escapeHtml(label)}${count(value)}</option>`;

        const categories = [...new Set(matches.map(({ course }) => course.geCategory).filter(Boolean))].sort();
        const depts = [...new Set(matches.map(({ course }) => course.dept))].sort();
        // 目前選的單位在這個時段沒有課時也要留著，否則選單會自己跳回「全部」
        const [type, value] = unit.split(':');
        if (type === 'ge' && value && !categories.includes(value)) categories.push(value);
        if (type === 'dept' && !depts.includes(value)) depts.push(value);

        select.innerHTML = `
            ${option('', '全部開課單位')}
            ${option('ge', '所有通識課')}
            ${categories.map(category => // 「人文學領域」這類名稱沒有通識兩個字，補上才搜得到
                option(`ge:${category}`, category.includes('通識') ? category : `通識 ${category}`)).join('')}
            ${depts.map(dept => option(`dept:${dept}`, `${dept} ${this._context.deptNames.get(dept) || ''}`, dept)).join('')}
        `;
        select.value = unit;
        this._syncUnitSelect();
    }
};
