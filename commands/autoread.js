/**
 *  𝐍𝐎𝐃𝐄 𝐌𝐃 ✅ - Autoread (per-account)
 */

const fs = require('fs');
const path = require('path');
const isOwnerOrSudo = require('../lib/isOwner');
const { getPrefixFor } = require('../lib/prefix');

// ---------- helpers ----------
function getPhone(sock) {
    try {
        if (!sock?.user?.id) return null;
        return String(sock.user.id).split(':')[0].split('@')[0] || null;
    } catch { return null; }
}

function configPath(phone) {
    if (!phone) return path.join(__dirname, '../data/autoread.json');
    const dir = path.join(__dirname, '../data/accounts', phone);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'autoread.json');
}

function loadConfig(phone) {
    try {
        const p = configPath(phone);
        if (!fs.existsSync(p)) return { enabled: false };
        return JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
    } catch { return { enabled: false }; }
}

function saveConfig(phone, cfg) {
    try { fs.writeFileSync(configPath(phone), JSON.stringify(cfg, null, 2)); }
    catch (e) { console.error('[autoread] save:', e?.message); }
}

const chInfo = {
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

// ---------- command ----------
async function autoreadCommand(sock, chatId, message) {
    try {
        const phone = getPhone(sock);
        const senderId = message.key.participant || message.key.remoteJid;
        const isOwner = await isOwnerOrSudo(senderId, sock, chatId);

        if (!message.key.fromMe && !isOwner) {
            await sock.sendMessage(chatId,
                { text: '❌ Only the bot owner can use this command!', ...chInfo });
            return;
        }

        const args = (message.message?.conversation || message.message?.extendedTextMessage?.text || '')
            .trim().split(' ').slice(1);
        const p = getPrefixFor(sock);
        const config = loadConfig(phone);

        if (args.length > 0) {
            const action = args[0].toLowerCase();
            if (action === 'on' || action === 'enable') config.enabled = true;
            else if (action === 'off' || action === 'disable') config.enabled = false;
            else {
                await sock.sendMessage(chatId,
                    { text: `❌ Invalid option! Use: *${p}autoread on/off*`, ...chInfo });
                return;
            }
        } else {
            config.enabled = !config.enabled;
        }

        saveConfig(phone, config);

        await sock.sendMessage(chatId, {
            text: `✅ Auto-read *${config.enabled ? 'enabled' : 'disabled'}* for this account.`,
            ...chInfo
        });
    } catch (error) {
        console.error('[autoread] command:', error?.message);
        await sock.sendMessage(chatId,
            { text: '❌ Error processing command!', ...chInfo });
    }
}

// ---------- runtime helpers ----------
function isAutoreadEnabled(sock) {
    const phone = getPhone(sock);
    if (!phone) return false;
    try { return !!loadConfig(phone).enabled; }
    catch { return false; }
}

function isBotMentionedInMessage(message, botNumber) {
    if (!message.message) return false;
    const messageTypes = [
        'extendedTextMessage', 'imageMessage', 'videoMessage', 'stickerMessage',
        'documentMessage', 'audioMessage', 'contactMessage', 'locationMessage'
    ];
    for (const type of messageTypes) {
        if (message.message[type]?.contextInfo?.mentionedJid) {
            const mentionedJid = message.message[type].contextInfo.mentionedJid;
            if (mentionedJid.some(jid => jid === botNumber)) return true;
        }
    }
    const textContent =
        message.message.conversation ||
        message.message.extendedTextMessage?.text ||
        message.message.imageMessage?.caption ||
        message.message.videoMessage?.caption || '';
    if (textContent) {
        const botUsername = botNumber.split('@')[0];
        if (textContent.includes(`@${botUsername}`)) return true;
        const botNames = [global.botname?.toLowerCase(), 'bot', '𝐍𝐎𝐃𝐄 𝐌𝐃odet', ' 𝐍𝐎𝐃𝐄 𝐌𝐃 ✅'];
        const words = textContent.toLowerCase().split(/\s+/);
        if (botNames.some(name => words.includes(name))) return true;
    }
    return false;
}

async function handleAutoread(sock, message) {
    if (!isAutoreadEnabled(sock)) return false;

    try {
        const botNumber = sock.user.id.split(':')[0] + '@s.whatsapp.net';
        if (isBotMentionedInMessage(message, botNumber)) return false;

        const key = {
            remoteJid: message.key.remoteJid,
            id: message.key.id,
            participant: message.key.participant
        };
        await sock.readMessages([key]);
        return true;
    } catch (e) {
        console.error('[autoread] handle:', e?.message);
        return false;
    }
}

module.exports = {
    autoreadCommand,
    isAutoreadEnabled,
    isBotMentionedInMessage,
    handleAutoread
};
module.exports.command = {
    name: 'autoread',
    category: 'owner',
    ownerOnly: true,
    showTypingAfter: true,
    description: 'Toggle auto-marking messages as read (per-account)',
    execute: async (ctx) => {
        await autoreadCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};