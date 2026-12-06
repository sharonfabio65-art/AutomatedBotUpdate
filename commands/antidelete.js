const fs = require('fs');
const path = require('path');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { writeFile } = require('fs/promises');

const messageStore = new Map();
const TEMP_MEDIA_DIR = path.join(__dirname, '../tmp');

if (!fs.existsSync(TEMP_MEDIA_DIR)) {
    fs.mkdirSync(TEMP_MEDIA_DIR, { recursive: true });
}

// ---------- per-account config ----------
function getPhone(sock) {
    try {
        if (!sock?.user?.id) return null;
        return String(sock.user.id).split(':')[0].split('@')[0] || null;
    } catch { return null; }
}

function configPath(phone) {
    if (!phone) return path.join(__dirname, '../data/antidelete.json');
    const dir = path.join(__dirname, '../data/accounts', phone);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'antidelete.json');
}

function loadAntideleteConfig(phone) {
    try {
        const p = configPath(phone);
        if (!fs.existsSync(p)) return { enabled: false };
        return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch {
        return { enabled: false };
    }
}

function saveAntideleteConfig(phone, config) {
    try {
        fs.writeFileSync(configPath(phone), JSON.stringify(config, null, 2));
    } catch (err) {
        console.error('[antidelete] save error:', err?.message);
    }
}

// ---------- temp folder cleanup ----------
const getFolderSizeInMB = (folderPath) => {
    try {
        const files = fs.readdirSync(folderPath);
        let total = 0;
        for (const file of files) {
            const filePath = path.join(folderPath, file);
            if (fs.statSync(filePath).isFile()) total += fs.statSync(filePath).size;
        }
        return total / (1024 * 1024);
    } catch {
        return 0;
    }
};

const cleanTempFolderIfLarge = () => {
    try {
        if (getFolderSizeInMB(TEMP_MEDIA_DIR) > 200) {
            const files = fs.readdirSync(TEMP_MEDIA_DIR);
            for (const file of files) {
                try { fs.unlinkSync(path.join(TEMP_MEDIA_DIR, file)); } catch {}
            }
        }
    } catch (err) {
        console.error('Temp cleanup error:', err?.message);
    }
};

setInterval(cleanTempFolderIfLarge, 60 * 1000);

const isOwnerOrSudo = require('../lib/isOwner');
const { getPrefixFor } = require('../lib/prefix');

// ---------- command ----------
async function handleAntideleteCommand(sock, chatId, message, match) {
    const phone = getPhone(sock);
    const senderId = message.key.participant || message.key.remoteJid;
    const isOwner = await isOwnerOrSudo(senderId, sock, chatId);

    if (!message.key.fromMe && !isOwner) {
        return sock.sendMessage(chatId,
            { text: '*Only the bot owner can use this command.*' },
            { quoted: message });
    }

    const config = loadAntideleteConfig(phone);
    const p = getPrefixFor(sock);

    if (!match) {
        return sock.sendMessage(chatId, {
            text:
                `*ANTIDELETE*\n\n` +
                `Status: ${config.enabled ? '✅ Enabled' : '❌ Disabled'}\n` +
                `Scope: *this account only*\n\n` +
                `*${p}antidelete on* — enable\n` +
                `*${p}antidelete off* — disable`
        }, { quoted: message });
    }

    if (match === 'on') {
        config.enabled = true;
    } else if (match === 'off') {
        config.enabled = false;
    } else {
        return sock.sendMessage(chatId,
            { text: `Invalid command. Try \`${p}antidelete\` for help.` },
            { quoted: message });
    }

    saveAntideleteConfig(phone, config);
    return sock.sendMessage(chatId, {
        text: `*Antidelete ${match === 'on' ? 'Enabled' : 'Disabled'} for this account.*`
    }, { quoted: message });
}

// ---------- store incoming ----------
async function storeMessage(sock, message) {
    try {
        const phone = getPhone(sock);
        const config = loadAntideleteConfig(phone);
        if (!config.enabled) return;

        if (!message.key?.id) return;
        if (message.key.fromMe) return;

        const messageId = message.key.id;
        let content = '';
        let mediaType = '';
        let mediaPath = '';
        let isViewOnce = false;

        const sender = message.key.participant || message.key.remoteJid;

        const viewOnceContainer =
            message.message?.viewOnceMessageV2Extension?.message ||
            message.message?.viewOnceMessageV2?.message ||
            message.message?.viewOnceMessage?.message;

        const safeDownload = async (mediaMsg, ext, kind) => {
            try {
                const buffer = await downloadContentFromMessage(mediaMsg, kind);
                const p = path.join(TEMP_MEDIA_DIR, `${messageId}.${ext}`);
                await writeFile(p, buffer);
                return p;
            } catch (e) {
                console.error(`[antidelete] ${kind} download failed:`, e?.message);
                return '';
            }
        };

        if (viewOnceContainer) {
            if (viewOnceContainer.imageMessage) {
                mediaType = 'image';
                content = viewOnceContainer.imageMessage.caption || '';
                mediaPath = await safeDownload(viewOnceContainer.imageMessage, 'jpg', 'image');
                if (!mediaPath) mediaType = '';
                isViewOnce = true;
            } else if (viewOnceContainer.videoMessage) {
                mediaType = 'video';
                content = viewOnceContainer.videoMessage.caption || '';
                mediaPath = await safeDownload(viewOnceContainer.videoMessage, 'mp4', 'video');
                if (!mediaPath) mediaType = '';
                isViewOnce = true;
            }
        } else if (message.message?.conversation) {
            content = message.message.conversation;
        } else if (message.message?.extendedTextMessage?.text) {
            content = message.message.extendedTextMessage.text;
        } else if (message.message?.imageMessage) {
            mediaType = 'image';
            content = message.message.imageMessage.caption || '';
            mediaPath = await safeDownload(message.message.imageMessage, 'jpg', 'image');
            if (!mediaPath) mediaType = '';
        } else if (message.message?.stickerMessage) {
            mediaType = 'sticker';
            mediaPath = await safeDownload(message.message.stickerMessage, 'webp', 'sticker');
            if (!mediaPath) mediaType = '';
        } else if (message.message?.videoMessage) {
            mediaType = 'video';
            content = message.message.videoMessage.caption || '';
            mediaPath = await safeDownload(message.message.videoMessage, 'mp4', 'video');
            if (!mediaPath) mediaType = '';
        } else if (message.message?.audioMessage) {
            mediaType = 'audio';
            const mime = message.message.audioMessage.mimetype || '';
            const ext = mime.includes('mpeg') ? 'mp3' : (mime.includes('ogg') ? 'ogg' : 'mp3');
            mediaPath = await safeDownload(message.message.audioMessage, ext, 'audio');
            if (!mediaPath) mediaType = '';
        }

        messageStore.set(messageId, {
            content, mediaType, mediaPath, sender,
            phone,
            group: message.key.remoteJid.endsWith('@g.us') ? message.key.remoteJid : null,
            timestamp: new Date().toISOString()
        });

        if (isViewOnce && mediaType && fs.existsSync(mediaPath)) {
            try {
                const ownerNumber = sock.user.id.split(':')[0] + '@s.whatsapp.net';
                const senderName = sender.split('@')[0];
                const mediaOptions = {
                    caption: `*Anti-ViewOnce ${mediaType}*\nFrom: @${senderName}`,
                    mentions: [sender]
                };
                if (mediaType === 'image') {
                    await sock.sendMessage(ownerNumber, { image: { url: mediaPath }, ...mediaOptions });
                } else if (mediaType === 'video') {
                    await sock.sendMessage(ownerNumber, { video: { url: mediaPath }, ...mediaOptions });
                }
                try { fs.unlinkSync(mediaPath); } catch {}
            } catch {}
        }
    } catch (err) {
        console.error('[antidelete] storeMessage:', err?.message);
    }
}

// ---------- handle deletion ----------
async function handleMessageRevocation(sock, revocationMessage) {
    try {
        const phone = getPhone(sock);
        const config = loadAntideleteConfig(phone);
        if (!config.enabled) return;

        const messageId = revocationMessage.message.protocolMessage.key.id;
        const deletedBy = revocationMessage.participant || revocationMessage.key.participant || revocationMessage.key.remoteJid;
        const ownerNumber = sock.user.id.split(':')[0] + '@s.whatsapp.net';

        if (deletedBy.includes(sock.user.id) || deletedBy === ownerNumber) return;

        const original = messageStore.get(messageId);
        if (!original) return;

        if (original.phone && original.phone !== phone) return;

        const sender = original.sender;
        const senderName = sender.split('@')[0];
        const groupName = original.group ? (await sock.groupMetadata(original.group)).subject : '';

        const time = new Date().toLocaleString('en-US', {
            timeZone: 'Asia/Kolkata',
            hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit',
            day: '2-digit', month: '2-digit', year: 'numeric'
        });

        let text = `*🔰 ANTIDELETE REPORT 🔰*\n\n` +
            `*🗑️ Deleted By:* @${deletedBy.split('@')[0]}\n` +
            `*👤 Sender:* @${senderName}\n` +
            `*📱 Number:* ${sender}\n` +
            `*🕒 Time:* ${time}\n`;

        if (groupName) text += `*👥 Group:* ${groupName}\n`;
        if (original.content) text += `\n*💬 Deleted Message:*\n${original.content}`;

        await sock.sendMessage(ownerNumber, { text, mentions: [deletedBy, sender] });

        if (original.mediaType && fs.existsSync(original.mediaPath)) {
            const mediaOptions = {
                caption: `*Deleted ${original.mediaType}*\nFrom: @${senderName}`,
                mentions: [sender]
            };
            try {
                switch (original.mediaType) {
                    case 'image':
                        await sock.sendMessage(ownerNumber, { image: { url: original.mediaPath }, ...mediaOptions });
                        break;
                    case 'sticker':
                        await sock.sendMessage(ownerNumber, { sticker: { url: original.mediaPath }, ...mediaOptions });
                        break;
                    case 'video':
                        await sock.sendMessage(ownerNumber, { video: { url: original.mediaPath }, ...mediaOptions });
                        break;
                    case 'audio':
                        await sock.sendMessage(ownerNumber, {
                            audio: { url: original.mediaPath },
                            mimetype: 'audio/mpeg',
                            ptt: false,
                            ...mediaOptions
                        });
                        break;
                }
            } catch (err) {
                await sock.sendMessage(ownerNumber, { text: `⚠️ Error sending media: ${err.message}` });
            }
            try { fs.unlinkSync(original.mediaPath); } catch {}
        }

        messageStore.delete(messageId);
    } catch (err) {
        console.error('[antidelete] handleMessageRevocation:', err?.message);
    }
}

module.exports = { handleAntideleteCommand, handleMessageRevocation, storeMessage };
module.exports.command = {
    name: 'antidelete',
    category: 'owner',
    ownerOnly: true,
    description: 'Toggle anti-delete (per-account)',
    execute: async (ctx) => {
        await handleAntideleteCommand(ctx.sock, ctx.chatId, ctx.message, ctx.argsString);
    }
};