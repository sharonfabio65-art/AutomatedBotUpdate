const fs = require('fs');
const path = require('path');
const settings = require('../settings');
const { getPrefixFor } = require('../lib/prefix');

const MENU_CONFIG = path.join(__dirname, '../data/menuConfig.json');

function loadConfig() {
    try {
        if (!fs.existsSync(MENU_CONFIG)) return null;
        return JSON.parse(fs.readFileSync(MENU_CONFIG, 'utf8'));
    } catch (e) {
        console.error('[help] config load:', e?.message);
        return null;
    }
}

function buildMenu(cfg, prefix) {
    const lines = [];

    // 1. Title
    const botName = cfg.botName || settings.botName || 'NODE MD';
    lines.push(`*〔 🤖 ${botName} BOT 〕*`);
    lines.push('');

    // 2. Bot Info (Fixed formatting and alignment)
    lines.push(`🤖 *Bot*     : ${botName}`);
    lines.push(`📌 *Version* : v${cfg.version || settings.version || '3.0.0'}`);
    lines.push(`👤 *Owner*   : ${cfg.owner || settings.botOwner || 'Cypher Node MD Admin'}`);
    lines.push('');

    // 3. Categories
    for (const cat of (cfg.categories || [])) {
        if (!cat.commands || !cat.commands.length) continue;
        
        const line = '━━━━━━━━━━━━━━━━━━━';
        
        // Top line, Centered Bold Category, Bottom line
        lines.push(line);
        lines.push(`      *${cat.title.toUpperCase()}*`);
        lines.push(line);
        lines.push('');

        for (const cmd of cat.commands) {
            if (!cmd) continue;
            lines.push(`▸ ${prefix}${cmd}`);
        }
        lines.push('');
    }

    // 4. Footer Channel Link
    if (cfg.channelLink) {
        lines.push('━━━━━━━━━━━━━━━━━━━');
        lines.push(`📢 *Join our channel:*`);
        lines.push(cfg.channelLink);
    }

    return lines.join('\n').trim();
}

async function helpCommand(sock, chatId, message) {
    const prefix = getPrefixFor(sock);
    const cfg = loadConfig();

    if (!cfg) {
        await sock.sendMessage(chatId,
            { text: '⚠️ Menu config not found. Create `data/menuConfig.json`.' },
            { quoted: message });
        return;
    }

    const text = buildMenu(cfg, prefix);
    const imagePath = path.join(__dirname, '../assets', cfg.image || 'bot_image.jpg');
    const forwardInfo = {
        forwardingScore: 1,
        isForwarded: true,
        forwardedNewsletterMessageInfo: {
            newsletterJid: '120363406579591818@newsletter',
            newsletterName: cfg.botName || 'NODE MD',
            serverMessageId: -1
        }
    };

    try {
        if (fs.existsSync(imagePath)) {
            await sock.sendMessage(chatId, {
                image: fs.readFileSync(imagePath),
                caption: text,
                contextInfo: forwardInfo
            }, { quoted: message });
        } else {
            await sock.sendMessage(chatId, {
                text,
                contextInfo: forwardInfo
            }, { quoted: message });
        }
    } catch (e) {
        console.error('[help] send failed:', e?.message);
        await sock.sendMessage(chatId, { text });
    }
}

module.exports = helpCommand;
module.exports.command = {
    name: 'help',
    aliases: ['menu', 'bot', 'list'],
    match: 'exact',
    category: 'general',
    description: 'Show the command menu',
    showTypingAfter: true,
    execute: async (ctx) => {
        await helpCommand(ctx.sock, ctx.chatId, ctx.message);
    }
};