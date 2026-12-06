// core/context.js
// Builds the single "ctx" object every command and event handler receives.
// This replaces the pile of local variables that used to be computed by hand
// inside main.js's handleMessages() for every single message.

const fs = require('fs');
const isAdmin = require('../lib/isAdmin');
const { isSudo } = require('../lib/index');
const isOwnerOrSudo = require('../lib/isOwner');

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

    const userMessage = (
        message.message?.conversation?.trim() ||
        message.message?.extendedTextMessage?.text?.trim() ||
        message.message?.imageMessage?.caption?.trim() ||
        message.message?.videoMessage?.caption?.trim() ||
        message.message?.buttonsResponseMessage?.selectedButtonId?.trim() ||
        ''
    ).toLowerCase().replace(/\.\s+/g, '.').trim();

    const rawText = message.message?.conversation?.trim() ||
        message.message?.extendedTextMessage?.text?.trim() ||
        message.message?.imageMessage?.caption?.trim() ||
        message.message?.videoMessage?.caption?.trim() ||
        '';

    const mentionedJid = message.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const quotedMessage = message.message?.extendedTextMessage?.contextInfo?.quotedMessage || null;

    // cmdName: the word right after the dot, e.g. ".ban @x" -> "ban"
    let cmdName = '';
    let argsString = '';     // lowercased, everything after the command word
    let rawArgsString = '';  // original casing, everything after the command word
    if (userMessage.startsWith('.')) {
        const firstSpace = userMessage.indexOf(' ');
        cmdName = (firstSpace === -1 ? userMessage.slice(1) : userMessage.slice(1, firstSpace));
        argsString = (firstSpace === -1 ? '' : userMessage.slice(firstSpace + 1).trim());

        // rawText may have different length/casing than userMessage (which is normalized),
        // so re-derive the raw remainder by stripping the same leading ".cmdName" length.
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
        userMessage,     // full lowercased message, e.g. ".ban @user"
        rawText,         // original-case full message
        cmdName,         // just "ban"
        argsString,      // lowercased remainder, e.g. "@user"
        rawArgsString,   // original-case remainder
        args,            // lowercased remainder split into words
        rawArgs,         // original-case remainder split into words
        mentionedJid,
        quotedMessage,
        channelInfo,
        getAdminStatus
    };
}

module.exports = { buildContext, channelInfo, readIsPublic };
