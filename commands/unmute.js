async function unmuteCommand(sock, chatId) {
    await sock.groupSettingUpdate(chatId, 'not_announcement'); // Unmute the group
    await sock.sendMessage(chatId, { text: 'The group has been unmuted.' });
}

module.exports = unmuteCommand;

module.exports.command = {
    name: 'unmute',
    match: 'exact',
    category: 'admin',
    adminOnly: true,
    botAdminRequired: true,
    description: 'Unmute the group',
    execute: async (ctx) => {
        await unmuteCommand(ctx.sock, ctx.chatId, ctx.senderId);
    }
};
