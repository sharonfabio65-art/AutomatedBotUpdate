const isOwnerOrSudo = require('../lib/isOwner');
const { getPrefixFor, setPrefixFor } = require('../lib/prefix');

async function prefixCommand(sock, chatId, message, args) {
    const senderId = message.key.participant || message.key.remoteJid;
    const isOwner = await isOwnerOrSudo(senderId, sock, chatId);
    if (!message.key.fromMe && !isOwner) {
        return sock.sendMessage(chatId,
            { text: '*Only the bot owner can use this command.*' },
            { quoted: message });
    }

    const current = getPrefixFor(sock);
    const arg = (args || '').trim();

    if (!arg) {
        return sock.sendMessage(chatId, {
            text:
                `*PREFIX*\n\n` +
                `Current: *${current}*\n\n` +
                `*${current}prefix <new>* — change prefix\n` +
                `*${current}prefix reset* — back to "."\n\n` +
                `_1–3 chars, no letters/numbers._`,
        }, { quoted: message });
    }

    if (arg === 'reset') {
        setPrefixFor(sock, '.');
        return sock.sendMessage(chatId,
            { text: '✅ Prefix reset to `.`' },
            { quoted: message });
    }

    if (arg.length > 3) {
        return sock.sendMessage(chatId,
            { text: '❌ Prefix must be 1–3 characters.' },
            { quoted: message });
    }

    if (/[a-zA-Z0-9]/.test(arg)) {
        return sock.sendMessage(chatId,
            { text: '❌ Prefix cannot contain letters/numbers (would clash with chat).' },
            { quoted: message });
    }

    try {
        setPrefixFor(sock, arg);
        return sock.sendMessage(chatId, {
            text:
                `✅ Prefix changed to \`${arg}\` for this account.\n\n` +
                `Try: \`${arg}prefix\` or \`${arg}menu\``,
        }, { quoted: message });
    } catch (e) {
        return sock.sendMessage(chatId,
            { text: `❌ ${e.message}` },
            { quoted: message });
    }
}

module.exports = prefixCommand;
module.exports.command = {
    name: 'prefix',
    category: 'owner',
    ownerOnly: true,
    description: 'Change the bot command prefix',
    execute: async (ctx) => {
        await prefixCommand(ctx.sock, ctx.chatId, ctx.message, ctx.argsString);
    },
};