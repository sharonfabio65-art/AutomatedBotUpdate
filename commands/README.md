# Adding a command

Every file in this folder is auto-loaded at startup by `core/commandLoader.js`.
To add a command, **create one file here and nothing else needs to change** —
no editing `main.js`, no editing a switch statement, no editing `help.js`.

## Minimal example

```js
// commands/addgroup.js
async function addGroupCommand(sock, chatId, message) {
    await sock.sendMessage(chatId, { text: 'Hello from the new command!' }, { quoted: message });
}

module.exports = addGroupCommand;

module.exports.command = {
    name: 'addgroup',        // triggered as ".addgroup"
    aliases: ['ag'],         // optional: ".ag" triggers it too
    category: 'general',     // used for grouping in the help menu
    description: 'Example command',
    execute: async (ctx) => {
        await addGroupCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};
```

Drop that file in `commands/`, restart the bot, done. You'll see it counted in the
startup log: `✅ Loaded N commands (...)`.

## The `ctx` object

Every `execute(ctx)` receives one object with everything you'd normally need —
see `core/context.js` for the full list, but the common ones are:

| field | meaning |
|---|---|
| `ctx.sock` | the Baileys socket |
| `ctx.message` | the raw message object |
| `ctx.chatId` / `ctx.senderId` | who/where |
| `ctx.isGroup` | true/false |
| `ctx.args` | words after the command, lowercased, as an array |
| `ctx.argsString` | same thing, as one lowercased string |
| `ctx.rawArgs` / `ctx.rawArgsString` | same, but original casing preserved |
| `ctx.mentionedJid` | array of @mentioned users |
| `ctx.quotedMessage` | the replied-to message, if any |
| `ctx.channelInfo` | the forwarded-channel footer object used in sendMessage calls |
| `ctx.getAdminStatus()` | `async () => ({ isSenderAdmin, isBotAdmin })` — only call this if you actually need it, it hits the network |

## Descriptor flags (all optional)

| flag | effect |
|---|---|
| `match: 'exact'` | command only fires with **no** trailing text (default: fires with or without trailing text) |
| `requiresArgs: true` | command only fires **with** trailing text (e.g. bare `.mention` does nothing) |
| `groupOnly: true` | blocked in DMs |
| `adminOnly: true` | sender must be a group admin (bot owner always passes) |
| `botAdminRequired: true` | the bot account itself must be a group admin |
| `ownerOnly: true` | sender must be the bot owner or a sudo user |
| `privateChatOwnerOnly: true` | in DMs specifically, only owner/sudo may run it |
| `hidden: true` | don't list it in `.help` |
| `showTypingAfter: true` | show the "typing…" indicator after running (matches a handful of commands that did this originally) |

Permission checks run automatically before `execute()` — you don't need to
check `ctx.isGroup` or admin status yourself unless your command needs extra,
custom logic.

## One file, many related commands

If a file handles a whole family of commands (like `textmaker.js`'s 18 text
styles, or `misc.js`'s image filters), export `module.exports.commands` as an
**array** of descriptors instead of a single `module.exports.command`. See
`textmaker.js`, `misc.js`, `anime.js`, or `pies.js` for examples — this is the
pattern to copy when you're adding a group of similar commands rather than a
single new one.

## What changed vs. the old setup

Previously, adding a command meant touching `main.js` in three places
(`require(...)` at the top, a new `case` in a ~900-line switch, and the admin/owner
permission arrays) plus manually editing `help.js`. All of that is now handled
by `core/commandLoader.js` (scans this folder) and `core/dispatcher.js`
(matches the typed command to a descriptor and runs the permission checks
declared on it). Your original command *logic* was not touched — every
existing file just got one small export added at the bottom.
