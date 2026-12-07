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

async function songCommand(ctx) {
    const { sock, chatId, message, argsString = '' } = ctx;
    const text = argsString.trim();
    const phone = getPhone(sock);
    
    if (!text) {
        return await sock.sendMessage(chatId, { text: `❌ Please provide a song name.\n*Example: .music hate by toxic*` }, { quoted: message });
    }

    // Instant reaction
    await sock.sendMessage(chatId, { react: { text: '🎶', key: message.key } }).catch(() => {});

    let tempFilePath = null;

    try {
        const { videos } = await yts(text);
        if (!videos || videos.length === 0) throw new Error("No search results found.");

        const video = videos[0];
        const urlYt = video.url;
        const title = video.title;

        const tempDir = getTempDir(sock);
        tempFilePath = path.join(tempDir, `music_${Date.now()}.m4a`);

        console.log(`\n[MUSIC] [${phone}] Downloading: ${title}`);
        
        await youtubedl(urlYt, {
            format: '140/bestaudio[ext=m4a]/bestaudio',
            output: tempFilePath,
            ffmpegLocation: ffmpeg.path,
            noCheckCertificates: true,
            noWarnings: true,
            preferFreeFormats: true,
            noPlaylist: true,
            concurrentFragments: 15,
            noPart: true,
            addHeader: [
                'referer:youtube.com',
                'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            ]
        });

        await new Promise(r => setTimeout(r, 500));

        if (!fs.existsSync(tempFilePath) || fs.statSync(tempFilePath).size === 0) {
            throw new Error("Download failed. File is empty.");
        }

        const audioBuffer = fs.readFileSync(tempFilePath);
        console.log(`[MUSIC] [${phone}] Downloaded (${(audioBuffer.length / 1024 / 1024).toFixed(2)} MB). Sending...`);

        // Detect self-chat for iOS compatibility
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

        // Add channel tag only if not self-chat (iOS fix)
        if (!isSelfChat) {
            msgPayload.contextInfo.forwardingScore = 999;
            msgPayload.contextInfo.isForwarded = true;
            msgPayload.contextInfo.forwardedNewsletterMessageInfo = {
                newsletterJid: '120363406579591818@newsletter',
                newsletterName: '𝐂𝐘𝐏𝐇𝐄𝐑 𝐍𝐎𝐃𝐄 𝐌𝐃✅',
                serverMessageId: -1
            };
        }

        let sent = false;
        let attempts = 3;

        while (attempts > 0 && !sent) {
            try {
                const account = sessionManager.get(phone);
                const activeSock = account?.socket || sock; 
                
                if (!activeSock) throw new Error("No active socket available.");

                const sendOptions = isSelfChat ? {} : { quoted: message };
                await activeSock.sendMessage(chatId, msgPayload, sendOptions);
                sent = true;
                console.log(`✅ [MUSIC] [${phone}] Audio sent successfully!`);
            } catch (err) {
                console.error(`[MUSIC] Send failed (Attempts left: ${attempts - 1}):`, err.message);
                attempts--;
                if (attempts > 0) await new Promise(r => setTimeout(r, 3000)); 
            }
        }

        if (!sent) throw new Error("Failed to send audio. Socket unstable.");

        const account = sessionManager.get(phone);
        const activeSock = account?.socket || sock;
        await activeSock.sendMessage(chatId, { react: { text: '📥', key: message.key } }).catch(() => {});

    } catch (error) {
        console.error(`\n❌ [MUSIC FATAL ERROR] [${phone}]:`, error.message);
        
        const account = sessionManager.get(phone);
        const activeSock = account?.socket || sock;
        
        await activeSock.sendMessage(chatId, { react: { text: '❌', key: message.key } }).catch(() => {});
        await activeSock.sendMessage(chatId, { text: `❌ Failed: ${error.message}` }).catch(() => {});
    } finally {
        if (tempFilePath && fs.existsSync(tempFilePath)) {
            try { fs.unlinkSync(tempFilePath); } catch (err) {}
        }
    }
}

module.exports = songCommand;
module.exports.command = {
    name: 'music',
    aliases: ['song', 'mp3', 'ytmp3'],
    category: 'downloader',
    description: 'Download audio from YouTube (alternate to .play)',
    execute: songCommand
};
