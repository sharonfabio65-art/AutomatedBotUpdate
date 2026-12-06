const fs = require('fs');
const path = require('path');
const isOwnerOrSudo = require('../lib/isOwner');
const { getPrefixFor } = require('../lib/prefix');

const channelInfo = {
    contextInfo: {
        forwardingScore: 1,
        isForwarded: true,
        forwardedNewsletterMessageInfo: {
            newsletterJid: '120363406579591818@newsletter',
            newsletterName: ' 𝐍𝐎𝐃𝐄 𝐌𝐃',
            serverMessageId: -1
        }
    }
};

// ---------- per-account config ----------
function getPhone(sock) {
    try {
        if (!sock?.user?.id) return null;
        return String(sock.user.id).split(':')[0].split('@')[0] || null;
    } catch { return null; }
}

function configPath(phone) {
    if (!phone) return path.join(__dirname, '../data/autoStatus.json');
    const dir = path.join(__dirname, '../data/accounts', phone);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'autoStatus.json');
}

function loadConfig(phone) {
    try {
        const p = configPath(phone);
        if (!fs.existsSync(p)) return { enabled: false, reactOn: false };
        const data = JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
        return { enabled: !!data.enabled, reactOn: !!data.reactOn };
    } catch { return { enabled: false, reactOn: false }; }
}

function saveConfig(phone, cfg) {
    try { fs.writeFileSync(configPath(phone), JSON.stringify(cfg, null, 2)); }
    catch (e) { console.error('[autostatus] save:', e?.message); }
}

// ---------- command ----------
async function autoStatusCommand(sock, chatId, msg, args) {
    try {
        const phone = getPhone(sock);
        const senderId = msg.key.participant || msg.key.remoteJid;
        const isOwner = await isOwnerOrSudo(senderId, sock, chatId);

        if (!msg.key.fromMe && !isOwner) {
            await sock.sendMessage(chatId,
                { text: '❌ Only the owner can use this command!', ...channelInfo });
            return;
        }

        const config = loadConfig(phone);
        const p = getPrefixFor(sock);
        const argList = Array.isArray(args) ? args : [];

        if (!argList.length) {
            const status = config.enabled ? 'enabled' : 'disabled';
            const reactStatus = config.reactOn ? 'enabled' : 'disabled';
            await sock.sendMessage(chatId, {
                text:
                    `🔄 *Auto Status* (this account)\n\n` +
                    `📱 Auto Status View: *${status}*\n` +
                    `💫 Status Reactions: *${reactStatus}*\n\n` +
                    `*Commands:*\n` +
                    `*${p}autostatus on/off* — toggle auto view\n` +
                    `*${p}autostatus react on/off* — toggle reactions`,
                ...channelInfo
            });
            return;
        }

        const command = argList[0].toLowerCase();

        if (command === 'on') {
            config.enabled = true;
            saveConfig(phone, config);
            await sock.sendMessage(chatId, {
                text: '✅ Auto status view *enabled* for this account.',
                ...channelInfo
            });
        } else if (command === 'off') {
            config.enabled = false;
            saveConfig(phone, config);
            await sock.sendMessage(chatId, {
                text: '❌ Auto status view *disabled* for this account.',
                ...channelInfo
            });
        } else if (command === 'react') {
            if (!argList[1]) {
                await sock.sendMessage(chatId,
                    { text: `Please specify on/off. Use: *${p}autostatus react on/off*`, ...channelInfo });
                return;
            }
            const rc = argList[1].toLowerCase();
            if (rc === 'on') {
                config.reactOn = true;
                saveConfig(phone, config);
                await sock.sendMessage(chatId, {
                    text: '💫 Status reactions *enabled* for this account.',
                    ...channelInfo
                });
            } else if (rc === 'off') {
                config.reactOn = false;
                saveConfig(phone, config);
                await sock.sendMessage(chatId, {
                    text: '❌ Status reactions *disabled* for this account.',
                    ...channelInfo
                });
            } else {
                await sock.sendMessage(chatId,
                    { text: `Invalid reaction option. Use: *${p}autostatus react on/off*`, ...channelInfo });
            }
        } else {
            await sock.sendMessage(chatId, {
                text:
                    `❌ Invalid command!\n\n` +
                    `*${p}autostatus on/off* — auto view\n` +
                    `*${p}autostatus react on/off* — reactions`,
                ...channelInfo
            });
        }
    } catch (error) {
        console.error('[autostatus] command:', error?.message);
        await sock.sendMessage(chatId,
            { text: '❌ Error: ' + error.message, ...channelInfo });
    }
}

// ---------- runtime helpers ----------
function isAutoStatusEnabled(sock) {
    const phone = getPhone(sock);
    if (!phone) return false;
    return !!loadConfig(phone).enabled;
}

function isStatusReactionEnabled(sock) {
    const phone = getPhone(sock);
    if (!phone) return false;
    return !!loadConfig(phone).reactOn;
}

async function reactToStatus(sock, statusKey) {
    try {
        if (!isStatusReactionEnabled(sock)) return;

        await sock.relayMessage(
            'status@broadcast',
            {
                reactionMessage: {
                    key: {
                        remoteJid: 'status@broadcast',
                        id: statusKey.id,
                        participant: statusKey.participant || statusKey.remoteJid,
                        fromMe: false
                    },
                    text: '💚'
                }
            },
            {
                messageId: statusKey.id,
                statusJidList: [statusKey.remoteJid, statusKey.participant || statusKey.remoteJid]
            }
        );
    } catch (error) {
        console.error('[autostatus] react:', error.message);
    }
}

async function handleStatusUpdate(sock, status) {
    try {
        if (!isAutoStatusEnabled(sock)) return;
        await new Promise(r => setTimeout(r, 1000));

        const handleOne = async (key) => {
            try {
                await sock.readMessages([key]);
                await reactToStatus(sock, key);
            } catch (err) {
                if (err.message?.includes('rate-overlimit')) {
                    await new Promise(r => setTimeout(r, 2000));
                    await sock.readMessages([key]).catch(() => {});
                } else {
                    throw err;
                }
            }
        };

        if (status.messages && status.messages.length > 0) {
            const msg = status.messages[0];
            if (msg.key && msg.key.remoteJid === 'status@broadcast') {
                await handleOne(msg.key);
                return;
            }
        }
        if (status.key && status.key.remoteJid === 'status@broadcast') {
            await handleOne(status.key);
            return;
        }
        if (status.reaction && status.reaction.key.remoteJid === 'status@broadcast') {
            await handleOne(status.reaction.key);
            return;
        }
    } catch (error) {
        console.error('[autostatus] update:', error.message);
    }
}

module.exports = { autoStatusCommand, handleStatusUpdate };
module.exports.command = {
    name: 'autostatus',
    category: 'owner',
    ownerOnly: true,
    description: 'Toggle auto-viewing of statuses (per-account)',
    execute: async (ctx) => {
        await autoStatusCommand(ctx.sock, ctx.chatId, ctx.message, ctx.args);
    }
};