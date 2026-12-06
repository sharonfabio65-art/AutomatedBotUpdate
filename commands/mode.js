// commands/mode.js
// Moved verbatim out of the old main.js switch statement — logic unchanged.
const fs = require('fs');

module.exports.command = {
    name: 'mode',
    category: 'owner',
    ownerOnly: true,
    description: 'Show/set whether the bot is public or private: .mode public|private',
    execute: async (ctx) => {
        const { sock, chatId, message, channelInfo, rawArgs } = ctx;

        let data;
        try {
            data = JSON.parse(fs.readFileSync('./data/messageCount.json'));
        } catch (error) {
            console.error('Error reading access mode:', error);
            await sock.sendMessage(chatId, { text: 'Failed to read bot mode status', ...channelInfo });
            return;
        }

        const action = rawArgs[0]?.toLowerCase();
        if (!action) {
            const currentMode = data.isPublic ? 'public' : 'private';
            await sock.sendMessage(chatId, {
                text: `Current bot mode: *${currentMode}*\n\nUsage: .mode public/private\n\nExample:\n.mode public - Allow everyone to use bot\n.mode private - Restrict to owner only`,
                ...channelInfo
            }, { quoted: message });
            return;
        }

        if (action !== 'public' && action !== 'private') {
            await sock.sendMessage(chatId, {
                text: 'Usage: .mode public/private\n\nExample:\n.mode public - Allow everyone to use bot\n.mode private - Restrict to owner only',
                ...channelInfo
            }, { quoted: message });
            return;
        }

        try {
            data.isPublic = action === 'public';
            fs.writeFileSync('./data/messageCount.json', JSON.stringify(data, null, 2));
            await sock.sendMessage(chatId, { text: `Bot is now in *${action}* mode`, ...channelInfo });
        } catch (error) {
            console.error('Error updating access mode:', error);
            await sock.sendMessage(chatId, { text: 'Failed to update bot access mode', ...channelInfo });
        }
    }
};
