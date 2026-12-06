// commands/mode.js — per-account public/private
const fs = require('fs');
const path = require('path');
const { getPrefixFor } = require('../lib/prefix');

function getPhone(sock) {
    try {
        if (!sock?.user?.id) return null;
        return String(sock.user.id).split(':')[0].split('@')[0] || null;
    } catch { return null; }
}

function modePath(phone) {
    if (!phone) return path.join(__dirname, '../data/mode.json');
    const dir = path.join(__dirname, '../data/accounts', phone);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'mode.json');
}

function readMode(phone) {
    try {
        const p = modePath(phone);
        if (!fs.existsSync(p)) return { isPublic: true };
        const d = JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
        return { isPublic: typeof d.isPublic === 'boolean' ? d.isPublic : true };
    } catch { return { isPublic: true }; }
}

function writeMode(phone, isPublic) {
    try {
        fs.writeFileSync(modePath(phone), JSON.stringify({ isPublic }, null, 2));
    } catch (e) { console.error('[mode] write:', e?.message); }
}

module.exports.command = {
    name: 'mode',
    category: 'owner',
    ownerOnly: true,
    description: 'Show/set public or private mode (per-account)',
    execute: async (ctx) => {
        const { sock, chatId, message, channelInfo, rawArgs } = ctx;
        const phone = getPhone(sock);
        const p = getPrefixFor(sock);
        const data = readMode(phone);
        const action = rawArgs[0]?.toLowerCase();

        if (!action) {
            await sock.sendMessage(chatId, {
                text:
                    `Current mode: *${data.isPublic ? 'public' : 'private'}* (this account)\n\n` +
                    `*${p}mode public* — everyone can use the bot\n` +
                    `*${p}mode private* — owner only`,
                ...channelInfo
            }, { quoted: message });
            return;
        }

        if (action !== 'public' && action !== 'private') {
            await sock.sendMessage(chatId, {
                text:
                    `Usage: *${p}mode public/private*\n\n` +
                    `*${p}mode public* — everyone can use\n` +
                    `*${p}mode private* — owner only`,
                ...channelInfo
            }, { quoted: message });
            return;
        }

        writeMode(phone, action === 'public');
        await sock.sendMessage(chatId, {
            text: `Bot is now in *${action}* mode for this account.`,
            ...channelInfo
        }, { quoted: message });
    }
};