const { getPrefixFor } = require('../lib/prefix');

const DELAY_MS = 2000;   // gap between sends
const MAX_SEND = 200;    // hard cap — protects the WhatsApp account from ban

async function sendCommand(ctx) {
    const { sock, chatId, message, rawArgs = [], args = [] } = ctx;
    const prefix = getPrefixFor(sock);

    // Use rawArgs so the message text keeps its original casing.
    const input = (rawArgs.length ? rawArgs : args);
    const usage = `❌ Usage:\n${prefix}send {count} {text}\n\nExample:\n${prefix}send 5 Hello bro how are you`;

    if (!input || input.length < 2) {
        return sock.sendMessage(chatId, { text: usage }, { quoted: message });
    }

    // ── Parse count ──────────────────────────────────────────────────
    const count = parseInt(input[0], 10);
    if (!Number.isFinite(count) || count < 1) {
        return sock.sendMessage(chatId, {
            text: `❌ First argument must be a positive number.\n\nExample:\n${prefix}send 5 Hello bro`,
        }, { quoted: message });
    }
    if (count > MAX_SEND) {
        return sock.sendMessage(chatId, {
            text: `❌ Maximum is ${MAX_SEND} messages per use.`,
        }, { quoted: message });
    }

    // ── Parse text (everything after the count) ──────────────────────
    const textToSend = input.slice(1).join(' ').trim();
    if (!textToSend) {
        return sock.sendMessage(chatId, {
            text: `❌ Please provide the text to send.\n\nExample:\n${prefix}send 5 Hello bro`,
        }, { quoted: message });
    }

    try {
        // 1st message — quoted so the user gets context in the chat
        await sock.sendMessage(chatId, { text: textToSend }, { quoted: message });
        console.log(`[send] 1/${count}`);

        // Remaining messages — NOT quoted (would spam quote blocks)
        for (let i = 2; i <= count; i++) {
            await new Promise((r) => setTimeout(r, DELAY_MS));
            await sock.sendMessage(chatId, { text: textToSend });
            console.log(`[send] ${i}/${count}`);
        }

        // Small confirmation so the user knows the run finished
        await sock.sendMessage(chatId, {
            text: `✅ Sent ${count} message${count === 1 ? '' : 's'}.`,
        }, { quoted: message });
    } catch (error) {
        console.error('[send] error:', error.message);
        await sock.sendMessage(chatId, {
            text: `❌ Failed after sending some messages: ${error.message}`,
        }, { quoted: message });
    }
}

module.exports = sendCommand;
module.exports.command = {
    name: 'send',
    match: 'prefix',
    requiresArgs: true,
    category: 'owner',
    ownerOnly: true,             // ⚠️ critical — see note below
    description: 'Send text N times to a chat',
    execute: sendCommand,
};