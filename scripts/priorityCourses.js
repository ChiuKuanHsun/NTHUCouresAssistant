// scripts/priorityCourses.js
// 志願課程（實驗功能）：在暫存清單裡拖曳或直接選號碼排出志願序，一次加選或逐門加選；
// 已經加選的要換順序時，自動退選再用新的志願序加回去。
//
// 2026-12 在正式加選系統實測到的規則：
// - 通識和體育共用同一組志願序 1~20，不能重複，可以跳號
// - 已加選的課不能直接換志願（「您已加選過此課程」），一定要先退選
// - 加選、退選的回應都是最新的已選清單 (JH713005)，結果訊息寫在 alert() 裡
// - 加選還在處理時又送出別的請求，加選會收到空白頁，登入也會中斷；一定要等前一個回來再送下一個
//
// 退選只在「第 1 次選課」期間開放（見 dropBlockReason）。那時候都還沒亂數，退掉再加回不會吃虧；
// 之後的階段清單裡會有已經選上的課，誤退就拿不回來。只加選、不必退選的情況不受限制。

const NthuPriorityCourses = {
    MAX: 20,
    // 學校回應逾時；搶課時段伺服器很慢，抓寬一點
    TIMEOUT_MS: 30000,
    FRAME_NAME: 'nthu-helper-priority-frame',
    // 唯一可以退選的階段，要和學校頁面寫的完全相同（全形數字已轉半形）
    DROP_STAGE: '第1次選課',
    // 開始調整前要確定這段時間之後也還能退選。對調會先把一門課停到後面的志願，
    // 做到一半遇到系統關閉的話，那門課就會卡在那裡
    START_MARGIN_MS: 10 * 60 * 1000,

    // 目前開著的面板；視窗關掉後為 null
    _view: null,
    _running: false,

    /* ---------- 排程：只算順序，不碰畫面和網路 ---------- */

    /**
     * 依清單順序分配志願序：第一門是 1，往下遞增。
     * @param {string[]} order - 科號，由上到下
     * @param {Map<string, number>} fixed - 不能動的課 → 它現在的志願序
     * @param {Set<number>} reserved - 清單以外已被占用的志願序（例如已選上的課）
     * @returns {Map<string, number>} 科號 → 該有的志願序
     */
    assignNumbers(order, fixed = new Map(), reserved = new Set()) {
        const taken = new Set([...reserved, ...fixed.values()]);
        const targets = new Map();
        let last = 0;
        order.forEach(id => {
            let number = fixed.get(id);
            if (!number) {
                number = last + 1;
                while (taken.has(number)) number++;
                // 後面沒位置了，但前面可能還有空號（已加選的課被鎖住、志願序又跳號時）
                for (let free = 1; number > this.MAX && free <= this.MAX; free++) {
                    if (!taken.has(free)) number = free;
                }
                taken.add(number);
            }
            targets.set(id, number);
            last = number;
        });
        return targets;
    },

    /**
     * 找出哪些課的號碼是「跳過去」的，也就是照順序往下排得不到的。
     * 只記這些，其他課才能在前面有人移除或被拒絕時往前遞補。
     * @param {string[]} order - 科號，依志願序由小到大
     * @param {Map<string, number>} targets - 每門課該有的志願序
     * @returns {Map<string, number>}
     */
    findJumps(order, targets, fixed = new Map(), reserved = new Set()) {
        const jumps = new Map();
        order.forEach(id => {
            const natural = this.assignNumbers(order, new Map([...fixed, ...jumps]), reserved).get(id);
            if (natural !== targets.get(id)) jumps.set(id, targets.get(id));
        });
        return jumps;
    },

    /**
     * 決定下一步，全部就定位時回傳 null。
     *
     * 每退一門就要馬上加回去，不能同時有好幾門在外面。所以能加的先加（退掉還沒加回的優先），
     * 再搬「目標志願空著」的課；大家互相占著位置時（例如兩門對調），先把一門停到用不到的志願。
     * 這樣最多只有一門課處在退選狀態；只有 20 個志願全滿、沒地方停的時候才會到兩門。
     *
     * @returns {{id: string, from?: number, to?: number}|null} 有 from 代表要先退選；沒有 to 代表先退著
     */
    nextStep(targets, pending, movable, dropped, reserved) {
        const used = new Set(pending.values());
        const waiting = [...targets].filter(([id, to]) => !pending.has(id) && !used.has(to));
        const add = waiting.find(([id]) => dropped.has(id)) || waiting[0];
        if (add) return { id: add[0], to: add[1] };

        const misplaced = [...targets].filter(([id, to]) =>
            pending.has(id) && movable.has(id) && pending.get(id) !== to);
        const move = misplaced.find(([, to]) => !used.has(to));
        if (move) return { id: move[0], from: pending.get(move[0]), to: move[1] };
        if (!misplaced.length) return null;

        const targetNumbers = new Set(targets.values());
        const spare = Array.from({ length: this.MAX }, (_, index) => this.MAX - index)
            .find(number => !used.has(number) && !reserved.has(number) && !targetNumbers.has(number));
        return { id: misplaced[0][0], from: pending.get(misplaced[0][0]), to: spare };
    },

    /**
     * 把已選清單調整成指定的志願順序。
     * 每一步都以學校回傳的最新清單為準，不自己推測有沒有成功。
     *
     * @param {Object} options
     * @param {string[]} options.order - 想要的順序（科號）
     * @param {Object} options.state - 目前狀態：{pending: Map 科號→志願序, reserved: Set, ids: Set, message}
     * @param {Map<string, number>} [options.jumps] - 指定要跳號的課，見 findJumps
     * @param {Set<string>} options.movable - 使用者同意先退選再加回的課；其餘已加選的課一律不碰
     * @param {(id: string, number: number) => Promise<Object>} options.add - 加選，回傳新的狀態
     * @param {(id: string) => Promise<Object>} options.drop - 退選，回傳新的狀態；
     *        還沒送出就放棄時要丟出帶有 notSent 的錯誤
     * @param {(step: Object) => void} [options.onStep] - 每次送出前呼叫一次：{id, from} 是退選，{id, to} 是加選；
     *        temporary 代表只是先停在 to，之後還會再搬
     * @returns {Promise<{errors: Map<string, string>, lost: string[], failure: Error|null}>}
     *          errors：沒加成的課與原因；lost：退掉之後加不回去的課；failure：中途出錯而停止
     */
    async applyOrder({ order, jumps = new Map(), state, movable, add, drop, onStep = () => {} }) {
        const errors = new Map();
        const dropped = new Map(); // 已退選、還沒加回去的課 → 原本的志願序
        let remaining = [...order];
        let now = state;
        let failure = null;

        try {
            // 每門課頂多搬兩次，有課被拒絕時會重排；超過代表學校的回應和預期不同，不要一直送
            for (let budget = order.length * 4 + 4; budget > 0; budget--) {
                const fixed = new Map([
                    ...[...now.pending].filter(([id]) => !movable.has(id)),
                    ...[...jumps].filter(([id]) => remaining.includes(id))
                ]);
                const targets = this.assignNumbers(remaining, fixed, now.reserved);
                const step = this.nextStep(targets, now.pending, movable, dropped, now.reserved);
                if (!step) break;

                if (step.from) {
                    onStep({ id: step.id, from: step.from });
                    dropped.set(step.id, step.from); // 先記下來：回應沒收到時不知道退成了沒，也要檢查
                    try {
                        now = await drop(step.id);
                    } catch (error) {
                        if (error.notSent) dropped.delete(step.id); // 送出前就被擋下，課還在
                        throw error;
                    }
                    if (now.pending.has(step.id)) {
                        dropped.delete(step.id);
                        errors.set(step.id, now.message || t('退選沒有成功。'));
                        break;
                    }
                    if (!step.to) continue;
                }

                onStep({ id: step.id, to: step.to, temporary: step.to !== targets.get(step.id) });
                now = await add(step.id, step.to);
                if (now.ids.has(step.id)) {
                    dropped.delete(step.id);
                    // 不用等亂數、直接選上的課沒有志願序可排
                    if (!now.pending.has(step.id)) remaining = remaining.filter(id => id !== step.id);
                    continue;
                }
                errors.set(step.id, now.message || t('加選沒有成功。'));
                if (dropped.has(step.id)) break; // 退掉的課加不回去：別再動其他課，先復原
                remaining = remaining.filter(id => id !== step.id);
            }
        } catch (error) {
            failure = error;
        }

        // 復原：還在外面的課放回原本的志願序，被占走或被拒絕就改試前幾個空的
        for (const [id, original] of [...dropped]) {
            // 退選的回應沒收到時，now 還是舊的，裡面這門課自己的志願序不算被占用
            const used = new Set([...now.reserved, ...[...now.pending].filter(([key]) => !dropped.has(key)).map(([, number]) => number)]);
            const empty = Array.from({ length: this.MAX }, (_, index) => index + 1).filter(number => !used.has(number));
            const candidates = [...new Set([...empty.filter(number => number === original), ...empty])].slice(0, 3);
            for (const number of candidates) {
                try {
                    onStep({ id, to: number });
                    now = await add(id, number);
                    if (now.ids.has(id)) {
                        dropped.delete(id);
                        break;
                    }
                    errors.set(id, now.message || errors.get(id));
                } catch (error) {
                    failure = failure || error;
                }
            }
        }
        return { errors, lost: [...dropped.keys()], failure };
    },

    /* ---------- 能不能退選 ---------- */

    /**
     * 現在為什麼不能退選。任何一項不確定都算不能。
     *
     * @param {Object|null} stage - NthuCourseParser.parseSelectionStage 的結果
     * @param {number} now - 學校伺服器的時間（毫秒）；讀不到時為 NaN
     * @param {{reserved: Set<number>}} state - 已選清單的狀態，見 readState
     * @returns {string} 原因；可以退選時為空字串
     */
    dropBlockReason(stage, now, state) {
        if (!stage) return t('讀不到目前的選課階段');
        if (stage.name !== this.DROP_STAGE) return t('目前是「{stage}」', { stage: NthuI18n.isEnglish && stage.english ? stage.english : stage.name });
        if (stage.english && !/^1st\b/i.test(stage.english)) return t('讀不到目前的選課階段');

        // 換成台灣時間來比日期；條件都寫成「符合才放行」，時間是 NaN 時才會被擋下
        const taipei = new Date(now + 8 * 60 * 60 * 1000);
        const today = taipei.getUTCFullYear() * 10000 + (taipei.getUTCMonth() + 1) * 100 + taipei.getUTCDate();
        if (!(today >= stage.start && today <= stage.end)) return t('今天不在第 1 次選課的日期內');

        // 系統每天 09:00～12:00 關閉。關閉前留 10 分鐘，免得退掉之後來不及加回去
        const minutes = taipei.getUTCHours() * 60 + taipei.getUTCMinutes();
        if (!(minutes < 8 * 60 + 50 || minutes >= 12 * 60)) return t('選課系統每天 09:00 關閉，快關閉時不能退選');

        // 志願課在第 1 次選課期間都還在等亂數；有任何一門已經選上，代表階段判斷有誤
        if (state.reserved.size) return t('已經有志願課選上了');
        return '';
    },

    /**
     * 向學校查目前的階段，回傳不能退選的原因（可以退選時為空字串）。
     * 每次都重新查，不沿用先前的結果：視窗可能開著跨到下一個階段。
     * @param {Object} state - 已選清單的狀態
     * @param {number} [margin] - 還要再過多久仍然可以退選（毫秒）
     */
    async checkDropAllowed(state, margin = 0) {
        try {
            const url = new URL('JH713002.php', window.location.href);
            url.searchParams.set('ACIXSTORE', document.forms.form1.elements.ACIXSTORE.value);
            const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(this.TIMEOUT_MS) });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const html = new TextDecoder('big5').decode(await response.arrayBuffer());
            const stage = NthuCourseParser.parseSelectionStage(new DOMParser().parseFromString(html, 'text/html'));
            const now = Date.parse(response.headers.get('Date'));
            return this.dropBlockReason(stage, now, state) || this.dropBlockReason(stage, now + margin, state);
        } catch (error) {
            console.warn('查不到目前的選課階段：', error.message);
            return this.dropBlockReason(null, NaN, state);
        }
    },

    /* ---------- 和學校系統溝通 ---------- */

    // 把已選清單頁轉成排程用的狀態
    readState(doc) {
        const rows = NthuCourseParser.parseEnrolledPriorities(doc);
        return {
            rows,
            ids: new Set(rows.map(row => row.id)),
            pending: new Map(rows.filter(row => row.pending && row.number).map(row => [row.id, row.number])),
            reserved: new Set(rows.filter(row => !row.pending && row.number).map(row => row.number)),
            message: this.readAlert(doc)
        };
    },

    // 結果訊息寫在 alert('中文\nEnglish') 裡；依介面語言取對應的部分
    readAlert(doc) {
        const script = [...doc.scripts].find(item => !item.src && /^\s*alert\(/.test(item.textContent));
        const text = script && (script.textContent.match(/alert\(\s*(['"])([\s\S]*?)\1\s*\)/) || [])[2];
        if (!text) return '';
        const lines = text.split(/\\n|\n/).map(line => line.trim()).filter(Boolean);
        const english = lines.filter(line => !/[\u4e00-\u9fff]/.test(line));
        const chinese = lines.filter(line => /[\u4e00-\u9fff]/.test(line));
        return ((NthuI18n.isEnglish && english.length ? english : chinese.length ? chinese : lines).join(' '));
    },

    /**
     * 送出一個表單到隱藏的 iframe，等學校回應。
     *
     * 不用 fetch：表單要用頁面的 Big5 編碼送出，交給瀏覽器才會和按按鈕完全一樣。
     * sandbox 不允許執行指令碼，回應裡的 alert() 就不會一門課跳一次。
     * 主控台和擴充功能的錯誤頁會因此出現「Blocked script execution」，那是擋下來的紀錄，不影響加退選。
     *
     * @param {(frameName: string) => void} submit
     * @returns {Promise<Object>} 見 readState
     */
    send(submit) {
        let frame = document.querySelector(`iframe[name="${this.FRAME_NAME}"]`);
        if (!frame) {
            frame = document.createElement('iframe');
            frame.name = this.FRAME_NAME;
            frame.setAttribute('sandbox', 'allow-same-origin');
            frame.style.display = 'none';
            document.body.appendChild(frame);
        }
        return new Promise((resolve, reject) => {
            const finish = (action) => {
                clearTimeout(timer);
                frame.removeEventListener('load', onLoad);
                action();
            };
            const timer = setTimeout(() => finish(() => reject(new Error(t('學校系統沒有回應。')))), this.TIMEOUT_MS);
            const onLoad = () => {
                const doc = frame.contentDocument;
                // 新版 Chrome（159 實測）建立框架後會晚十幾毫秒才觸發空白頁的 load，這時表單已經送出，
                // 不能當成學校的回應，否則會以為失敗而在加選處理到一半時送出下一個請求
                if (doc && doc.URL === 'about:blank') return;
                finish(() => {
                    if (!doc || !doc.getElementById('T1')) {
                        reject(new Error(t('學校系統沒有回傳已選清單，可能需要重新登入。')));
                        return;
                    }
                    resolve(this.readState(doc));
                });
            };
            frame.addEventListener('load', onLoad);
            submit(this.FRAME_NAME);
        });
    },

    sendAdd(action, number) {
        return this.send(target => executeInPageContext('checks', action.args,
            { aspr: String(number), chks: action.mode }, target));
    },

    /**
     * 退選一門課。整個擴充功能只有這裡會送出退選，所以每次都在這裡重新確認，不靠呼叫端先檢查。
     * @param {Object} row - 要退的課，見 NthuCourseParser.parseEnrolledPriorities
     * @param {Object} state - 最新的已選清單狀態
     */
    async sendDrop(row, state) {
        const refuse = (reason) => {
            throw Object.assign(new Error(t('{reason}，所以沒有再退選任何課。', { reason })), { notSent: true });
        };
        // 只退還在等亂數的志願課
        const quit = row?.quit?.fields;
        if (!row?.pending || !row.number || quit?.chkbtn !== 'quit' || NthuCourseParser.normalizeCourseId(quit.c_key) !== row.id) {
            refuse(t('這門課的狀態和預期不同'));
        }
        const reason = await this.checkDropAllowed(state);
        if (this._view) this._view.blocked = reason;
        if (reason) refuse(reason);

        return this.send(target => {
            const form = document.createElement('form');
            form.method = 'post';
            form.action = row.quit.action;
            form.target = target;
            form.style.display = 'none';
            // 內容腳本裡沒有 document.form1 這種簡寫，要從 document.forms 拿
            const fields = { ACIXSTORE: document.forms.form1.elements.ACIXSTORE.value, ...row.quit.fields };
            Object.entries(fields).forEach(([name, value]) => {
                const input = document.createElement('input');
                input.type = 'hidden';
                input.name = name;
                input.value = value;
                form.appendChild(input);
            });
            document.body.appendChild(form);
            form.submit();
            form.remove();
        });
    },

    /* ---------- 面板 ---------- */

    // 只有正式加選系統有志願序；預排系統沒有
    get available() {
        return /JH713004/.test(window.location.pathname);
    },

    /**
     * 暫存的課要不要填志願序。
     * @returns {boolean|undefined} undefined 代表還不知道（在預排系統存的，那裡沒有這項資訊）
     */
    needsPriority(course) {
        return course.needsPriority ?? (course.isGeInput ? true : undefined);
    },

    /**
     * 在暫存清單視窗裡建立志願課程面板。
     * @param {HTMLElement} container
     * @param {Object} context
     * @param {() => Object[]} context.getSaved - 暫存清單
     * @param {() => Document|null} context.getEnrolledDoc - 下方已選清單的 document
     * @param {(id: string) => Promise<Object|undefined>} context.findAddAction
     * @param {(ids: string[], jumps: Map<string, number>) => void} context.onReorder - 把暫存清單排成這個順序
     *        （科號已正規化），並記下哪些還沒加選的課指定了號碼
     * @param {(id: string) => void} context.onRemove - 從暫存清單移除（暫存用的科號）
     * @param {(course: Object) => Promise<void>} context.keep - 放進暫存清單
     * @param {(id: string) => void} context.markRegular - 記下這門課不用填志願序，改列在一般課程
     * @param {() => Promise<void>} context.refreshEnrolled - 重新整理下方已選清單，載入完才結束
     * @param {(count: number) => void} context.onCount - 門數有變動
     * @param {(busy: boolean) => void} context.onBusy
     */
    mount(container, context) {
        // blocked：不能退選的原因；'' 代表可以退選，null 代表還在確認（先當作不行）
        // picks：已加選的課想改成的志願序。還沒加選的記在暫存清單裡，關掉視窗才不會不見
        const view = { container, context, order: null, picks: new Map(), errors: new Map(), notice: null, confirming: false, blocked: null };
        this._view = view;
        container.addEventListener('click', event => this.onClick(event));
        container.addEventListener('change', event => this.onPick(event));
        this.setupDrag(container);
        this.render();
        view.ready = this.checkDropAllowed(this.collect().state, this.START_MARGIN_MS).then(reason => {
            view.blocked = reason;
            if (this._view === view) this.refresh();
        });
    },

    // 下方清單重新載入、或暫存清單有增減時重畫
    refresh() {
        if (this._view && !this._view.container.isConnected) this._view = null;
        if (this._view && !this._running) this.render();
    },

    /**
     * 合併「已加選、等亂數」和「暫存、還沒加選」的志願課。
     * 使用者排過的保留；沒排過的，已加選的維持原本的志願序，其餘照暫存順序接在後面。
     * 不能退選時，已加選的課一律固定在原本的志願序，新的課排進剩下的空號。
     */
    collect() {
        const { context, order, picks, blocked } = this._view;
        const locked = blocked !== '';
        const doc = context.getEnrolledDoc();
        const state = doc && doc.getElementById('T1')
            ? this.readState(doc)
            : { rows: [], ids: new Set(), pending: new Map(), reserved: new Set(), message: '' };

        const saved = new Map(context.getSaved()
            .filter(course => this.needsPriority(course))
            .map(course => [NthuCourseParser.normalizeCourseId(course.id), course]));
        const entries = state.rows
            .filter(row => state.pending.has(row.id))
            .sort((a, b) => a.number - b.number)
            .map(row => ({ id: row.id, number: row.number, row, course: saved.get(row.id) || row.course, saved: saved.has(row.id) }));
        saved.forEach((course, id) => {
            if (!state.ids.has(id)) entries.push({ id, number: null, course, saved: true });
        });

        if (order) {
            const rank = id => (order.includes(id) ? order.indexOf(id) : order.length);
            entries.sort((a, b) => rank(a.id) - rank(b.id));
        }

        // 先固定有指定號碼的課，其餘由 assignNumbers 往下排。號碼已被用掉的指定就不算
        const fixed = new Map();
        const taken = new Set(state.reserved);
        const pin = (id, number) => {
            if (fixed.has(id) || !(number >= 1 && number <= this.MAX) || taken.has(number)) return;
            fixed.set(id, number);
            taken.add(number);
        };
        const added = entries.filter(entry => entry.number);
        added.filter(entry => locked || !picks.has(entry.id)).forEach(entry => pin(entry.id, entry.number));
        entries.forEach(entry => pin(entry.id, picks.get(entry.id) ?? entry.course.priorityPick));
        added.forEach(entry => pin(entry.id, entry.number));

        const targets = this.assignNumbers(entries.map(entry => entry.id), fixed, state.reserved);
        entries.forEach(entry => {
            entry.target = targets.get(entry.id);
            entry.pinned = fixed.has(entry.id);
            entry.locked = locked && !!entry.number;
        });
        entries.sort((a, b) => a.target - b.target);
        return {
            state,
            locked,
            entries,
            adding: entries.filter(entry => !entry.number),
            moving: entries.filter(entry => entry.number && entry.number !== entry.target),
            full: entries.some(entry => entry.target > this.MAX),
            settled: [...saved.keys()].filter(id => state.ids.has(id) && !state.pending.has(id)).map(id => saved.get(id))
        };
    },

    /**
     * 把一門課移到新的位置後，每門課的志願序。
     * @param {string[]} ids - 移動後的順序
     * @param {string} moved - 被移動的課
     * @param {Object} [plan] - 目前的 collect() 結果
     * @returns {Map<string, number>}
     */
    renumber(ids, moved, { state, locked, entries } = this.collect()) {
        // 還沒加選的課：先試試看只動還沒加選的，這樣就不必退選任何課
        if (!entries.find(entry => entry.id === moved).number) {
            const fixed = new Map(entries.filter(entry => entry.pinned && entry.id !== moved).map(entry => [entry.id, entry.target]));
            const numbers = this.assignNumbers(ids, fixed, state.reserved);
            const inOrder = ids.every((id, index) => !index || numbers.get(ids[index - 1]) < numbers.get(id));
            if (locked || inOrder) return numbers;
        }
        // 用的還是原本那幾個號碼，只是換人用
        return new Map(ids.map((id, index) => [id, entries[index].target]));
    },

    // 記下使用者要的志願序並重畫
    setNumbers(numbers) {
        const view = this._view;
        const { state, entries } = this.collect();
        const ids = [...numbers.keys()].sort((a, b) => numbers.get(a) - numbers.get(b));
        const fixed = new Map(entries.filter(entry => entry.locked).map(entry => [entry.id, entry.number]));
        const picks = new Map(entries.filter(entry => entry.number && !entry.locked).map(entry => [entry.id, numbers.get(entry.id)]));
        view.order = ids;
        view.picks = picks;
        view.confirming = false;
        view.notice = null;
        view.context.onReorder(ids, this.findJumps(ids, numbers, new Map([...fixed, ...picks]), state.reserved));
        this.render();
    },

    statusText(entry) {
        if (entry.target > this.MAX) return t('超過 {max} 個', { max: this.MAX });
        if (!entry.number) return t('還沒加選');
        if (entry.number === entry.target) return t('已加選');
        return t('已加選，第 {from} → {to} 志願', { from: entry.number, to: entry.target });
    },

    render() {
        const view = this._view;
        const plan = this.collect();
        const { state, locked, entries, adding, moving, full, settled } = plan;
        const esc = value => NthuCourseModal.escapeHtml(value);
        const dayMap = { 1: 'M', 2: 'T', 3: 'W', 4: 'R', 5: 'F', 6: 'S', 7: 'U' };
        const nameOf = course => esc(NthuI18n.courseName(course));
        view.context.onCount(entries.length);

        const warning = `
            <div class="priority-warning" role="note">
                <strong>${NthuIcons.svg('warning', 18)}${t('這個功能還不穩定，請只在第 1 次選課使用')}</strong>
                <ul>
                    <li>${t('加選或調整順序可能中途失敗，做完請到下方的已選清單核對課程和志願序。')}</li>
                    <li>${t('安全機制：調整已加選的課要先退選再加回，只有學校頁面顯示「第 1 次選課」時才能用。其他階段或讀不到階段時，不會退選任何課。')}</li>
                    <li>${t('免責聲明：選課結果以校務資訊系統為準。因使用這個功能而漏選、誤退或志願序錯誤，開發者不負責任，請自行評估後使用。')}</li>
                </ul>
            </div>`;

        if (!entries.length) {
            view.container.innerHTML = `${warning}<p class="priority-empty">${t('這裡會列出需要填志願序的課（通識、體育）。在課程列表按書籤加入後，就能在這裡排順序。')}</p>`;
            return;
        }

        // 往上或往下一格有沒有作用；隔壁是鎖住的課、又沒有空號可以插進去時，按了也不會動
        const ids = entries.map(entry => entry.id);
        const canMove = (index, offset) => {
            if (!ids[index + offset]) return false;
            const next = [...ids];
            [next[index], next[index + offset]] = [next[index + offset], next[index]];
            return this.renumber(next, ids[index], plan).get(ids[index]) !== entries[index].target;
        };

        // 志願序的選項。別門課正在用的也能選，選了就對調；不能動的號碼不給選
        const holders = new Map(entries.map(entry => [entry.target, entry]));
        const optionsFor = entry => Array.from({ length: Math.max(this.MAX, entry.target) }, (_, index) => index + 1)
            .filter(number => number <= this.MAX || number === entry.target)
            .map(number => {
                const holder = holders.get(number);
                const fixed = state.reserved.has(number) || holder?.locked;
                const label = number === entry.target || !(fixed || holder) ? number
                    : fixed ? t('{number}（已使用）', { number })
                        : t('{number}（和「{name}」對調）', { number, name: nameOf(holder.course) });
                return `<option value="${number}" ${number === entry.target ? 'selected' : ''} ${fixed ? 'disabled' : ''}>${label}</option>`;
            }).join('');
        const usedNow = new Set(state.pending.values());

        const rows = entries.map((entry, index) => {
            const { course } = entry;
            const meta = [entry.id.replace(/^(\d{5}[A-Z]+)/i, '$1 '), (course.teacher || '').split('\n')[0],
                (course.time || []).map(time => `${dayMap[time.day] || '?'}${time.slot}`).join('')].filter(Boolean);
            const error = view.errors.get(entry.id);
            const changed = !entry.number || entry.number !== entry.target;
            return `
                <li class="priority-row" draggable="${!entry.locked}" data-id="${esc(entry.id)}">
                    <span class="priority-handle" aria-hidden="true">${NthuIcons.svg('grip', 16)}</span>
                    ${entry.locked ? `<span class="priority-number">${entry.target}</span>`
                        : `<select class="priority-number" title="${t('選擇志願序')}" aria-label="${t('「{name}」的志願序', { name: nameOf(course) })}">${optionsFor(entry)}</select>`}
                    <span class="priority-main">
                        <span class="priority-name">${nameOf(course)}</span>
                        <span class="priority-meta">${meta.map(esc).join('　')}</span>
                        ${error ? `<span class="priority-error">${esc(error)}</span>` : ''}
                    </span>
                    <span class="priority-status${changed ? ' changed' : ''}">${this.statusText(entry)}</span>
                    <span class="priority-actions">
                        ${course.syllabusActionArgs ? `<button type="button" class="btn2 syllabus-btn" data-syllabus>${t('大綱')}</button>` : ''}
                        ${entry.locked ? '' : `
                        <button type="button" data-move="-1" title="${t('往上移')}" aria-label="${t('往上移')}" ${canMove(index, -1) ? '' : 'disabled'}>${NthuIcons.svg('up', 14)}</button>
                        <button type="button" data-move="1" title="${t('往下移')}" aria-label="${t('往下移')}" ${canMove(index, 1) ? '' : 'disabled'}>${NthuIcons.svg('down', 14)}</button>`}
                        ${entry.number ? '' : `
                        <button type="button" class="btn2 add-course-btn" data-add ${entry.target > this.MAX || usedNow.has(entry.target) ? 'disabled' : ''}
                            title="${usedNow.has(entry.target) ? t('這個志願目前還有別的課，請用下面的按鈕一起套用') : t('只加選這門課')}">${t('加選')}</button>
                        ${entry.saved ? `<button type="button" class="remove-btn" data-remove>${t('移除')}</button>` : ''}`}
                    </span>
                </li>`;
        }).join('');

        const idle = !adding.length && !moving.length;
        const label = idle ? t('志願序沒有變更')
            : moving.length ? t('套用新順序')
                : t('一鍵加選（{count} 門）', { count: adding.length });
        const confirm = !view.confirming ? '' : `
            <div class="priority-confirm">
                <p>${t('學校系統不能直接改志願序，要先退選再加回去。這次會退選並重新加選：{names}。', {
                    names: moving.map(entry => nameOf(entry.course)).join(NthuI18n.isEnglish ? ', ' : '、')
                })}</p>
                <button type="button" class="priority-primary" data-action="confirm">${t('確定套用')}</button>
                <button type="button" class="priority-secondary" data-action="cancel">${t('取消')}</button>
            </div>`;

        const lockHint = !locked || !state.pending.size ? '' : view.blocked === null
            ? t('正在確認選課階段，已加選的課先不能移動。')
            : t('{reason}，所以已加選的課不能在這裡改順序，新的課可以照常加選。為了避免誤退已選上的課，只有第 1 次選課期間能改。', { reason: view.blocked });

        view.container.innerHTML = `${warning}
            <p class="priority-hint">${t('拖曳，或直接選左邊的號碼來排志願序；選到別門課的號碼會互相對調。通識和體育共用 1～{max}。', { max: this.MAX })}</p>
            ${lockHint ? `<p class="priority-lock">${esc(lockHint)}</p>` : ''}
            <ol class="priority-list">${rows}</ol>
            ${settled.length ? `<p class="priority-hint">${t('已選上的課不會更動：{names}', { names: settled.map(nameOf).join(NthuI18n.isEnglish ? ', ' : '、') })}</p>` : ''}
            <div class="priority-footer">
                ${confirm || `
                <button type="button" class="priority-primary" data-action="apply" ${idle || full ? 'disabled' : ''}>${label}</button>
                ${moving.length ? `<button type="button" class="priority-secondary" data-action="reset">${t('還原成目前的志願序')}</button>` : ''}`}
                <span class="priority-notice${view.notice?.bad ? ' bad' : ''}" role="status">${full
                    ? t('最多 {max} 個志願，請先移除 {count} 門。', { max: this.MAX, count: entries.filter(entry => entry.target > this.MAX).length })
                    : esc(view.notice?.text || '')}</span>
            </div>`;
    },

    // 直接選了號碼：只動這一門，號碼有別的課在用就對調
    onPick(event) {
        const select = event.target.closest('select.priority-number');
        if (!select || this._running) return;
        const { entries } = this.collect();
        const id = select.closest('.priority-row').dataset.id;
        const entry = entries.find(item => item.id === id);
        const number = Number(select.value);
        const holder = entries.find(item => item.target === number);
        const numbers = new Map(entries.map(item => [item.id, item.target]));
        if (holder) numbers.set(holder.id, entry.target);
        numbers.set(id, number);
        this.setNumbers(numbers);
        // 重畫後焦點會跑掉，放回同一門課的選單
        this.findRow(id).querySelector('select')?.focus();
    },

    findRow(id) {
        return [...this._view.container.querySelectorAll('.priority-row')].find(row => row.dataset.id === id);
    },

    currentIds() {
        return [...this._view.container.querySelectorAll('.priority-row')].map(row => row.dataset.id);
    },

    onClick(event) {
        const button = event.target.closest('button');
        if (!button || this._running) return;
        const view = this._view;
        const row = button.closest('.priority-row');

        if (button.dataset.move) {
            const ids = this.currentIds();
            const from = ids.indexOf(row.dataset.id);
            const to = from + Number(button.dataset.move);
            [ids[from], ids[to]] = [ids[to], ids[from]];
            this.setNumbers(this.renumber(ids, ids[to]));
            // 重畫後焦點會跑掉，放回同一門課的按鈕上，才能用鍵盤連續移動
            const moved = this.findRow(row.dataset.id);
            (moved.querySelector(`[data-move="${button.dataset.move}"]:not(:disabled)`) || moved.querySelector('[data-move]:not(:disabled)'))?.focus();
        } else if ('syllabus' in button.dataset) {
            const { course } = this.collect().entries.find(item => item.id === row.dataset.id);
            executeInPageContext('syllabus', course.syllabusActionArgs);
        } else if ('add' in button.dataset) {
            this.apply(row.dataset.id);
        } else if ('remove' in button.dataset) {
            const entry = this.collect().entries.find(item => item.id === row.dataset.id);
            view.errors.delete(entry.id);
            view.context.onRemove(entry.course.id);
        } else if (button.dataset.action === 'apply') {
            if (this.collect().moving.length) {
                view.confirming = true;
                this.render();
                view.container.querySelector('[data-action="confirm"]').focus();
            } else {
                this.apply();
            }
        } else if (button.dataset.action === 'confirm') {
            this.apply();
        } else if (button.dataset.action === 'cancel') {
            view.confirming = false;
            this.render();
        } else if (button.dataset.action === 'reset') {
            view.order = null;
            view.picks = new Map();
            view.notice = null;
            this.render();
        }
    },

    setupDrag(container) {
        let dragging = null;
        container.addEventListener('dragstart', event => {
            const row = event.target.closest?.('.priority-row');
            if (!row || this._running) {
                event.preventDefault();
                return;
            }
            dragging = row;
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', row.dataset.id);
            // 等瀏覽器拍完拖曳用的縮圖再改樣式，否則縮圖也會變淡
            requestAnimationFrame(() => row.classList.add('dragging'));
        });
        container.addEventListener('dragover', event => {
            if (!dragging) return;
            event.preventDefault();
            const next = [...container.querySelectorAll('.priority-row')].find(row => {
                if (row === dragging) return false;
                const box = row.getBoundingClientRect();
                return event.clientY < box.top + box.height / 2;
            });
            const list = dragging.parentElement;
            if ((next || null) !== dragging.nextElementSibling) list.insertBefore(dragging, next || null);
        });
        container.addEventListener('drop', event => event.preventDefault());
        container.addEventListener('dragend', () => {
            if (!dragging) return;
            const moved = dragging.dataset.id;
            dragging = null;
            const ids = this.currentIds();
            if (ids.join() === this.collect().entries.map(entry => entry.id).join()) this.render(); // 放回原位
            else this.setNumbers(this.renumber(ids, moved));
        });
    },

    /**
     * 依畫面上的志願序送出。
     * @param {string} [only] - 只加選這一門（還沒加選的課），其他都不動
     */
    async apply(only) {
        const view = this._view;
        const { context } = view;
        // 先記下目前的號碼：只加其中一門之後，排在它前面、還沒加選的課才不會被擠到後面
        if (only) this.setNumbers(new Map(this.collect().entries.map(entry => [entry.id, entry.target])));
        const { state, entries, ...plan } = this.collect();
        const adding = only ? plan.adding.filter(entry => entry.id === only) : plan.adding;
        const moving = only ? [] : plan.moving;
        const byId = new Map(entries.map(entry => [entry.id, entry]));
        const nameOf = id => NthuI18n.courseName(byId.get(id).course);
        const list = ids => ids.map(nameOf).join(NthuI18n.isEnglish ? ', ' : '、');
        const say = (text, bad = false) => {
            view.notice = { text, bad };
            const box = view.container.querySelector('.priority-notice');
            if (box) {
                box.textContent = text;
                box.classList.toggle('bad', bad);
            }
        };
        const warnLeaving = event => event.preventDefault();

        this._running = true;
        view.confirming = false;
        const errors = new Map(); // 這次送出沒成功的課
        if (only) view.errors.delete(only);
        else view.errors = new Map();
        this.render();
        view.container.classList.add('running');
        view.container.querySelectorAll('button, select').forEach(control => { control.disabled = true; });
        context.onBusy(true);
        window.addEventListener('beforeunload', warnLeaving);

        const kept = []; // 為了保險而暫時放進暫存清單的課
        const regular = []; // 暫存時要填志願序、現在不用了的課
        let result = null;
        try {
            // 先把每門課的加選資料都查好。查不到就完全不動，避免退掉之後才發現加不回去
            say(t('正在確認課程資料…'));
            await view.ready; // 打開面板時的階段查詢還沒回來就先等，不和加選同時送
            if (moving.length) {
                view.blocked = await this.checkDropAllowed(state, this.START_MARGIN_MS);
                if (view.blocked) throw new Error(t('{reason}，所以沒有退選任何課。', { reason: view.blocked }));
            }
            const actions = new Map();
            for (const { id, number } of [...adding, ...moving]) {
                const action = await context.findAddAction(id);
                if (action && action.priorityRange) actions.set(id, action);
                else if (action && !number) regular.push(id);
                else errors.set(id, action
                    ? t('這門課目前不用填志願序，沒有更動。')
                    : t('目前的課程清單裡找不到這門課，可能已停開或科號有異動。'));
            }
            if (moving.some(({ id }) => !actions.has(id))) {
                throw new Error(t('有課程查不到加選資料，所以沒有退選任何課。'));
            }

            // 要退選的課先放進暫存清單：萬一中途斷線，至少知道是哪幾門
            for (const { course, saved } of moving) {
                if (saved) continue;
                await context.keep(course);
                kept.push(course);
            }

            const order = entries.map(entry => entry.id).filter(id => actions.has(id) || (!only && byId.get(id).number));
            const movable = new Set(moving.map(entry => entry.id));
            const staying = new Map([...state.pending].filter(([id]) => !movable.has(id)));
            const targets = new Map(entries.map(entry => [entry.id, entry.target]));
            const rows = new Map(state.rows.map(row => [row.id, row]));
            let latest = state;
            const track = next => {
                latest = next;
                next.rows.forEach(row => rows.set(row.id, row));
                return next;
            };
            result = await this.applyOrder({
                order,
                jumps: this.findJumps(order, targets, staying, state.reserved),
                state,
                movable,
                add: async (id, number) => track(await this.sendAdd(actions.get(id), number)),
                drop: async id => track(await this.sendDrop(rows.get(id), latest)),
                onStep: ({ id, from, to, temporary }) => say(from
                    ? t('正在退選：{name}', { name: nameOf(id) })
                    : temporary ? t('先暫放到第 {number} 志願：{name}', { number: to, name: nameOf(id) })
                        : t('正在加選第 {number} 志願：{name}', { number: to, name: nameOf(id) }))
            });
            result.errors.forEach((message, id) => errors.set(id, message));
        } catch (error) {
            console.error('套用志願序失敗：', error);
            say(error.message, true);
        } finally {
            errors.forEach((message, id) => view.errors.set(id, message));
            window.removeEventListener('beforeunload', warnLeaving);
            if (result) say(t('正在更新已選清單…'));
            // 等下方清單更新完才解鎖，否則會短暫顯示舊的志願序，還能再按一次
            await context.refreshEnrolled();
            // 沒收到回應的課不一定真的退掉了，以更新後的清單為準
            const lost = (result?.lost || []).filter(id => !this.collect().state.ids.has(id));
            if (lost.length) {
                say(t('「{names}」已退選但加不回去，請盡快手動加選。', { names: list(lost) }), true);
            } else if (result?.failure) {
                say(t('中途停止：{message}', { message: result.failure.message }), true);
            } else if (result && errors.size) {
                say(only ? t('「{names}」沒有加成，原因寫在課名下面。', { names: nameOf(only) })
                    : t('完成，有 {count} 門沒有加成，原因寫在課名下面。', { count: errors.size }), true);
            } else if (result && regular.length) {
                say(t('「{names}」現在不用填志願序，已移到「一般課程」，請從那裡加選。', { names: list(regular) }), true);
            } else if (result) {
                say(only ? t('已加選「{name}」。', { name: nameOf(only) }) : t('完成，志願序已更新。'));
            }
            regular.forEach(id => context.markRegular(id));
            kept.filter(course => !lost.includes(NthuCourseParser.normalizeCourseId(course.id)))
                .forEach(course => context.onRemove(course.id));
            if (!only) {
                // 沒加成的排到最後，免得下次又卡在中間，讓後面的課白白重排
                const ids = entries.map(entry => entry.id);
                view.order = [...ids.filter(id => !errors.has(id)), ...ids.filter(id => errors.has(id))];
                // 做完了就以學校的清單為準；中途停止的留著，再按一次可以接著做
                if (result && !result.failure) view.picks = new Map();
            }
            this._running = false;
            view.container.classList.remove('running');
            context.onBusy(false);
            if (view.container.isConnected) this.render();
        }
    }
};

if (typeof module !== 'undefined') module.exports = NthuPriorityCourses;
