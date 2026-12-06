const settings = require('../settings');
const isOwnerOrSudo = require('../lib/isOwner');

const CHANNEL_NAME = ' 𝐍𝐎𝐃𝐄 𝐌𝐃';

async function updateCommand(sock, chatId, message) {
    const senderId = message.key.participant || message.key.remoteJid;
    const isOwner = await isOwnerOrSudo(senderId, sock, chatId);
    if (!message.key.fromMe && !isOwner) {
        await sock.sendMessage(chatId,
            { text: '❌ Owner/sudo only.' },
            { quoted: message });
        return;
    }

    const text =
        `🚀 *𝐍𝐄𝐖 𝐔𝐏𝐃𝐀𝐓𝐄 𝐂𝐎𝐌𝐈𝐍𝐆 𝐒𝐎𝐎𝐍*\n\n` +
        `Stay tuned for the next drop 🔥\n\n` +
        `📢 *Tap the channel name above to join*`;

    try {
        await sock.sendMessage(chatId, {
            text,
            contextInfo: {
                forwardingScore: 1,
                isForwarded: true,
                forwardedNewsletterMessageInfo: {
                    newsletterJid: '120363406579591818@newsletter',
                    newsletterName: CHANNEL_NAME,
                    serverMessageId: -1
                }
            }
        }, { quoted: message });
    } catch (err) {
        console.error('[update] send failed:', err?.message);
        try {
            await sock.sendMessage(chatId, { text }, { quoted: message });
        } catch {}
    }
}

module.exports = updateCommand;
module.exports.command = {
    name: 'update',
    category: 'owner',
    ownerOnly: true,
    description: 'Check for the next bot update',
    execute: async (ctx) => {
        await updateCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};