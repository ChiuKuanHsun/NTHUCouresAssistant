// scripts/courseArchive.js
// 由 background.js 載入。讀取課務組「全校課程探索與查詢平台」的公開資料檔：
//   semesters.json          有哪些學期、各自的更新時間
//   history/<系所>.json     108 學年度起每門課的開課紀錄（資工系壓縮後約 11KB）
//   syllabi-<學期>.json     該學期所有課程大綱的全文（壓縮後約 4MB）
//
// 平台說明頁：https://curricul.site.nthu.edu.tw/p/404-1208-318709.php
//
// 放在背景程式抓而不是內容腳本，有兩個原因：
//   1. 選課頁的網址帶有登入憑證，由背景程式發送就不會有任何來源頁面的資訊
//   2. 大綱全文解開後有十幾 MB，不該塞進選課頁的記憶體
//
// 這是第三方的靜態檔，沒有承諾格式不變，所以任何一步失敗都只回報錯誤，
// 不影響選課頁原本的功能。

const CourseArchive = {
    BASE: 'https://hsu-pei-chun.github.io/nthu-syllabus-search/data',
    CACHE_NAME: 'nthu-course-archive',
    MAX_RESULTS: 200,
    SNIPPET_RADIUS: 36,

    // 只是加速用的暫存：service worker 閒置約 30 秒就會被關掉，沒有就從 Cache 重建
    _index: null,

    async fetchJson(path) {
        let response;
        try {
            response = await fetch(`${this.BASE}/${path}`, { credentials: 'omit' });
        } catch (error) {
            throw new Error('連線課程查詢平台失敗，請確認網路狀態。');
        }
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`課程查詢平台錯誤（HTTP ${response.status}）。`);
        return response.json();
    },

    // --- 歷年開課紀錄 -----------------------------------------------------

    /**
     * 同一個課號歷年的開課紀錄。課號可能換過課名，所以依課名分組回傳，由前端挑選。
     * @param {{ courseId: string }} payload - 科號，例如 "11520CS  241001"
     * @returns {Promise<Array<{ name: string, offerings: Array<{ sem: string, teacher: string }> }>>}
     */
    async history({ courseId }) {
        // 學期 5 碼 + 系所代碼 + 課號 4 碼 + 班別 2 碼
        const match = String(courseId || '').replace(/\s+/g, '').match(/^\d{5}([A-Z]+)(\d{4})\d{2}$/i);
        if (!match) return [];
        const [, dept, number] = match;

        const data = await this.fetchJson(`history/${encodeURIComponent(dept)}.json`);
        return Object.entries(data?.courses || {})
            .map(([key, offerings]) => {
                const separator = key.indexOf('|');
                return {
                    number: key.slice(0, separator).replace(/\s+/g, ''),
                    name: key.slice(separator + 1),
                    offerings: offerings.map(({ sem, teacher }) => ({ sem, teacher }))
                };
            })
            .filter(group => group.number === dept + number)
            .map(({ name, offerings }) => ({ name, offerings }));
    },

    /**
     * 校方開放資料有些課沒寫上課時間（體育課最多），用開課紀錄裡的時間補。
     * @param {{ courseIds: Array<string> }} payload - 去掉空白的科號
     * @returns {Promise<Object<string, string>>} 科號 → 時間代碼（例如 "W3W4"），查不到的不列
     */
    async times({ courseIds }) {
        const wanted = new Set(courseIds);
        const depts = new Set(courseIds.map(id => id.match(/^\d{5}([A-Z]+)/i)?.[1]).filter(Boolean));
        const times = {};
        await Promise.all([...depts].map(async dept => {
            let data;
            try {
                data = await this.fetchJson(`history/${encodeURIComponent(dept)}.json`);
            } catch (error) {
                return; // 少一個系所不影響其他系所
            }
            Object.values(data?.courses || {}).flat().forEach(({ code, time }) => {
                const id = String(code || '').replace(/\s+/g, '');
                if (time && wanted.has(id)) times[id] = time;
            });
        }));
        return times;
    },

    // --- 大綱全文搜尋 -----------------------------------------------------

    /**
     * 取得某學期的大綱全文，依序找：記憶體 → Cache → 網路。
     * Cache 的鍵帶著平台的更新時間，平台一更新就會重新下載，舊的那份順手刪掉。
     */
    async loadSyllabi(term) {
        const cache = await caches.open(this.CACHE_NAME);
        const fileUrl = (semester) => `${this.BASE}/syllabi-${semester}.json`;

        let info = null;
        try {
            const semesters = await this.fetchJson('semesters.json') || [];
            // 沒指定學期就用最新的（清單由新到舊）
            info = term ? semesters.find(semester => semester.id === term) : semesters[0];
            if (!info) throw new Error('課程查詢平台還沒有這個學期的大綱資料。');
        } catch (error) {
            // 離線時沿用先前下載過的那一份
            const saved = (await cache.keys()).find(request => term && request.url.startsWith(`${fileUrl(term)}?`));
            if (!saved) throw error;
            info = { id: term, updatedAt: new URL(saved.url).searchParams.get('v') };
        }

        const key = `${fileUrl(info.id)}?v=${encodeURIComponent(info.updatedAt || '')}`;
        if (this._index?.key === key) return this._index;

        let response = await cache.match(key);
        if (!response) {
            try {
                response = await fetch(fileUrl(info.id), { cache: 'no-cache', credentials: 'omit' });
            } catch (error) {
                throw new Error('下載課程大綱資料失敗，請確認網路狀態。');
            }
            if (!response.ok) throw new Error(`下載課程大綱資料失敗（HTTP ${response.status}）。`);
            const outdated = await cache.keys();
            try {
                await cache.put(key, response.clone());
                await Promise.all(outdated.map(request => cache.delete(request)));
            } catch (error) {
                // 磁碟空間不足之類的，存不進去就下次再下載，這次照樣能搜
                console.warn('課程大綱資料無法快取：', error);
            }
        }

        const rows = (await response.json())?.docs;
        if (!Array.isArray(rows)) throw new Error('課程大綱資料的格式和預期不同。');
        const clean = (value) => String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
        this._index = {
            key,
            term: info.id,
            updatedAt: info.updatedAt || '',
            docs: rows.map(row => ({
                code: row.code,
                name: clean(row.name),
                nameEn: clean(row.nameEn),
                teacher: clean(row.teacher),
                time: row.time || '',
                text: clean(row.text)
            }))
        };
        return this._index;
    },

    /**
     * 關鍵字轉成正規表示式。
     * PDF 抽出來的文字常在中文字之間夾空白，所以字與字之間允許一個空格；
     * 純英數的關鍵字要求完整單字，否則搜「AI」會命中 detail、maintain。
     */
    keywordPattern(keyword) {
        const body = [...keyword].map(char => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(' ?');
        return /^[a-z0-9]+$/i.test(keyword)
            ? new RegExp(`(?<![a-z0-9])${body}(?![a-z0-9])`, 'gi')
            : new RegExp(body, 'gi');
    },

    snippet(text, pattern) {
        pattern.lastIndex = 0;
        const match = pattern.exec(text);
        if (!match) return null;
        const end = match.index + match[0].length;
        const from = Math.max(0, match.index - this.SNIPPET_RADIUS);
        const to = Math.min(text.length, end + this.SNIPPET_RADIUS);
        return {
            before: (from > 0 ? '…' : '') + text.slice(from, match.index),
            hit: match[0],
            after: text.slice(end, to) + (to < text.length ? '…' : '')
        };
    },

    /**
     * 搜尋課名、教師與大綱全文。多個關鍵字以空白或逗號分隔，全部都要出現。
     * 課名或教師命中的排前面，其餘依出現次數。
     * @param {{ term: string, keyword: string, courseIds?: string[] }} payload
     *        courseIds 為已去空白的科號，有給就只在這些課裡面找
     */
    async search({ term, keyword, courseIds }) {
        const keywords = String(keyword || '').normalize('NFKC').split(/[\s,、;]+/).filter(Boolean);
        if (!keywords.length) throw new Error('請輸入關鍵字。');
        const { docs, term: loadedTerm, updatedAt } = await this.loadSyllabi(term);
        const patterns = keywords.map(word => this.keywordPattern(word));

        const only = courseIds ? new Set(courseIds) : null;
        const results = [];
        docs.forEach(doc => {
            if (only && !only.has(doc.code.replace(/\s+/g, ''))) return;
            const title = `${doc.name} ${doc.nameEn} ${doc.teacher}`;
            let count = 0;
            let inTitle = false;
            for (const pattern of patterns) {
                const titleHit = title.search(pattern) !== -1;
                const hits = (doc.text.match(pattern) || []).length;
                if (!titleHit && hits === 0) return;
                inTitle = inTitle || titleHit;
                count += hits;
            }
            results.push({ doc, count, inTitle });
        });
        results.sort((a, b) => (b.inTitle - a.inTitle) || (b.count - a.count) || a.doc.code.localeCompare(b.doc.code));

        return {
            term: loadedTerm,
            updatedAt,
            total: results.length,
            results: results.slice(0, this.MAX_RESULTS).map(({ doc, count }) => ({
                code: doc.code,
                name: doc.name,
                teacher: doc.teacher,
                time: doc.time,
                count,
                snippets: patterns.map(pattern => this.snippet(doc.text, pattern)).filter(Boolean).slice(0, 3)
            }))
        };
    }
};
