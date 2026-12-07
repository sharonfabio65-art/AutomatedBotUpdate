const axios = require('axios');

// ─── Optional cooldown (remove if you don't want it) ────────────────────
const COOLDOWN_MS = 10_000;
const lastUse = new Map(); // senderId → timestamp

function canUse(senderId) {
    const now = Date.now();
    const last = lastUse.get(senderId) || 0;
    if (now - last < COOLDOWN_MS) {
        return { allowed: false, wait: Math.ceil((COOLDOWN_MS - (now - last)) / 1000) };
    }
    lastUse.set(senderId, now);
    // Basic housekeeping so the map doesn't grow forever
    if (lastUse.size > 500) {
        for (const [k, v] of lastUse) if (now - v > COOLDOWN_MS) lastUse.delete(k);
    }
    return { allowed: true };
}
// ────────────────────────────────────────────────────────────────────────

async function getProfileCommand(ctx) {
    const { sock, chatId, senderId, message } = ctx;
    const mentionedJids = ctx.mentionedJid || [];

    // ── Cooldown ──────────────────────────────────────────────────────
    const gate = canUse(senderId);
    if (!gate.allowed) {
        return sock.sendMessage(chatId, {
            text: `⏳ Please wait ${gate.wait}s before using ${ctx.prefix || '.'}getpp again.`,
        }, { quoted: message });
    }

    // ── Resolve target ────────────────────────────────────────────────
    let targetUser = null;

    if (message.message?.extendedTextMessage?.contextInfo?.participant) {
        targetUser = message.message.extendedTextMessage.contextInfo.participant;
    } else if (mentionedJids.length > 0) {
        targetUser = mentionedJids[0];
    } else {
        // Group with no mention, or private chat → get sender's own profile
        targetUser = senderId;
    }

    if (!targetUser) {
        return sock.sendMessage(chatId, {
            text:
                '❌ Reply to a user\'s message or mention them.\n\n' +
                'Usage:\n' +
                '• Reply to their message with .getpp\n' +
                '• .getpp @user\n' +
                '• In DM, just send .getpp\n' +
                '• In a group without mention, gets your own profile',
        }, { quoted: message });
    }

    try {
        await sock.sendMessage(chatId, { text: '🔄 Fetching profile picture...' }, { quoted: message });

        // ── Try to get a friendly display name ────────────────────────
        let userDisplay = targetUser.split('@')[0];
        try {
            const contact = sock.store?.contacts?.[targetUser];
            if (contact?.name) userDisplay = contact.name;
            else if (contact?.notify) userDisplay = contact.notify;
        } catch (_) { /* ignore */ }

        // ── Fetch profile picture ─────────────────────────────────────
        let profilePicUrl;
        try {
            profilePicUrl = await sock.profilePictureUrl(targetUser, 'image');
        } catch (e) {
            if (/not found|404/i.test(e.message) || e.data === 404) {
                return sock.sendMessage(chatId, {
                    text: `👤 @${userDisplay} does not have a profile picture set.`,
                    mentions: [targetUser],
                });
            }
            throw e;
        }

        if (!profilePicUrl) {
            return sock.sendMessage(chatId, {
                text: `👤 @${userDisplay} does not have a profile picture set.`,
                mentions: [targetUser],
            });
        }

        // ── Download and send ─────────────────────────────────────────
        const response = await axios({
            method: 'get',
            url: profilePicUrl,
            responseType: 'arraybuffer',
            timeout: 15000,
        });
        const imageBuffer = Buffer.from(response.data);

        await sock.sendMessage(chatId, {
            image: imageBuffer,
            caption: `Profile picture of @${targetUser.split('@')[0]}`,
            mentions: [targetUser],
            contextInfo: {
                forwardingScore: 1,
                isForwarded: true,
                forwardedNewsletterMessageInfo: {
                    newsletterJid: '120363406579591818@newsletter',
                    newsletterName: ' 𝐍𝐎𝐃𝐄 𝐌𝐃',
                    serverMessageId: -1,
                },
            },
        });
    } catch (error) {
        console.error('[getpp] error:', error.message);

        let msg = '❌ Failed to fetch profile picture.';
        if (/404|not found/i.test(error.message)) msg = '❌ User has no profile picture or the profile is private.';
        else if (/rate-overlimit/i.test(error.message)) msg = '❌ Rate limit exceeded. Try again later.';
        else if (/ECONNREFUSED|ECONNABORTED|ETIMEDOUT/i.test(error.message)) msg = '❌ Network error. Try again.';
        else if (/403/i.test(error.message)) msg = '❌ Access denied — profile picture is private.';

        await sock.sendMessage(chatId, { text: msg }, { quoted: message });
    }
}

module.exports = getProfileCommand;
module.exports.command = {
    name: 'getpp',
    aliases: ['profilepic', 'pfp'],
    match: 'exact',
    category: 'general',
    description: "Get a user's profile picture (anyone can use)",
    execute: getProfileCommand,
};