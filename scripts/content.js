// scripts/content.js
// 這是擴充功能的進入點 (Entry Point)

function applyFramesetRatio(ratio) {
    // 確保我們在最外層的 frameset 頁面
    const frameset = document.querySelector('frameset');
    if (frameset) {
        frameset.rows = `${ratio},*`;
    }
}

/**
 * 從子 frame（偏好設定視窗所在的課程表格 frame）直接調最外層 frameset 的比例。
 * 各 frame 同源，可以直接存取 window.top.document（這份程式碼讀 mainFrame 也是同樣做法）。
 */
function applyFramesetRatioToTop(ratio) {
    try {
        const frameset = window.top.document.querySelector('frameset');
        if (frameset) {
            frameset.rows = `${ratio},*`;
        }
    } catch (error) {
        console.error('套用框架比例失敗：', error);
    }
}

/**
 * 暫時把上方 frame 拉高，下方只留一小段。
 * 預設的上方 frame 只有約 350px，志願課程清單放進去只看得到兩三門，沒辦法拖曳排序。
 * @returns {() => void} 還原成原本的高度
 */
function expandTopFrame() {
    const frameset = window.top.document.querySelector('frameset');
    if (!frameset) return () => {};
    const original = frameset.rows;
    frameset.rows = '*,130';
    const restore = () => {
        frameset.rows = original;
        window.removeEventListener('pagehide', restore);
    };
    // 高度記在外層頁面上，這一頁被換掉時也要還原
    window.addEventListener('pagehide', restore);
    return restore;
}

let savedCourses = [];

// 暫存清單改存在 storage.local。
// storage.sync 的 QUOTA_BYTES_PER_ITEM 只有 8KB，整份清單存在同一個 key，
// 約 19~20 筆就會超過而讓 set() 靜默失敗；local 的額度是 10MB。
const SAVED_COURSES_KEY = 'savedCourses';

/**
 * 只保留暫存清單真正會用到的欄位。
 * 課程物件原本帶有 element（DOM 節點）等無法序列化又佔空間的欄位。
 */
function toSavedCourse(course) {
    return {
        id: course.id,
        name: course.name,
        nameEn: course.nameEn, // 英文介面的清單要顯示英文課名；舊版存的資料沒有這欄
        teacher: course.teacher,
        credit: course.credit,
        time: course.time,
        syllabusActionArgs: course.syllabusActionArgs,
        // 只有加選系統看得到要不要填志願序；在預排系統存的先留空，之後打開清單時再查
        needsPriority: NthuPriorityCourses.available ? course.isGeInput : undefined
    };
}

function persistSavedCourses(callback) {
    chrome.storage.local.set({ [SAVED_COURSES_KEY]: savedCourses }, () => {
        // 舊版存在 sync 時超過 8KB 會在這裡靜默失敗，導致第 20 筆之後存不進去
        if (chrome.runtime.lastError) {
            console.error('暫存清單儲存失敗：', chrome.runtime.lastError.message);
            alert(t('暫存清單儲存失敗：{message}', { message: chrome.runtime.lastError.message }));
        }
        if (callback) callback();
    });
}

/**
 * 讀取暫存清單，並把舊版存在 storage.sync 的資料搬到 local。
 */
async function loadSavedCourses() {
    const local = await chrome.storage.local.get(SAVED_COURSES_KEY);
    if (Array.isArray(local[SAVED_COURSES_KEY])) {
        return local[SAVED_COURSES_KEY];
    }

    const sync = await chrome.storage.sync.get(SAVED_COURSES_KEY);
    const legacy = sync[SAVED_COURSES_KEY];
    if (Array.isArray(legacy) && legacy.length > 0) {
        const migrated = legacy.map(toSavedCourse);
        await chrome.storage.local.set({ [SAVED_COURSES_KEY]: migrated });
        await chrome.storage.sync.remove(SAVED_COURSES_KEY);
        return migrated;
    }
    return [];
}

function updateSavedListButton() {
    const btn = document.getElementById('nthu-helper-saved-list-btn');
    if (!btn) return;
    const countBadge = btn.querySelector('.count-badge');
    const spinnerWrapper = btn.querySelector('.spinner-wrapper');
    const count = savedCourses.length;
    countBadge.textContent = count;
    if (count > 0) {
        btn.classList.add('active');
        countBadge.style.display = 'flex';
        if (!spinnerWrapper.innerHTML) spinnerWrapper.innerHTML = `<div class="spinner"></div>`;
    } else {
        btn.classList.remove('active');
        countBadge.style.display = 'none';
        spinnerWrapper.innerHTML = '';
    }
}

// 通識科號總表的快取。整包只有兩百多個科號（約 3KB），存 local 綽綽有餘；
// 帶學期當版本，換學期自動失效，不必手動清。
const GE_COURSE_IDS_KEY = 'geCourseIds';
// 加退選期間通識課會增刪，光靠學期比對整學期都不會更新，所以再加一層時效
const GE_COURSE_IDS_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * 把「所有通識課的科號」補進 geCourseIds。
 * 先用快取，過期或換學期才連線重抓，抓到就寫回快取。
 * 有補到東西才呼叫 onUpdated（重跑篩選、重畫時間格顏色）。
 *
 * @param {Set<string>} geCourseIds - 就地補齊的集合（runFilter 透過閉包共用同一份）
 * @param {string} term - 學期代碼，取自科號前 5 碼，例如 '11510'。
 *        這個系所一門課都沒有時會是空字串，此時沿用快取裡的學期，不強制重抓。
 * @param {Function} onUpdated - 集合有變動時的回呼
 */
async function primeGeCourseIds(geCourseIds, term, onUpdated) {
    const sizeBefore = geCourseIds.size;
    const absorb = (ids) => ids.forEach(id => geCourseIds.add(id));
    const finish = () => {
        if (geCourseIds.size !== sizeBefore) onUpdated();
    };

    let cached = null;
    try {
        cached = (await chrome.storage.local.get(GE_COURSE_IDS_KEY))[GE_COURSE_IDS_KEY];
    } catch (error) {
        console.error('讀取通識科號快取失敗：', error);
    }

    const hasCache = !!(cached && Array.isArray(cached.ids) && cached.ids.length > 0);
    // term 為空（頁面上沒有任何課）時無從比對，就當作同一學期沿用快取
    const isSameTerm = hasCache && (!term || cached.term === term);
    const isFresh = hasCache && (Date.now() - (cached.fetchedAt || 0) < GE_COURSE_IDS_TTL_MS);

    // 先把同學期的快取吃進來（即使已過期），畫面才不會有幾秒鐘顏色是錯的
    if (hasCache && isSameTerm) {
        absorb(cached.ids);
    }

    if (hasCache && isSameTerm && isFresh) {
        finish();
        return;
    }

    const deptSelect = document.querySelector('select[name="new_dept"]');
    const fetched = await NthuCourseParser.fetchGeCourseIds(deptSelect);
    if (!fetched || fetched.size === 0) {
        // 抓取失敗就沿用上面已吃進來的舊資料，不覆寫快取，下次進頁面再試
        finish();
        return;
    }

    absorb(fetched);
    try {
        await chrome.storage.local.set({
            [GE_COURSE_IDS_KEY]: {
                term: term || (cached && cached.term) || '',
                ids: [...fetched],
                fetchedAt: Date.now()
            }
        });
    } catch (error) {
        console.error('寫入通識科號快取失敗：', error);
    }
    finish();
}

/**
 * 請背景程式讀取課務組課程查詢平台的資料（見 courseArchive.js）。
 * @param {'COURSE_HISTORY'|'COURSE_TIMES'|'SYLLABUS_SEARCH'} type
 */
async function askCourseArchive(type, payload) {
    let response;
    try {
        response = await chrome.runtime.sendMessage({ type, payload });
    } catch (error) {
        // 擴充功能剛更新／重新載入時，舊的內容腳本會連不上 background
        response = null;
    }
    if (!response) throw new Error(t('擴充功能背景程式沒有回應，請重新整理頁面後再試。'));
    if (!response.ok) throw new Error(response.error);
    return response.result;
}

/**
 * 取消課程表格上的書籤勾選。
 * 不能用「目前第幾列」去推書籤的 id：點欄位標題排序後 <tr> 會搬動，
 * 位置跟注入時的索引就對不上了，所以直接從書籤往上找它所在的那一列。
 * @param {string|null} courseId - 科號；null 表示全部取消
 */
function uncheckBookmarks(courseId) {
    const target = courseId === null ? null : NthuCourseParser.normalizeCourseId(courseId);
    document.querySelectorAll('#T1 tbody .bookmark input[type="checkbox"]').forEach(checkbox => {
        if (target !== null) {
            const idCell = checkbox.closest('tr').cells[1];
            if (!idCell || NthuCourseParser.normalizeCourseId(idCell.textContent) !== target) return;
        }
        checkbox.checked = false;
    });
}

/**
 * 下方「已選／已預排課表」的 frame 視窗。單獨開啟課程表格頁時沒有這個 frame，回傳 null。
 */
function getEnrolledFrame() {
    const mainFrame = window.parent.frames['mainFrame'];
    return mainFrame && mainFrame.document ? mainFrame : null;
}

/**
 * 讓下方已選清單重新讀取。
 * 不能用網址重新載入：加退選之後那一頁是表單送出的結果，網址裡沒有登入憑證。
 * 加退選的欄位在頁面載入時都是空的，直接送出它自己的表單只會重新列出清單。
 * @returns {Promise<void>} 載入完成（或等太久）時結束
 */
function refreshEnrolledFrame() {
    const frame = getEnrolledFrame();
    const form = frame?.document.forms.form1;
    if (!form) return Promise.resolve();
    return new Promise(resolve => {
        const timer = setTimeout(resolve, 10000); // 等不到也要放行，不能讓視窗一直鎖著
        frame.frameElement.addEventListener('load', () => {
            clearTimeout(timer);
            resolve();
        }, { once: true });
        form.submit();
    });
}

/**
 * 把暫存清單中的志願課排成指定順序，其他課的位置不變。
 * @param {string[]} ids - 正規化後的科號
 * @param {Map<string, number>} jumps - 指定了志願序的課（不是接著上一門往下排的）
 */
function reorderSavedCourses(ids, jumps) {
    const keyOf = course => NthuCourseParser.normalizeCourseId(course.id);
    const slots = savedCourses.flatMap((course, index) => (ids.includes(keyOf(course)) ? [index] : []));
    const sorted = slots.map(index => savedCourses[index]).sort((a, b) => ids.indexOf(keyOf(a)) - ids.indexOf(keyOf(b)));
    slots.forEach((slot, index) => {
        savedCourses[slot] = sorted[index];
        // 指定要跳號的志願序；沒指定的往下排就好，不記號碼，前面有課移除時才能遞補
        savedCourses[slot].priorityPick = jumps.get(keyOf(sorted[index]));
    });
    persistSavedCourses();
}

/**
 * 查出暫存清單中還不確定的課要不要填志願序，查到就記下來，下次不必再查。
 * @returns {Promise<boolean>} 有沒有查到新的結果
 */
async function checkPriorityNeeds() {
    let changed = false;
    for (const course of savedCourses.filter(item => NthuPriorityCourses.needsPriority(item) === undefined)) {
        try {
            const action = await findAddAction(course.id);
            if (!action) continue;
            course.needsPriority = !!action.priorityRange;
            changed = true;
        } catch (error) {
            console.warn('查不到這門課要不要填志願序：', course.id, error);
        }
    }
    if (changed) persistSavedCourses();
    return changed;
}

// 已經查過的系所（系所代碼 → 該系每門課的加選按鈕），連續加同一系的課不必重抓
const deptAddActions = new Map();

/**
 * 找出某門課「現在」的加選按鈕內容，不在目前清單裡就去查開課系所。
 *
 * 不把按鈕的參數存進暫存清單：預排系統的 checks() 只要科號，加選系統要 11 個參數，
 * 拿預排時存的去呼叫，頁面函式會中途出錯，按了沒反應。人限、志願類型也會隨選課階段改變。
 *
 * @returns {Promise<Object|undefined>} 見 NthuCourseParser.parseAddActions；找不到這門課時為 undefined
 */
async function findAddAction(courseId) {
    const id = NthuCourseParser.normalizeCourseId(courseId);
    const onPage = NthuCourseParser.parseAddActions(document).get(id);
    if (onPage) return onPage;

    const dept = (id.match(/^\d{5}([A-Z]+)/i) || [])[1];
    if (!deptAddActions.has(dept)) {
        const deptSelect = document.querySelector('select[name="new_dept"]');
        const doc = await NthuCourseParser.fetchDeptDocument(deptSelect, dept);
        deptAddActions.set(dept, NthuCourseParser.parseAddActions(doc));
    }
    return deptAddActions.get(dept).get(id);
}

/**
 * 從暫存清單加選一門課。
 * @param {Object} course - 暫存的課程
 * @param {HTMLButtonElement} button - 該列的「加」按鈕
 */
async function addSavedCourse(course, button) {
    const cell = button.closest('.action-cell');
    NthuCourseModal.showAddMessage(cell, '');
    button.disabled = true; // 查詢期間鎖住，避免連點送出好幾次
    try {
        const action = await findAddAction(course.id);
        if (!action) {
            NthuCourseModal.showAddMessage(cell, t('目前的課程清單裡找不到這門課，可能已停開或科號有異動。'));
            return;
        }

        let priority = '';
        if (action.priorityRange) {
            const [min, max] = action.priorityRange;
            const input = NthuCourseModal.ensurePriorityInput(cell);
            priority = input.value.trim();
            if (!/^\d+$/.test(priority) || Number(priority) < min || Number(priority) > max) {
                NthuCourseModal.showAddMessage(cell, t('請填志願序（{min}～{max}），再按一次加選。', { min, max }));
                input.focus();
                return;
            }
        }
        executeInPageContext('checks', action.args, { aspr: priority, chks: action.mode });
    } catch (error) {
        console.error('查詢加選資料失敗：', error);
        NthuCourseModal.showAddMessage(cell, t('查不到這門課的加選資料，請稍後再試；如果一直失敗，請重新登入選課系統。'));
    } finally {
        button.disabled = false;
    }
}

function openSavedCoursesModal(buttonRect) {
    // 志願課程送出途中不能重開視窗，否則看不到結果
    if (NthuPriorityCourses._running) return;

   const handleRemoveCourse = (courseIdToRemove) => {
        // 移除所有課程
        if (courseIdToRemove === null) {
            savedCourses = [];
            persistSavedCourses(() => {
                updateSavedListButton();
                uncheckBookmarks(null);
                // 直接關閉 modal
                NthuCourseModal.close();
            });
            return;
        }
        // 以科號查找，而不是信任 modal 中寫死的索引
        const indexToRemove = savedCourses.findIndex(c => c.id === courseIdToRemove);
        if (indexToRemove === -1) return;
        const courseToRemove = savedCourses[indexToRemove];

        // 從 JS 陣列中移除
        savedCourses.splice(indexToRemove, 1);

        // 更新 storage
        persistSavedCourses(() => {
            // 更新浮動按鈕
            updateSavedListButton();
            uncheckBookmarks(courseToRemove.id);
            NthuPriorityCourses.refresh();

            // --- 【新增】直接操作 DOM 移除 modal 中的對應行，而不是重新打開 ---
            const modalBody = document.querySelector('.saved-courses-modal .modal-body tbody');
            if (modalBody) {
                const rowToRemove = modalBody.querySelector(`tr[data-course-id="${courseToRemove.id}"]`);
                if (rowToRemove) {
                    rowToRemove.remove(); // 直接移除該行
                }
                // 如果移除後清單為空，顯示提示訊息
                if (!modalBody.querySelector('tr')) showSavedCourses();
                NthuCourseModal.setSavedTabCount('general', generalCourses().length);
            }
        });
    };

    // 加選系統把要填志願序的課分到另一頁；還不確定的先留在一般課程，查完再移過去
    const splitPriority = NthuPriorityCourses.available;
    const generalCourses = () => savedCourses.filter(course => !splitPriority || !NthuPriorityCourses.needsPriority(course));
    const showSavedCourses = () => {
        NthuCourseModal.renderSavedCourses(generalCourses());
        NthuPriorityCourses.refresh();
    };

    // 呼叫 modal.js 的函數來顯示視窗
    NthuCourseModal.showSavedCoursesModal(generalCourses(), handleRemoveCourse, buttonRect, splitPriority);
    if (splitPriority) {
        NthuPriorityCourses.mount(document.querySelector('.saved-courses-modal .priority-panel'), {
            getSaved: () => savedCourses,
            getEnrolledDoc: () => getEnrolledFrame()?.document || null,
            findAddAction,
            onReorder: reorderSavedCourses,
            onRemove: handleRemoveCourse,
            keep: (course) => {
                savedCourses.push(course);
                updateSavedListButton();
                return new Promise(resolve => persistSavedCourses(resolve));
            },
            markRegular: (id) => {
                savedCourses.find(course => NthuCourseParser.normalizeCourseId(course.id) === id).needsPriority = false;
                persistSavedCourses();
                NthuCourseModal.renderSavedCourses(generalCourses());
            },
            refreshEnrolled: refreshEnrolledFrame,
            onCount: count => NthuCourseModal.setSavedTabCount('priority', count),
            onBusy: busy => NthuCourseModal.setBusy(busy)
        });
        let restoreFrame = null;
        NthuCourseModal.onSavedTabChange = (tab) => {
            if (restoreFrame) restoreFrame();
            restoreFrame = tab === 'priority' ? expandTopFrame() : null;
        };
        checkPriorityNeeds().then(changed => {
            if (changed && document.querySelector('.saved-courses-modal')) showSavedCourses();
        });
    }
    const modalContent = document.getElementById('nthu-helper-modal-content');
    if (modalContent) {
        modalContent.addEventListener('click', (event) => {
            const target = event.target;
            const action = target.dataset.action;
            const courseId = target.dataset.courseId;
            const course = courseId ? savedCourses.find(c => c.id === courseId) : null;

            if (!action || !course) return;

            if (action === 'add') {
                addSavedCourse(course, target);
            } else if (action === 'syllabus' && course.syllabusActionArgs) {
                executeInPageContext('syllabus', course.syllabusActionArgs);
            } else if (action === 'ai' && course.syllabusActionArgs) {
                openSyllabusAIModal(course, target.getBoundingClientRect());
            }
        });
    }
}

/**
 * 重新載入這一頁，讓新的介面語言生效。
 * 選課頁是 POST 送出來的結果，location.reload() 會跳「確認重新提交表單」，
 * 所以改成觸發系所選單的 change，由頁面自己重送目前的系所；篩選條件由 NthuFilterState 還原。
 */
function reloadPage() {
    const deptSelect = document.querySelector('select[name="new_dept"]');
    if (deptSelect) {
        deptSelect.dispatchEvent(new Event('change'));
    } else {
        location.reload();
    }
}

/**
 * 開啟偏好設定視窗。標題列的按鈕與 AI 摘要視窗的「前往偏好設定」共用。
 */
async function openPreferencesModal(originRect) {
    const currentPrefs = await NthuCoursePrefs.load();
    NthuCourseModal.showPreferencesModal(
        currentPrefs,
        async (key, value, committed) => {
            // 框架比例是唯一會即時生效的項目，拖曳過程中就跟著動
            if (key === 'framesetRatio') {
                applyFramesetRatioToTop(value);
            }
            if (!committed) return;
            await NthuCoursePrefs.set(key, value);
            // 要等存好才能重新載入，否則新頁面讀到的還是舊語言
            if (key === 'uiLanguage') reloadPage();
        },
        originRect
    );
}

/**
 * 驅動一次 AI 大綱統整：狀態機 idle → loading（fetch/pdf/generate）→ done | error。
 * modal 與大綱頁的內嵌面板都用這個，差別只在 render 把內容畫到哪裡。
 *
 * @param {Object} state - 由呼叫端持有並傳給 render 的狀態物件
 * @param {Function} render - 狀態變動時重畫
 * @param {Object} options - 傳給 NthuSyllabusAI.summarize 的參數（courseId / cKey / doc）
 * @returns {Function} run(force)：開始產生；force 為 true 時略過快取
 */
function createSyllabusAIRunner(state, render, options) {
    // 使用者可能在還沒回來前就關掉視窗、改點別堂課，舊的結果不該畫進新視窗
    let session = 0;
    return async (force) => {
        const current = ++session;
        state.status = 'loading';
        state.stage = null;
        state.error = null;
        render();
        try {
            const result = await NthuSyllabusAI.summarize({
                ...options,
                force,
                onProgress: (stage) => {
                    if (current !== session) return;
                    state.stage = stage;
                    render();
                }
            });
            if (current !== session) return;
            state.result = result;
            state.status = 'done';
        } catch (error) {
            if (current !== session) return;
            console.error('AI 大綱統整失敗：', error);
            state.error = error;
            state.status = 'error';
        }
        render();
    };
}

let syllabusAIModalSession = 0;

/**
 * 從課程列表／暫存清單開啟「AI 大綱統整」視窗。
 * 大綱是另外 fetch 的，不必真的把大綱視窗打開。
 */
function openSyllabusAIModal(course, originRect) {
    const session = ++syllabusAIModalSession;
    const state = { course, status: 'loading', stage: null, error: null, result: null };
    const render = () => {
        if (session === syllabusAIModalSession) NthuCourseModal.renderSyllabusAIBody(state);
    };
    const run = createSyllabusAIRunner(state, render, {
        courseId: course.id,
        cKey: course.syllabusActionArgs[0]
    });

    NthuCourseModal.showSyllabusAIModal(state, {
        onRegenerate: () => run(true),
        onOpenSyllabus: () => executeInPageContext('syllabus', course.syllabusActionArgs),
        onOpenPrefs: (rect) => openPreferencesModal(rect)
    }, originRect);

    run(false);
}

/**
 * 大綱頁「任課教師」那格：把藏在「more information」彈窗裡的 email 直接顯示出來並套上 mailto。
 *
 * 那個連結是 overlib 彈窗，內容寫死在 onclick 裡，格式固定：
 *   overlib('張三(CHANG, SAN), email: a@b.c<br>李四(LI, SI), email: d@e.f', CAPTION, ...)
 * 多位教師用 <br> 分隔；指導教授之類的課 email 會是空的。
 */
function injectInstructorEmails() {
    const link = document.getElementById('more_info_link');
    if (!link) return;
    const cell = link.closest('td');
    const match = (link.getAttribute('onclick') || '').match(/overlib\('((?:[^'\\]|\\.)*)'/);
    if (!cell || !match) return;

    const instructors = match[1]
        .replace(/\\'/g, "'")
        .split(/<br\s*\/?>/i)
        .map(entry => {
            const parts = entry.match(/^\s*(.*?)\s*,\s*email\s*:\s*(\S*)\s*$/i);
            return parts
                ? { name: parts[1], email: /^[^@\s]+@[^@\s]+$/.test(parts[2]) ? parts[2] : '' }
                : { name: entry.trim(), email: '' };
        })
        .filter(entry => entry.name);
    if (!instructors.length) return;

    const esc = (value) => NthuCourseModal.escapeHtml(value);
    const rows = instructors.map(({ name, email }) => `
        <div class="nthu-helper-instructor">
            <span class="name">${esc(name)}</span>
            ${email
                ? `<a class="nthu-helper-mail" href="mailto:${esc(email)}" title="${t('寄信給 {name}', { name: esc(name) })}">${NthuIcons.svg('mail', 13)}${esc(email)}</a>`
                : ''}
        </div>`).join('');

    // 原本的內容是「姓名<br>more information」；換成每位教師一列（姓名 + email），
    // more information 連結保留在最後，以防彈窗裡還有別的資訊
    cell.innerHTML = rows;
    cell.appendChild(link);
}

/**
 * PDF 型大綱：在連結下方直接顯示 PDF，不必再點開。用的是 Chrome 內建的檢視器。
 * 框架裡不放文字，AI 統整之後重新解析這頁時，大綱內容才不會多出東西。
 */
function injectPdfPreview({ pdfUrl, pdfLink }) {
    // 使用者把 Chrome 設成「下載 PDF」時不能嵌入，否則一開大綱就會自動下載檔案
    if (!pdfLink || !navigator.pdfViewerEnabled) return;
    const preview = document.createElement('iframe');
    preview.className = 'nthu-helper-syllabus-pdf';
    preview.title = t('大綱 PDF 預覽');
    // 檢視器的參數：收起縮圖側欄、頁面寬度貼齊框架
    preview.src = `${pdfUrl}#navpanes=0&view=FitH`;
    pdfLink.closest('td').appendChild(preview);
}

/**
 * 大綱視窗（common/Syllabus/1.php）本身：右上角放一顆小按鈕，點了從右側滑出抽屜。
 * 不直接把摘要塞在頁面最上面，原始大綱才是這頁的主角；抽屜跟原文並排，方便對照。
 * 這頁的大綱就在眼前，直接拿 document 解析，不必再連線一次。
 * 有快取就在按鈕上點一個綠點、開抽屜時直接顯示；沒有的話等使用者按了才打 API，不偷偷消耗額度。
 */
async function initSyllabusPage() {
    const parsed = NthuSyllabusAI.parseSyllabusDoc(document);
    // 教師 email 不需要 API key，先做；放在 parse 之後，parsed.teacher 才不會混進 email
    injectInstructorEmails();
    injectPdfPreview(parsed);
    if (!parsed.id) return;

    const launcher = document.createElement('button');
    launcher.type = 'button';
    launcher.className = 'nthu-helper-syllabus-ai-launcher';
    launcher.title = t('AI 統整這份課程大綱');
    launcher.innerHTML = `${NthuIcons.svg('sparkle', 15)}<span class="label">${t('AI 統整')}</span><span class="dot"></span>`;

    const drawer = document.createElement('aside');
    // 沿用 .nthu-helper-syllabus-ai-panel：renderSyllabusAIBody 靠這個 class 找到「重新產生」按鈕來鎖
    drawer.className = 'nthu-helper-syllabus-ai-panel nthu-helper-syllabus-ai-drawer';
    drawer.innerHTML = `
        <div class="panel-header">
            <h2>${NthuIcons.svg('sparkle', 17)}${t('AI 大綱統整')}</h2>
            <button type="button" class="syllabus-ai-action syllabus-ai-regenerate">${t('重新產生')}</button>
            <button type="button" class="syllabus-ai-action syllabus-ai-prefs">${t('偏好設定')}</button>
            <button type="button" class="syllabus-ai-close" title="${t('關閉 (Esc)')}">&times;</button>
        </div>
        <div class="panel-body syllabus-ai-body"></div>
    `;
    document.body.appendChild(launcher);
    document.body.appendChild(drawer);

    const body = drawer.querySelector('.syllabus-ai-body');
    const state = {
        course: { id: parsed.id, name: parsed.name, teacher: parsed.teacher },
        status: 'idle', stage: null, error: null, result: null
    };
    const render = () => {
        NthuCourseModal.renderSyllabusAIBody(state, body);
        launcher.classList.toggle('has-summary', state.status === 'done');
    };
    const run = createSyllabusAIRunner(state, render, { courseId: parsed.id, doc: document });

    const setOpen = (open) => {
        drawer.classList.toggle('open', open);
        launcher.classList.toggle('active', open);
        launcher.setAttribute('aria-expanded', String(open));
        // 視窗夠寬時把頁面內容往左讓出抽屜的寬度，原文不會被蓋住（CSS 裡窄視窗會忽略）
        document.body.classList.toggle('nthu-helper-syllabus-ai-open', open);
    };
    launcher.addEventListener('click', () => setOpen(!drawer.classList.contains('open')));
    drawer.querySelector('.syllabus-ai-close').addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && drawer.classList.contains('open')) setOpen(false);
    });

    drawer.querySelector('.panel-header .syllabus-ai-regenerate').addEventListener('click', () => run(true));
    drawer.querySelector('.syllabus-ai-prefs').addEventListener('click', (event) => {
        openPreferencesModal(event.target.getBoundingClientRect());
    });
    body.addEventListener('click', (event) => {
        if (event.target.closest('.syllabus-ai-go-prefs')) {
            openPreferencesModal(event.target.getBoundingClientRect());
        } else if (event.target.closest('.syllabus-ai-regenerate')) {
            run(false);
        }
    });

    // 有快取就先備好，否則停在 idle 等使用者按
    const prefs = await NthuCoursePrefs.load();
    const cached = prefs.geminiApiKey
        ? await NthuSyllabusAI.getCached(
            NthuSyllabusAI.normalizeId(parsed.id),
            NthuCoursePrefs.resolveLanguage(prefs).value,
            NthuCoursePrefs.resolveModel(prefs))
        : null;
    if (cached) {
        state.result = { ...cached, fromCache: true };
        state.status = 'done';
    }
    render();

    // 偏好設定：自動展開抽屜／沒有快取時自動產生。兩項各自獨立，
    // 只開自動產生的話會在背景跑，做完按鈕上會亮綠點。
    if (prefs.aiAutoOpen) setOpen(true);
    if (!cached && prefs.aiAutoGenerate && prefs.geminiApiKey) run(false);
}
/**
 * 開啟「歷年成績分佈」視窗並查詢。
 * 預設查的是前一學年的同一個學期（成績要等學期結束才匯入，當學年查不到），
 * 條件用課程名稱，這樣同名課程的每一位老師都會列出來，再把使用者點的那一筆高亮。
 */
let gradeStatsSession = 0;

function openGradeStatsModal(course, originRect) {
    // 使用者可能在查詢還沒回來前就關掉視窗、改點別堂課，
    // 舊的查詢回來時不該把結果畫進新開的視窗裡
    const session = ++gradeStatsSession;
    const terms = NthuGradeStats.termOptions(course.id);
    const state = {
        course,
        terms,
        term: NthuGradeStats.defaultTerm(course.id) || terms[0].value,
        mode: 'course',
        keyword: NthuGradeStats.searchableCourseName(course.name),
        loading: true,
        error: null,
        result: null,
        matched: new Set(),
        history: { status: 'loading', semesters: [] }
    };

    // 歷年開課紀錄跟成績是兩個來源，各查各的：其中一邊失敗不影響另一邊
    const loadHistory = async () => {
        try {
            const groups = await askCourseArchive('COURSE_HISTORY', { courseId: course.id });
            state.history = { status: 'done', semesters: NthuGradeStats.groupHistory(groups, course) };
        } catch (error) {
            console.error('讀取歷年開課紀錄失敗：', error);
            state.history = { status: 'error', semesters: [], error: error.message };
        }
        if (session === gradeStatsSession) NthuCourseModal.renderCourseHistory(state);
    };

    const runQuery = async () => {
        if (session !== gradeStatsSession) return;
        state.loading = true;
        state.error = null;
        state.result = null;
        state.matched = new Set();
        NthuCourseModal.renderGradeStatsBody(state);

        try {
            const result = await NthuGradeStats.query({
                keyword: state.keyword,
                mode: state.mode,
                term: state.term
            });
            state.result = result;
            state.matched = NthuGradeStats.findMatchingRows(result, course);
        } catch (error) {
            state.error = error.message || String(error);
        } finally {
            state.loading = false;
            if (session === gradeStatsSession) NthuCourseModal.renderGradeStatsBody(state);
        }
    };

    NthuCourseModal.showGradeStatsModal(state, (patch) => {
        Object.assign(state, patch);
        runQuery();
    }, originRect);

    runQuery();
    loadHistory();
}

/**
 * 呼叫選課頁自己的函式（見 execute.js）。
 * @param {Object} [formFields] - 呼叫期間要暫時改掉的表單欄位
 * @param {string} [target] - 結果要送到哪個 frame；不給就照頁面原本的（下方已選清單）
 */
function executeInPageContext(functionName, argsArray, formFields = {}, target = undefined) {
    window.postMessage({
        type: "EXECUTE_ACTION",
        payload: {
            functionName: functionName,
            args: argsArray,
            formFields,
            target
        }
    }, "*");
}

// 頁面載入後執行的主函式
async function main() {
    const isSyllabusPage = window.location.pathname.includes('/common/Syllabus/');
    const deptSelect = document.querySelector('select[name="new_dept"]');
    const courseTable = document.getElementById('T1');
    // 這份程式會在每個 frame 執行，但只有「加選」表格和大綱視窗有介面，其他 frame 不必讀語言
    const hasUI = isSyllabusPage || !!(deptSelect && courseTable);

    savedCourses = await loadSavedCourses();
    const [prefs] = await Promise.all([
        NthuCoursePrefs.load(),
        hasUI ? NthuI18n.load() : null,
        hasUI ? NthuReleaseNotes.load() : null
    ]);
    if (window.location.href.includes('JH713003.php') || window.location.href.includes('JH761003.php')) {
        if (prefs.framesetRatio) {
            applyFramesetRatio(prefs.framesetRatio);
        }
    }
    if (!hasUI) return;
    // 英文通常比中文長，style.css 靠這個 class 只調整英文版面
    if (NthuI18n.isEnglish) document.body.classList.add('nthu-helper-en');

    // 「大綱」按鈕開出來的視窗：嵌入 AI 統整面板後就結束，下面都是課程表格的事
    if (isSyllabusPage) {
        initSyllabusPage();
        return;
    }

    // 只在真正需要（含課程表格）的 frame 注入 execute.js，
    // 避免在 frameset 的每一個 frame、每次重新載入時都注入造成額外負擔。
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('scripts/execute.js');
    (document.head || document.documentElement).appendChild(script);
    script.onload = () => script.remove();

    NthuCourseHelperUI.makeSelectSearchable(deptSelect);

    const classSelect = document.querySelector('select[name="new_class"]');
    if (classSelect) {
        NthuCourseHelperUI.makeSelectSearchable(classSelect);
    }
    
    

    // 1. 注入 UI 介面
    const selectedDept = deptSelect.value;
    const isGePage = selectedDept.includes('GE');
    const isPePage = selectedDept.startsWith('PE');
    const filterUI = NthuCourseHelperUI.createFilterUI(isGePage, isPePage);
    courseTable.parentNode.insertBefore(filterUI, courseTable);
    NthuReleaseNotes.bind(filterUI);
    
    NthuCourseHelperUI.injectLiveCountColumn(courseTable);

    // 2. 解析可加選課程
    const courses = NthuCourseParser.parseCourseTable(courseTable);
    NthuCourseHelperUI.injectSearchButtons(courseTable, courses);
    NthuCourseHelperUI.tidyPriorityInputs(courseTable);

    // 3. 注入回到最上方按鈕
    const backToTopButton = NthuCourseHelperUI.createBackToTopButton();
    document.body.appendChild(backToTopButton);
    // 4. 注入暫存清單按鈕
    NthuCourseHelperUI.injectBookmarkButtons(courseTable, savedCourses);

    const savedListButton = NthuCourseHelperUI.createSavedListButton();
    document.body.appendChild(savedListButton);
    document.body.appendChild(NthuCourseHelperUI.createCourseFinderButton());
    document.body.classList.add('nthu-helper-has-floating');
    updateSavedListButton();
    // 5. 設定事件監聽器（並套用偏好設定的預設值）
    setupEventListeners(courses, courseTable, backToTopButton, prefs);
    
    
    /*
    const form = document.querySelector('form[name="form1"]');
    if (!form) return;
    const mainFrame = window.parent.frames['mainFrame'];
    const saveButton = NthuCourseHelperUI.createSaveScheduleButton();
    form.insertBefore(saveButton, form.firstChild); // 將按鈕加到頁面最上方

    // 為儲存按鈕特別綁定事件
    saveButton.addEventListener('click', () => {
        const enrolledCourses = NthuCourseParser.parseEnrolledCourses(mainFrame.document);
        chrome.storage.sync.set({ 'savedSchedule': enrolledCourses }, () => {
            alert('課表已成功儲存！');
            saveButton.textContent = '課表已儲存';
            saveButton.disabled = true;
        });
    });
    */
    
}

// 設定所有事件監聽
function setupEventListeners(courses, table, backToTopButton, prefs) {
    const nameFilter = document.getElementById('nthu-helper-filter-name');
    const teacherFilter = document.getElementById('nthu-helper-filter-teacher');
    const courseNoFilter = document.getElementById('nthu-helper-filter-courseNo');
    const timeGrid = document.querySelector('.nthu-helper-time-grid');
    const hideClashCheckbox = document.getElementById('nthu-helper-hide-clash');
    const toggleBtn = document.getElementById('nthu-helper-toggle-btn');
    const container = document.querySelector('.nthu-helper-container');
    const timeGridContainer = document.querySelector('.time-grid-container');
    const timeGridToggleBtn = document.getElementById('nthu-helper-toggle-time-grid-btn');
    const allowGeClashCheckbox = document.getElementById('nthu-helper-allow-ge-clash');
    const timeFilterModeOptions = document.querySelector('.time-filter-mode-options');
    const allowXClassClashCheckbox = document.getElementById('nthu-helper-allow-xclass-clash');
    const excludeEarlyCheckbox = document.getElementById('nthu-helper-exclude-early');
    const refreshBtn = document.getElementById('nthu-helper-refresh-counts-btn');
    const saveBtn = document.getElementById('nthu-helper-save-schedule-btn');
    const openTempListBtn = document.getElementById('nthu-helper-open-temp-list-btn');
    const openPrefsBtn = document.getElementById('nthu-helper-open-prefs-btn');
    const clearFiltersBtn = document.getElementById('nthu-helper-clear-filters-btn');
    const courseFinderBtn = document.getElementById('nthu-helper-course-finder-btn');

    // 抽成具名函數，讓「預設自動更新即時人數」能直接重用同一段流程
    const refreshLiveCounts = async () => {
        if (refreshBtn) {
            refreshBtn.textContent = t('更新中...');
            refreshBtn.disabled = true;
        }

        // 顯示所有課程的 loading spinner。通識頁有兩百多列，每列只放一個元素
        const cells = document.querySelectorAll('.live-count-cell');
        cells.forEach(cell => {
            cell.innerHTML = '<div class="live-count-spinner"></div>';
        });

        // 取得目前頁面的系所代碼
        const deptSelect = document.querySelector('select[name="new_dept"]');
        const departmentId = deptSelect.value.trim();

        let countsMap = new Map();
        try {
            countsMap = await NthuCourseParser.fetchAndParseCounts(departmentId);
        } catch (error) {
            // 自動觸發時沒人盯著畫面，失敗不能把 spinner 留在原地轉不停
            console.error('更新即時人數失敗：', error);
        }

        // 沒有抓到資料的欄位顯示 N/A
        cells.forEach(cell => {
            const data = countsMap.get(cell.id.replace('count-', ''));
            cell.textContent = data ? `${data.enrolled} / ${data.waiting}` : 'N/A';
        });

        if (refreshBtn) {
            refreshBtn.textContent = t('更新即時人數');
            refreshBtn.disabled = false;
        }
    };

    if (refreshBtn) {
        refreshBtn.addEventListener('click', refreshLiveCounts);
    }
    // 所有通識課的科號。預排系統的已預排課表沒有類別標籤，只能靠科號比對。
    // 先用當前待選表能看到的（停在通識系所時就已經完整），稍後再由
    // 校方開放資料補上全校的，讓其他系所的頁面也判得出來。
    const geCourseIds = new Set(
        courses
            .filter(course => course && course.isGe)
            .map(course => NthuCourseParser.normalizeCourseId(course.id))
    );
    // X-Class 同理：預排系統的課表沒有「備註」欄，要靠開放資料才知道
    const xClassCourseIds = new Set();

    // 讀取下方 frame 的已選／已預排課程；讀不到就當作沒有
    const readEnrolledCourses = () => {
        const enrolledFrame = getEnrolledFrame();
        return enrolledFrame
            ? NthuCourseParser.parseEnrolledCourses(enrolledFrame.document, geCourseIds, xClassCourseIds)
            : [];
    };

    // 統一的篩選觸發函數
    const runFilter = () => {
        const counts = NthuCourseFilter.filterAll(table, courses, readEnrolledCourses());
        NthuCourseHelperUI.updateVisibleCount(counts);
    };

    // 使用者動了篩選條件，先前指定要看的課（見 locateCourse）就恢復成照條件判斷
    const unpinCourses = () => courses.forEach(course => { if (course) course.pinned = false; });

    // 使用者動了篩選條件：先記住，換系所後才能還原，再重新篩選
    const onFilterChange = () => {
        NthuFilterState.capture();
        unpinCourses();
        runFilter();
    };

    // 時間格收合時不必重畫，展開時會重新計算一次
    const refreshTimeGridHighlights = () => {
        if (timeGridContainer && !timeGridContainer.classList.contains('collapsed')) {
            NthuCourseHelperUI.updateTimeGridHighlights(readEnrolledCourses(), timeGrid);
        }
    };

    // --- 主要篩選器的事件 ---
    const saveBtnLabel = saveBtn.textContent;
    saveBtn.addEventListener('click', async () => {
        if (!getEnrolledFrame()) {
            alert(t('讀不到已選課表，請重新整理頁面後再試。'));
            return;
        }
        try {
            // 帶上通識科號，存進去的 isGe 才是對的 —— popup 的課表配色靠這個欄位
            await chrome.storage.sync.set({ 'savedSchedule': readEnrolledCourses() });
        } catch (error) {
            console.error('課表儲存失敗：', error);
            alert(t('課表儲存失敗：{message}', { message: error.message }));
            return;
        }
        // 按鈕不鎖住，之後加退選完可以再存一次；課表有變動時文字會換回來
        saveBtn.textContent = t('課表已儲存');
        alert(t('課表已成功儲存！'));
    });

    // 加退選只會重新載入下方 frame，這一頁不會跟著重載，
    // 所以要自己監聽，衝堂篩選與時間格才會跟上最新的課表。
    // 頁面剛開啟時若下方 frame 比較慢載完，也是靠這裡補跑一次。
    const enrolledFrameElement = getEnrolledFrame()?.frameElement;
    if (enrolledFrameElement) {
        const onEnrolledFrameLoad = () => {
            saveBtn.textContent = saveBtnLabel;
            runFilter();
            refreshTimeGridHighlights();
            NthuCourseFinder.refresh();
            NthuPriorityCourses.refresh();
        };
        enrolledFrameElement.addEventListener('load', onEnrolledFrameLoad);
        // 監聽器掛在外層 frameset 上，這一頁換系所重載時要自己拆掉，否則會越積越多
        window.addEventListener('pagehide', () => {
            enrolledFrameElement.removeEventListener('load', onEnrolledFrameLoad);
        });
    }
    openTempListBtn.addEventListener('click', () => {
        openSavedCoursesModal();
    });
    if (openPrefsBtn) {
        openPrefsBtn.addEventListener('click', () => {
            openPreferencesModal(openPrefsBtn.getBoundingClientRect());
        });
    }
    const setPanelOpen = (open) => {
        container.classList.toggle('collapsed', !open);
        toggleBtn.textContent = open ? t('收合') : t('展開');
    };
    toggleBtn.addEventListener('click', (event) => {
        event.preventDefault();
        const open = container.classList.contains('collapsed');
        setPanelOpen(open);
        NthuFilterState.update({ panelOpen: open });
    });
    // 文字輸入用 debounce：每次按鍵都跑 filterAll 會對數百列逐一改 display，
    // 等於每個鍵都重排整張表。延遲到使用者停止輸入後再跑一次。
    // 條件本身則立刻記住，打完字馬上換系所也不會漏掉。
    let filterTimer = null;
    const debouncedFilter = () => {
        NthuFilterState.capture();
        unpinCourses();
        clearTimeout(filterTimer);
        filterTimer = setTimeout(runFilter, 150);
    };
    nameFilter.addEventListener('input', debouncedFilter);
    teacherFilter.addEventListener('input', debouncedFilter);
    courseNoFilter.addEventListener('input', debouncedFilter);
    hideClashCheckbox.addEventListener('change', onFilterChange);
    if (allowGeClashCheckbox) {
        allowGeClashCheckbox.addEventListener('change', onFilterChange);
    }
    if (allowXClassClashCheckbox) {
        allowXClassClashCheckbox.addEventListener('change', onFilterChange);
    }
    excludeEarlyCheckbox.addEventListener('change', onFilterChange);
    if (timeFilterModeOptions) {
        timeFilterModeOptions.addEventListener('change', onFilterChange);
    }
    clearFiltersBtn.addEventListener('click', () => {
        clearTimeout(filterTimer);
        NthuFilterState.clear();
        unpinCourses();
        runFilter();
    });
    
    // --- 校區篩選器的事件 ---
    const campusOptions = document.querySelector('.campus-options');

    if (campusOptions) {
        campusOptions.addEventListener('change', (event) => {
            if (event.target.tagName === 'INPUT' && event.target.type === 'checkbox') {
                onFilterChange();
            }
        });
    }

    // --- 通識類別篩選器的事件 ---
    const geCategoryOptions = document.querySelector('.ge-category-options');

    if (geCategoryOptions) {
        geCategoryOptions.addEventListener('change', (event) => {
            if (event.target.tagName === 'INPUT' && event.target.type === 'checkbox') {
                onFilterChange();
            }
        });
    }

    // --- 時間篩選器的事件 ---
    const setTimeGridOpen = (open) => {
        timeGridContainer.classList.toggle('collapsed', !open);
        timeGridToggleBtn.textContent = open ? t('收合') : t('展開');
        refreshTimeGridHighlights();
    };
    if (timeGridToggleBtn && timeGridContainer) {
        timeGridToggleBtn.addEventListener('click', (event) => {
            event.preventDefault();
            const open = timeGridContainer.classList.contains('collapsed');
            setTimeGridOpen(open);
            NthuFilterState.update({ timeGridOpen: open });
        });
    }
    setupTimeGridDragSelection(timeGrid, onFilterChange);

    // --- 還原換系所前的篩選條件，沒有的話套用偏好設定的預設值 ---
    // 放在所有監聽器綁定完之後，並且直接改狀態、手動跑一次 runFilter，
    // 而不是靠 dispatchEvent 觸發，避免每個條件各自觸發一次重跑整張表。
    NthuFilterState.restore(prefs, courses.filter(Boolean).map(course => course.id));
    const { panelOpen, timeGridOpen } = NthuFilterState.load();
    if (panelOpen) setPanelOpen(true);
    if (timeGridOpen) setTimeGridOpen(true);
    runFilter();

    if (prefs && prefs.defaultAutoRefreshCounts) {
        refreshLiveCounts();
    }

    // --- 補上校方開放資料的課程註記 ---
    // 不 await：整份約 3.3MB，不能擋住面板顯示。抓回來之後再重跑一次
    // 篩選、重畫時間格顏色即可。
    // 學期代碼取自科號前 5 碼（例如 11510）。這個系所一門課都沒有時取不到，
    // 但仍要往下走 —— 快取本身還是能用，不該整個跳過。
    const sampleCourse = courses.find(course => course && course.id);
    const term = sampleCourse ? NthuCourseParser.normalizeCourseId(sampleCourse.id).slice(0, 5) : '';
    const applyCourseFlags = (flags) => {
        Object.entries(flags).forEach(([id, flag]) => {
            if (flag.ge) geCourseIds.add(id);
            if (flag.xclass) xClassCourseIds.add(id);
        });
        courses.forEach(course => {
            if (!course) return;
            const flag = flags[NthuCourseParser.normalizeCourseId(course.id)];
            if (flag && flag.xclass) course.isXClass = true;
            NthuCourseHelperUI.renderCourseFlags(course, flag);
        });
        runFilter();
        refreshTimeGridHighlights();
    };
    const primeCourseFlags = async () => {
        if (await NthuOpenData.prime(term, applyCourseFlags)) return;
        // 開放資料抓不到、或還沒換到這個學期時，至少把通識科號補齊
        await primeGeCourseIds(geCourseIds, term, () => {
            runFilter();
            refreshTimeGridHighlights();
        });
    };
    primeCourseFlags();

    // --- 全校找課 ---
    const deptSelect = document.querySelector('select[name="new_dept"]');
    const findCourse = (id) => courses.find(course => course && NthuCourseParser.normalizeCourseId(course.id) === id);
    // 查到的課多半不在目前的清單裡：先切到開課系所（整頁會重載），載入後再捲到那一列
    const goToCourse = ({ id, dept }) => {
        NthuCourseModal.close();
        const course = findCourse(id);
        if (course) {
            NthuCourseHelperUI.locateCourse(course);
            return;
        }
        NthuFilterState.update({ locate: id });
        // 選項的值帶尾隨空白（例如 "CS  "），要用原始值；頁面的 onchange 會自己送出查詢
        deptSelect.value = [...deptSelect.options].find(option => option.value.trim() === dept).value;
        deptSelect.dispatchEvent(new Event('change'));
    };
    courseFinderBtn.addEventListener('click', () => {
        NthuCourseFinder.open({
            term,
            // 選項文字在預排系統像「資工系(CS  )」，在加選系統像「CS 資工系 Department of …」，
            // 找課視窗會自己加上代碼，這裡先拿掉才不會重複
            deptNames: new Map([...deptSelect.options].map(option => {
                const code = option.value.trim();
                const name = option.textContent.replace(/\([A-Z]+\s*\)\s*$/, '').trim();
                return [code, name.startsWith(`${code} `) ? name.slice(code.length).trim() : name];
            })),
            hideClash: hideClashCheckbox.checked,
            readEnrolled: readEnrolledCourses,
            readAllowedClash: () => ({
                // 「允許通識/體育衝堂」只有通識和體育的頁面才有勾選框，其他系所用上次的設定
                ge: allowGeClashCheckbox
                    ? allowGeClashCheckbox.checked
                    : (NthuFilterState.load().allowGeClash ?? prefs.defaultAllowGeClash),
                xClass: allowXClassClashCheckbox.checked
            }),
            onGoTo: goToCourse,
            onOpenSyllabus: (rawId) => executeInPageContext('syllabus', [rawId])
        }, courseFinderBtn.getBoundingClientRect());
    });

    const { locate } = NthuFilterState.load();
    if (locate) {
        NthuFilterState.update({ locate: null });
        const course = findCourse(locate);
        if (course) {
            NthuCourseHelperUI.locateCourse(course);
        } else {
            alert(t('這個系所的清單裡找不到 {id}，課程可能剛異動過。', { id: locate }));
        }
    }

    // --- 課程列表的事件 ---
    table.addEventListener('click', (event) => {
        const target = event.target.closest('.nthu-helper-search-btn');
        if (!target) return;

        const courseIndex = parseInt(target.dataset.index, 10);
        const course = courses[courseIndex];
        
        if(course) {
            NthuCourseHelperUI.showSearchMenu(event.clientX, event.clientY, course);
        }
    });

    // --- 歷年成績分佈按鈕的事件 ---
    table.addEventListener('click', (event) => {
        const target = event.target.closest('.nthu-helper-grade-btn');
        if (!target) return;

        const course = courses[parseInt(target.dataset.index, 10)];
        if (course) {
            openGradeStatsModal(course, target.getBoundingClientRect());
        }
    });

    // --- AI 大綱統整按鈕的事件 ---
    table.addEventListener('click', (event) => {
        const target = event.target.closest('.nthu-helper-ai-btn');
        if (!target) return;

        const course = courses[parseInt(target.dataset.index, 10)];
        if (course && course.syllabusActionArgs) {
            openSyllabusAIModal(course, target.getBoundingClientRect());
        }
    });

    // --- 回到最上方按鈕的事件 ---
    // 用 requestAnimationFrame 節流，避免每個 scroll 事件都強制讀取 scrollY、
    // 造成長課程清單滑動時的卡頓；passive 讓瀏覽器不必等待 listener 即可捲動。
    let scrollTicking = false;
    window.addEventListener('scroll', () => {
        if (scrollTicking) return;
        scrollTicking = true;
        requestAnimationFrame(() => {
            backToTopButton.classList.toggle('visible', window.scrollY > 200);
            scrollTicking = false;
        });
    }, { passive: true });
    backToTopButton.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    table.addEventListener('click', (event) => {
        const bookmarkLabel = event.target.closest('.bookmark');
        if (!bookmarkLabel) return;

        const index = parseInt(bookmarkLabel.dataset.index, 10);
        const course = courses[index];
        if (!course) return;

        const checkbox = bookmarkLabel.querySelector('input[type="checkbox"]');
        
        // 尋找課程是否已在暫存清單中
        const savedIndex = savedCourses.findIndex(c => c.id === course.id);

        if (checkbox.checked && savedIndex === -1) {
            // 新增到暫存（只存需要的欄位，course 帶有 element 等無法序列化的內容）
            savedCourses.push(toSavedCourse(course));
        } else if (!checkbox.checked && savedIndex > -1) {
            // 從暫存移除
            savedCourses.splice(savedIndex, 1);
        }

        // 將更新後的列表存回 storage
        persistSavedCourses(() => {
            updateSavedListButton(); // 更新浮動按鈕狀態
        });
    });

    // --- 【新增】查看暫存清單按鈕的事件 ---
    const savedListButton = document.getElementById('nthu-helper-saved-list-btn');
    if (savedListButton) {
        savedListButton.addEventListener('click', openSavedCoursesModal);
    }
}

/**
 * 時間格的拖曳勾選。
 * 按住滑鼠後拖曳，滑鼠劃過的每一格都會被點亮（或取消），只有實際經過的痕跡會改變。
 * 單純點一下等同於只劃過一格，行為和原本的點擊切換相同。
 * 點亮或取消由起點格決定：起點原本沒選 -> 一路點亮；原本已選 -> 一路取消。
 * @param {HTMLElement} timeGrid - .nthu-helper-time-grid 元素
 * @param {Function} runFilter - 拖曳結束後觸發的篩選函式
 */
function setupTimeGridDragSelection(timeGrid, runFilter) {
    if (!timeGrid) return;

    let dragging = false;
    let mode = 'select';   // 'select' 或 'deselect'
    let lastCell = null;   // 上一次處理到的格子，用來補上快速拖曳跳過的格
    let snapshot = null;   // 拖曳開始前的勾選狀態，Esc 取消時還原用
    let changed = false;   // 這次拖曳是否真的改動了勾選狀態

    const cellOf = (element) => {
        if (!element || !element.classList || !element.classList.contains('time-slot')) return null;
        return {
            day: parseInt(element.dataset.day, 10),
            row: parseInt(element.dataset.row, 10)
        };
    };

    const applyTo = (day, row) => {
        const slot = timeGrid.querySelector(`.time-slot[data-day="${day}"][data-row="${row}"]`);
        if (!slot) return;
        const shouldSelect = (mode === 'select');
        // 已經是目標狀態就不動，來回劃過同一格才不會一直翻面
        if (slot.classList.contains('selected') === shouldSelect) return;
        slot.classList.toggle('selected', shouldSelect);
        changed = true;
    };

    // pointermove 的取樣頻率有限，拖快一點就會跳過中間的格子；
    // 這裡沿著上一格到目前這一格的直線把中間補起來，痕跡才不會斷掉。
    const paintTrail = (cell) => {
        if (lastCell) {
            const steps = Math.max(
                Math.abs(cell.day - lastCell.day),
                Math.abs(cell.row - lastCell.row)
            );
            for (let step = 1; step < steps; step++) {
                const ratio = step / steps;
                applyTo(
                    Math.round(lastCell.day + (cell.day - lastCell.day) * ratio),
                    Math.round(lastCell.row + (cell.row - lastCell.row) * ratio)
                );
            }
        }
        applyTo(cell.day, cell.row);
        lastCell = cell;
    };

    const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        lastCell = null;
        snapshot = null;
        timeGrid.classList.remove('drag-selecting');
        document.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('pointerup', endDrag);
        document.removeEventListener('pointercancel', cancelDrag);
        document.removeEventListener('keydown', onKeyDown);
        if (changed) runFilter();
    };

    // 中途按 Esc 取消，把勾選狀態還原成拖曳前
    const cancelDrag = () => {
        if (!dragging) return;
        timeGrid.querySelectorAll('.time-slot').forEach(slot => {
            slot.classList.toggle('selected', snapshot.has(slot));
        });
        changed = false;
        endDrag();
    };

    const onKeyDown = (event) => {
        if (event.key === 'Escape') cancelDrag();
    };

    const onPointerMove = (event) => {
        if (!dragging) return;
        // 事件掛在 document 上，用座標找出游標實際所在的格子
        const cell = cellOf(document.elementFromPoint(event.clientX, event.clientY));
        if (!cell) return;
        if (lastCell && cell.day === lastCell.day && cell.row === lastCell.row) return;
        paintTrail(cell);
    };

    timeGrid.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        const cell = cellOf(event.target);
        if (!cell) return;

        event.preventDefault(); // 避免拖曳時選到頁面文字
        dragging = true;
        changed = false;
        lastCell = null;
        mode = event.target.classList.contains('selected') ? 'deselect' : 'select';
        snapshot = new Set();
        timeGrid.querySelectorAll('.time-slot').forEach(slot => {
            if (slot.classList.contains('selected')) snapshot.add(slot);
        });

        timeGrid.classList.add('drag-selecting');
        document.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerup', endDrag);
        document.addEventListener('pointercancel', cancelDrag);
        document.addEventListener('keydown', onKeyDown);

        paintTrail(cell); // 只點一下時，等同於切換這一格
    });
}

// 執行主函式
main();