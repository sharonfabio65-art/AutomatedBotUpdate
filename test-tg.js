require('dotenv').config();
const fetch = require('node-fetch');

(async () => {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    console.log('1) Token present in env:', token ? `✅ (${token.slice(0, 12)}…${token.slice(-4)})` : '❌ MISSING');

    if (!token) {
        console.log('   → .env not loaded or key name wrong. Check step 2.');
        return;
    }

    // a) Token validity — getMe is the cheapest endpoint
    try {
        const r = await fetch(`https://api.telegram.org/bot${token}/getMe`);
        const j = await r.json();
        console.log('2) Token valid (getMe):', j.ok ? `✅ @${j.result.username}` : `❌ ${j.description}`);
    } catch (e) {
        console.log('2) Token valid (getMe): ❌ network error —', e.message);
        console.log('   → Telegram API is unreachable from this host. See step 3.');
        return;
    }

    // b) Sticker API reachability with a known public pack
    try {
        const r = await fetch(`https://api.telegram.org/bot${token}/getStickerSet?name=Porcientoreal`);
        const j = await r.json();
        console.log('3) getStickerSet works:', j.ok ? `✅ ${j.result.stickers.length} stickers` : `❌ ${j.description}`);
    } catch (e) {
        console.log('3) getStickerSet works: ❌', e.message);
    }
})();