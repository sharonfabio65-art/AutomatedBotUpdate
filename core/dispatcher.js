// core/dispatcher.js
// Replaces the ~900-line `switch (true)` block that used to live in main.js.

const { checkPermissions } = require('./permissions');
const { showTypingAfterCommand } = require('../commands/autotyping');

function createDispatcher(registry) {
    const { byName } = registry;

    // Returns true if a command was found and handled (whether it succeeded,
    // was blocked by permissions, or threw) — false means "not a known command",
    // so the caller can fall through to default group behaviour (chatbot, tags, etc).
    async function dispatch(ctx) {
        if (!ctx.cmdName) return false;

        const cmd = byName.get(ctx.cmdName);
        if (!cmd) return false;

        const match = cmd.match || 'prefix';
        if (match === 'exact' && ctx.argsString) return false; // "exact" commands don't take trailing text
        if (cmd.requiresArgs && !ctx.argsString) return false;  // e.g. ".mention" alone should not fire

        const perm = await checkPermissions(cmd, ctx);
        if (!perm.allowed) {
            if (perm.reply) {
                await ctx.sock.sendMessage(ctx.chatId, { text: perm.reply, ...ctx.channelInfo }, { quoted: ctx.message });
            }
            return true;
        }

        try {
            await cmd.execute(ctx);
            if (cmd.showTypingAfter) await showTypingAfterCommand(ctx.sock, ctx.chatId);
        } catch (err) {
            console.error(`❌ Error running command ".${cmd.name}":`, err);
            await ctx.sock.sendMessage(ctx.chatId, { text: '❌ Failed to process command!', ...ctx.channelInfo }).catch(() => {});
        }
        return true;
    }

    return { dispatch };
}

module.exports = { createDispatcher };
