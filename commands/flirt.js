const fetch = require('node-fetch');

const APIS = [
    // English-focused flirt APIs
    () => fetch('https://shizoapi.onrender.com/api/texts/flirt?apikey=shizo').then(r => r.json()).then(j => j.result),
    () => fetch('https://api.popcat.xyz/pickupline').then(r => r.json()).then(j => j.message),
    () => fetch('https://rizzapi.vercel.app/random').then(r => r.json()).then(j => j.text),
];

// Reject anything that isn't mostly English (Latin letters / spaces / basic punctuation)
function isEnglish(text) {
    if (typeof text !== 'string') return false;
    const trimmed = text.trim();
    if (trimmed.length < 5 || trimmed.length > 500) return false;
    // Must be ≥ 80% ASCII printable (rejects Arabic, Hindi, Chinese, emojis-only, etc.)
    const ascii = trimmed.replace(/[\x20-\x7E]/g, '').length;
    const ratio = 1 - ascii / trimmed.length;
    if (ratio < 0.8) return false;
    // Must contain at least 3 alphabetic words
    const words = trimmed.match(/[A-Za-z]{2,}/g) || [];
    if (words.length < 3) return false;
    // Reject typical error responses
    if (/error|failed|not found|invalid|undefined|null/i.test(trimmed)) return false;
    return true;
}

async function getEnglishFlirt() {
    // Try each API up to 3 times, return first English result
    for (const fetchFn of APIS) {
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const text = await fetchFn();
                if (isEnglish(text)) return text.trim();
            } catch (e) {
                // try next attempt
            }
        }
    }
    return null;
}

// Small built-in fallback pool (guaranteed English) — used if all APIs fail
const FALLBACKS = [
    "Are you a magician? Because whenever I look at you, everyone else disappears.",
    "Do you have a map? I keep getting lost in your eyes.",
    "Are you Wi-Fi? Because I'm feeling a strong connection.",
    "If you were a vegetable, you'd be a cute-cumber.",
    "Are you a parking ticket? Because you've got fine written all over you.",
    "Do you believe in love at first sight, or should I walk by again?",
    "Is your name Google? Because you've got everything I've been searching for.",
    "Are you a time traveler? Because I can see you in my future.",
    "Are you made of copper and tellurium? Because you're Cu-Te.",
    "Do you have a Band-Aid? Because I just scraped my knee falling for you.",
];

async function flirtCommand(sock, chatId, message) {
    try {
        let line = await getEnglishFlirt();
        if (!line) {
            line = FALLBACKS[Math.floor(Math.random() * FALLBACKS.length)];
        }
        await sock.sendMessage(chatId, { text: line }, { quoted: message });
    } catch (error) {
        console.error('Error in flirt command:', error);
        const line = FALLBACKS[Math.floor(Math.random() * FALLBACKS.length)];
        await sock.sendMessage(chatId, { text: line }, { quoted: message });
    }
}

module.exports = { flirtCommand };
module.exports.command = {
    name: 'flirt',
    match: 'exact',
    category: 'fun',
    description: 'Send a flirty line (English)',
    execute: async (ctx) => {
        await flirtCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};