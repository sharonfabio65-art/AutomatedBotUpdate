const fs = require('fs');
const path = require('path');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const isOwnerOrSudo = require('../lib/isOwner');

const CONFIG_PATH = path.join(__dirname, '../data/reveal.json');
const instrumented = new WeakSet();

// ---------- config ----------
function loadConfig() {
    try {
        if (!fs.existsSync(CONFIG_PATH)) return { enabled: false };
        return JSON.parse(fs.readFileSync(CONFIG_PATH));
    } catch { return { enabled: false }; }
}

function saveConfig(cfg) {
    try {
        fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
        fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
    } catch (e) {
        console.error('[vv] save error:', e?.message);
    }
}

// ---------- unwrap ----------
function unwrap(msg) {
    if (!msg) return null;
    const u =
        msg.viewOnceMessageV2Extension?.message ||
        msg.viewOnceMessageV2?.message ||
        msg.viewOnceMessage?.message ||
        msg;
    if (u.imageMessage) return { type: 'image', msg: u.imageMessage };
    if (u.videoMessage) return { type: 'video', msg: u.videoMessage };
    return null;
}

// ---------- forward to owner ----------
async function forwardToOwner(sock, inner, sender) {
    if (!inner?.msg?.mediaKey) {
        console.log('[vv] stub received, cannot download');
        return;
    }

    const ownerNumber = sock.user.id.split(':')[0] + '@s.whatsapp.net';
    const senderName = sender.split('@')[0];
    const caption = `🔓 *View-once ${inner.type}*\nFrom: @${senderName}`;

    let buffer;
    try {
        buffer = await downloadMediaMessage(
            { message: { [`${inner.type}Message`]: inner.msg } },
            'buffer',
            {},
            { reuploadRequest: sock.updateMediaMessage }
        );
    } catch (e) {
        console.error('[vv] download failed:', e?.message);
        return;
    }

    if (!buffer || !buffer.length) return;

    try {
        const payload = inner.type === 'image'
            ? { image: buffer, caption, mentions: [sender] }
            : { video: buffer, caption, mentions: [sender] };
        await sock.sendMessage(ownerNumber, payload);
        console.log(`[vv] forwarded ${inner.type} from ${sender} → owner`);
    } catch (e) {
        console.error('[vv] send failed:', e?.message);
    }
}

// ---------- listener ----------
function attachListener(sock) {
    if (!sock || instrumented.has(sock)) return;
    instrumented.add(sock);
    console.log('[vv] listener attached');

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        if (!loadConfig().enabled) return;

        for (const m of messages) {
            try {
                if (!m.message || !m.key?.id) continue;

                const remoteJid = m.key.remoteJid || '';

                // ---- HARD WHITELIST: only real chats ----
                const isGroup = remoteJid.endsWith('@g.us');
                const isDM = remoteJid.endsWith('@s.whatsapp.net');
                if (!isGroup && !isDM) {
                    console.log(`[vv] skip non-chat: ${remoteJid}`);
                    continue;
                }

                // ---- Extra status/broadcast guards ----
                if (remoteJid === 'status@broadcast') continue;
                if (remoteJid.includes('broadcast')) continue;
                if (m.key.fromMe) continue;

                const inner = unwrap(m.message);
                if (!inner) continue;

                const sender = m.key.participant || remoteJid;
                if (!sender) continue;

                await forwardToOwner(sock, inner, sender);
            } catch (e) {
                console.error('[vv] listener error:', e?.message);
            }
        }
    });
}

// ---------- auto-attach to running sessions ----------
try {
    const sessionManager = require('../lib/session_manager');
    const sweep = () => {
        try {
            const accounts = sessionManager.list() || [];
            for (const acc of accounts) {
                const s = sessionManager.get(acc.phone)?.socket;
                if (s) attachListener(s);
            }
        } catch {}
    };
    sweep();
    setInterval(sweep, 30 * 1000);
} catch (e) {
    console.error('[vv] session_manager unavailable:', e?.message);
}

// ---------- command ----------
async function viewOnceCommand(sock, chatId, message, args) {
    attachListener(sock);

    const senderId = message.key.participant || message.key.remoteJid;
    const isOwner = await isOwnerOrSudo(senderId, sock, chatId);
    if (!message.key.fromMe && !isOwner) {
        return sock.sendMessage(chatId,
            { text: '*Only the bot owner can use this command.*' },
            { quoted: message });
    }

    const cfg = loadConfig();
    const arg = (args || '').trim().toLowerCase();

    if (!arg) {
        return sock.sendMessage(chatId, {
            text:
                `*VIEW-ONCE AUTO-FORWARD*\n\n` +
                `Status: ${cfg.enabled ? '✅ ON' : '❌ OFF'}\n\n` +
                `*.vv on* — auto-forward view-once media to owner\n` +
                `*.vv off* — stop forwarding\n\n` +
                `_Statuses, channels and broadcasts are ignored._`,
        }, { quoted: message });
    }

    if (arg === 'on') {
        cfg.enabled = true;
        saveConfig(cfg);
        return sock.sendMessage(chatId, {
            text: '✅ *View-once forwarding enabled.* Media will be sent silently to your number.',
        }, { quoted: message });
    }

    if (arg === 'off') {
        cfg.enabled = false;
        saveConfig(cfg);
        return sock.sendMessage(chatId, {
            text: '❌ *View-once forwarding disabled.*',
        }, { quoted: message });
    }

    return sock.sendMessage(chatId,
        { text: 'Usage: *.vv on* | *.vv off*' },
        { quoted: message });
}

module.exports = viewOnceCommand;
module.exports.command = {
    name: 'vv',
    category: 'owner',
    ownerOnly: true,
    description: 'Toggle view-once auto-forward to owner',
    execute: async (ctx) => {
        await viewOnceCommand(ctx.sock, ctx.chatId, ctx.message, ctx.argsString);
    },
};