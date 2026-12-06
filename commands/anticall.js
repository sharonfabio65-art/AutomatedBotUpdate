const fs = require('fs');
const path = require('path');
const { getPrefixForPhone } = require('../lib/prefix');

const MAX_ATTEMPTS = 3;
const EDIT_WINDOW = 14 * 60 * 1000;
const UPDATE_INTERVAL = 5000;

const countdowns = new Map();

// ---------- per-account state ----------
function getPhone(sock) {
    try {
        if (!sock?.user?.id) return null;
        return String(sock.user.id).split(':')[0].split('@')[0] || null;
    } catch { return null; }
}

function statePath(phone) {
    const dir = phone
        ? path.join(__dirname, '../data/accounts', phone)
        : path.join(__dirname, '../data');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'anticall.json');
}

function readState(phone) {
    try {
        const p = statePath(phone);
        if (!fs.existsSync(p)) return { enabled: false, until: null, calls: {} };
        const data = JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
        return {
            enabled: !!data.enabled,
            until: typeof data.until === 'number' ? data.until : null,
            calls: (data.calls && typeof data.calls === 'object') ? data.calls : {}
        };
    } catch {
        return { enabled: false, until: null, calls: {} };
    }
}

function writeState(phone, state) {
    try {
        fs.writeFileSync(statePath(phone), JSON.stringify({
            enabled: !!state.enabled,
            until: state.until || null,
            calls: state.calls || {}
        }, null, 2));
    } catch (e) { console.error('[anticall] write:', e?.message); }
}

// ---------- helpers ----------
function formatDuration(ms) {
    if (ms < 0) ms = 0;
    const total = Math.ceil(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${h}h ${m}m ${s}s`;
}

function parseDuration(str) {
    const s = String(str || '').trim().toLowerCase();
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    const m = s.match(/^(\d+)([smh])$/);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return m[2] === 's' ? n : m[2] === 'm' ? n * 60 : n * 3600;
}

// ---------- countdown ----------
async function startCountdown(sock, phone, callerJid, endTime) {
    const key = `${phone || 'global'}:${callerJid}`;
    if (countdowns.has(key)) return;
    const ctx = { interval: null, messageKey: null, editStart: 0 };
    countdowns.set(key, ctx);

    const tick = async () => {
        const remaining = endTime - Date.now();
        if (remaining <= 0) {
            clearInterval(ctx.interval);
            countdowns.delete(key);
            const state = readState(phone);
            state.until = null;
            writeState(phone, state);
            const doneText = '✅ You can now call. The owner is available.';
            try {
                if (ctx.messageKey) {
                    await sock.sendMessage(callerJid, { text: doneText, edit: ctx.messageKey });
                } else throw new Error('no key');
            } catch {
                try { await sock.sendMessage(callerJid, { text: doneText }); } catch {}
            }
            return;
        }
        const text =
            `📴 *Call declined.*\n\n` +
            `The owner is currently sleeping.\n\n` +
            `⏳ Available after: *${formatDuration(remaining)}*`;
        try {
            if (!ctx.messageKey) {
                const sent = await sock.sendMessage(callerJid, { text });
                ctx.messageKey = sent.key;
                ctx.editStart = Date.now();
            } else if (Date.now() - ctx.editStart > EDIT_WINDOW) {
                const sent = await sock.sendMessage(callerJid, { text });
                ctx.messageKey = sent.key;
                ctx.editStart = Date.now();
            } else {
                try {
                    await sock.sendMessage(callerJid, { text, edit: ctx.messageKey });
                } catch {
                    const sent = await sock.sendMessage(callerJid, { text });
                    ctx.messageKey = sent.key;
                    ctx.editStart = Date.now();
                }
            }
        } catch (e) { console.error('[anticall] tick:', e?.message); }
    };

    await tick();
    ctx.interval = setInterval(tick, UPDATE_INTERVAL);
    if (ctx.interval.unref) ctx.interval.unref();
}

// ---------- call handler ----------
async function handleCall(sock, call) {
    try {
        const phone = getPhone(sock);
        const now = Date.now();
        const state = readState(phone);

        if (state.until && state.until <= now) {
            state.until = null;
            writeState(phone, state);
        }

        const isTimedMode = state.until && state.until > now;
        const isGeneralMode = state.enabled;
        if (!isTimedMode && !isGeneralMode) return;

        const callerJid = call.from || call.peerJid || call.chatId;
        if (!callerJid) return;

        try {
            if (typeof sock.rejectCall === 'function' && call.id) {
                await sock.rejectCall(call.id, callerJid);
            } else if (typeof sock.sendCallOfferAck === 'function' && call.id) {
                await sock.sendCallOfferAck(call.id, callerJid, 'reject');
            }
        } catch {}

        if (isTimedMode) {
            await startCountdown(sock, phone, callerJid, state.until);
            return;
        }

        if (!state.calls) state.calls = {};
        state.calls[callerJid] = (state.calls[callerJid] || 0) + 1;
        const count = state.calls[callerJid];

        if (count >= MAX_ATTEMPTS) {
            try { await sock.updateBlockStatus(callerJid, 'block'); } catch {}
            try {
                await sock.sendMessage(callerJid, {
                    text:
                        `🚫 *You have been blocked.*\n\n` +
                        `You called *${MAX_ATTEMPTS} times in a row.* Do not call this number again.`
                });
            } catch {}
            delete state.calls[callerJid];
        } else {
            const remaining = MAX_ATTEMPTS - count;
            try {
                await sock.sendMessage(callerJid, {
                    text:
                        `📴 *Call declined.*\n\n` +
                        `The owner is currently sleeping.\n\n` +
                        `⚠️ *Do not call again* — ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before you are blocked.`
                });
            } catch {}
        }

        writeState(phone, state);
    } catch (e) { console.error('[anticall] handleCall:', e?.message); }
}

// ---------- command ----------
async function anticallCommand(sock, chatId, message, args) {
    const phone = getPhone(sock);
    const state = readState(phone);
    const raw = (args || '').trim().toLowerCase();
    const parts = raw.split(/\s+/).filter(Boolean);
    const p = getPrefixForPhone(phone);

    if (!parts.length) {
        return sock.sendMessage(chatId, {
            text:
                `*ANTICALL*\n\n` +
                `*${p}anticall on* — decline all calls; block after *${MAX_ATTEMPTS}* repeated calls\n` +
                `*${p}anticall off* — disable & clear timer\n` +
                `*${p}anticall <time> on* — timed DND with live countdown\n` +
                `*${p}anticall status* — show current state\n\n` +
                `_Duration: 30 (sec) · 5m (5 min) · 1h (1 hour)_`
        }, { quoted: message });
    }

    if (parts.length === 1 && parts[0] === 'status') {
        const now = Date.now();
        if (state.until && state.until > now) {
            return sock.sendMessage(chatId, {
                text:
                    `📴 Anticall *ON (timed)*\n` +
                    `Remaining: *${formatDuration(state.until - now)}*`
            }, { quoted: message });
        }
        return sock.sendMessage(chatId, {
            text:
                `📴 Anticall *${state.enabled ? 'ON' : 'OFF'}*\n` +
                (state.enabled ? `Blocks after *${MAX_ATTEMPTS}* calls.` : '')
        }, { quoted: message });
    }

    if (parts.length === 1 && (parts[0] === 'on' || parts[0] === 'off')) {
        state.enabled = parts[0] === 'on';
        state.until = null;
        state.calls = {};
        writeState(phone, state);
        return sock.sendMessage(chatId, {
            text: state.enabled
                ? `✅ Anticall *enabled*.\nBlocked after *${MAX_ATTEMPTS}* repeated calls.`
                : `❌ Anticall *disabled*.`
        }, { quoted: message });
    }

    if (parts.length === 2 && parts[1] === 'on') {
        const secs = parseDuration(parts[0]);
        if (!secs || secs <= 0) {
            return sock.sendMessage(chatId, {
                text:
                    `❌ Invalid duration.\n\nExamples:\n` +
                    `• \`${p}anticall 30 on\`\n` +
                    `• \`${p}anticall 5m on\`\n` +
                    `• \`${p}anticall 1h on\``
            }, { quoted: message });
        }
        state.until = Date.now() + secs * 1000;
        state.enabled = false;
        state.calls = {};
        writeState(phone, state);
        return sock.sendMessage(chatId, {
            text:
                `✅ Timed Anticall *enabled*.\n` +
                `Duration: *${formatDuration(secs * 1000)}*\n` +
                `Callers see a live countdown.`
        }, { quoted: message });
    }

    return sock.sendMessage(chatId, {
        text: `Unknown usage. Try \`${p}anticall\` for help.`
    }, { quoted: message });
}

module.exports = { anticallCommand, readState, writeState, handleCall, MAX_ATTEMPTS, formatDuration };
module.exports.command = {
    name: 'anticall',
    category: 'owner',
    ownerOnly: true,
    ownerOnlyMessage: 'Only owner/sudo can use anticall.',
    description: 'Anticall: 3-strike block or timed DND countdown',
    execute: async (ctx) => {
        await anticallCommand(ctx.sock, ctx.chatId, ctx.message, ctx.argsString);
    }
};