const isOwnerOrSudoFn = require('../lib/isOwner');

async function checkPermissions(cmd, ctx) {
    const { sock, chatId, message, isGroup, senderIsOwnerOrSudo, senderId } = ctx;

    // Fresh owner check — handles LIDs
    let freshOwner = false;
    try {
        const id = senderId || message?.key?.participant || message?.key?.remoteJid;
        if (id) freshOwner = await isOwnerOrSudoFn(id, sock, chatId);
    } catch (e) {
        console.error('[perm] owner check failed:', e?.message);
    }

    const isAuthorized = message.key.fromMe || senderIsOwnerOrSudo || freshOwner;

    if (cmd.groupOnly && !isGroup) {
        return { allowed: false, reply: cmd.groupOnlyMessage || 'This command can only be used in groups.' };
    }

    if (cmd.privateChatOwnerOnly && !isGroup) {
        if (!isAuthorized) {
            return { allowed: false, reply: cmd.privateChatOwnerOnlyMessage || `Only owner can use .${cmd.name} in private chat.` };
        }
    }

    if (cmd.ownerOnly) {
        if (!isAuthorized) {
            console.log('[perm-denied] ownerOnly:', { cmd: cmd.name, senderId, fromMe: message.key.fromMe, ctxOwner: senderIsOwnerOrSudo, freshOwner });
            return { allowed: false, reply: cmd.ownerOnlyMessage || '❌ This command is only available for the bot owner!' };
        }
    }

    if ((cmd.adminOnly || cmd.botAdminRequired) && isGroup) {
        const { isSenderAdmin, isBotAdmin } = await ctx.getAdminStatus();
        ctx.isSenderAdmin = isSenderAdmin;
        ctx.isBotAdmin = isBotAdmin;

        if (cmd.botAdminRequired && !isBotAdmin) {
            return { allowed: false, reply: cmd.botAdminRequiredMessage || 'Please make the bot an admin to use admin commands.' };
        }
        if (cmd.adminOnly && !isSenderAdmin && !isAuthorized) {
            return { allowed: false, reply: cmd.adminOnlyMessage || 'Sorry, only group admins can use this command.' };
        }
    }

    return { allowed: true };
}

module.exports = { checkPermissions };