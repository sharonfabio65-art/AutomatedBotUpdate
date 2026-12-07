const yts = require('yt-search');
const youtubedl = require('youtube-dl-exec');
const fs = require('fs');
const path = require('path');
const ffmpeg = require('@ffmpeg-installer/ffmpeg');
const sessionManager = require('../lib/session_manager');

function getPhone(sock) {
    try {
        if (!sock?.user?.id) return 'global';
        return String(sock.user.id).split(':')[0].split('@')[0] || 'global';
    } catch { return 'global'; }
}

function getTempDir(sock) {
    const phone = getPhone(sock);
    const dir = path.join(__dirname, `../data/accounts/${phone}/temp`);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
}

async function playCommand(ctx) {
    const { sock, chatId, message, argsString = '' } = ctx;
    const text = argsString.trim();
    const phone = getPhone(sock);
    
    if (!text) {
        return await sock.sendMessage(chatId, { text: `❌ Please provide a song name.\n*Example: .play hate by toxic*` }, { quoted: message });
    }

    // 1. Instant Reaction
    await sock.sendMessage(chatId, { react: { text: '🎵', key: message.key } }).catch(() => {});

    let tempFilePath = null;

    try {
        // 2. Search
        const { videos } = await yts(text);
        if (!videos || videos.length === 0) throw new Error("No search results found.");

        const video = videos[0];
        const urlYt = video.url;
        const title = video.title;

        const tempDir = getTempDir(sock);
        tempFilePath = path.join(tempDir, `play_${Date.now()}.m4a`);

        console.log(`\n[PLAY] [${phone}] Downloading: ${title}`);
        
        // 3. Ultra-Fast Download (Native m4a, 15 concurrent fragments, no ffmpeg)
        await youtubedl(urlYt, {
            format: '140/bestaudio[ext=m4a]/bestaudio',
            output: tempFilePath,
            ffmpegLocation: ffmpeg.path,
            noCheckCertificates: true,
            noWarnings: true,
            preferFreeFormats: true,
            noPlaylist: true, 
            concurrentFragments: 15, // 🚀 Boosts download speed
            noPart: true,
            addHeader: [
                'referer:youtube.com',
                'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            ]
        });

        // Windows file lock delay
        await new Promise(r => setTimeout(r, 500));

        if (!fs.existsSync(tempFilePath) || fs.statSync(tempFilePath).size === 0) {
            throw new Error("Download failed. File is empty.");
        }

        const audioBuffer = fs.readFileSync(tempFilePath);
        console.log(`[PLAY] [${phone}] Downloaded (${(audioBuffer.length / 1024 / 1024).toFixed(2)} MB). Sending...`);

        // 4. Chat Context Detection
        // If the chatId is your own number, strip the channel tag and quote (iOS Fix)
        const isSelfChat = chatId.split('@')[0].includes(phone);

        const msgPayload = {
            audio: audioBuffer,
            mimetype: "audio/mp4",
            fileName: `${title.replace(/[^\w\s]/gi, '')}.m4a`,
            ptt: false,
            contextInfo: {
                externalAdReply: {
                    title: title,
                    body: "𝐍𝐎𝐃𝐄 𝐌𝐃 Music",
                    thumbnailUrl: video.thumbnail,
                    mediaType: 1,
                    sourceUrl: urlYt
                }
            }
        };

        // Add Channel Tag ONLY if it's a Group or Normal DM (not a self-chat)
        if (!isSelfChat) {
            msgPayload.contextInfo.forwardingScore = 999;
            msgPayload.contextInfo.isForwarded = true;
            msgPayload.contextInfo.forwardedNewsletterMessageInfo = {
                newsletterJid: '120363406579591818@newsletter',
                newsletterName: '𝐂𝐘𝐏𝐇𝐄𝐑 𝐍𝐎𝐃𝐄 𝐌𝐃✅',
                serverMessageId: -1
            };
        }

        // 5. Robust Sending with Retries
        let sent = false;
        let attempts = 3;

        while (attempts > 0 && !sent) {
            try {
                const account = sessionManager.get(phone);
                const activeSock = account?.socket || sock; 
                
                if (!activeSock) throw new Error("No active socket available.");

                // Send message (Quoted reply for groups/DMs, plain for self-chat)
                const sendOptions = isSelfChat ? {} : { quoted: message };

                await activeSock.sendMessage(chatId, msgPayload, sendOptions);
                sent = true;
                console.log(`✅ [PLAY] [${phone}] Audio sent successfully!`);
            } catch (err) {
                console.error(`[PLAY] Send failed (Attempts left: ${attempts - 1}):`, err.message);
                attempts--;
                if (attempts > 0) await new Promise(r => setTimeout(r, 3000)); 
            }
        }

        if (!sent) throw new Error("Failed to send audio. Socket unstable.");

        // Success Reaction
        const account = sessionManager.get(phone);
        const activeSock = account?.socket || sock;
        await activeSock.sendMessage(chatId, { react: { text: '📥', key: message.key } }).catch(() => {});

    } catch (error) {
        console.error(`\n❌ [PLAY FATAL ERROR] [${phone}]:`, error.message);
        
        const account = sessionManager.get(phone);
        const activeSock = account?.socket || sock;
        
        await activeSock.sendMessage(chatId, { react: { text: '❌', key: message.key } }).catch(() => {});
        await activeSock.sendMessage(chatId, { text: `❌ Failed: ${error.message}` }).catch(() => {});
    } finally {
        // 6. Cleanup
        if (tempFilePath && fs.existsSync(tempFilePath)) {
            try { fs.unlinkSync(tempFilePath); } catch (err) {}
        }
    }
}

module.exports = playCommand;
module.exports.command = {
    name: 'play',
    aliases: ['song', 'music', 'ytmp3'],
    category: 'downloader',
    description: 'Download music by name/link',
    // No ownerOnly or adminOnly flag, so ANYONE can use it.
    execute: playCommand
};
