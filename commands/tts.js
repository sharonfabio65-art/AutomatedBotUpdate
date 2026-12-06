const gTTS = require('gtts');
const fs = require('fs');
const path = require('path');

// 1. Clean the text: Remove markdown, emojis, and box-drawing characters
function sanitizeText(text) {
    if (!text) return '';
    return text
        .replace(/```[\s\S]*?```/g, '') // Remove code blocks entirely
        .replace(/[=\-]{2,}/g, '')      // Remove lines of equals (===) or dashes (---)
        .replace(/[*_~`#>|]/g, '')      // Remove markdown and formatting
        .replace(/[^\x20-\x7E\n]/g, '') // Keep ONLY standard English letters, numbers, punctuation, and newlines (strips emojis & fancy fonts)
        .replace(/\n+/g, '. ')          // Replace newlines with periods for a natural pause
        .replace(/\s+/g, ' ')           // Collapse multiple spaces into one
        .trim();
}

// 2. Helper to wrap the callback in a Promise
async function generateAudio(text, language, index) {
    return new Promise((resolve, reject) => {
        const fileName = `tts-${Date.now()}-${index}.mp3`;
        const filePath = path.join(__dirname, '..', 'assets', fileName);
        const gtts = new gTTS(text, language);
        
        gtts.save(filePath, function (err) {
            if (err) return reject(err);
            resolve(filePath);
        });
    });
}

async function ttsCommand(sock, chatId, text, message, language = 'en') {
    if (!text) {
        return sock.sendMessage(chatId, { text: '❌ Please provide the text for TTS conversion.' }, { quoted: message });
    }

    const cleanText = sanitizeText(text);
    
    if (!cleanText) {
        return sock.sendMessage(chatId, { text: '❌ The text is empty or contains only invalid characters.' }, { quoted: message });
    }

    // 3. Split into chunks of max 500 chars (so Google API doesn't crash)
    const MAX_CHUNK = 500;
    let chunks = [];
    if (cleanText.length <= MAX_CHUNK) {
        chunks.push(cleanText);
    } else {
        // Split by sentences, then build chunks
        const sentences = cleanText.match(/[^.!?]+[.!?]*/g) || [cleanText];
        let current = '';
        for (const s of sentences) {
            if ((current + s).length > MAX_CHUNK) {
                if (current) chunks.push(current.trim());
                current = s;
            } else {
                current += s;
            }
        }
        if (current.trim()) chunks.push(current.trim());
    }

    // 4. Limit to 5 chunks to prevent abuse
    if (chunks.length > 5) {
        chunks = chunks.slice(0, 5);
        await sock.sendMessage(chatId, { text: '⚠️ Text is too long. Converting only the first 5 parts.' }, { quoted: message });
    }

    try {
        // 5. Generate and send each chunk
        for (let i = 0; i < chunks.length; i++) {
            const chunk = chunks[i];
            if (!chunk) continue;
            
            const filePath = await generateAudio(chunk, language, i);

            // 🌟 THE FIX: Read the file into a Buffer, then delete the file from disk
            const audioBuffer = fs.readFileSync(filePath);
            try { fs.unlinkSync(filePath); } catch {} // Safe to delete now

            // Send the buffer directly (WhatsApp won't lose connection to a local file)
            await sock.sendMessage(chatId, {
                audio: audioBuffer,
                mimetype: 'audio/mpeg',
                ptt: true // Sends as push-to-talk voice note
            }, { quoted: message });
            
            // Small delay between chunks so WhatsApp doesn't drop them
            if (i < chunks.length - 1) {
                await new Promise(r => setTimeout(r, 1000));
            }
        }
    } catch (err) {
        console.error('[tts] Error:', err.message);
        await sock.sendMessage(chatId, { text: '❌ Failed to generate TTS audio. Try a smaller text.' }, { quoted: message });
    }
}

module.exports = ttsCommand;
module.exports.command = {
    name: 'tts',
    category: 'media',
    description: 'Text-to-speech (supports long text)',
    execute: async (ctx) => { 
        // Use rawArgsString to keep proper casing
        await ttsCommand(ctx.sock, ctx.chatId, ctx.rawArgsString, ctx.message); 
    }
};