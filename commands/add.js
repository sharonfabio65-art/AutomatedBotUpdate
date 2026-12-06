async function addCommand(sock, chatId, message, args) {
    // Groups only
    if (!chatId.endsWith('@g.us')) {
        return sock.sendMessage(chatId,
            { text: '❌ This command only works in groups.' },
            { quoted: message });
    }

    // Parse input
    const raw = String(args || '').trim();
    if (!raw) {
        return sock.sendMessage(chatId, {
            text: '❌ Usage: *.add <number>*\n' +
                  'Example: .add 254739006966\n' +
                  'Multiple: .add 254739006966, 254712345678, 254798765432'
        }, { quoted: message });
    }

    const numbers = raw
        .split(/[\s,;]+/)
        .map(n => n.replace(/[^0-9]/g, ''))
        .filter(n => n.length >= 7 && n.length <= 15);

    if (!numbers.length) {
        return sock.sendMessage(chatId,
            { text: '❌ No valid phone numbers found (7–15 digits each).' },
            { quoted: message });
    }

    const unique = [...new Set(numbers)];

    // Check who's already in the group
    let existingSet = new Set();
    let groupMeta = null;
    try {
        groupMeta = await sock.groupMetadata(chatId);
        for (const p of groupMeta.participants || []) {
            const pid = (p.id || '').split('@')[0].split(':')[0];
            const ppn = (p.phoneNumber || '').split('@')[0].split(':')[0];
            if (pid) existingSet.add(pid);
            if (ppn) existingSet.add(ppn);
        }
    } catch (e) {
        console.error('[add] metadata failed:', e?.message);
    }

    const alreadyIn = unique.filter(n => existingSet.has(n));
    const toAdd = unique.filter(n => !existingSet.has(n));

    if (!toAdd.length) {
        return sock.sendMessage(chatId, {
            text: `⚠️ All provided numbers are already in this group:\n` +
                  alreadyIn.map(n => `• ${n}`).join('\n')
        }, { quoted: message });
    }

    // Attempt to add in chunks
    const added = [];
    const privacyBlocked = [];
    const notOnWA = [];
    const failed = [];

    const CHUNK = 5;
    for (let i = 0; i < toAdd.length; i += CHUNK) {
        const chunk = toAdd.slice(i, i + CHUNK);
        const jids = chunk.map(n => n + '@s.whatsapp.net');
        try {
            const result = await sock.groupParticipantsUpdate(chatId, jids, 'add');
            for (let j = 0; j < result.length; j++) {
                const r = result[j];
                const num = chunk[j];
                const status = String(r?.status ?? '');
                if (status === '200') added.push(num);
                else if (status === '403') privacyBlocked.push(num);
                else if (status === '408') notOnWA.push(num);
                else failed.push({ num, status });
            }
        } catch (e) {
            console.error('[add] chunk failed:', e?.message);
            for (const num of chunk) failed.push({ num, status: 'error' });
        }
        if (i + CHUNK < toAdd.length) await new Promise(r => setTimeout(r, 800));
    }

    // Fetch invite link if any privacy-blocked
    let inviteLink = null;
    if (privacyBlocked.length) {
        try {
            const code = await sock.groupInviteCode(chatId);
            inviteLink = `https://chat.whatsapp.com/${code}`;
        } catch (e) {
            console.error('[add] invite code failed:', e?.message);
        }
    }

    // Auto-DM invite to each privacy-blocked number
    const dmSent = [];
    const dmFailed = [];
    if (inviteLink && privacyBlocked.length) {
        const groupName = groupMeta?.subject || 'the group';
        for (const num of privacyBlocked) {
            const jid = num + '@s.whatsapp.net';
            try {
                await sock.sendMessage(jid, {
                    text:
                        `👋 Hi! You were invited to join *${groupName}*.\n\n` +
                        `Your privacy settings don't allow auto-add, so please click this link to join:\n\n` +
                        `${inviteLink}`
                });
                dmSent.push(num);
                await new Promise(r => setTimeout(r, 500));
            } catch (e) {
                console.error(`[add] DM to ${num} failed:`, e?.message);
                dmFailed.push(num);
            }
        }
    }

    // Build summary
    const lines = [];
    if (added.length) {
        lines.push(`✅ *Added (${added.length}):*`);
        lines.push(added.map(n => `  • +${n}`).join('\n'));
    }
    if (dmSent.length) {
        lines.push('');
        lines.push(`📩 *Invite sent via DM (${dmSent.length}):*`);
        lines.push(dmSent.map(n => `  • +${n}`).join('\n'));
    }
    if (dmFailed.length) {
        lines.push('');
        lines.push(`⚠️ *Could not DM invite (${dmFailed.length}):*`);
        lines.push(dmFailed.map(n => `  • +${n}`).join('\n'));
        if (inviteLink) {
            lines.push('');
            lines.push(`🔗 Send manually: ${inviteLink}`);
        }
    }
    if (notOnWA.length) {
        lines.push('');
        lines.push(`❌ *Not on WhatsApp (${notOnWA.length}):*`);
        lines.push(notOnWA.map(n => `  • +${n}`).join('\n'));
    }
    if (failed.length) {
        lines.push('');
        lines.push(`❌ *Failed (${failed.length}):*`);
        lines.push(failed.map(f => `  • +${f.num} (${f.status})`).join('\n'));
    }
    if (alreadyIn.length) {
        lines.push('');
        lines.push(`ℹ️ *Already in group:* ${alreadyIn.map(n => `+${n}`).join(', ')}`);
    }

    const mentions = toAdd.map(n => n + '@s.whatsapp.net');

    try {
        await sock.sendMessage(chatId, {
            text: lines.join('\n'),
            mentions
        }, { quoted: message });
    } catch (e) {
        await sock.sendMessage(chatId,
            { text: lines.join('\n') },
            { quoted: message });
    }
}

module.exports = addCommand;
module.exports.command = {
    name: 'add',
    category: 'admin',
    groupOnly: true,
    description: 'Add one or more phone numbers to the group (auto-DMs invite on privacy block)',
    execute: async (ctx) => {
        await addCommand(ctx.sock, ctx.chatId, ctx.message, ctx.argsString);
    }
};