// core/context.js
// Builds the "ctx" object every command and event handler receives.

const fs = require('fs');
const path = require('path');
const isAdmin = require('../lib/isAdmin');
const isOwnerOrSudo = require('../lib/isOwner');
const { getPrefixFor } = require('../lib/prefix');

const channelInfo = {
    contextInfo: {
        forwardingScore: 1,
        isForwarded: true,
        forwardedNewsletterMessageInfo: {
            newsletterJid: '120363406579591818@newsletter',
            newsletterName: '𝐂𝐘𝐏𝐇𝐄𝐑 𝐍𝐎𝐃𝐄 𝐌𝐃✅',
            serverMessageId: -1
        }
    }
};

// ---------- per-account mode ----------
function getPhone(sock) {
    try {
        if (!sock?.user?.id) return null;
        return String(sock.user.id).split(':')[0].split('@')[0] || null;
    } catch { return null; }
}

function modePath(phone) {
    if (!phone) return path.join(__dirname, '../data/mode.json');
    const dir = path.join(__dirname, '../data/accounts', phone);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'mode.json');
}

function readIsPublic(sock) {
    try {
        const phone = getPhone(sock);
        if (!phone) return true;
        const p = modePath(phone);
        if (!fs.existsSync(p)) return true;
        const d = JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
        return typeof d.isPublic === 'boolean' ? d.isPublic : true;
    } catch { return true; }
}

// ---------- build context ----------
async function buildContext(sock, message) {
    const chatId = message.key.remoteJid;
    const senderId = message.key.participant || message.key.remoteJid;
    const isGroup = chatId.endsWith('@g.us');

    const senderIsOwnerOrSudo = await isOwnerOrSudo(senderId, sock, chatId);
    const isOwnerOrSudoCheck = message.key.fromMe || senderIsOwnerOrSudo;

    const prefix = getPrefixFor(sock);
    const prefixRegex = new RegExp(
        prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+',
        'g'
    );

    const userMessage = (
        message.message?.conversation?.trim() ||
        message.message?.extendedTextMessage?.text?.trim() ||
        message.message?.imageMessage?.caption?.trim() ||
        message.message?.videoMessage?.caption?.trim() ||
        message.message?.buttonsResponseMessage?.selectedButtonId?.trim() ||
        ''
    ).toLowerCase().replace(prefixRegex, prefix).trim();

    const rawText =
        message.message?.conversation?.trim() ||
        message.message?.extendedTextMessage?.text?.trim() ||
        message.message?.imageMessage?.caption?.trim() ||
        message.message?.videoMessage?.caption?.trim() ||
        '';

    const mentionedJid = message.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const quotedMessage = message.message?.extendedTextMessage?.contextInfo?.quotedMessage || null;

    let cmdName = '';
    let argsString = '';
    let rawArgsString = '';
    if (userMessage.startsWith(prefix)) {
        const firstSpace = userMessage.indexOf(' ');
        cmdName = firstSpace === -1
            ? userMessage.slice(prefix.length)
            : userMessage.slice(prefix.length, firstSpace);
        argsString = firstSpace === -1 ? '' : userMessage.slice(firstSpace + 1).trim();

        const rawFirstSpace = rawText.indexOf(' ');
        rawArgsString = rawFirstSpace === -1 ? '' : rawText.slice(rawFirstSpace + 1).trim();
    }
    const args = argsString ? argsString.split(/\s+/) : [];
    const rawArgs = rawArgsString ? rawArgsString.split(/\s+/) : [];

    let adminStatusCache = null;
    async function getAdminStatus() {
        if (!isGroup) return { isSenderAdmin: false, isBotAdmin: false };
        if (!adminStatusCache) adminStatusCache = await isAdmin(sock, chatId, senderId);
        return adminStatusCache;
    }

    return {
        sock,
        message,
        chatId,
        senderId,
        isGroup,
        senderIsSudo: false,              // sudo removed — kept so old code doesn't crash
        senderIsOwnerOrSudo,
        isOwnerOrSudoCheck,
        isPublic: readIsPublic(sock),     // ← reads per-account mode.json
        userMessage,
        rawText,
        cmdName,
        argsString,
        rawArgsString,
        args,
        rawArgs,
        mentionedJid,
        quotedMessage,
        channelInfo,
        getAdminStatus
    };
}

module.exports = { buildContext, channelInfo, readIsPublic, getPhone, modePath };