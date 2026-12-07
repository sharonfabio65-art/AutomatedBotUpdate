const pairModule = require('./pair');   // shares the activePollers Map

async function xpairCommand(ctx) {
    const { sock, chatId, message } = ctx;
    const internals = global.__nodeMd;

    if (!internals) {
        return sock.sendMessage(chatId, {
            text: '❌ Bot internals not available.',
        }, { quoted: message });
    }
    const { userSessions, closeAccount } = internals;

    // Find an active pair session for this chat
    let found = null;
    for (const [sid, s] of userSessions) {
        if (s.pairChatId === chatId && !s.ready) {
            found = { sessionId: sid, session: s };
            break;
        }
    }

    if (!found) {
        return sock.sendMessage(chatId, {
            text: 'ℹ️ No active pairing session in this chat.',
        }, { quoted: message });
    }

    const phone = found.session.accountPhone;

    // Stop BOTH the polling and the loading animation immediately
    const poller = pairModule.activePollers?.get(chatId);
    if (poller) {
        if (poller.intervalId) clearInterval(poller.intervalId);
        if (poller.animInterval) clearInterval(poller.animInterval); // Instantly stops emojis
        pairModule.activePollers.delete(chatId);
    }

    // Remove our session entry
    userSessions.delete(found.sessionId);

    // Close the socket and delete the half-built auth folder
    try {
        if (phone && closeAccount) closeAccount(phone, true);
    } catch (err) {
        console.error('[xpair] closeAccount error:', err.message);
    }

    await sock.sendMessage(chatId, {
        text: `❌ Pairing session for +${phone || 'unknown'} cancelled.`,
    }, { quoted: message });
}

module.exports = xpairCommand;
module.exports.command = {
    name: 'xpair',
    aliases: ['cancelpair', 'stoppair'],
    match: 'exact',
    category: 'general',
    description: 'Cancel an active pairing session in this chat',
    execute: xpairCommand,
};