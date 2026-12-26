// scripts/i18n.js
// 介面的中英雙語。內容腳本、popup 和 background.js 共用。
//
// 程式裡直接寫中文原文，用 t() 包起來；英文放在 locales/en.js，以中文原文當 key。
// 漏翻的字串會照樣顯示中文，不會變成空白或代號。
// 不用 chrome.i18n：它只能跟著瀏覽器語言走，沒辦法讓使用者自己切換。

const NthuI18n = {
    // 與 prefs.js 的 KEY 一致；popup 和 background.js 沒有載入 prefs.js，所以這裡自己讀
    PREFS_KEY: 'nthuHelperPrefs',

    language: 'zh-TW',
    _dictionaries: {},

    register(language, entries) {
        this._dictionaries[language] = { ...this._dictionaries[language], ...entries };
    },

    // 畫任何介面之前要先等這個完成
    async load() {
        let setting;
        try {
            const stored = await chrome.storage.sync.get(this.PREFS_KEY);
            setting = stored[this.PREFS_KEY]?.uiLanguage;
        } catch (error) {
            console.error('讀取介面語言失敗：', error);
        }
        this.language = this.resolve(setting);
        return this.language;
    },

    // 沒設定（或設成 auto）就跟著瀏覽器：中文系用中文，其他一律英文
    resolve(setting) {
        if (setting === 'zh-TW' || setting === 'en') return setting;
        return /^zh\b/i.test(chrome.i18n.getUILanguage()) ? 'zh-TW' : 'en';
    },

    get isEnglish() {
        return this.language === 'en';
    },

    /**
     * 取得目前語言的文字。
     * {name} 代入參數；英文的單複數寫成 {count|course|courses}，count 為 1 時取前者。
     * 參數不會做 HTML 跳脫，要放進 innerHTML 的話由呼叫端先處理。
     */
    t(text, params = {}) {
        const template = this._dictionaries[this.language]?.[text] ?? text;
        return template.replace(/\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g, (match, key, one, many) => {
            if (!(key in params)) return match;
            if (one === undefined) return params[key];
            return Number(params[key]) === 1 ? one : many;
        });
    },

    // 英文介面優先顯示英文課名，沒有的話退回中文
    courseName(course) {
        return (this.isEnglish && course.nameEn) || course.name;
    }
};

const t = (text, params) => NthuI18n.t(text, params);
