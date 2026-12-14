// =================================================================
// LOGIC XỬ LÝ V23 - HỖ TRỢ NHIỀU CÂU HỎI TÓM GỌN + QUÉT 2 BƯỚC (Alt+Z) + CAPTURE
// =================================================================

var DATA = [];
if (typeof QUESTION_BANK !== 'undefined') {
    DATA = QUESTION_BANK;
} else {
    DATA = [{ "q": "Lỗi", "a": "Chưa nạp file data.js!" }];
}

function normalize(str) {
    return String(str)
        .normalize('NFC')
        .toLowerCase()
        .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
        .replace(/[“”„‟]/g, '"')
        .replace(/[‘’‚‛]/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

function compact(str) {
    return str.replace(/[^\p{L}\p{N}]/gu, '');
}

function tokens(str) {
    return str.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

const INDEX = DATA.map(item => {
    const n = normalize(item.q);
    return { item, n, c: compact(n), words: new Set(tokens(n)) };
});

function highlightCode(text) {
    if (!text.includes('{') && !text.includes(';') && !text.includes('(')) {
        return escapeHtml(text);
    }
    let code = escapeHtml(text);
    const kw = /\b(int|float|double|char|void|bool|return|if|else|while|for|cout|cin|endl|main)\b/g;
    return code
        .replace(/(".*?")/g, '<span style="color:#b45309">$1</span>')
        .replace(kw, '<span style="color:#1565c0; font-weight:bold">$1</span>')
        .replace(/(?<!#|&)\b(\d+)\b/g, '<span style="color:#0f766e">$1</span>')
        .replace(/(\/\/.*)/g, '<span style="color:#4d7c0f">$1</span>');
}

function condenseSingleLine(line) {
    let cleaned = String(line || "").trim();
    if (!cleaned) return "";
    cleaned = cleaned.replace(/^(đáp án đúng\s*(là)?\s*:|đáp án\s*:|chọn\s*:)/i, "").trim();
    if (cleaned.includes('{') || cleaned.includes(';') || cleaned.includes('(')) {
        return cleaned;
    }
    const withoutExplanation = cleaned.split(/\s*(?:—|--|:\s*giải thích|vì\s+)/i)[0].trim() || cleaned;
    const firstSentence = withoutExplanation.split(/(?<=[.!?])\s+/)[0] || withoutExplanation;
    return firstSentence.length > 90 ? firstSentence.slice(0, 87).trim() + "..." : firstSentence;
}

function condenseAnswer(ans) {
    let cleaned = String(ans || "").trim();
    if (!cleaned) return "";
    const lines = cleaned.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    // Nếu AI trả về nhiều dòng (mỗi câu/ý 1 dòng), giữ đủ các dòng và rút gọn từng dòng
    if (lines.length > 1) {
        return lines.map(condenseSingleLine).filter(Boolean).join("\n");
    }
    return condenseSingleLine(lines[0] || cleaned);
}

// Kiểm tra xem nội dung gửi lên có chứa nhiều câu hỏi/ý hay không
function isMultiQuestionInput(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return false;
    const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const numberedLines = lines.filter(l => /^(?:câu\s*\d+|question\s*\d+|q\s*\d+|\d+[\.\)\:\-]|[\(\[]\d+[\)\]])\s*/i.test(l));
    if (numberedLines.length >= 2) return true;
    const inlineMarkers = text.match(/(?:^|\s)(?:câu\s*\d+[\.\:\)]|\(\d+\)|\[\d+\]|\b\d+[\.\)])\s+/gi) || [];
    if (inlineMarkers.length >= 2) return true;
    const qMarks = (text.match(/\?/g) || []).length;
    if (qMarks >= 2) return true;
    return false;
}

function buildGeminiPayload(keyword) {
    if (!isMultiQuestionInput(keyword)) {
        return keyword;
    }
    return [
        "YÊU CẦU ĐỊNH DẠNG BẮT BUỘC (CÓ NHIỀU CÂU HỎI / Ý):",
        "- Trả lời ĐẦY ĐỦ TẤT CẢ các câu hỏi/ý có trong nội dung dưới đây, KHÔNG bỏ sót câu nào.",
        "- Mỗi câu/ý viết trên MỘT DÒNG riêng theo đúng số thứ tự (ví dụ: 1: A | hoặc Câu 1: <đáp án ngắn nhất>).",
        "- Chỉ ghi đáp án cốt lõi ngắn gọn nhất cho từng câu, tuyệt đối KHÔNG giải thích dài dòng.",
        "---",
        keyword
    ].join("\n");
}

try {
    const DEFAULT_OPACITY = "0.05";
    let autoAskGemini = true;
    let searchSeq = 0;
    let selectionTimer = null;
    let activePanel = null;
    let twoStepMode = false;
    let stagedPart1 = "";

    function destroyPanel() {
        searchSeq++;
        clearTimeout(selectionTimer);
        selectionTimer = null;
        try {
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0) sel.removeAllRanges();
        } catch (_e) {}
        if (activePanel && activePanel.el) {
            activePanel.el.remove();
        }
        const stale = document.getElementById('gemini-cmd-v14');
        if (stale) stale.remove();
        activePanel = null;
    }

    function checkKeyStatus() {
        return new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: "CHECK_KEY_STATUS" }, (res) => {
                if (chrome.runtime.lastError || !res || !res.ok) {
                    resolve({ unlocked: false, hintLen: 17 });
                } else {
                    resolve(res);
                }
            });
        });
    }

    function unlockKeys(secretPart) {
        return new Promise((resolve, reject) => {
            chrome.runtime.sendMessage({ type: "UNLOCK_KEYS", secretPart }, (res) => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                    return;
                }
                if (!res || !res.ok) {
                    reject(new Error(res?.error || "Không ghép được key."));
                    return;
                }
                resolve(res);
            });
        });
    }

    async function createPanel() {
        destroyPanel();

        const status = await checkKeyStatus();
        const cmd = document.createElement('div');
        cmd.id = 'gemini-cmd-v14';
        cmd.style.cssText = `
            position: fixed; top: 16px; right: 16px; width: 280px; max-width: 85vw;
            background: rgba(248, 250, 252, 0.92); color: #1e293b;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            border: 1px solid rgba(25, 118, 210, 0.16); box-shadow: none;
            border-radius: 6px; z-index: 2147483647; display: block; opacity: ${DEFAULT_OPACITY}; overflow: hidden;
        `;

        // Header
        const header = document.createElement('div');
        header.style.cssText = `background: rgba(227, 240, 255, 0.85); padding: 4px 6px; cursor: move; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(25, 118, 210, 0.14);`;

        const title = document.createElement('span');
        title.innerText = `H (${DATA.length})`;
        title.style.cssText = "font-size: 10px; font-weight: 500; color: #334155;";

        const controlsRight = document.createElement('div');
        controlsRight.style.cssText = "display:flex; align-items:center; gap: 5px;";

        const stepBadge = document.createElement('button');
        stepBadge.type = "button";
        stepBadge.title = "Bật/tắt chế độ quét 2 bước (Alt+Z)";
        const syncStepUI = () => {
            if (!twoStepMode) {
                stepBadge.innerText = "1B";
                stepBadge.style.cssText = `background: rgba(148, 163, 184, 0.12); color: #64748b; border: 1px solid rgba(25, 118, 210, 0.22); border-radius: 3px; padding: 1px 4px; font-size: 10px; cursor: pointer;`;
            } else {
                stepBadge.innerText = stagedPart1 ? "2B:2/2" : "2B:1/2";
                stepBadge.style.cssText = `background: rgba(21, 101, 192, 0.16); color: #0f172a; border: 1px solid rgba(25, 118, 210, 0.35); border-radius: 3px; padding: 1px 4px; font-size: 10px; font-weight: 600; cursor: pointer;`;
            }
        };
        syncStepUI();
        stepBadge.onclick = () => {
            twoStepMode = !twoStepMode;
            if (!twoStepMode) stagedPart1 = "";
            syncStepUI();
        };

        const aiToggleBtn = document.createElement('button');
        aiToggleBtn.type = "button";
        aiToggleBtn.innerText = autoAskGemini ? "AI" : "OFF";
        aiToggleBtn.title = "Bật/tắt AI";
        aiToggleBtn.style.cssText = autoAskGemini
            ? `background: rgba(25, 118, 210, 0.10); color: #1565c0; border: 1px solid rgba(25, 118, 210, 0.22); border-radius: 3px; padding: 1px 5px; font-size: 10px; cursor: pointer;`
            : `background: rgba(148, 163, 184, 0.12); color: #64748b; border: 1px solid rgba(25, 118, 210, 0.22); border-radius: 3px; padding: 1px 5px; font-size: 10px; cursor: pointer;`;
        aiToggleBtn.onclick = () => {
            autoAskGemini = !autoAskGemini;
            aiToggleBtn.innerText = autoAskGemini ? "AI" : "OFF";
            aiToggleBtn.style.color = autoAskGemini ? "#1565c0" : "#64748b";
            aiToggleBtn.style.background = autoAskGemini ? "rgba(25, 118, 210, 0.10)" : "rgba(148, 163, 184, 0.12)";
        };

        const opacityContainer = document.createElement('div');
        opacityContainer.style.cssText = "display:flex; align-items:center;";
        const range = document.createElement('input');
        range.type = "range"; range.min = "0.05"; range.max = "0.5"; range.step = "0.01"; range.value = DEFAULT_OPACITY;
        range.style.cssText = "width: 46px; height: 10px; accent-color: #1976d2; opacity: 0.7;";
        range.oninput = (e) => { cmd.style.opacity = e.target.value; };
        opacityContainer.appendChild(range);

        controlsRight.appendChild(stepBadge);
        controlsRight.appendChild(aiToggleBtn);
        controlsRight.appendChild(opacityContainer);
        header.appendChild(title);
        header.appendChild(controlsRight);
        cmd.appendChild(header);

        // Thanh nhập mật khẩu (chỉ hiện khi chưa mở khóa trong phiên)
        let keyBar = null;
        let keyInput = null;
        if (!status.unlocked) {
            keyBar = document.createElement('div');
            keyBar.style.cssText = "display:flex; gap:4px; padding:4px 7px; background:rgba(239, 246, 255, 0.92); border-bottom:1px solid rgba(25, 118, 210, 0.16);";
            keyInput = document.createElement('input');
            keyInput.type = 'password';
            keyInput.placeholder = 'Mật khẩu...';
            keyInput.autocomplete = 'off';
            keyInput.style.cssText = `flex: 1; min-width: 0; background: rgba(255,255,255,0.85); border: 1px solid rgba(25,118,210,0.2); border-radius: 3px; padding: 2px 5px; outline: none; color: #1e293b; font-size: 11px;`;

            const unlockBtn = document.createElement('button');
            unlockBtn.type = 'button';
            unlockBtn.innerText = 'OK';
            unlockBtn.style.cssText = `background: rgba(25, 118, 210, 0.14); color: #1565c0; border: 1px solid rgba(25, 118, 210, 0.25); border-radius: 3px; padding: 1px 6px; font-size: 10px; cursor: pointer;`;

            const submitKey = async () => {
                const val = keyInput.value.trim();
                if (!val) return;
                try {
                    await unlockKeys(val);
                    keyInput.value = '';
                    keyBar.remove();
                    keyBar = null;
                } catch (err) {
                    output.innerHTML = `<div style="color:#b91c1c; font-size:11px;">// ${escapeHtml(err.message)}</div>`;
                }
            };

            unlockBtn.onclick = submitKey;
            keyInput.addEventListener('keydown', (ev) => {
                if (ev.key === 'Enter') {
                    ev.preventDefault();
                    submitKey();
                }
            });

            keyBar.appendChild(keyInput);
            keyBar.appendChild(unlockBtn);
            cmd.appendChild(keyBar);
        }

        // Input
        const inputContainer = document.createElement('div');
        inputContainer.style.cssText = "display:flex; padding:4px 7px; background:rgba(255, 255, 255, 0.78); border-bottom:1px solid rgba(148, 163, 184, 0.18);";
        inputContainer.innerHTML = '<span style="color:#1976d2; margin-right:6px; font-size:11px; font-weight:600;">›</span>';
        const input = document.createElement('input');
        input.type = 'text';
        input.placeholder = '...';
        input.autocomplete = 'off';
        input.style.cssText = `flex: 1; background: transparent; border: none; outline: none; color: #1e293b; font-size: 12px;`;
        inputContainer.appendChild(input);
        cmd.appendChild(inputContainer);

        // Output
        const output = document.createElement('div');
        output.style.cssText = `max-height: 185px; overflow-y: auto; padding: 6px 8px; background: rgba(255, 255, 255, 0.65);`;
        cmd.appendChild(output);
        document.body.appendChild(cmd);

        function renderItems(list) {
            output.innerHTML = '';
            list.forEach(item => {
                const shortAns = condenseAnswer(item.a);
                const div = document.createElement('div');
                div.style.cssText = `margin-bottom: 5px; padding-bottom: 5px; border-bottom: 1px dashed rgba(148, 163, 184, 0.25); display: flex; justify-content: space-between; align-items: flex-start; gap: 6px;`;

                const aDiv = document.createElement('div');
                aDiv.style.cssText = `flex: 1; color: #0f172a; font-size: 12px; line-height: 1.35; white-space: pre-wrap; cursor: pointer;`;
                aDiv.title = "Click để copy";
                aDiv.innerHTML = highlightCode(shortAns);
                aDiv.onclick = function () {
                    navigator.clipboard.writeText(shortAns || item.a);
                    this.style.color = "#1565c0";
                    setTimeout(() => this.style.color = "#0f172a", 250);
                };

                div.appendChild(aDiv);
                output.appendChild(div);
            });
        }

        function requestGemini(question) {
            const payload = buildGeminiPayload(question);
            return new Promise((resolve, reject) => {
                chrome.runtime.sendMessage({ type: "ASK_GEMINI", question: payload }, (response) => {
                    if (chrome.runtime.lastError) {
                        reject(new Error(chrome.runtime.lastError.message));
                        return;
                    }
                    if (!response || !response.ok) {
                        reject(new Error(response?.error || "Lỗi không xác định từ Gemini."));
                        return;
                    }
                    resolve(response.answer);
                });
            });
        }

        async function doSearch(keyword, options = {}) {
            if (!activePanel || activePanel.el !== cmd) return;
            const fromSelection = Boolean(options.fromSelection);
            const currentSeq = ++searchSeq;

            output.innerHTML = '';
            if (!keyword) return;

            const n = normalize(keyword);
            const c = compact(n);
            const words = tokens(n);
            if (c.length < 2) return;

            const multiQ = isMultiQuestionInput(keyword);
            let results = [];

            // Nếu là cụm nhiều câu hỏi cùng lúc, ưu tiên hỏi thẳng AI để trả đủ từng câu
            if (!multiQ) {
                let hits = [];
                for (const e of INDEX) {
                    let found;
                    if (words.length === 1 && c.length < 6) {
                        found = e.words.has(words[0]);
                    } else {
                        found = e.n.includes(n) || (c.length >= 6 && e.c.includes(c));
                    }
                    if (found) hits.push({ item: e.item, score: c.length / Math.max(e.c.length, 1) });
                }

                if (hits.length > 0) {
                    hits.sort((a, b) => b.score - a.score);
                    if (hits[0].score >= 0.85) {
                        results = hits.filter(h => h.score >= hits[0].score - 0.05).slice(0, 2).map(x => x.item);
                    } else {
                        results = hits.slice(0, 8).map(x => x.item);
                    }
                } else if (words.length >= 3) {
                    let cand = [];
                    for (const e of INDEX) {
                        let m = 0;
                        for (const w of words) if (e.words.has(w)) m++;
                        const cov = m / words.length;
                        if (cov < 0.85) continue;
                        const prec = m / Math.max(e.words.size, 1);
                        cand.push({ item: e.item, score: cov * 0.7 + Math.min(prec * 2, 1) * 0.3 });
                    }
                    if (cand.length) {
                        cand.sort((a, b) => b.score - a.score);
                        const top = cand[0].score;
                        results = cand.filter(x => x.score >= top - 0.1).slice(0, 5).map(x => x.item);
                    }
                }
            }

            if (currentSeq !== searchSeq || !activePanel || activePanel.el !== cmd) return;

            if (results.length > 0) {
                renderItems(results);
                return;
            }

            const shouldCallAi = autoAskGemini && (!fromSelection || (c.length >= 8 && words.length >= 2));
            if (!shouldCallAi) {
                output.innerHTML = '<div style="color:#64748b; font-style:italic; font-size:11px;">// Không tìm thấy trong kho...</div>';
                return;
            }

            output.innerHTML = '<div style="color:#1565c0; font-style:italic; font-size:11px;">// Đang hỏi Gemini...</div>';

            try {
                const answer = await requestGemini(keyword);
                if (currentSeq !== searchSeq || !activePanel || activePanel.el !== cmd) return;
                renderItems([{ q: keyword, a: answer }]);
            } catch (err) {
                if (currentSeq !== searchSeq || !activePanel || activePanel.el !== cmd) return;
                if (err.message === "NEED_KEY_PART") {
                    output.innerHTML = `<div style="color:#1565c0; font-size:11px;">// Nhập mật khẩu ở ô trên...</div>`;
                } else {
                    output.innerHTML = `<div style="color:#b91c1c; font-size:11px;">// Lỗi Gemini: ${escapeHtml(err.message)}</div>`;
                }
            }
        }

        input.addEventListener('input', (e) => doSearch(e.target.value, { fromSelection: false }));

        let isDragging = false, offsetX, offsetY;
        header.addEventListener('mousedown', (e) => {
            if (e.target === range || e.target === aiToggleBtn || e.target === stepBadge) return;
            isDragging = true;
            offsetX = e.clientX - cmd.offsetLeft;
            offsetY = e.clientY - cmd.offsetTop;
            header.style.cursor = 'grabbing';
        });

        const onMouseMove = (e) => {
            if (!isDragging || !activePanel || activePanel.el !== cmd) return;
            let newTop = e.clientY - offsetY;
            if (newTop < 0) newTop = 0;
            cmd.style.left = (e.clientX - offsetX) + 'px';
            cmd.style.top = newTop + 'px';
        };
        const onMouseUp = () => {
            isDragging = false;
            header.style.cursor = 'move';
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);

        activePanel = {
            el: cmd,
            doSearch,
            syncStepUI,
            cleanup: () => {
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            }
        };

        if (keyInput) keyInput.focus();
        else input.focus();
    }

    const origDestroy = destroyPanel;
    destroyPanel = function () {
        if (activePanel && typeof activePanel.cleanup === 'function') {
            activePanel.cleanup();
        }
        origDestroy();
    };

    document.addEventListener('mouseup', (e) => {
        if (!activePanel || !activePanel.el) return;
        if (activePanel.el.contains(e.target)) return;
        clearTimeout(selectionTimer);
        selectionTimer = setTimeout(() => {
            if (!activePanel || !activePanel.el) return;
            const text = window.getSelection().toString().trim();
            if (text && text.length > 1) {
                if (twoStepMode) {
                    if (!stagedPart1) {
                        stagedPart1 = text;
                        if (typeof activePanel.syncStepUI === 'function') activePanel.syncStepUI();
                        const out = activePanel.el.querySelector('div:last-child');
                        if (out) out.innerHTML = '<div style="color:#1565c0; font-style:italic; font-size:11px;">// Đã giữ đoạn 1. Quét tiếp phần 2...</div>';
                        return;
                    } else {
                        const combined = `[ĐOẠN ĐỌC / NGỮ CẢNH]\n${stagedPart1}\n\n[CÂU HỎI / LỰA CHỌN]\n${text}`;
                        stagedPart1 = "";
                        if (typeof activePanel.syncStepUI === 'function') activePanel.syncStepUI();
                        const inp = activePanel.el.querySelector('input[type="text"]');
                        if (inp) inp.value = combined;
                        activePanel.doSearch(combined, { fromSelection: true });
                        return;
                    }
                }
                const inp = activePanel.el.querySelector('input[type="text"]');
                if (inp) inp.value = text;
                activePanel.doSearch(text, { fromSelection: true });
            }
        }, 250);
    }, true);

    document.addEventListener('keydown', (e) => {
        if (e.altKey && e.code === 'KeyZ') {
            e.preventDefault();
            e.stopPropagation();
            twoStepMode = !twoStepMode;
            if (!twoStepMode) stagedPart1 = "";
            if (!activePanel || !activePanel.el) {
                createPanel();
            } else if (typeof activePanel.syncStepUI === 'function') {
                activePanel.syncStepUI();
            }
            return;
        }
        if (e.altKey && e.code === 'KeyX') {
            e.preventDefault();
            e.stopPropagation();
            if (activePanel && activePanel.el) {
                destroyPanel();
            } else {
                createPanel();
            }
        }
        if (e.code === 'Escape' && activePanel && activePanel.el) {
            e.stopPropagation();
            destroyPanel();
        }
    }, true);

    document.addEventListener('visibilitychange', () => {
        if (document.hidden && activePanel && activePanel.el) destroyPanel();
    });

} catch (e) { console.error(e); }
