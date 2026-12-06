const fs = require('fs');
const path = require('path');
const isOwnerOrSudo = require('../lib/isOwner');
const { getPrefixFor } = require('../lib/prefix');

const DEFAULT_MSG = '⚠️ Direct messages are blocked!\nYou cannot DM this bot. Please contact the owner in group chats only.';

function getPhone(sock) {
    try {
        if (!sock?.user?.id) return null;
        return String(sock.user.id).split(':')[0].split('@')[0] || null;
    } catch { return null; }
}

function configPath(phone) {
    if (!phone) return path.join(__dirname, '../data/pmblocker.json');
    const dir = path.join(__dirname, '../data/accounts', phone);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'pmblocker.json');
}

// Accept either sock or phone — handy for callers
function readState(sockOrPhone) {
    let phone = null;
    if (typeof sockOrPhone === 'string') phone = sockOrPhone;
    else if (sockOrPhone?.user?.id) phone = getPhone(sockOrPhone);

    try {
        const p = configPath(phone);
        if (!fs.existsSync(p)) return { enabled: false, message: DEFAULT_MSG };
        const data = JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
        return {
            enabled: !!data.enabled,
            message: (typeof data.message === 'string' && data.message.trim())
                ? data.message : DEFAULT_MSG
        };
    } catch {
        return { enabled: false, message: DEFAULT_MSG };
    }
}

function writeState(sockOrPhone, enabled, message) {
    let phone = null;
    if (typeof sockOrPhone === 'string') phone = sockOrPhone;
    else if (sockOrPhone?.user?.id) phone = getPhone(sockOrPhone);

    try {
        const current = readState(phone);
        const payload = {
            enabled: !!enabled,
            message: (typeof message === 'string' && message.trim())
                ? message : current.message
        };
        fs.writeFileSync(configPath(phone), JSON.stringify(payload, null, 2));
    } catch (e) {
        console.error('[pmblocker] write:', e?.message);
    }
}

async function pmblockerCommand(sock, chatId, message, args) {
    const phone = getPhone(sock);
    const senderId = message.key.participant || message.key.remoteJid;
    const isOwner = await isOwnerOrSudo(senderId, sock, chatId);

    if (!message.key.fromMe && !isOwner) {
        await sock.sendMessage(chatId,
            { text: 'Only bot owner can use this command!' },
            { quoted: message });
        return;
    }

    const p = getPrefixFor(sock);
    const argStr = (args || '').trim();
    const [sub, ...rest] = argStr.split(' ');
    const state = readState(phone);

    if (!sub || !['on', 'off', 'status', 'setmsg'].includes(sub.toLowerCase())) {
        await sock.sendMessage(chatId, {
            text:
                `*PMBLOCKER* (per-account)\n\n` +
                `*${p}pmblocker on* — enable PM auto-block\n` +
                `*${p}pmblocker off* — disable\n` +
                `*${p}pmblocker status* — show status\n` +
                `*${p}pmblocker setmsg <text>* — set warning message`
        }, { quoted: message });
        return;
    }

    if (sub.toLowerCase() === 'status') {
        await sock.sendMessage(chatId, {
            text: `PM Blocker *${state.enabled ? 'ON' : 'OFF'}* (this account)\nMessage: ${state.message}`
        }, { quoted: message });
        return;
    }

    if (sub.toLowerCase() === 'setmsg') {
        const newMsg = rest.join(' ').trim();
        if (!newMsg) {
            await sock.sendMessage(chatId,
                { text: `Usage: ${p}pmblocker setmsg <message>` },
                { quoted: message });
            return;
        }
        writeState(phone, state.enabled, newMsg);
        await sock.sendMessage(chatId,
            { text: 'PM Blocker message updated for this account.' },
            { quoted: message });
        return;
    }

    const enable = sub.toLowerCase() === 'on';
    writeState(phone, enable);
    await sock.sendMessage(chatId,
        { text: `PM Blocker *${enable ? 'ENABLED' : 'DISABLED'}* for this account.` },
        { quoted: message });
}

module.exports = { pmblockerCommand, readState };
module.exports.command = {
    name: 'pmblocker',
    category: 'owner',
    ownerOnly: true,
    showTypingAfter: true,
    description: 'Toggle blocking of private messages (per-account)',
    execute: async (ctx) => {
        await pmblockerCommand(ctx.sock, ctx.chatId, ctx.message, ctx.argsString);
    }
};