const { isSudo } = require('../lib/index');

async function checkPermissions(cmd, ctx) {
    const { sock, chatId, message, isGroup, senderIsSudo, senderIsOwnerOrSudo, senderId } = ctx;

    // Fresh sudo check — passes message so isSudo can inspect all JID forms
    let freshSudo = false;
    try {
        const id = senderId || message?.key?.participant || message?.key?.remoteJid;
        if (id) freshSudo = await isSudo(id, message);
    } catch (e) {
        console.error('[perm] sudo check failed:', e?.message);
    }

    const isAuthorized =
        message.key.fromMe ||
        senderIsOwnerOrSudo ||
        senderIsSudo ||
        freshSudo;

    const debugDeny = (reason) => {
        console.log('[perm-debug] DENIED:', {
            cmd: cmd.name, reason, senderId,
            fromMe: message.key.fromMe,
            ctxSudo: senderIsSudo,
            freshSudo,
            ownerOrSudo: senderIsOwnerOrSudo,
        });
    };

    if (cmd.groupOnly && !isGroup) {
        return { allowed: false, reply: cmd.groupOnlyMessage || 'This command can only be used in groups.' };
    }

    if (cmd.privateChatOwnerOnly && !isGroup) {
        if (!isAuthorized) {
            debugDeny('privateChatOwnerOnly');
            return { allowed: false, reply: cmd.privateChatOwnerOnlyMessage || `Only owner/sudo can use .${cmd.name} in private chat.` };
        }
    }

    if (cmd.ownerOnly) {
        if (!isAuthorized) {
            debugDeny('ownerOnly');
            return { allowed: false, reply: cmd.ownerOnlyMessage || '❌ This command is only available for the owner or sudo!' };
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
            debugDeny('adminOnly');
            return { allowed: false, reply: cmd.adminOnlyMessage || 'Sorry, only group admins can use this command.' };
        }
    }

    return { allowed: true };
}

module.exports = { checkPermissions };