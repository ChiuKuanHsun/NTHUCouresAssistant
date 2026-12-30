// scripts/filterState.js
// 記住篩選面板的狀態，換系所時才不用重新設定。
//
// 換系所會讓上方 frame 整頁重新載入，面板跟著重建。sessionStorage 以分頁為單位，
// 撐得過 frame 重載、關掉分頁就消失，剛好符合「這次選課期間」的範圍。

const NthuFilterState = {
    KEY: 'nthuHelperFilterState',

    // 有對應偏好設定的欄位。使用者改了偏好設定之後要以新的預設值為準，
    // 所以存狀態時會一併記下當時的偏好值，還原時比對是否還相同。
    PREF_KEYS: {
        hideClash: 'defaultHideClash',
        allowGeClash: 'defaultAllowGeClash',
        allowXClassClash: 'defaultAllowXClassClash',
        campuses: 'defaultExcludeNanda'
    },

    // 只在同一份課程清單裡有意義的欄位，換到別的清單就清空（見 restore）
    TEXT_INPUTS: {
        courseNo: 'nthu-helper-filter-courseNo',
        name: 'nthu-helper-filter-name',
        teacher: 'nthu-helper-filter-teacher'
    },
    CHECKBOXES: {
        hideClash: 'nthu-helper-hide-clash',
        allowGeClash: 'nthu-helper-allow-ge-clash',
        allowXClassClash: 'nthu-helper-allow-xclass-clash',
        excludeEarly: 'nthu-helper-exclude-early'
    },

    // 頁面載入時的偏好設定，由 restore() 記下
    _prefs: {},

    load() {
        try {
            return JSON.parse(sessionStorage.getItem(this.KEY)) || {};
        } catch (error) {
            return {};
        }
    },

    // 只覆寫有給的欄位：通識類別等項目只有通識頁才有，
    // 在別的系所操作時不能把先前選的一起洗掉
    update(patch) {
        try {
            sessionStorage.setItem(this.KEY, JSON.stringify({ ...this.load(), ...patch }));
        } catch (error) {
            console.warn('篩選狀態儲存失敗：', error);
        }
    },

    // 把畫面上目前的篩選條件存起來
    capture() {
        const state = {
            timeMode: NthuCourseFilter.getTimeFilterMode(),
            timeSlots: NthuCourseFilter.getSelectedTimeSlots().map(({ day, slot }) => `${day}-${slot}`),
            campuses: NthuCourseFilter.getSelectedCampuses(),
            prefs: Object.fromEntries(Object.values(this.PREF_KEYS).map(key => [key, !!this._prefs[key]]))
        };
        Object.entries(this.TEXT_INPUTS).forEach(([field, id]) => {
            state[field] = document.getElementById(id).value;
        });
        Object.entries(this.CHECKBOXES).forEach(([field, id]) => {
            const checkbox = document.getElementById(id);
            if (checkbox) state[field] = checkbox.checked;
        });
        if (document.querySelector('.ge-category-options')) {
            state.geCategories = [...document.querySelectorAll('.ge-category-options input:checked')]
                .map(input => input.value);
        }
        this.update(state);
    },

    /**
     * 把上次的篩選條件套回面板；沒有紀錄的項目用偏好設定的預設值。
     * 只改控制項的狀態，不觸發篩選，呼叫端要自己跑一次。
     *
     * 科號、課名、教師換一份清單通常就對不上，留著只會把新清單篩到剩下幾門甚至全空，所以清空。
     * 用清單裡的科號判斷是不是同一份，不能看系所選單：必選修和英語授課的清單，選單仍停在原本的系所。
     * @param {Object} prefs - NthuCoursePrefs.load() 的結果
     * @param {string[]} courseIds - 目前這份清單的科號
     */
    restore(prefs, courseIds) {
        this._prefs = prefs || {};
        const list = courseIds.join();
        if (this.load().list !== list) {
            // 存起來的也要清掉，否則重新載入或換回原本的清單時又會跑出來
            const cleared = Object.fromEntries(Object.keys(this.TEXT_INPUTS).map(field => [field, '']));
            this.update({ list, ...cleared });
        }
        const state = this.load();
        const savedPrefs = state.prefs || {};
        // 沒存過、或存完之後偏好設定又改過，就以偏好設定為準；沒有對應偏好設定的欄位只看有沒有存過
        const useSaved = (field) => {
            const prefKey = this.PREF_KEYS[field];
            return state[field] !== undefined && (!prefKey || savedPrefs[prefKey] === !!this._prefs[prefKey]);
        };

        Object.entries(this.TEXT_INPUTS).forEach(([field, id]) => {
            document.getElementById(id).value = state[field] || '';
        });
        Object.entries(this.CHECKBOXES).forEach(([field, id]) => {
            const checkbox = document.getElementById(id);
            if (checkbox) {
                checkbox.checked = useSaved(field) ? state[field] : !!this._prefs[this.PREF_KEYS[field]];
            }
        });

        const campuses = useSaved('campuses')
            ? state.campuses
            : (this._prefs.defaultExcludeNanda ? ['main'] : ['main', 'nanda']);
        this._apply({
            campuses,
            geCategories: state.geCategories || [],
            timeMode: state.timeMode || 'loose',
            timeSlots: state.timeSlots || []
        });
    },

    // 清除所有篩選，讓每一門課都顯示（包含偏好設定預先套用的條件）
    clear() {
        Object.values(this.TEXT_INPUTS).forEach(id => { document.getElementById(id).value = ''; });
        Object.values(this.CHECKBOXES).forEach(id => {
            const checkbox = document.getElementById(id);
            if (checkbox) checkbox.checked = false;
        });
        this._apply({ campuses: ['main', 'nanda'], geCategories: [], timeMode: 'loose', timeSlots: [] });
        this.capture();
    },

    // 套用多選／格子類的控制項
    _apply({ campuses, geCategories, timeMode, timeSlots }) {
        document.querySelectorAll('.campus-options input').forEach(input => {
            input.checked = campuses.includes(input.value);
        });
        document.querySelectorAll('.ge-category-options input').forEach(input => {
            input.checked = geCategories.includes(input.value);
        });
        document.querySelectorAll('input[name="nthu-helper-time-filter-mode"]').forEach(input => {
            input.checked = input.value === timeMode;
        });
        document.querySelectorAll('.nthu-helper-time-grid .time-slot').forEach(slot => {
            slot.classList.toggle('selected', timeSlots.includes(`${slot.dataset.day}-${slot.dataset.slot}`));
        });
    }
};
