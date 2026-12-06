const fetch = require('node-fetch');

module.exports = async function quoteCommand(sock, chatId, message) {
    try {
        const shizokeys = 'shizo';
        const res = await fetch(`https://shizoapi.onrender.com/api/texts/quotes?apikey=${shizokeys}`);
        
        if (!res.ok) {
            throw await res.text();
        }
        
        const json = await res.json();
        const quoteMessage = json.result;

        // Send the quote message
        await sock.sendMessage(chatId, { text: quoteMessage }, { quoted: message });
    } catch (error) {
        console.error('Error in quote command:', error);
        await sock.sendMessage(chatId, { text: '❌ Failed to get quote. Please try again later!' }, { quoted: message });
    }
};

// NOTE: ".quote" with no extra text sends a random quote (this command).
// ".quote <something>" is actually an alias of the anime/animu reaction command
// (that's how the original main.js switch worked: exact-match ".quote" ran this
// quoteCommand, but ".quote " + text fell through to the anime handler). Preserved here.
const { animeCommand } = require('./anime');
module.exports.command = {
    name: 'quote',
    category: 'fun',
    description: 'Send a random quote (bare ".quote"), or an anime reaction image (".quote" + text, alias of .animu quote)',
    execute: async (ctx) => {
        if (!ctx.argsString) {
            await quoteCommand(ctx.sock, ctx.chatId, ctx.message);
        } else {
            await animeCommand(ctx.sock, ctx.chatId, ctx.message, ['quote']);
        }
    }
};
