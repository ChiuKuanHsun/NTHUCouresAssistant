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
    FORMAT: 2,
    // 加退選期間會有異動，每半天重抓一次
    TTL_MS: 12 * 60 * 60 * 1000,

    /**
     * 把擋修說明整理成短句。原文是一小段 HTML，每行一項，格式固定：
     *   擋修對象 : 全校
     *   先修科目 :
     *   微積分一-成績需C-以上
     *   微積分Ａ一-成績需C-以上
     *   上述條件任選一科，而且      ← 一組條件的結尾，後面可能還有下一組
     *   微積分二-成績需C-以上
     *   上述條件一定要有，則不擋修。
     *
     * 科目那幾行是「不被擋」的條件（例如「未修過機率與統計」是沒修過才能選），
     * 只寫「擋修：未修過…」會被看反，所以一定要註明「符合才可選」。
     *
     * 微積分這類課一組就有十幾項，所以同樣的條件只寫一次：
     *   任一【C-以上：微積分一／微積分Ａ一；曾修：微積分一(AP)】
     */
    formatPrereq(html) {
        const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html');
        const lines = doc.body.textContent.split('\n')
            .map(line => line.replace(/\s+/g, ' ').trim())
            .filter(Boolean);

        let target = '';
        let items = [];
        let joiner = '';
        const groups = [];
        lines.forEach(line => {
            const targetMatch = line.match(/^擋修對象\s*[:：]\s*(.*)$/);
            if (targetMatch) {
                target = targetMatch[1];
            } else if (line.startsWith('上述條件')) {
                groups.push(joiner + this.formatPrereqGroup(items, line.includes('任選')));
                joiner = line.includes('而且') ? '，且' : '，或';
                items = [];
            } else if (!/^先修科目\s*[:：]?$/.test(line)) {
                items.push(line);
            }
        });
        // 格式跟預期不同時照原文顯示，寧可長一點也不要漏掉條件
        if (!groups.length || items.length) return `擋修：${lines.join(' ')}`;

        const scope = target && target !== '全校' ? `${target}，` : '';
        return `擋修（${scope}符合才可選）：${groups.join('')}`;
    },

    // 一組條件，例如 ['曾修微積分一(AP先修課程)', '微積分Ａ一-成績需C-以上']
    formatPrereqGroup(items, isAny) {
        const byRule = new Map(); // 「C-以上」「曾修」「未修過」→ 科目
        items.forEach(item => {
            const score = item.match(/^(.+)-成績需(.+)$/);
            const taken = item.match(/^(曾修|未修過)(.+)$/);
            const [rule, name] = score ? [score[2], score[1]] : taken ? [taken[1], taken[2]] : ['', item];
            const shortName = name.replace(/\(基[本礎]科目免修測試\)/, '(免修測試)').replace('(AP先修課程)', '(AP)');
            byRule.set(rule, [...(byRule.get(rule) || []), shortName]);
        });

        if (items.length === 1) {
            const [[rule, [name]]] = byRule;
            return /^(曾修|未修過)$/.test(rule) ? rule + name : name + (rule && `（${rule}）`);
        }
        const parts = [...byRule].map(([rule, names]) =>
            (rule && `${rule}：`) + names.join(isAny ? '／' : '、'));
        return `${isAny ? '任一' : '全部'}【${parts.join('；')}】`;
    },

    /**
     * 把整份課程資料整理成「科號 → 註記」，沒有任何註記的課不列入。
     * @param {Array<Object>} rows - open_course_data.json 的內容
     * @returns {{ term: string, flags: Object<string, Object> }}
     *          註記欄位：ge 通識、xclass、stopped 停開、noExtra 不可加簽、prereq 擋修條件
     */
    buildFlags(rows) {
        const flags = {};
        rows.forEach(row => {
            const entry = this.flagsOf(row);
            if (Object.keys(entry).length > 0) {
                flags[NthuCourseParser.normalizeCourseId(row['科號'])] = entry;
            }
        });
        return { term: this.termOf(rows), flags };
    },

    flagsOf(row) {
        const has = (value) => !!(value && value.trim());
        const entry = {};
        if (has(row['通識類別'])) entry.ge = true;
        if (/x-class/i.test(row['備註'] || '')) entry.xclass = true;
        if (has(row['停開註記'])) entry.stopped = true;
        if (has(row['不可加簽說明'])) entry.noExtra = true;
        if (has(row['擋修說明'])) entry.prereq = this.formatPrereq(row['擋修說明']);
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
        const lines = (value) => (value || '').split('\n').filter(line => line.trim()).map(line => line.split('\t'));
        return rows.map(row => {
            const id = NthuCourseParser.normalizeCourseId(row['科號']);
            const [, dept, number] = id.match(/^\d{5}([A-Z]+)(\d+)$/i) || [null, '', ''];
            const places = lines(row['教室與上課時間']);
            const teachers = lines(row['授課教師']);
            const flag = this.flagsOf(row);
            const geCategory = (row['通識類別'] || '').trim();
            const core = geCategory.match(/^核心通識.*?(\d)$/);
            return {
                id,
                rawId: row['科號'],
                dept,
                level: number[0] >= '5' ? 'graduate' : 'undergraduate',
                name: row['課程中文名稱'].trim(),
                teacher: teachers.map(([zh, en]) => (zh || en || '').trim()).join('、'),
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
        if (!response.ok) throw new Error(`伺服器錯誤: ${response.status}`);
        const rows = await response.json();
        if (!Array.isArray(rows) || !rows.length || !rows[0]['科號']) {
            throw new Error('開放資料的格式和預期不同');
        }
        return rows;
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
