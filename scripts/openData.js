// scripts/openData.js
// 校方的開放資料 open_course_data.json：當學期全校課程，跟選課頁同網域，可以直接抓。
//
// 用它補上選課頁本身看不到的資訊：
//   - 預排系統的已預排課表沒有「備註」欄，也沒有通識類別標籤，
//     光看頁面判斷不出哪些是 X-Class、哪些是通識課
//   - 停開、不可加簽、擋修散在限制欄的長文字裡，整理成標籤比較好認
//   - 全校課程的上課時間，給「全校找課」用（見 courseFinder.js）
//
// 整份約 3.3MB，但真正有註記的課只有一小部分，整理過後才存進 storage.local。

const NthuOpenData = {
    URL: 'https://www.ccxp.nthu.edu.tw/ccxp/INQUIRE/JH/OPENDATA/open_course_data.json',
    CACHE_KEY: 'openCourseFlags',
    // 註記的內容或格式有改就加 1，舊快取才不會被沿用
    FORMAT: 3,
    // 加退選期間會有異動，每半天重抓一次
    TTL_MS: 12 * 60 * 60 * 1000,

    // 會顯示或拿來搜尋的純文字欄位；擋修說明是 HTML，由 parsePrereq 處理
    TEXT_FIELDS: ['課程中文名稱', '課程英文名稱', '授課教師', '教室與上課時間'],

    HAN_NUMERALS: '一二三四五六七八',
    ROMAN_NUMERALS: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'],
    // 擋修對象寫的是系所簡稱，英文介面換成科號開頭的代碼，比全名短也比較好認
    DEPT_CODES: {
        醫環系: 'BMES', 化工系: 'CHE', 化學系: 'CHEM', 中文系: 'CL', 資工系: 'CS', 醫科系: 'DMS', 經濟系: 'ECON',
        電機系: 'EE', 工科系: 'ESS', 外語系: 'FL', 國際學士班: 'IBP', 工工系: 'IEEM', 藝設系: 'JAD', 音樂系: 'JMU',
        環文系: 'KEC', 幼教系: 'KEE', 教科系: 'KEL', 英教系: 'KENI', 心諮系: 'KPC', 特教系: 'KSPE', 運科系: 'KSS',
        生科系: 'LS', 數學系: 'MATH', 材料系: 'MS', 物理系: 'PHYS', 動機系: 'PME', 計財系: 'QF', 台北政經學院: 'TSE'
    },

    /**
     * 解析擋修說明。原文是一小段 HTML，每行一項，格式固定：
     *   擋修對象 : 全校
     *   先修科目 :
     *   微積分一-成績需C-以上
     *   微積分Ａ一-成績需C-以上
     *   上述條件任選一科，而且      ← 一組條件的結尾，後面可能還有下一組
     *   微積分二-成績需C-以上
     *   上述條件一定要有，則不擋修。
     *
     * 結果會存進快取，而語言隨時可能切換，所以只存拆好的條件，顯示時才由 prereqText 組成句子。
     * @param {string} html - 開放資料的「擋修說明」
     * @param {Map<string, string>} names - buildNames 的結果
     * @returns {{ raw: string } | { target: string, groups: Array<{ any: boolean, and: boolean, rules: Array }> }}
     *          rules 是 [規則, [[中文課名, 英文課名], ...]]，規則例如「C-以上」「曾修」「未修過」；
     *          and 表示和前一組是「且」還是「或」；target 空字串表示全校
     */
    parsePrereq(html, names) {
        const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html');
        const lines = doc.body.textContent.split('\n')
            .map(line => line.replace(/\s+/g, ' ').trim())
            .filter(Boolean);

        let target = '';
        let items = [];
        let and = false;
        const groups = [];
        lines.forEach(line => {
            const targetMatch = line.match(/^擋修對象\s*[:：]\s*(.*)$/);
            if (targetMatch) {
                target = targetMatch[1];
            } else if (line.startsWith('上述條件')) {
                groups.push({ any: line.includes('任選'), and, rules: this.parsePrereqItems(items, names) });
                and = line.includes('而且');
                items = [];
            } else if (!/^先修科目\s*[:：]?$/.test(line)) {
                items.push(line);
            }
        });
        // 格式跟預期不同時照原文顯示，寧可長一點也不要漏掉條件
        if (!groups.length || items.length) return { raw: lines.join(' ') };
        return { target: target === '全校' ? '' : target, groups };
    },

    // 一組條件，例如 ['曾修微積分一(AP先修課程)', '微積分Ａ一-成績需C-以上']，把同樣規則的科目放在一起
    parsePrereqItems(items, names) {
        const byRule = new Map();
        items.forEach(item => {
            const score = item.match(/^(.+)-成績需(.+)$/);
            const taken = item.match(/^(曾修|未修過)(.+)$/);
            const [rule, name] = score ? [score[2], score[1]] : taken ? [taken[1], taken[2]] : ['', item];
            const shortName = name.replace(/\(基[本礎]科目免修測試\)/, '(免修測試)').replace('(AP先修課程)', '(AP)');
            byRule.set(rule, [...(byRule.get(rule) || []), [shortName, this.prereqNameEn(shortName, names)]]);
        });
        return [...byRule];
    },

    // 中文課名 → 英文課名。鍵去掉空白、全形轉半形，因為擋修說明和課名的寫法不一定一樣
    buildNames(rows) {
        return new Map(rows.map(row => [
            this.nameKey(row['課程中文名稱']),
            (row['課程英文名稱'] || '').normalize('NFKC').replace(/\s+/g, ' ').trim()
        ]));
    },

    nameKey(name) {
        return name.normalize('NFKC').replace(/\s+/g, '');
    },

    // 擋修科目的英文名，查不到回傳空字串
    prereqNameEn(name, names) {
        const certificate = name.match(/^(?:日本語能力試驗(N\d)級|CEFR ([ABC]\d))通過$/);
        if (certificate) return certificate[1] ? `JLPT ${certificate[1]}` : `CEFR ${certificate[2]}`;

        const [, title, notes] = this.nameKey(name).match(/^(.+?)((?:\((?:免修測試|AP|數學系)\))*)$/);
        const titleEn = this.titleEn(title, names);
        return titleEn && titleEn + notes.replace('(免修測試)', ' (waiver test)').replace('(AP)', ' (AP)').replace('(數學系)', ' (MATH)');
    },

    titleEn(title, names) {
        // 官方英文名沒有區分微積分 A 和 B，擋修條件卻常常同時列出這幾門
        const calculus = title.match(/^微積分([AB]?)([一二])$/);
        if (calculus) return ['Calculus', calculus[1], calculus[2] === '一' ? 'I' : 'II'].filter(Boolean).join(' ');
        if (names.get(title)) return names.get(title);

        // 擋修的多半是上學期的課（有機化學一），不在這學期的資料裡，改從同系列的課（有機化學二）推回來
        const series = title.match(/^(.+)([一二三四五六七八])(\)?)$/);
        if (!series) return '';
        const [, head, numeral, tail] = series;
        const roman = this.ROMAN_NUMERALS[this.HAN_NUMERALS.indexOf(numeral)];
        for (const [index, other] of [...this.HAN_NUMERALS].entries()) {
            const pattern = new RegExp(`\\b${this.ROMAN_NUMERALS[index]}\\b`);
            const sibling = names.get(head + other + tail) || '';
            if (pattern.test(sibling)) return sibling.replace(pattern, roman);
        }
        return '';
    },

    /**
     * 目前語言的擋修文字，沒有擋修時回傳空字串。
     *
     * 科目那幾行是「不被擋」的條件（例如「未修過機率與統計」是沒修過才能選），
     * 只寫「擋修：未修過…」會被看反，所以一定要註明「符合才可選」。
     *
     * 微積分這類課一組就有十幾項，所以同樣的條件只寫一次：
     *   任一【C-以上：微積分一／微積分Ａ一；曾修：微積分一(AP)】
     * @param {Object} [flag] - 課程註記，或 buildCourses 的課程；擋修條件都放在 prereq
     */
    prereqText(flag) {
        const prereq = flag?.prereq;
        if (!prereq) return '';
        if (prereq.raw) return t('擋修：{text}', { text: prereq.raw });

        const conditions = prereq.groups.reduce((previous, group) => {
            const next = this.prereqGroupText(group);
            if (!previous) return next;
            return group.and ? t('{previous}，且{next}', { previous, next }) : t('{previous}，或{next}', { previous, next });
        }, '');
        return prereq.target
            ? t('擋修（{target}，符合才可選）：{conditions}', { target: this.prereqTargetText(prereq.target), conditions })
            : t('擋修（符合才可選）：{conditions}', { conditions });
    },

    prereqGroupText({ any, rules }) {
        const nameOf = ([name, nameEn]) => NthuI18n.courseName({ name, nameEn });
        if (rules.length === 1 && rules[0][1].length === 1) {
            const [[rule, [course]]] = rules;
            const name = nameOf(course);
            if (rule === '曾修') return t('曾修{name}', { name });
            if (rule === '未修過') return t('未修過{name}', { name });
            return rule ? t('{name}（{rule}）', { name, rule: this.prereqRuleText(rule) }) : name;
        }
        const items = rules.map(([rule, courses]) => {
            const names = courses.map(nameOf).join(any ? t('／') : t('、'));
            return rule ? t('{rule}：{names}', { rule: this.prereqRuleText(rule), names }) : names;
        }).join(t('；'));
        return any ? t('任一【{items}】', { items }) : t('全部【{items}】', { items });
    },

    prereqRuleText(rule) {
        if (rule === '曾修') return t('曾修');
        if (rule === '未修過') return t('未修過');
        if (/^[A-Z][+-]?以上$/.test(rule)) return t('{grade}以上', { grade: rule.slice(0, -2) });
        if (/^\d+分$/.test(rule)) return t('{grade}分', { grade: rule.slice(0, -1) });
        return rule;
    },

    // 擋修對象，例如「材料系大學部」。有任何一段認不得就整個顯示原文，免得中英夾雜更難懂
    prereqTargetText(target) {
        if (!NthuI18n.isEnglish) return target;
        const depts = new RegExp(Object.keys(this.DEPT_CODES).join('|'), 'g');
        const text = target
            .replace(depts, dept => `${this.DEPT_CODES[dept]} `)
            .replace('政治經濟碩士', 'Political Economy master’s students ')
            .replace('大學部', 'undergraduates ')
            .replace('碩士班', 'master’s students ')
            .replace('博士班', 'PhD students ')
            .replace(/([A-Z])班(\s*組)?/, 'class $1')
            .replace(/\s+/g, ' ').trim();
        return /[\u3400-\u9fff]/.test(text) ? target : text;
    },

    /**
     * 把整份課程資料整理成「科號 → 註記」，沒有任何註記的課不列入。
     * @param {Array<Object>} rows - open_course_data.json 的內容
     * @returns {{ term: string, flags: Object<string, Object> }}
     *          註記欄位：ge 通識、xclass、stopped 停開、noExtra 不可加簽、prereq 擋修條件（用 prereqText 顯示）
     */
    buildFlags(rows) {
        const flags = {};
        const names = this.buildNames(rows);
        rows.forEach(row => {
            const entry = this.flagsOf(row, names);
            if (Object.keys(entry).length > 0) {
                flags[NthuCourseParser.normalizeCourseId(row['科號'])] = entry;
            }
        });
        return { term: this.termOf(rows), flags };
    },

    flagsOf(row, names) {
        const has = (value) => !!(value && value.trim());
        const entry = {};
        if (has(row['通識類別'])) entry.ge = true;
        if (/x-class/i.test(row['備註'] || '')) entry.xclass = true;
        if (has(row['停開註記'])) entry.stopped = true;
        if (has(row['不可加簽說明'])) entry.noExtra = true;
        if (has(row['擋修說明'])) entry.prereq = this.parsePrereq(row['擋修說明'], names);
        return entry;
    },

    termOf(rows) {
        return NthuCourseParser.normalizeCourseId(rows[0]['科號']).slice(0, 5);
    },

    /**
     * 把整份課程資料整理成「全校找課」要用的欄位。
     * 時間、isGe、isXClass 的格式跟 parseCourseRow 相同，衝堂判斷才能共用。
     */
    buildCourses(rows) {
        // 每行一筆、用 tab 分欄：教室是「教室\t時間」，教師是「中文名\t英文名」
        const names = this.buildNames(rows);
        const lines = (value) => (value || '').split('\n').filter(line => line.trim()).map(line => line.split('\t'));
        return rows.map(row => {
            const id = NthuCourseParser.normalizeCourseId(row['科號']);
            const [, dept, number] = id.match(/^\d{5}([A-Z]+)(\d+)$/i) || [null, '', ''];
            const places = lines(row['教室與上課時間']);
            const teachers = lines(row['授課教師']);
            const flag = this.flagsOf(row, names);
            const geCategory = (row['通識類別'] || '').trim();
            const core = geCategory.match(/^核心通識.*?(\d)$/);
            return {
                id,
                rawId: row['科號'],
                dept,
                level: number[0] >= '5' ? 'graduate' : 'undergraduate',
                name: row['課程中文名稱'].trim(),
                nameEn: (row['課程英文名稱'] || '').trim(),
                teacher: teachers.map(([zh, en]) => (zh || en || '').trim()).join('、'),
                // 英文名本身帶逗號（TING, CHUAN-KANG），多位教師改用分號隔開
                teacherEn: teachers.map(([zh, en]) => (en || zh || '').trim()).join('; '),
                time: NthuCourseParser.parseTimeCode(places.map(([, time]) => time || '').join('')),
                room: [...new Set(places.map(([room]) => room.replace(/\s+/g, ' ').trim()))].join('、'),
                credit: row['學分數'],
                limit: row['人限'],
                isGe: !!flag.ge,
                geCategory: core ? `核心通識${core[1]}` : geCategory.split(' ')[0],
                isXClass: !!flag.xclass,
                stopped: !!flag.stopped,
                noExtra: !!flag.noExtra,
                prereq: flag.prereq,
                // 英文課名、英文教師名也找得到。NFKC 把全形英數轉成半形，「微積分A」才搜得到「微積分Ａ」
                searchText: [id, row['課程中文名稱'], row['課程英文名稱'], row['授課教師']]
                    .join(' ').normalize('NFKC').toLowerCase()
            };
        });
    },

    async fetchRows() {
        // no-cache：沿用瀏覽器快取，但先跟伺服器確認有沒有更新（沒變只回 304）
        const response = await fetch(this.URL, { cache: 'no-cache' });
        if (!response.ok) throw new Error(t('伺服器錯誤: {status}', { status: response.status }));
        const rows = await response.json();
        if (!Array.isArray(rows) || !rows.length || !rows[0]['科號']) {
            throw new Error(t('開放資料的格式和預期不同'));
        }
        rows.forEach(row => this.TEXT_FIELDS.forEach(field => { row[field] = this.decodeRareChars(row[field]); }));
        return rows;
    },

    // Big5 沒有的字在資料裡寫成 &#28702; 或 &#x6052;（多半是教師名字），不還原會顯示成代碼，也搜尋不到
    decodeRareChars(value) {
        return (value || '').replace(/&#(x[0-9a-f]+|\d+);/gi, (entity, code) => {
            const point = Number(code[0].toLowerCase() === 'x' ? `0${code}` : code);
            return point <= 0x10FFFF ? String.fromCodePoint(point) : entity;
        });
    },

    /**
     * 全校課程。不另外存一份：瀏覽器本來就有快取這個檔案，沒更新時只要跟伺服器確認一下。
     * @returns {Promise<{ term: string, courses: Array<Object> }>}
     */
    async fetchCourses() {
        const rows = await this.fetchRows();
        return { term: this.termOf(rows), courses: this.buildCourses(rows) };
    },

    /**
     * 取得這個學期的課程註記。有快取就先給，過期再重抓一次，所以 onFlags 可能被呼叫兩次。
     *
     * @param {string} term - 頁面的學期代碼，例如 '11520'；空字串表示無從得知，直接採用資料的學期
     * @param {Function} onFlags - 參數為「科號 → 註記」
     * @returns {Promise<boolean>} 有沒有這個學期的資料；沒有的話呼叫端要用別的方法判斷
     */
    async prime(term, onFlags) {
        let cached = null;
        try {
            cached = (await chrome.storage.local.get(this.CACHE_KEY))[this.CACHE_KEY] || null;
        } catch (error) {
            console.error('讀取開放資料快取失敗：', error);
        }
        if (cached && cached.format !== this.FORMAT) cached = null;
        const matches = (data) => !!data && (!term || data.term === term);

        if (matches(cached)) onFlags(cached.flags);
        // 學期不符但仍在時效內也不重抓：代表校方的資料還沒換到這個學期
        if (cached && Date.now() - (cached.fetchedAt || 0) < this.TTL_MS) return matches(cached);

        let fresh;
        try {
            fresh = this.buildFlags(await this.fetchRows());
        } catch (error) {
            console.error('抓取開放資料失敗：', error);
            return matches(cached);
        }
        try {
            await chrome.storage.local.set({ [this.CACHE_KEY]: { ...fresh, format: this.FORMAT, fetchedAt: Date.now() } });
        } catch (error) {
            console.error('寫入開放資料快取失敗：', error);
        }
        if (matches(fresh)) onFlags(fresh.flags);
        return matches(fresh);
    }
};
