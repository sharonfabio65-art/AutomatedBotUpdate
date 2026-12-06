const fs = require('fs');
const path = require('path');
const os = require('os');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { sendSoundSticker } = require('wa-sound-sticker');

const MAX_SECONDS = 5;
const PACK_NAME = '𝐍𝐎𝐃𝐄 𝐌𝐃';
const PUBLISHER = '𝐍𝐎𝐃𝐄 𝐌𝐃odeMD';

async function stkaCommand(sock, chatId, message) {
    try {
        // 1) quoted video
        const ctx = message.message?.extendedTextMessage?.contextInfo;
        const quoted = ctx?.quotedMessage;
        const video = quoted?.videoMessage;

        if (!video) {
            return sock.sendMessage(chatId,
                { text: '❌ Reply to a *video* with *.stka*' },
                { quoted: message });
        }

        // 2) duration guard
        const seconds = Number(video.seconds || 0);
        if (seconds > MAX_SECONDS) {
            return sock.sendMessage(chatId, {
                text: `❌ Video is *${seconds}s*. Sticker must be *${MAX_SECONDS}s or shorter*.`,
            }, { quoted: message });
        }

        // 3) acknowledge
        try { await sock.sendMessage(chatId, { react: { text: '🎬', key: message.key } }); } catch {}

        // 4) download
        let buffer;
        try {
            buffer = await downloadMediaMessage(
                { message: quoted },
                'buffer',
                {},
                { reuploadRequest: sock.updateMediaMessage }
            );
        } catch (e) {
            console.error('[stka] download failed:', e?.message);
            return sock.sendMessage(chatId,
                { text: `❌ Download failed: ${e?.message || 'unknown'}` },
                { quoted: message });
        }

        if (!buffer || !buffer.length) {
            return sock.sendMessage(chatId,
                { text: '❌ Empty video buffer.' },
                { quoted: message });
        }

        // 5) temp file (wa-sound-sticker accepts filePath)
        const src = path.join(os.tmpdir(), `stka_${message.key.id}.mp4`);
        fs.writeFileSync(src, buffer);

        // 6) build + send sound sticker using the video's own audio
        try {
            await sendSoundSticker(sock, chatId, {
                filePath: src,
                useVideoAudio: true,   // <-- keeps the video's audio track
                fit: 'cover',          // 1:1 crop
                packName: PACK_NAME,
                publisher: PUBLISHER,
                emojis: ['🎬'],
            });
            console.log(`[stka] sent sound sticker (${buffer.length} bytes)`);
        } catch (e) {
            console.error('[stka] send failed:', e?.message);
            await sock.sendMessage(chatId,
                { text: `❌ Sticker failed: ${e?.message || 'unknown'}` },
                { quoted: message });
        } finally {
            try { fs.unlinkSync(src); } catch {}
        }
    } catch (err) {
        console.error('[stka] fatal:', err);
        try {
            await sock.sendMessage(chatId,
                { text: `❌ Error: ${err?.message || 'unknown'}` },
                { quoted: message });
        } catch {}
    }
}

module.exports = stkaCommand;
module.exports.command = {
    name: 'stka',
    aliases: ['stk-a', 'soundsticker'],
    category: 'media',
    description: 'Convert a ≤5s quoted video into a sound sticker (keeps audio)',
    execute: async (ctx) => {
        await stkaCommand(ctx.sock, ctx.chatId, ctx.message);
    },
};




//# Termux
//pkg install ffmpeg
//# Ubuntu/Debian
//sudo apt install ffmpeg
//
//
//

