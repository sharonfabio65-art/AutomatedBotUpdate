const settings = require("../settings");

async function aliveCommand(sock, chatId, message) {
    const contextInfo = {
        forwardingScore: 1,
        isForwarded: true,
        forwardedNewsletterMessageInfo: {
            newsletterJid: '120363406579591818@newsletter',
            newsletterName: '𝐂𝐘𝐏𝐇𝐄𝐑 𝐍𝐎𝐃𝐄 𝐌𝐃✅',
            serverMessageId: -1
        }
    };

    try {
        // 1) Send box with placeholder so we can measure real network round-trip
        const start = Date.now();
        const sent = await sock.sendMessage(chatId, {
            text:
                `┏━━〔 🤖 𝐍𝐎𝐃𝐄 𝐌𝐃 〕━━┓\n` +
                `┃ ✅ Status  : LIVE\n` +
                `┃ 🚀 Speed   : ...\n` +
                `┃ 🔖 Version : v${settings.version || '3.0.0'}\n` +
                `┗━━━━━━━━━━━━━━━━━┛`,
            contextInfo
        }, { quoted: message });

        // 2) Round-trip divided by 2 → one-way latency (same as .ping)
        const ping = Math.round((Date.now() - start) / 2);

        // 3) Small delay to stay within WhatsApp's edit rate limit
        await new Promise(r => setTimeout(r, 600));

        // 4) Final box with real speed
        const botInfo =
            `┏━━〔 🤖 𝐍𝐎𝐃𝐄 𝐌𝐃 〕━━┓\n` +
            `┃ ✅ Status  : LIVE\n` +
            `┃ 🚀 Speed   : ${ping} ms\n` +
            `┃ 🔖 Version : v${settings.version || '3.0.0'}\n` +
            `┗━━━━━━━━━━━━━━━━━┛`;

        try {
            await sock.sendMessage(chatId, { text: botInfo, edit: sent.key });
        } catch {
            // edit rejected → send fresh message
            await sock.sendMessage(chatId,
                { text: botInfo, contextInfo },
                { quoted: message });
        }
    } catch (error) {
        console.error('Error in alive command:', error);
        await sock.sendMessage(chatId,
            { text: 'Bot is alive and running!' },
            { quoted: message });
    }
}

module.exports = aliveCommand;
module.exports.command = {
    name: 'alive',
    match: 'exact',
    category: 'general',
    description: 'Check bot uptime/status',
    execute: async (ctx) => {
        await aliveCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};