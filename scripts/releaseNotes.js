// scripts/releaseNotes.js
// 更新通知：更新後在「NTHU COURSE ASSISTANT」面板上列出這次改了什麼，按「知道了」就收起來，
// 之後點標題旁的版本號可以再看一次。內容腳本和 background.js 共用。
//
// 發新版時在 releases 最前面加一筆，版本號要和 manifest.json 一樣。
// 面板會把 releases 全部列出來，不想再顯示的舊版本就從這裡刪掉。

const NthuReleaseNotes = {
    SEEN_KEY: 'nthuHelperSeenRelease',

    unread: false,

    // 新的在前。寫成 getter 是因為要等介面語言載入後，t() 才知道該用哪一種
    get releases() {
        return [
            {
                version: '1.5.2',
                features: [
                    t('新增「排除早八」篩選，隱藏有第 1 節（08:00）的課'),
                    t('「允許通識衝堂」改成「允許通識/體育衝堂」，體育課的頁面也能用')
                ],
                fixes: []
            },
            {
                version: '1.5.1',
                features: [
                    t('大綱是 PDF 的課，打開大綱頁就能直接看到內容，不用再點開檔案')
                ],
                fixes: [
                    t('換到別的系所或清單時，科號、課名和教師的篩選會自動清空')
                ]
            },
            {
                version: '1.5.0',
                features: [
                    t('志願課程（實驗功能）：在暫存課程清單排好通識、體育的志願序，可以一次加選或逐門加選。目前還不穩定，請只在第 1 次選課使用'),
                    t('通識、體育課的志願序欄位和加選按鈕變大了')
                ],
                fixes: [
                    t('預排時加入書籤的課，正式選課時可以直接從暫存課程清單加選了')
                ]
            }
        ];
    },

    // 畫面板之前要先等這個完成，通知才不會晚一步出現、把課程表格往下推
    async load() {
        try {
            const seen = (await chrome.storage.local.get(this.SEEN_KEY))[this.SEEN_KEY];
            // 沒有紀錄代表是從還沒有這個功能的版本更新上來的，也算沒看過
            this.unread = seen !== this.releases[0].version;
        } catch (error) {
            console.error('讀取更新通知失敗：', error);
        }
    },

    async markSeen() {
        this.unread = false;
        await chrome.storage.local.set({ [this.SEEN_KEY]: this.releases[0].version });
    },

    buttonHtml() {
        return `<button id="nthu-helper-version-btn" type="button" title="${t('查看更新內容')}"
            aria-expanded="${this.unread}" aria-controls="nthu-helper-release-notes">v${this.releases[0].version}</button>`;
    },

    panelHtml() {
        const group = (kind, label, items) => !items.length ? '' : `
            <div class="release-group">
                <span class="release-tag ${kind}">${label}</span>
                <ul>${items.map(item => `<li>${item}</li>`).join('')}</ul>
            </div>`;
        return `
            <section id="nthu-helper-release-notes" ${this.unread ? '' : 'hidden'}>
                <div class="release-list">${this.releases.map(({ version, features, fixes }) => `
                    <h3>${t('v{version} 更新內容', { version })}</h3>
                    ${group('feature', t('新功能'), features)}
                    ${group('fix', t('修正'), fixes)}`).join('')}
                </div>
                <button id="nthu-helper-release-close" type="button">${t('知道了')}</button>
            </section>`;
    },

    bind(container) {
        const button = container.querySelector('#nthu-helper-version-btn');
        const panel = container.querySelector('#nthu-helper-release-notes');
        const setOpen = (open) => {
            panel.hidden = !open;
            button.setAttribute('aria-expanded', String(open));
            // 收起來就算看過了，換系所重新載入時不再出現
            if (!open && this.unread) this.markSeen();
        };
        button.addEventListener('click', () => setOpen(panel.hidden));
        container.querySelector('#nthu-helper-release-close').addEventListener('click', () => {
            setOpen(false);
            button.focus();
        });
    }
};
