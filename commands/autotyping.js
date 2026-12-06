/**
 *  𝐍𝐎𝐃𝐄 𝐌𝐃 ✅ - Autotyping (per-account)
 */

const fs = require('fs');
const path = require('path');
const isOwnerOrSudo = require('../lib/isOwner');
const { getPrefixFor } = require('../lib/prefix');

function getPhone(sock) {
    try {
        if (!sock?.user?.id) return null;
        return String(sock.user.id).split(':')[0].split('@')[0] || null;
    } catch { return null; }
}

function configPath(phone) {
    if (!phone) return path.join(__dirname, '../data/autotyping.json');
    const dir = path.join(__dirname, '../data/accounts', phone);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'autotyping.json');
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
    catch (e) { console.error('[autotyping] save:', e?.message); }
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
async function autotypingCommand(sock, chatId, message) {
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
                    { text: `❌ Invalid option! Use: *${p}autotyping on/off*`, ...chInfo });
                return;
            }
        } else {
            config.enabled = !config.enabled;
        }

        saveConfig(phone, config);

        await sock.sendMessage(chatId, {
            text: `✅ Auto-typing *${config.enabled ? 'enabled' : 'disabled'}* for this account.`,
            ...chInfo
        });
    } catch (error) {
        console.error('[autotyping] command:', error?.message);
        await sock.sendMessage(chatId,
            { text: '❌ Error processing command!', ...chInfo });
    }
}

// ---------- runtime ----------
function isAutotypingEnabled(sock) {
    const phone = getPhone(sock);
    if (!phone) return false;
    try { return !!loadConfig(phone).enabled; }
    catch { return false; }
}

async function handleAutotypingForMessage(sock, chatId, userMessage) {
    if (!isAutotypingEnabled(sock)) return false;
    try {
        await sock.presenceSubscribe(chatId);
        await sock.sendPresenceUpdate('available', chatId);
        await new Promise(r => setTimeout(r, 500));
        await sock.sendPresenceUpdate('composing', chatId);
        const delay = Math.max(3000, Math.min(8000, userMessage.length * 150));
        await new Promise(r => setTimeout(r, delay));
        await sock.sendPresenceUpdate('composing', chatId);
        await new Promise(r => setTimeout(r, 1500));
        await sock.sendPresenceUpdate('paused', chatId);
        return true;
    } catch (e) {
        console.error('[autotyping] message typing:', e?.message);
        return false;
    }
}

async function handleAutotypingForCommand(sock, chatId) {
    if (!isAutotypingEnabled(sock)) return false;
    try {
        await sock.presenceSubscribe(chatId);
        await sock.sendPresenceUpdate('available', chatId);
        await new Promise(r => setTimeout(r, 500));
        await sock.sendPresenceUpdate('composing', chatId);
        await new Promise(r => setTimeout(r, 3000));
        await sock.sendPresenceUpdate('composing', chatId);
        await new Promise(r => setTimeout(r, 1500));
        await sock.sendPresenceUpdate('paused', chatId);
        return true;
    } catch (e) {
        console.error('[autotyping] command typing:', e?.message);
        return false;
    }
}

async function showTypingAfterCommand(sock, chatId) {
    if (!isAutotypingEnabled(sock)) return false;
    try {
        await sock.presenceSubscribe(chatId);
        await sock.sendPresenceUpdate('composing', chatId);
        await new Promise(r => setTimeout(r, 1000));
        await sock.sendPresenceUpdate('paused', chatId);
        return true;
    } catch (e) {
        console.error('[autotyping] post-command typing:', e?.message);
        return false;
    }
}

module.exports = {
    autotypingCommand,
    isAutotypingEnabled,
    handleAutotypingForMessage,
    handleAutotypingForCommand,
    showTypingAfterCommand
};
module.exports.command = {
    name: 'autotyping',
    category: 'owner',
    ownerOnly: true,
    showTypingAfter: true,
    description: 'Toggle fake typing indicator (per-account)',
    execute: async (ctx) => {
        await autotypingCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};