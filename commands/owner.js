const fs = require('fs');
const path = require('path');
const settings = require('../settings');

const OWNER_IMAGE = path.join(__dirname, '../assets/owner.jpg');

// ========== CONFIG ==========
const LOADING_DURATION = 10_000;
const TICK_INTERVAL    = 1500;
const EDIT_WINDOW      = 14 * 60 * 1000;
// ============================

const activeAnimations = new Set();

// ---------- caption builders ----------
function buildCaption(pct, elapsedMs) {
    const filled = Math.round((pct / 100) * 20);
    const bar = '█'.repeat(filled) + '░'.repeat(20 - filled);
    const secs = Math.floor(elapsedMs / 1000);
    return (
        `✨ *𝐇𝐄𝐑𝐄 𝐈𝐒 𝐌𝐘 𝐂𝐑𝐄𝐀𝐓𝐎𝐑* ✨\n\n` +
        `👤 ${settings.botOwner}\n` +
        `📱 +${settings.ownerNumber}\n` +
        `🤖 ${settings.botName || ' 𝐍𝐎𝐃𝐄 𝐌𝐃'}\n` +
        `🏷️ v${settings.version || '3.0.0'}\n\n` +
        `⏳ 𝐏𝐑𝐄𝐏𝐀𝐑𝐈𝐍𝐆 𝐂𝐎𝐍𝐓𝐀𝐂𝐓... ${secs}s\n\n` +
        `\`[${bar}]\` *${Math.round(pct)}%*`
    );
}

function buildDoneCaption() {
    return (
        `✨ *𝐇𝐄𝐑𝐄 𝐈𝐒 𝐌𝐘 𝐂𝐑𝐄𝐀𝐓𝐎𝐑* ✨\n\n` +
        `👤 ${settings.botOwner}\n` +
        `📱 +${settings.ownerNumber}\n` +
        `🤖 ${settings.botName || ' 𝐍𝐎𝐃𝐄 𝐌𝐃'}\n` +
        `🏷️ v${settings.version || '3.0.0'}\n\n` +
        `✅ 𝐂𝐎𝐍𝐓𝐀𝐂𝐓 𝐂𝐀𝐑𝐃 𝐁𝐄𝐋𝐎𝐖 — 𝐓𝐀𝐏 𝐓𝐎 𝐂𝐇𝐀𝐓\n` +
        `💬 𝐀𝐕𝐀𝐈𝐋𝐀𝐁𝐋𝐄 𝐅𝐎𝐑 𝐐𝐔𝐄𝐒𝐓𝐈𝐎𝐍𝐒 & 𝐒𝐔𝐏𝐏𝐎𝐑𝐓`
    );
}

// ---------- edit helper ----------
async function editCaption(sock, chatId, key, imageBuffer, newCaption) {
    if (imageBuffer) {
        return sock.sendMessage(chatId, {
            image: imageBuffer,
            caption: newCaption,
            edit: key
        });
    }
    return sock.sendMessage(chatId, { text: newCaption, edit: key });
}

// ---------- main ----------
async function ownerCommand(sock, chatId, message) {
    const quoted = message ? { quoted: message } : {};

    if (activeAnimations.has(chatId)) return;
    activeAnimations.add(chatId);

    const imageBuffer = fs.existsSync(OWNER_IMAGE)
        ? fs.readFileSync(OWNER_IMAGE)
        : null;

    if (!imageBuffer) console.error('[owner] image not found:', OWNER_IMAGE);

    try {
        const startedAt = Date.now();

        const intro = buildCaption(0, 0);
        const sent = imageBuffer
            ? await sock.sendMessage(chatId, { image: imageBuffer, caption: intro }, quoted)
            : await sock.sendMessage(chatId, { text: intro }, quoted);

        let timer = null;
        let editing = false;
        let editStart = Date.now();
        let currentKey = sent.key;

        const tick = async () => {
            if (editing) return;
            editing = true;
            try {
                const elapsed = Date.now() - startedAt;

                if (elapsed >= LOADING_DURATION) {
                    if (timer) clearInterval(timer);
                    const doneText = buildDoneCaption();

                    try {
                        if (Date.now() - editStart > EDIT_WINDOW) {
                            currentKey = (await (imageBuffer
                                ? sock.sendMessage(chatId, { image: imageBuffer, caption: doneText })
                                : sock.sendMessage(chatId, { text: doneText }))).key;
                        } else {
                            await editCaption(sock, chatId, currentKey, imageBuffer, doneText);
                        }
                    } catch (e) {
                        console.error('[owner] final edit:', e?.message);
                        try {
                            if (imageBuffer) {
                                await sock.sendMessage(chatId, { image: imageBuffer, caption: doneText }, quoted);
                            } else {
                                await sock.sendMessage(chatId, { text: doneText }, quoted);
                            }
                        } catch {}
                    }

                    try {
                        const vcard = `
BEGIN:VCARD
VERSION:3.0
FN:${settings.botOwner}
TEL;waid=${settings.ownerNumber}:${settings.ownerNumber}
END:VCARD
`;
                        await sock.sendMessage(chatId, {
                            contacts: {
                                displayName: settings.botOwner,
                                contacts: [{ vcard }]
                            }
                        }, quoted);
                    } catch (e) {
                        console.error('[owner] contact send:', e?.message);
                    }

                    activeAnimations.delete(chatId);
                    return;
                }

                const pct = Math.min(100, (elapsed / LOADING_DURATION) * 100);
                const text = buildCaption(pct, elapsed);

                try {
                    if (Date.now() - editStart > EDIT_WINDOW) {
                        currentKey = (await (imageBuffer
                            ? sock.sendMessage(chatId, { image: imageBuffer, caption: text })
                            : sock.sendMessage(chatId, { text }))).key;
                        editStart = Date.now();
                    } else {
                        await editCaption(sock, chatId, currentKey, imageBuffer, text);
                    }
                } catch {}
            } finally {
                editing = false;
            }
        };

        timer = setInterval(tick, TICK_INTERVAL);
        if (timer.unref) timer.unref();

    } catch (err) {
        activeAnimations.delete(chatId);
        console.error('[owner] error:', err?.message);
        try {
            await sock.sendMessage(chatId,
                { text: '❌ Failed to load owner info.' },
                quoted);
        } catch {}
    }
}

module.exports = ownerCommand;
module.exports.command = {
    name: 'owner',
    match: 'exact',
    category: 'general',
    description: 'Show the bot owner contact and profile',
    execute: async (ctx) => {
        await ownerCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};