const fs = require('fs');
const path = require('path');
const isOwnerOrSudo = require('../lib/isOwner');
const { getPrefixForPhone, getPhone } = require('../lib/prefix');

const instrumented = new WeakSet();
const reacted = new Set();

const COMMAND_SET = new Set();
function refreshCommandSet() {
    COMMAND_SET.clear();
    let files = [];
    try { files = fs.readdirSync(__dirname).filter(f => f.endsWith('.js')); }
    catch { return; }
    for (const file of files) {
        if (file === 'autoReact.js') continue;
        try {
            const mod = require(path.join(__dirname, file));
            const cmd = mod?.command || mod?.default?.command;
            if (cmd?.name) COMMAND_SET.add(String(cmd.name).toLowerCase());
            if (Array.isArray(cmd?.aliases))
                for (const a of cmd.aliases) COMMAND_SET.add(String(a).toLowerCase());
        } catch {}
    }
    console.log(`[autoReact] loaded ${COMMAND_SET.size} command names/aliases`);
}

const emojiList = [
    '🦠','☣️','☢️','💀','👾','👨‍💻','🕵️','🔐','🐛','🕶️',
    '💻','🛡️','👻','🔓','🌐'
];

function configPath(phone) {
    if (!phone) return path.join(__dirname, '../data/autoReact.json');
    const dir = path.join(__dirname, '../data/accounts', phone);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'autoReact.json');
}
function loadConfig(phone) {
    try {
        const p = configPath(phone);
        if (!fs.existsSync(p)) return { enabled: false };
        return JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
    } catch { return { enabled: false }; }
}
function saveConfig(phone, cfg) {
    try { fs.writeFileSync(configPath(phone), JSON.stringify(cfg, null, 2)); }
    catch (e) { console.error('[autoReact] save:', e?.message); }
}

function randomEmoji() { return emojiList[Math.floor(Math.random() * emojiList.length)]; }
function prune() {
    if (reacted.size > 2000) {
        const arr = [...reacted]; reacted.clear();
        for (const id of arr.slice(-1000)) reacted.add(id);
    }
}

function getText(m) {
    const msg = m?.message;
    if (!msg) return '';
    return (
        msg.conversation ||
        msg.extendedTextMessage?.text ||
        msg.imageMessage?.caption ||
        msg.videoMessage?.caption ||
        msg.documentMessage?.caption ||
        ''
    );
}

function extractCommandName(text, phone) {
    if (!text) return null;
    const prefix = getPrefixForPhone(phone);
    const trimmed = text.trim();
    if (!trimmed.startsWith(prefix)) return null;
    const after = trimmed.slice(prefix.length).trim();
    if (!after) return null;
    return after.split(/\s+/)[0].toLowerCase() || null;
}

function isSkippable(m) {
    if (!m?.message || !m?.key?.id || !m?.key?.remoteJid) return true;
    if (m.key.remoteJid === 'status@broadcast') return true;
    if (m.message.reactionMessage) return true;
    if (m.message.protocolMessage) return true;
    if (m.message.senderKeyDistributionMessage) return true;
    return false;
}
function isRealCommand(m, phone) {
    const cmdName = extractCommandName(getText(m), phone);
    return !!cmdName && COMMAND_SET.has(cmdName);
}

async function reactTo(sock, m) {
    const phone = getPhone(sock);
    if (!phone) return;
    if (!loadConfig(phone).enabled) return;
    if (isSkippable(m)) return;
    if (!isRealCommand(m, phone)) return;

    const id = m.key.id;
    if (reacted.has(id)) return;
    reacted.add(id); prune();

    try {
        await sock.sendMessage(m.key.remoteJid, {
            react: { text: randomEmoji(), key: m.key }
        });
    } catch (e) { console.error('[autoReact] send failed:', e?.message); }
}

function attachListener(sock) {
    if (!sock || instrumented.has(sock)) return;
    instrumented.add(sock);
    const phone = getPhone(sock);
    console.log(`[autoReact] listener attached (account: ${phone}, commands: ${COMMAND_SET.size})`);
    sock.ev.on('messages.upsert', ({ messages, type }) => {
        for (const m of messages) {
            if (type === 'notify' || m.key?.fromMe) reactTo(sock, m).catch(() => {});
        }
    });
}

refreshCommandSet();
setInterval(refreshCommandSet, 5 * 60 * 1000);

try {
    const sm = require('../lib/session_manager');
    const sweep = () => {
        try {
            for (const acc of (sm.list() || [])) {
                const s = sm.get(acc.phone)?.socket;
                if (s) attachListener(s);
            }
        } catch {}
    };
    sweep();
    setInterval(sweep, 30 * 1000);
} catch (e) { console.error('[autoReact] session_manager unavailable:', e?.message); }

async function handleAutoReactCommand(sock, chatId, message, args) {
    attachListener(sock);
    const phone = getPhone(sock);

    const senderId = message.key.participant || message.key.remoteJid;
    const isOwner = await isOwnerOrSudo(senderId, sock, chatId);
    if (!message.key.fromMe && !isOwner) {
        return sock.sendMessage(chatId,
            { text: '*Only the bot owner can use this command.*' },
            { quoted: message });
    }

    const cfg = loadConfig(phone);
    const arg = (args || '').trim().toLowerCase();
    const p = getPrefixForPhone(phone);

    if (arg === 'reload') {
        refreshCommandSet();
        return sock.sendMessage(chatId,
            { text: `🔄 Reloaded. ${COMMAND_SET.size} commands known.` },
            { quoted: message });
    }

    if (!arg) {
        return sock.sendMessage(chatId, {
            text:
                `*AUTO-REACT*\n\n` +
                `Status: ${cfg.enabled ? '✅ ON' : '❌ OFF'}\n` +
                `Scope: *this account only*\n` +
                `Prefix: \`${p}\`\n` +
                `Known commands: ${COMMAND_SET.size}\n\n` +
                `\`${p}autoreact on\` — enable\n` +
                `\`${p}autoreact off\` — disable\n` +
                `\`${p}autoreact reload\` — rescan`,
        }, { quoted: message });
    }

    if (arg === 'on') {
        saveConfig(phone, { enabled: true });
        try { await sock.sendMessage(chatId, { react: { text: '✅', key: message.key } }); } catch {}
        return sock.sendMessage(chatId,
            { text: `✅ *Auto-React enabled for this account.* (${COMMAND_SET.size} commands known)` },
            { quoted: message });
    }

    if (arg === 'off') {
        saveConfig(phone, { enabled: false });
        try { await sock.sendMessage(chatId, { react: { text: '💤', key: message.key } }); } catch {}
        return sock.sendMessage(chatId,
            { text: '❌ *Auto-React disabled for this account.*' },
            { quoted: message });
    }

    return sock.sendMessage(chatId,
        { text: `Usage: \`${p}autoreact on\` | \`${p}autoreact off\` | \`${p}autoreact reload\`` },
        { quoted: message });
}

module.exports = {
    addMessageReaction: async () => {},
    handleAutoReactCommand,
    getAutoReactionStatus: () => false,
};
module.exports.command = {
    name: 'autoreact',
    aliases: ['areact', 'autoreaction'],
    category: 'owner',
    ownerOnly: true,
    description: 'React to real commands with random emojis (per-account)',
    execute: async (ctx) => {
        await handleAutoReactCommand(ctx.sock, ctx.chatId, ctx.message, ctx.argsString);
    },
};