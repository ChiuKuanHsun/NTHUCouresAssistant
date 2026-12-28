window.addEventListener("message", function(event) {
    // 我們只接收來自我們自己擴充功能的訊息
    if (event.source === window && event.data.type && event.data.type === "EXECUTE_ACTION") {
        const { functionName, args, formFields = {}, target } = event.data.payload;

        if (typeof window[functionName] === 'function') {
            console.log(`Executing ${functionName} with args:`, args);
            // 呼叫頁面上的全域函數，例如 checks() 或 syllabus()
            const form = document.form1;
            const previous = {};
            for (const [name, value] of Object.entries(formFields)) {
                if (!form.elements[name]) continue; // 預排系統沒有的欄位就略過
                previous[name] = form.elements[name].value;
                form.elements[name].value = value;
            }
            // 頁面函式會把結果送到下方 frame；指定 target 時改送到那裡
            const previousTarget = form.target;
            if (target) {
                form.submit = () => {
                    form.target = target;
                    HTMLFormElement.prototype.submit.call(form);
                };
            }
            try {
                window[functionName](form, ...args);
            } finally {
                if (target) {
                    delete form.submit;
                    form.target = previousTarget;
                }
                // submit() 當下就把表單內容讀走了，可以立刻還原，不影響頁面自己的按鈕
                for (const [name, value] of Object.entries(previous)) form.elements[name].value = value;
            }
        } else {
            console.error(`Helper Error: Function ${functionName} not found on page.`);
        }
    }
}, false);