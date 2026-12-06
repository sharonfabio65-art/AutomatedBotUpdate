const fetch = require('node-fetch');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const webp = require('node-webpmux');
const settings = require('../settings');

// ─── Config ──────────────────────────────────────────────────────────────
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '7801479976:AAGuPL0a7kXXBYz6XUSR_ll2SR5V_W6oHl4';
const MAX_STICKERS = 15;           // per invocation — protects the WhatsApp account
const STICKER_DELAY_MS = 3000;     // between sends — also ban protection
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── Helpers ─────────────────────────────────────────────────────────────
function buildStickerExif(packname, emoji) {
    const metadata = {
        'sticker-pack-id': crypto.randomBytes(32).toString('hex'),
        'sticker-pack-name': packname,
        emojis: [emoji || '🤖'],
    };
    const exifAttr = Buffer.from([
        0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00,
        0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
    ]);
    const jsonBuffer = Buffer.from(JSON.stringify(metadata), 'utf8');
    const exif = Buffer.concat([exifAttr, jsonBuffer]);
    exif.writeUIntLE(jsonBuffer.length, 14, 4);
    return exif;
}

function runFfmpeg(args) {
    return new Promise((resolve, reject) => {
        execFile('ffmpeg', args, (error, _stdout, stderr) => {
            if (error) return reject(new Error(stderr || error.message));
            resolve();
        });
    });
}

async function downloadTelegramSticker(fileId, token) {
    const infoRes = await fetch(
        `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`
    );
    if (!infoRes.ok) throw new Error(`getFile HTTP ${infoRes.status}`);
    const info = await infoRes.json();
    if (!info.ok || !info.result?.file_path) throw new Error('getFile returned no file_path');

    // ⚠️ CRITICAL: the file download URL requires the `/file/bot` path segment.
    // Using `/bot` alone returns 404.
    const fileRes = await fetch(
        `https://api.telegram.org/file/bot${token}/${info.result.file_path}`
    );
    if (!fileRes.ok) throw new Error(`file download HTTP ${fileRes.status}`);
    return Buffer.from(await fileRes.buffer());
}

// ─── Command ─────────────────────────────────────────────────────────────
async function stickerTelegramCommand(ctx) {
    const { sock, chatId, message, rawArgs = [], args = [] } = ctx;

    // Use rawArgs (case-preserved) — Telegram pack names are case-sensitive.
    // Fall back to args in case the loader doesn't provide rawArgs.
    const packUrl = String((rawArgs[0] ?? args[0]) || '').trim();

    if (!packUrl) {
        return sock.sendMessage(chatId, {
            text: '⚠️ Please enter a Telegram sticker URL.\n\nExample:\n.tg https://t.me/addstickers/Porcientoreal',
        }, { quoted: message });
    }

    const match = packUrl.match(/https:\/\/t\.me\/addstickers\/([A-Za-z0-9_]+)/i);
    if (!match) {
        return sock.sendMessage(chatId, {
            text: '❌ Invalid URL. It must look like:\nhttps://t.me/addstickers/PackName',
        }, { quoted: message });
    }
    const packName = match[1];

    try {
        const setRes = await fetch(
            `https://api.telegram.org/bot${BOT_TOKEN}/getStickerSet?name=${encodeURIComponent(packName)}`
        );
        if (!setRes.ok) throw new Error(`getStickerSet HTTP ${setRes.status}`);
        const setData = await setRes.json();
        if (!setData.ok || !setData.result?.stickers?.length) {
            throw new Error('Invalid sticker pack or empty response');
        }

        const allStickers = setData.result.stickers;
        const stickers = allStickers.slice(0, MAX_STICKERS);
        const animatedCount = stickers.filter((s) => s.is_animated).length;
        const videoCount = stickers.filter((s) => s.is_video).length;
        const staticCount = stickers.length - animatedCount - videoCount;

        await sock.sendMessage(chatId, {
            text:
                `📦 Pack: *${setData.result.name}*\n` +
                `🎨 Total: ${allStickers.length} · Sending: ${stickers.length}\n` +
                `🖼️ Static: ${staticCount} · Video: ${videoCount} · Animated: ${animatedCount}\n` +
                `🩸 Downloading…`,
        }, { quoted: message });

        const tmpDir = os.tmpdir();
        let sent = 0;
        let skippedAnimated = 0;
        let failed = 0;

        for (let i = 0; i < stickers.length; i++) {
            const sticker = stickers[i];
            const input = path.join(tmpDir, `tg_in_${Date.now()}_${i}`);
            const output = path.join(tmpDir, `tg_out_${Date.now()}_${i}.webp`);

            try {
                // Animated Telegram stickers are gzipped Lottie JSON (.tgs) —
                // NOT a video container. ffmpeg cannot decode them.
                // Skip cleanly so the final report tells the truth.
                if (sticker.is_animated) {
                    skippedAnimated++;
                    continue;
                }

                const buf = await downloadTelegramSticker(sticker.file_id, BOT_TOKEN);
                fs.writeFileSync(input, buf);

                const vf = sticker.is_video
                    ? 'scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000'
                    : 'scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000';

                await runFfmpeg([
                    '-y',
                    '-i', input,
                    '-vf', vf,
                    '-c:v', 'libwebp',
                    '-preset', 'default',
                    '-loop', '0',
                    '-pix_fmt', 'yuva420p',
                    '-quality', '75',
                    '-compression_level', '6',
                    output,
                ]);

                if (!fs.existsSync(output)) throw new Error('ffmpeg produced no output');

                const webpBuffer = fs.readFileSync(output);
                const img = new webp.Image();
                await img.load(webpBuffer);
                img.exif = buildStickerExif(
                    settings.packname || global.botname || 'NODE MD',
                    sticker.emoji
                );
                const finalBuffer = await img.save(null);

                await sock.sendMessage(chatId, { sticker: finalBuffer }, { quoted: message });
                sent++;
                await delay(STICKER_DELAY_MS);
            } catch (err) {
                failed++;
                console.error(`[tg] sticker ${i} failed:`, err.message);
            } finally {
                try { if (fs.existsSync(input)) fs.unlinkSync(input); } catch (_) {}
                try { if (fs.existsSync(output)) fs.unlinkSync(output); } catch (_) {}
            }
        }

        const report = [
            '✅ *Done*',
            `• Sent: ${sent}/${stickers.length}`,
            skippedAnimated ? `• Skipped animated (.tgs): ${skippedAnimated}` : null,
            failed ? `• Failed: ${failed}` : null,
            allStickers.length > stickers.length
                ? `• Capped at ${MAX_STICKERS} (pack has ${allStickers.length})`
                : null,
        ].filter(Boolean).join('\n');

        await sock.sendMessage(chatId, { text: report }, { quoted: message });
    } catch (error) {
        console.error('[tg] pack processing failed:', error.message);
        await sock.sendMessage(chatId, {
            text:
                '❌ Failed to process Telegram pack.\n\n' +
                'Make sure:\n' +
                '1. URL is correct (`https://t.me/addstickers/PackName`)\n' +
                '2. Pack exists and is public\n' +
                '3. Server can reach api.telegram.org',
        }, { quoted: message });
    }
}

// ─── Export ──────────────────────────────────────────────────────────────
module.exports = stickerTelegramCommand;
module.exports.command = {
    name: 'tg',
    aliases: ['stickertelegram', 'tgsticker', 'telesticker'],
    category: 'image',
    description: 'Convert a Telegram sticker pack link into WhatsApp stickers',
    match: 'prefix',
    requiresArgs: true,
    // Consider adding `ownerOnly: true` if this runs on a shared/public instance —
    // sticker floods are a real WhatsApp ban vector.
    execute: stickerTelegramCommand,
};