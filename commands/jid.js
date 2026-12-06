// commands/jid.js
// Moved verbatim out of the old main.js switch statement (used to be the local
// groupJidCommand() function declared inside handleMessages).
module.exports.command = {
    name: 'jid',
    match: 'exact',
    category: 'group',
    description: 'Show the current group JID',
    execute: async (ctx) => {
        const { sock, chatId, message } = ctx;
        const groupJid = message.key.remoteJid;
        if (!groupJid.endsWith('@g.us')) {
            await sock.sendMessage(chatId, { text: '❌ This command can only be used in a group.' });
            return;
        }
        await sock.sendMessage(chatId, { text: `✅ Group JID: ${groupJid}` }, { quoted: message });
    }
};
