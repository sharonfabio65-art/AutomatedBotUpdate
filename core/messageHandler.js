// core/messageHandler.js
const fs = require('fs');
const { isBanned } = require('../lib/isBanned');
const { isSudo } = require('../lib/index');
const isOwnerOrSudo = require('../lib/isOwner');
const isAdmin = require('../lib/isAdmin');
const { Antilink } = require('../lib/antilink');
const { getPrefixFor } = require('../lib/prefix');

const { buildContext, channelInfo } = require('./context');
const { loadCommands } = require('./commandLoader');
const { createDispatcher } = require('./dispatcher');

const { handleAutoread } = require('../commands/autoread');
const { handleMessageRevocation, storeMessage } = require('../commands/antidelete');
const { handleTicTacToeMove } = require('../commands/tictactoe');
const { handleBadwordDetection } = require('../lib/antibadword');
const { readState: readPmBlockerState } = require('../commands/pmblocker');
const { handleAutotypingForMessage } = require('../commands/autotyping');
const { handleTagDetection } = require('../commands/antitag');
const { handleMentionDetection } = require('../commands/mention');
const { handleChatbotResponse } = require('../commands/chatbot');
const { handlePromotionEvent } = require('../commands/promote');
const { handleDemotionEvent } = require('../commands/demote');
const { handleJoinEvent } = require('../commands/welcome');
const { handleLeaveEvent } = require('../commands/goodbye');
const ownerCommand = require('../commands/owner');
const { incrementMessageCount } = require('../commands/topmembers');

global.packname = require('../settings').packname;
global.author = require('../settings').author;
global.channelLink = 'https://whatsapp.com/channel/0029Vb7EA8S2kNFvvdVZA60Y';
global.ytch = ' 𝐍𝐎𝐃𝐄 𝐌𝐃';

const registry = loadCommands();
const dispatcher = createDispatcher(registry);

async function handleMessages(sock, messageUpdate, printLog) {
    let chatId;
    try {
        const { messages, type } = messageUpdate;
        if (type !== 'notify') return;

        const message = messages[0];
        if (!message?.message) return;

        await handleAutoread(sock, message);

        if (message.message) {
            storeMessage(sock, message);
        }

        if (message.message?.protocolMessage?.type === 0) {
            await handleMessageRevocation(sock, message);
            return;
        }

        chatId = message.key.remoteJid;
        const senderId = message.key.participant || message.key.remoteJid;
        const isGroup = chatId.endsWith('@g.us');
        const senderIsSudo = await isSudo(senderId);
        const senderIsOwnerOrSudo = await isOwnerOrSudo(senderId, sock, chatId);

        // Button responses
        if (message.message?.buttonsResponseMessage) {
            const buttonId = message.message.buttonsResponseMessage.selectedButtonId;
            if (buttonId === 'channel') {
                await sock.sendMessage(chatId, { text: '📢 *Join our Channel:*\nhttps://whatsapp.com/channel/0029Vb7EA8S2kNFvvdVZA60Y' }, { quoted: message });
                return;
            } else if (buttonId === 'owner') {
                await ownerCommand(sock, chatId);
                return;
            } else if (buttonId === 'support') {
                await sock.sendMessage(chatId, { text: `🔗 *Support*\n\nhttps://whatsapp.com/channel/0029Vb7EA8S2kNFvvdVZA60Y` }, { quoted: message });
                return;
            }
        }

        const ctx = await buildContext(sock, message);
        const { userMessage, rawText } = ctx;

        const prefix = getPrefixFor(sock);

        if (userMessage.startsWith(prefix)) {
            console.log(`📝 Command used in ${isGroup ? 'group' : 'private'}: ${userMessage}`);
        }

        const isPublic = ctx.isPublic;
        // SUDO FIX: combine ctx check with direct sudo detection + fromMe
        const isOwnerOrSudoCheck =
            ctx.isOwnerOrSudoCheck ||
            senderIsSudo ||
            senderIsOwnerOrSudo ||
            message.key.fromMe;

        if (isBanned(senderId) && !userMessage.startsWith(prefix + 'unban')) {
            if (Math.random() < 0.1) {
                await sock.sendMessage(chatId, { text: '❌ You are banned from using the bot. Contact an admin to get unbanned.', ...channelInfo });
            }
            return;
        }

        if (/^[1-9]$/.test(userMessage) || userMessage.toLowerCase() === 'surrender') {
            await handleTicTacToeMove(sock, chatId, senderId, userMessage);
            return;
        }

        if (!message.key.fromMe) {
            incrementMessageCount(chatId, senderId);
        }

        if (isGroup) {
            if (userMessage) {
                await handleBadwordDetection(sock, chatId, message, userMessage, senderId);
            }
            await Antilink(message, sock);
        }

        // PM blocker — sudo/owner bypass
        if (!isGroup && !message.key.fromMe && !senderIsSudo && !senderIsOwnerOrSudo) {
            try {
                const pmState = readPmBlockerState(sock);
                if (pmState.enabled) {
                    await sock.sendMessage(chatId, { text: pmState.message || 'Private messages are blocked. Please contact the owner in groups only.' });
                    await new Promise(r => setTimeout(r, 1500));
                    try { await sock.updateBlockStatus(chatId, 'block'); } catch (e) { }
                    return;
                }
            } catch (e) { }
        }

        if (!userMessage.startsWith(prefix)) {
            await handleAutotypingForMessage(sock, chatId, userMessage);
            if (isGroup) {
                await handleTagDetection(sock, chatId, message, senderId);
                await handleMentionDetection(sock, chatId, message);
                if (isPublic || isOwnerOrSudoCheck) {
                    await handleChatbotResponse(sock, chatId, message, userMessage, senderId);
                }
            }
            return;
        }

        // PRIVATE MODE GATE — sudo/owner bypass
        if (!isPublic && !isOwnerOrSudoCheck) {
            return;
        }

        const handled = await dispatcher.dispatch(ctx);

        if (!handled && isGroup) {
            if (userMessage) {
                await handleChatbotResponse(sock, chatId, message, userMessage, senderId);
            }
            await handleTagDetection(sock, chatId, message, senderId);
            await handleMentionDetection(sock, chatId, message);
        }
    } catch (error) {
        console.error('❌ Error in message handler:', error.message);
        if (chatId) {
            await sock.sendMessage(chatId, { text: '❌ Failed to process command!', ...channelInfo });
        }
    }
}

async function handleGroupParticipantUpdate(sock, update) {
    try {
        const { id, participants, action, author } = update;
        if (!id.endsWith('@g.us')) return;

        // Per-account mode
        let isPublic = true;
        try {
            const phone = sock?.user?.id ? String(sock.user.id).split(':')[0].split('@')[0] : null;
            if (phone) {
                const mp = require('path').join(__dirname, '../data/accounts', phone, 'mode.json');
                if (fs.existsSync(mp)) {
                    const d = JSON.parse(fs.readFileSync(mp, 'utf8') || '{}');
                    if (typeof d.isPublic === 'boolean') isPublic = d.isPublic;
                }
            }
        } catch (e) { }

        if (action === 'promote') {
            if (!isPublic) return;
            await handlePromotionEvent(sock, id, participants, author);
            return;
        }
        if (action === 'demote') {
            if (!isPublic) return;
            await handleDemotionEvent(sock, id, participants, author);
            return;
        }
        if (action === 'add') {
            await handleJoinEvent(sock, id, participants);
        }
        if (action === 'remove') {
            await handleLeaveEvent(sock, id, participants);
        }
    } catch (error) {
        console.error('Error in handleGroupParticipantUpdate:', error);
    }
}

const { handleStatusUpdate } = require('../commands/autostatus');

module.exports = {
    handleMessages,
    handleGroupParticipantUpdate,
    handleStatus: async (sock, status) => {
        await handleStatusUpdate(sock, status);
    },
    registry
};