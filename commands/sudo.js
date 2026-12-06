const ownerCommand = require('./owner');

async function sudoCommand(sock, chatId, message) {
    return ownerCommand(sock, chatId, message);
}

module.exports = sudoCommand;
module.exports.command = {
    name: 'sudo',
    category: 'general',
    description: 'Show sudo (owner) contact',
    execute: async (ctx) => {
        await sudoCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};