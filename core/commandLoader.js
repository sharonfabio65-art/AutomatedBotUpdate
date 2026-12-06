// core/commandLoader.js
//
// Scans every file in commands/, and picks up whatever it finds exported as
// `.command` (one command) or `.commands` (an array — for files that handle a
// whole family of related trigger words, like textmaker.js or misc.js).
//
// This is the whole point of the new setup: to add a command, drop a file in
// commands/ that exports one of these shapes. Nothing else needs to change.
//
// Command descriptor shape:
// {
//   name: 'ping',              // required, no leading dot
//   aliases: ['pingme'],       // optional, other trigger words (no leading dot)
//   match: 'prefix' | 'exact', // default 'prefix' — 'exact' only fires with no extra text
//   requiresArgs: true,        // default false — if true, bare ".name" with nothing after it does not match
//   category: 'general',       // for the auto-generated help menu
//   description: '...',        // shown in help menu
//   hidden: false,             // true = exists but not listed in help
//   groupOnly: false,
//   adminOnly: false,          // sender must be a group admin (or the bot itself / fromMe)
//   ownerOnly: false,          // sender must be bot owner or sudo
//   botAdminRequired: false,   // the bot account itself must be a group admin
//   privateChatOwnerOnly: false, // in DMs, only owner/sudo may run it
//   execute: async (ctx) => {}
// }

const fs = require('fs');
const path = require('path');

function validate(cmd, file) {
    if (!cmd || typeof cmd !== 'object') throw new Error(`${file}: command export is not an object`);
    if (!cmd.name) throw new Error(`${file}: command is missing "name"`);
    if (typeof cmd.execute !== 'function') throw new Error(`${file}: command "${cmd.name}" is missing an execute(ctx) function`);
    return cmd;
}

function loadCommands(commandsDir = path.join(__dirname, '..', 'commands')) {
    const byName = new Map();   // name (no dot) -> command descriptor
    const all = [];             // every descriptor, for help/listing
    const errors = [];

    const files = fs.readdirSync(commandsDir).filter(f => f.endsWith('.js'));

    for (const file of files) {
        let mod;
        try {
            mod = require(path.join(commandsDir, file));
        } catch (err) {
            errors.push({ file, error: err });
            continue;
        }

        const descriptors = [];
        if (mod && mod.command) descriptors.push(mod.command);
        if (mod && Array.isArray(mod.commands)) descriptors.push(...mod.commands);

        for (const cmd of descriptors) {
            try {
                validate(cmd, file);
            } catch (err) {
                errors.push({ file, error: err });
                continue;
            }
            cmd.sourceFile = file;
            if (byName.has(cmd.name)) {
                errors.push({ file, error: new Error(`duplicate command name "${cmd.name}" (already registered from ${byName.get(cmd.name).sourceFile})`) });
                continue;
            }
            byName.set(cmd.name, cmd);
            all.push(cmd);
            for (const alias of (cmd.aliases || [])) {
                if (byName.has(alias)) {
                    errors.push({ file, error: new Error(`alias "${alias}" of "${cmd.name}" collides with an existing command/alias`) });
                    continue;
                }
                byName.set(alias, cmd);
            }
        }
    }

    if (errors.length) {
        console.warn(`⚠️  commandLoader: ${errors.length} command file(s) had problems:`);
        for (const e of errors) console.warn(`   - ${e.file}: ${e.error.message}`);
    }

    console.log(`✅ Loaded ${all.length} commands (${byName.size} names/aliases) from ${files.length} files`);

    return { byName, all, errors };
}

module.exports = { loadCommands };
