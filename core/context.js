const fs = require('fs');
const isAdmin = require('../lib/isAdmin');
const { isSudo } = require('../lib/index');
const isOwnerOrSudo = require('../lib/isOwner');
const { getPrefix } = require('../lib/prefix');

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

function readIsPublic() {
    let isPublic = true;
    try {
        const data = JSON.parse(fs.readFileSync('./data/messageCount.json'));
        if (typeof data.isPublic === 'boolean') isPublic = data.isPublic;
    } catch (error) {
        console.error('Error checking access mode:', error);
    }
    return isPublic;
}

async function buildContext(sock, message) {
    const chatId = message.key.remoteJid;
    const senderId = message.key.participant || message.key.remoteJid;
    const isGroup = chatId.endsWith('@g.us');

    const senderIsSudo = await isSudo(senderId);
    const senderIsOwnerOrSudo = await isOwnerOrSudo(senderId, sock, chatId);
    const isOwnerOrSudoCheck = message.key.fromMe || senderIsOwnerOrSudo;

    const prefix = getPrefix();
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

    const rawText = message.message?.conversation?.trim() ||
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
        cmdName = (firstSpace === -1
            ? userMessage.slice(prefix.length)
            : userMessage.slice(prefix.length, firstSpace));
        argsString = (firstSpace === -1 ? '' : userMessage.slice(firstSpace + 1).trim());

        const rawFirstSpace = rawText.indexOf(' ');
        rawArgsString = (rawFirstSpace === -1 ? '' : rawText.slice(rawFirstSpace + 1).trim());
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
        senderIsSudo,
        senderIsOwnerOrSudo,
        isOwnerOrSudoCheck,
        isPublic: readIsPublic(),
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

module.exports = { buildContext, channelInfo, readIsPublic };