const settings = require('../settings');

async function ownerCommand(sock, chatId) {
    const vcard = `
BEGIN:VCARD
VERSION:3.0
FN:${settings.botOwner}
TEL;waid=${settings.ownerNumber}:${settings.ownerNumber}
END:VCARD
`;

    await sock.sendMessage(chatId, {
        contacts: { displayName: settings.botOwner, contacts: [{ vcard }] },
    });
}

module.exports = ownerCommand;

module.exports.command = {
    name: 'owner',
    match: 'exact',
    category: 'general',
    description: 'Show the bot owner contact',
    execute: async (ctx) => {
        await ownerCommand(ctx.sock, ctx.chatId);
    }
};
