// =========================================================================
// MÃ HÓA DANH SÁCH KEY BẰNG MẬT KHẨU (AES-GCM + PBKDF2-SHA256)
// - Chỉ lưu chuỗi đã mã hóa trong `ENCRYPTED_KEYS` (không lưu key thô trong file).
// - Khi mở Alt+X lần đầu trong phiên trình duyệt, nhập mật khẩu ngắn gọn của bạn
//   để tự giải mã và giữ tạm trong `chrome.storage.session` (RAM phiên làm việc).
// - Không bị mất khi service worker ngủ sau 30s; tự xóa sạch khi đóng trình duyệt.
// - Không ghi mật khẩu hay key ra ổ đĩa (chrome.storage.local).
// =========================================================================

const ENCRYPTED_KEYS = [
    "v1:L/tq3mV/Py8MoCiwNeHfxQ==:p6M6SYc62Fxj+mtX:lIoXbkQ0f8mL69f1pHr5tYj7tzE7R/uifIqul8JuvgSXW3R3XrcpVgc0jhSajHokrnNK9zA4Rv2WDWl6hwCqIvkC0bEr",
  "v1:Bq0OXo3MMayjuZGv5iDm2A==:huGmCSUBUOwTP6a1:Ah9px+XvRDletTITDMu0mN8QtMsa2YdYIUUk6Imbg+hNVDfOMy4TAto9iSu745Rk/NryvrkKsmb06aiXvTAHei3Vbtnv",
  "v1:+QMMimNMmIuS2nerAJJi/A==:5P6wv/93WOd5grVF:SipQ2d0W+DAyLHB/Cn0N+4bvV1QA9LLEZ0+F4JxooAYPTlTZDNhpD1CqB/ZTHmJVcFniUwF7C3Y30Afste2UL/kAAqhI",
  "v1:L/1xjtQ/yK4M/hfsTRAOyw==:hWsAELNbSu9gYB+n:kwxF+N35hu+V8Doj9PrD5Hv64mKbrNGCMNGd5GMCyccikqq9ttjny93/M1JWevDKmwU9H2pNxgUlhFjaix3yRzna76ev",
  "v1:nnSOUR5W0U9g/32IEisxyQ==:0QHv4Tys+P0iWyXM:4SDcVqVHRCpL91oQlfqKM5tn517sUsjpDbxb3JRg1nmaa6ooHajjz57JvXTjJK9oe/sMgUBmbU7PRC13M1hYyTDJPv8f",
  "v1:hdYv4zeV18hwiT1epMFYug==:RpoEb9VQXuVGO9R4:ZLC+vdy4si3WQjoHp1o89sjYTxZ16ZFXKMvY0s7ZzvqJx8wIbIwcXv38AOIQQSwIgvfVE5f+kDTy2SHEqd3jJX6GYuaC"
];

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const SESSION_KEYS_KEY = "unlocked_keys_session";
const SESSION_RR_KEY = "unlocked_rr_index";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToBase64(bytes) {
    let bin = "";
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) {
        bin += String.fromCharCode(arr[i]);
    }
    return btoa(bin);
}

function base64ToBytes(b64) {
    const bin = atob(String(b64 || "").trim());
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
    }
    return out;
}

async function deriveAesKey(password, saltBytes, iterations = 150000) {
    const keyMaterial = await crypto.subtle.importKey(
        "raw",
        textEncoder.encode(String(password)),
        { name: "PBKDF2" },
        false,
        ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
        {
            name: "PBKDF2",
            salt: saltBytes,
            iterations,
            hash: "SHA-256"
        },
        keyMaterial,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
    );
}

// Hàm tiện ích: gọi trong DevTools của background service worker để sinh mảng ENCRYPTED_KEYS
// Ví dụ: await encryptKeysWithPassword(["key1", "key2", "key3", "key4"], "matkhau_cua_ban")
async function encryptSingleKey(plainKey, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aesKey = await deriveAesKey(password, salt);
    const cipherBuf = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        aesKey,
        textEncoder.encode(String(plainKey).trim())
    );
    return `v1:${bytesToBase64(salt)}:${bytesToBase64(iv)}:${bytesToBase64(cipherBuf)}`;
}

async function encryptKeysWithPassword(plainKeys, password) {
    const list = (Array.isArray(plainKeys) ? plainKeys : [])
        .map(k => String(k || "").trim())
        .filter(Boolean);
    const out = [];
    for (const k of list) {
        out.push(await encryptSingleKey(k, password));
    }
    console.log(JSON.stringify(out, null, 2));
    return out;
}

async function decryptSingleKey(bundle, password) {
    const raw = String(bundle || "").trim();
    const parts = raw.split(":");
    if (parts.length !== 4 || parts[0] !== "v1") {
        throw new Error("Định dạng chuỗi mã hóa không hợp lệ.");
    }
    const salt = base64ToBytes(parts[1]);
    const iv = base64ToBytes(parts[2]);
    const cipherBytes = base64ToBytes(parts[3]);
    const aesKey = await deriveAesKey(password, salt);
    const plainBuf = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        aesKey,
        cipherBytes
    );
    return textDecoder.decode(plainBuf).trim();
}

async function getSessionUnlockedKeys() {
    const data = await chrome.storage.session.get([SESSION_KEYS_KEY]);
    const arr = data?.[SESSION_KEYS_KEY];
    return Array.isArray(arr) ? arr.filter(Boolean) : [];
}

async function setSessionUnlockedKeys(keys) {
    await chrome.storage.session.set({
        [SESSION_KEYS_KEY]: keys,
        [SESSION_RR_KEY]: 0
    });
}

async function unlockWithPassword(password) {
    const pwd = String(password || "");
    if (!pwd) {
        throw new Error("Vui lòng nhập mật khẩu.");
    }
    const validBundles = (ENCRYPTED_KEYS || [])
        .map(x => String(x || "").trim())
        .filter(Boolean);
    if (!validBundles.length) {
        throw new Error("Chưa có dữ liệu key mã hóa trong ENCRYPTED_KEYS.");
    }

    const decrypted = [];
    for (let i = 0; i < validBundles.length; i++) {
        try {
            const plain = await decryptSingleKey(validBundles[i], pwd);
            if (plain) decrypted.push(plain);
        } catch (_err) {
            // Mật khẩu sai hoặc dữ liệu hỏng sẽ không giải mã được
        }
    }

    if (!decrypted.length) {
        throw new Error("Sai mật khẩu hoặc không giải mã được key.");
    }

    await setSessionUnlockedKeys(decrypted);
    return decrypted.length;
}

function collectTexts(node, out = []) {
    if (!node) return out;
    if (typeof node === "string") {
        if (node.trim()) out.push(node.trim());
        return out;
    }
    if (Array.isArray(node)) {
        for (const item of node) collectTexts(item, out);
        return out;
    }
    if (typeof node === "object") {
        const t = String(node.type || "").toLowerCase();
        if (t === "thought" || t === "reasoning") return out;
        if (typeof node.text === "string" && node.text.trim()) out.push(node.text.trim());
        if (typeof node.output_text === "string" && node.output_text.trim()) out.push(node.output_text.trim());
        for (const key of ["outputs", "output", "content", "parts", "candidates", "message"]) {
            if (node[key] !== undefined) collectTexts(node[key], out);
        }
    }
    return out;
}

function extractAnswerAnyShape(json) {
    if (!json || typeof json !== "object") return "";
    if (typeof json.output_text === "string" && json.output_text.trim()) {
        return json.output_text.trim();
    }
    const candidates = Array.isArray(json.candidates) ? json.candidates : [];
    for (const cand of candidates) {
        const parts = cand?.content?.parts;
        if (Array.isArray(parts)) {
            const txt = parts
                .filter(p => p && !p.thought && typeof p.text === "string")
                .map(p => p.text)
                .join("\n")
                .trim();
            if (txt) return txt;
        }
    }
    return [...new Set(collectTexts(json))].join("\n").trim();
}

async function callSingleGeminiKey(apiKey, model, prompt) {
    const interRes = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
        },
        body: JSON.stringify({ model, input: prompt, store: false })
    });
    const interJson = await interRes.json().catch(() => ({}));
    if (interRes.ok) {
        const txt = extractAnswerAnyShape(interJson);
        if (txt) return txt;
    }

    const genUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const genRes = await fetch(genUrl, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.1 }
        })
    });
    const genJson = await genRes.json().catch(() => ({}));
    if (!genRes.ok) {
        throw new Error(genJson?.error?.message || interJson?.error?.message || `HTTP ${genRes.status}`);
    }
    const genTxt = extractAnswerAnyShape(genJson);
    if (!genTxt) throw new Error("Gemini không trả về nội dung văn bản.");
    return genTxt;
}

async function askGemini(question) {
    const unlockedKeys = await getSessionUnlockedKeys();
    if (!unlockedKeys.length) {
        throw new Error("NEED_KEY_PART");
    }
    const prompt = [
        "Chỉ trả lời đúng đáp án ngắn gọn nhất.",
        "Tuyệt đối không giải thích, không thêm lời dẫn, không thêm dấu câu thừa.",
        "Câu hỏi:\n" + question
    ].join("\n\n");

    const sessionMeta = await chrome.storage.session.get([SESSION_RR_KEY]);
    const total = unlockedKeys.length;
    const currentIdx = Number(sessionMeta?.[SESSION_RR_KEY] || 0) % total;
    await chrome.storage.session.set({ [SESSION_RR_KEY]: (currentIdx + 1) % total });

    const errors = [];
    for (let offset = 0; offset < total; offset++) {
        const idx = (currentIdx + offset) % total;
        try {
            return await callSingleGeminiKey(unlockedKeys[idx], DEFAULT_MODEL, prompt);
        } catch (err) {
            errors.push(`Key #${idx + 1}: ${err.message}`);
        }
    }
    throw new Error(errors.join(" | "));
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "CHECK_KEY_STATUS") {
        getSessionUnlockedKeys()
            .then(keys => sendResponse({
                ok: true,
                unlocked: keys.length > 0,
                count: keys.length,
                hintLen: 0
            }))
            .catch(() => sendResponse({ ok: true, unlocked: false, count: 0, hintLen: 0 }));
        return true;
    }
    if (message?.type === "UNLOCK_KEYS") {
        unlockWithPassword(message.secretPart)
            .then(count => sendResponse({ ok: true, count }))
            .catch(err => sendResponse({ ok: false, error: err.message || String(err) }));
        return true;
    }
    if (message?.type === "ASK_GEMINI") {
        askGemini(message.question)
            .then(answer => sendResponse({ ok: true, answer }))
            .catch(err => sendResponse({ ok: false, error: err.message || String(err) }));
        return true;
    }
});
