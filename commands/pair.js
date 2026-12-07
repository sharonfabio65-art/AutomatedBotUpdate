const path = require('path');
const fs = require('fs');
const { getPrefixFor } = require('../lib/prefix');

// ─── Tunables ────────────────────────────────────────────────────────────
const CODE_TTL_MS         = 10 * 60 * 1000;   // 10 min
const REFRESH_COOLDOWN_MS = 30 * 1000;         // wait between auto-refreshes
const MAX_REFRESH         = 3;                 // give up after 3 new codes
const HARD_TIMEOUT_MS     = 5 * 60 * 1000;     // give up if no code ever appears
const POLL_INTERVAL_MS    = 1000;              // check state every 1 second

const activePollers = new Map();

// ─── Channel Wrapper ─────────────────────────────────────────────────────
const contextInfo = {
    forwardingScore: 1,
    isForwarded: true,
    forwardedNewsletterMessageInfo: {
        newsletterJid: '120363406579591818@newsletter',
        newsletterName: '𝐂𝐘𝐏𝐇𝐄𝐑 𝐍𝐎𝐃𝐄 𝐌𝐃✅',
        serverMessageId: -1
    }
};

async function pairCommand(ctx) {
    const { sock, chatId, message, args = [] } = ctx;
    const internals = global.__nodeMd;
    const prefix = getPrefixFor(sock);

    if (!internals) return sock.sendMessage(chatId, { text: '❌ Bot internals missing.' });

    const { userSessions, startXeonBotInc, sessionManager, isAdminBlocked, closeAccount } = internals;
    const input = String(args[0] || '').replace(/[^0-9]/g, '');
    
    // ── 1. Guardrails ────────────────────────────────────────────────
    if (!input || input.length < 7 || input.length > 15) {
        return sock.sendMessage(chatId, { text: `📱 *Usage:* ${prefix}pair 254712345678`, contextInfo }, { quoted: message });
    }
    if (isAdminBlocked && isAdminBlocked(input)) return sock.sendMessage(chatId, { text: '❌ Number blocked.', contextInfo }, { quoted: message });
    
    const existing = sessionManager.get(input);
    if (existing?.socket && existing.status === 'connected') return sock.sendMessage(chatId, { text: `✅ +${input} is already connected.`, contextInfo }, { quoted: message });

    for (const [, s] of userSessions) {
        if (s.pairChatId === chatId && !s.ready) {
            return sock.sendMessage(chatId, { text: `⚠️ Pairing already in progress here. Type ${prefix}xpair to cancel.`, contextInfo }, { quoted: message });
        }
    }

    // ── 2. Initialize Session ────────────────────────────────────────
    const sessionId = `cmd_pair_${input}_${Date.now()}`;
    userSessions.set(sessionId, {
        phone: null, pairCode: null, ready: false, botStarted: true,
        codeTimestamp: null, timestamp: Date.now(), client: null,
        reconnecting: true, accountPhone: input, pairChatId: chatId,
        sessionFolder: path.join(__dirname, '..', 'sessions', input),
    });

    const pollerData = { sessionId, phone: input, intervalId: null, animInterval: null };
    activePollers.set(chatId, pollerData);

    let loadingMsgKey = null;
    
    const startAnim = async (text) => {
        if (pollerData.animInterval) clearInterval(pollerData.animInterval);
        const frames = ['⏳', '⌛', '⏱️', '🔄'];
        let frameIdx = 0;
        
        const msg = await sock.sendMessage(chatId, { text: `${frames[0]} ${text}`, contextInfo }, { quoted: message }).catch(() => null);
        if (msg) loadingMsgKey = msg.key;

        pollerData.animInterval = setInterval(async () => {
            frameIdx = (frameIdx + 1) % frames.length;
            if (loadingMsgKey) {
                await sock.sendMessage(chatId, {
                    text: `${frames[frameIdx]} ${text}`,
                    edit: loadingMsgKey
                }).catch(() => {});
            }
        }, 1500);
    };

    const stopAnim = async (finalText) => {
        if (pollerData.animInterval) clearInterval(pollerData.animInterval);
        pollerData.animInterval = null;
        
        if (finalText && loadingMsgKey) {
            await sock.sendMessage(chatId, { text: finalText, edit: loadingMsgKey }).catch(() => {});
            loadingMsgKey = null;
        }
    };

    startXeonBotInc(sessionId, input).catch(err => console.error('[pair] start error:', err));
    await startAnim(`Initializing pairing session for *+${input}*...`);

    // ── 3. Poll Session State ────────────────────────────────────────
    let lastSentCode  = null;
    let refreshCount  = 0;
    let lastRefreshAt = 0;
    const startedAt   = Date.now();

    pollerData.intervalId = setInterval(async () => {
        try {
            const session = userSessions.get(sessionId);
            const account = sessionManager.get(input);

            if (!session) {
                await stopAnim();
                clearInterval(pollerData.intervalId); 
                activePollers.delete(chatId);
                return;
            }

            // ✅ Paired successfully
            if (session.ready || (account && account.status === 'connected')) {
                const successText = 
                    `〔 ✅ PAIRING SUCCESSFUL 〕\n\n` +
                    `📱 *Number:* +${input}\n` +
                    `🌿 *Status:* Connected\n\n` +
                    `⚠️ *Final Step Required:*\n` +
                    `To activate your bot and start its functions, send this command in the chat:\n\n` +
                    `👉 \`${prefix}startbot\` 👈\n\n` +
                    `Welcome to 𝐍𝐎𝐃𝐄 𝐌𝐃! 🤖`;

                await stopAnim(successText);
                clearInterval(pollerData.intervalId);
                activePollers.delete(chatId);
                userSessions.delete(sessionId);
                return;
            }

            if (!lastSentCode && Date.now() - startedAt > HARD_TIMEOUT_MS) {
                await stopAnim(`⏱️ Pairing timed out.`);
                clearInterval(pollerData.intervalId);
                activePollers.delete(chatId);
                userSessions.delete(sessionId);
                try { if (closeAccount) closeAccount(input, true); } catch (_) {}
                return;
            }

            const currentCode = account?.pairCode || session.pairCode;
            const codeTimestamp = account?.codeTimestamp || session.codeTimestamp;

            if (lastSentCode && codeTimestamp && Date.now() - codeTimestamp > CODE_TTL_MS) {
                if (refreshCount >= MAX_REFRESH) {
                    await stopAnim(`❌ Pairing failed after ${MAX_REFRESH} attempts.`);
                    clearInterval(pollerData.intervalId);
                    activePollers.delete(chatId);
                    userSessions.delete(sessionId);
                    try { if (closeAccount) closeAccount(input, true); } catch (_) {}
                    return;
                }

                if (Date.now() - lastRefreshAt > REFRESH_COOLDOWN_MS) {
                    lastRefreshAt = Date.now();
                    refreshCount++;
                    
                    lastSentCode = null; 
                    await startAnim(`Code expired. Generating new code (Attempt ${refreshCount}/${MAX_REFRESH})...`);
                    
                    try {
                        if (account?.socket) {
                            let newCode = await account.socket.requestPairingCode(input);
                            newCode = newCode?.match(/.{1,4}/g)?.join('-') || newCode;
                            session.pairCode = newCode;
                            session.codeTimestamp = Date.now();
                            account.pairCode = newCode;
                            account.codeTimestamp = Date.now();
                        }
                    } catch (err) { console.error('[pair] refresh failed:', err.message); }
                }
                return;
            }

            // 🔑 New code appeared
            if (currentCode && currentCode !== lastSentCode) {
                lastSentCode = currentCode;
                session.pairCode = currentCode;
                session.codeTimestamp = codeTimestamp || Date.now();

                await stopAnim(`✅ *Code Generated Successfully!*`);
                
                // 1. Main instructions message (Code is here at the top)
                const messageText = 
                    `〔 🔑 PAIRING SESSION 〕\n\n` +
                    `📱 *Number:* +${input}\n` +
                    `🔑 *Code:* \`${currentCode}\`\n\n` +
                    `*How to connect:*\n` +
                    `1️⃣ Open WhatsApp on *+${input}*\n` +
                    `2️⃣ Go to *Settings* ➔ *Linked Devices*\n` +
                    `3️⃣ Tap *Link a Device*\n` +
                    `4️⃣ Tap *Link with phone number instead*\n` +
                    `5️⃣ Paste the code from below\n\n` +
                    `❌ Type *${prefix}xpair* to cancel.`;

                await sock.sendMessage(chatId, { text: messageText, contextInfo }).catch(console.error);

                // 2. Extra raw code message (No format, no quote, no channel)
                await new Promise(r => setTimeout(r, 500)); 
                await sock.sendMessage(chatId, { 
                    text: currentCode 
                }).catch(console.error);
            }
        } catch (err) { 
            console.error('[pair] poll error:', err.message); 
        }
    }, POLL_INTERVAL_MS);
}

module.exports = pairCommand;
module.exports.activePollers = activePollers;
module.exports.command = {
    name: 'pair',
    aliases: ['pairing', 'linkdevice'],
    match: 'prefix',
    category: 'general',
    description: 'Pair a new WhatsApp session',
    execute: pairCommand,
};
