const fs = require('fs');
const path = require('path');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const isOwnerOrSudo = require('../lib/isOwner');

const CONFIG_PATH = path.join(__dirname, '../data/reveal.json');
const instrumented = new WeakSet();

// ---------- config ----------
function loadConfig() {
    try {
        if (!fs.existsSync(CONFIG_PATH)) {
            const cfg = { enabled: false };
            saveConfig(cfg);
            return cfg;
        }
        const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
        if (typeof cfg.enabled !== 'boolean') cfg.enabled = false;
        return cfg;
    } catch (e) {
        console.error('[vv] config load error:', e?.message);
        return { enabled: false };
    }
}

function saveConfig(cfg) {
    try {
        fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
        fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
        return true;
    } catch (e) {
        console.error('[vv] save error:', e?.message);
        return false;
    }
}

// ---------- unwrap ----------
// ONLY view-once content passes. Media must carry viewOnce === true.
// View-once text has no flag — the V2Extension wrapper is its only signal.
function unwrap(msg) {
    if (!msg || typeof msg !== 'object') return null;

    const content =
        msg.viewOnceMessageV2Extension?.message ||
        msg.viewOnceMessageV2?.message ||
        msg.viewOnceMessage?.message ||
        msg;

    if (!content || typeof content !== 'object') return null;

    if (content.imageMessage?.viewOnce === true)
        return { type: 'image', msg: content.imageMessage };
    if (content.videoMessage?.viewOnce === true)
        return { type: 'video', msg: content.videoMessage };
    if (content.audioMessage?.viewOnce === true)
        return { type: 'audio', msg: content.audioMessage };

    // View-once text
    if (msg.viewOnceMessageV2Extension && content.extendedTextMessage?.text)
        return { type: 'text', msg: content.extendedTextMessage };
    if (msg.viewOnceMessageV2Extension && content.conversation)
        return { type: 'text', msg: { text: content.conversation } };

    // Normal photo/video/text ⇒ null ⇒ never forwarded
    return null;
}

// ---------- forward to owner ----------
async function forwardToOwner(sock, inner, sender) {
    try {
        if (!sock?.user?.id) {
            console.error('[vv] no sock.user.id, cannot resolve owner');
            return;
        }
        if (!sender) {
            console.error('[vv] missing sender, cannot forward');
            return;
        }

        const ownerNumber = sock.user.id.split(':')[0] + '@s.whatsapp.net';
        const senderName  = sender.split('@')[0] || 'unknown';
        const caption     = `🔓 *View-once ${inner.type}*\nFrom: @${senderName}`;

        // ---- view-once TEXT ----
        if (inner.type === 'text') {
            const text = inner.msg?.text || '';
            if (!text) {
                console.log('[vv] empty view-once text, skipping');
                return;
            }
            try {
                await sock.sendMessage(ownerNumber, {
                    text: `${caption}\n\n${text}`,
                    mentions: [sender],
                });
                console.log(`[vv] forwarded text from ${sender} → owner`);
            } catch (e) {
                console.error('[vv] send text failed:', e?.message);
            }
            return;
        }

        // ---- view-once MEDIA ----
        if (!inner.msg?.mediaKey) {
            console.log('[vv] stub received (no mediaKey), cannot download');
            return;
        }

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

        if (!buffer || !buffer.length) {
            console.log('[vv] empty buffer, skipping');
            return;
        }

        try {
            const payload = { caption, mentions: [sender] };
            if (inner.type === 'image') {
                payload.image = buffer;
            } else if (inner.type === 'video') {
                payload.video = buffer;
            } else if (inner.type === 'audio') {
                payload.audio    = buffer;
                payload.mimetype = inner.msg.mimetype || 'audio/mp4';
            }
            await sock.sendMessage(ownerNumber, payload);
            console.log(`[vv] forwarded ${inner.type} from ${sender} → owner`);
        } catch (e) {
            console.error('[vv] send failed:', e?.message);
        }
    } catch (e) {
        console.error('[vv] forwardToOwner error:', e?.message);
    }
}

// ---------- listener ----------
function attachListener(sock) {
    if (!sock || instrumented.has(sock)) return;
    instrumented.add(sock);
    console.log('[vv] listener attached');

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        try {
            if (type !== 'notify') return;
            if (!loadConfig().enabled) return;   // OFF ⇒ nothing happens

            for (const m of messages) {
                try {
                    if (!m?.message || !m?.key?.id) continue;

                    const remoteJid = m.key.remoteJid || '';

                    // Whitelist: groups, normal DMs, and @lid DMs
                    const isGroup = remoteJid.endsWith('@g.us');
                    const isDM    = remoteJid.endsWith('@s.whatsapp.net');
                    const isLid   = remoteJid.endsWith('@lid');
                    if (!isGroup && !isDM && !isLid) continue;

                    // Explicit blocks
                    if (remoteJid === 'status@broadcast') continue;
                    if (remoteJid.includes('broadcast'))  continue;
                    if (remoteJid.endsWith('@newsletter')) continue;
                    if (m.key.fromMe) continue;

                    // Only real view-once passes here
                    const inner = unwrap(m.message);
                    if (!inner) continue;

                    const sender = m.key.participant || remoteJid;
                    if (!sender) continue;

                    await forwardToOwner(sock, inner, sender);
                } catch (e) {
                    console.error('[vv] message error:', e?.message);
                }
            }
        } catch (e) {
            console.error('[vv] upsert handler error:', e?.message);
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
        } catch (e) {
            // silent — sweep runs every 30s
        }
    };
    sweep();
    setInterval(sweep, 30 * 1000);
} catch (e) {
    console.error('[vv] session_manager unavailable:', e?.message);
}

// ---------- command ----------
async function viewOnceCommand(sock, chatId, message, args) {
    try {
        attachListener(sock);

        const senderId = message?.key?.participant || message?.key?.remoteJid;
        const isOwner  = await isOwnerOrSudo(senderId, sock, chatId);
        if (!message?.key?.fromMe && !isOwner) {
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
                    `*.vv on*  — auto-forward view-once media/text to owner\n` +
                    `*.vv off* — stop forwarding\n\n` +
                    `_Only true view-once messages are forwarded._`,
            }, { quoted: message });
        }

        if (arg === 'on') {
            cfg.enabled = true;
            if (!saveConfig(cfg))
                return sock.sendMessage(chatId,
                    { text: '⚠️ Failed to save config. Check logs.' },
                    { quoted: message });
            return sock.sendMessage(chatId, {
                text: '✅ *View-once forwarding enabled.* Only real view-once messages will be sent to you.',
            }, { quoted: message });
        }

        if (arg === 'off') {
            cfg.enabled = false;
            if (!saveConfig(cfg))
                return sock.sendMessage(chatId,
                    { text: '⚠️ Failed to save config. Check logs.' },
                    { quoted: message });
            return sock.sendMessage(chatId, {
                text: '❌ *View-once forwarding disabled.*',
            }, { quoted: message });
        }

        return sock.sendMessage(chatId,
            { text: 'Usage: *.vv on* | *.vv off*' },
            { quoted: message });
    } catch (e) {
        console.error('[vv] command error:', e?.message);
    }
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
