// scripts/background.js
// MV3 service worker。做四件事：
//   - 代替內容腳本呼叫 Gemini API
//   - 讀取課務組課程查詢平台的資料（歷年開課、上課時間、大綱全文搜尋），見 courseArchive.js
//   - 讓合作的 ccxpLite（校務資訊系統介面優化）知道這個擴充功能裝了沒
//   - 剛安裝時把更新通知標成看過，見 releaseNotes.js
//
// Gemini 為什麼不直接在內容腳本 fetch：
//   1. 內容腳本的跨網域請求受頁面 CORS 規則限制，由擴充功能本體發送才不用看
//      對方伺服器臉色（host_permissions 已加上 generativelanguage.googleapis.com）。
//   2. API key 只在這裡從 storage.local 讀出來用，不必在訊息裡傳來傳去。

importScripts('i18n.js', 'locales/en.js', 'courseArchive.js', 'releaseNotes.js');

const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
// 與 prefs.js 的 SECRETS_KEY 一致：API key 存 local，不跟著 Google 帳號同步
const SECRETS_KEY = 'nthuHelperSecrets';

const HANDLERS = {
    GEMINI_GENERATE: (payload) => generate(payload),
    COURSE_HISTORY: (payload) => CourseArchive.history(payload),
    COURSE_TIMES: (payload) => CourseArchive.times(payload),
    SYLLABUS_SEARCH: (payload) => CourseArchive.search(payload)
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const handler = message && HANDLERS[message.type];
    if (!handler) return false;

    // 語言可能在這個 service worker 還活著的時候被改掉，所以每次都重讀，錯誤訊息才會是目前的語言
    NthuI18n.load()
        .then(() => handler(message.payload || {}))
        .then(result => sendResponse({ ok: true, result }))
        .catch(error => sendResponse({ ok: false, error: error.message || String(error) }));
    return true; // 非同步回覆，保留 sendResponse
});

// 第一次安裝的人沒有「更新」可看；從舊版更新上來的才要顯示
chrome.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') NthuReleaseNotes.markSeen();
});

// 只回應 ccxpLite，其他擴充功能一律不理會
const CCXP_LITE_IDS = [
    'glcnfmnbmknbphfgjgbokbbchahmiakk', // Chrome
    'ccxp-lite@hsiii.dev' // Firefox
];

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
    if (!CCXP_LITE_IDS.includes(sender.id) || message?.type !== 'ccxp-lite:ping') return;
    sendResponse({ installed: true });
});

/**
 * 呼叫 generateContent。
 * @param {Object} payload - { model, body }，body 是原封不動送給 API 的 JSON
 */
async function generate({ model, body }) {
    const stored = await chrome.storage.local.get(SECRETS_KEY);
    const apiKey = stored[SECRETS_KEY]?.geminiApiKey;
    // 內容腳本呼叫前應該已經檢查過，這裡是最後一道保險；
    // 錯誤代碼保持固定字串，讓前端能對應到「去偏好設定填 key」的提示
    if (!apiKey) throw new Error('NO_API_KEY');
    if (!model) throw new Error(t('未設定模型名稱。'));

    const url = `${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`;
    let response;
    try {
        response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey
            },
            body: JSON.stringify(body)
        });
    } catch (error) {
        throw new Error(t('連線 Gemini API 失敗，請確認網路狀態。'));
    }

    const data = await response.json().catch(() => null);
    if (!response.ok) {
        throw new Error(describeApiError(response.status, data, model));
    }
    return data;
}

// 把 API 的錯誤翻成使用者看得懂、知道下一步該做什麼的訊息
function describeApiError(status, data, model) {
    const apiMessage = data?.error?.message || '';
    if (status === 400 && /api key/i.test(apiMessage)) {
        return t('API Key 無效，請到偏好設定確認是否貼對。');
    }
    if (status === 401 || status === 403) {
        return t('API Key 沒有權限或已被停用，請到 Google AI Studio 確認。');
    }
    if (status === 404) {
        return t('找不到模型「{model}」，請到偏好設定確認模型名稱。', { model });
    }
    if (status === 429) {
        return t('Gemini 額度已用完或請求過於頻繁，請稍後再試。');
    }
    if (status === 503 || status === 500) {
        return t('Gemini 目前忙碌中，請稍後再試。');
    }
    return t('Gemini API 錯誤（{status}）：{message}', { status, message: apiMessage || t('未知錯誤') });
}
