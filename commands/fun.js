// commands/fun.js

async function funCommand(sock, chatId, message) {
    const funTexts = [
        "Why don't scientists trust atoms? Because they make up everything!",
        "I told my computer I needed a break, and it said 'no problem, I'll go to sleep.'",
        "Why did the developer go broke? Because he used up all his cache."
    ];
    const text = funTexts[Math.floor(Math.random() * funTexts.length)];
    await sock.sendMessage(chatId, { text }, { quoted: message });
}

module.exports = funCommand;

module.exports.command = {
    name: 'fun',
    category: 'fun',
    description: 'Send a random fun text',
    execute: async (ctx) => {
        await funCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};