// core/permissions.js
// Replaces the old `adminCommands` / `ownerCommands` arrays in main.js.
// A command file just declares flags (adminOnly, ownerOnly, groupOnly, botAdminRequired,
// privateChatOwnerOnly) and this runs the same checks main.js used to do by hand.

async function checkPermissions(cmd, ctx) {
    const { sock, chatId, message, isGroup, senderIsSudo, senderIsOwnerOrSudo } = ctx;

    if (cmd.groupOnly && !isGroup) {
        return { allowed: false, reply: cmd.groupOnlyMessage || 'This command can only be used in groups.' };
    }

    // Commands like .ban/.unban: usable in DM only by owner/sudo (group behaviour is handled by adminOnly below)
    if (cmd.privateChatOwnerOnly && !isGroup) {
        if (!message.key.fromMe && !senderIsSudo) {
            return { allowed: false, reply: cmd.privateChatOwnerOnlyMessage || `Only owner/sudo can use .${cmd.name} in private chat.` };
        }
    }

    if (cmd.ownerOnly) {
        if (!message.key.fromMe && !senderIsOwnerOrSudo) {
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
        if (cmd.adminOnly && !isSenderAdmin && !message.key.fromMe) {
            return { allowed: false, reply: cmd.adminOnlyMessage || 'Sorry, only group admins can use this command.' };
        }
    }

    return { allowed: true };
}

module.exports = { checkPermissions };
