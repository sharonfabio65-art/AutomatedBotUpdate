const settings = require('../settings');
const path = require('path');
const fs = require('fs');

// ---- Persistent owner-LID list ----
const LIDS_FILE = path.join(__dirname, '../data/ownerLids.json');

// Seed LIDs from logs (edit here if you ever change phones)
const SEED_LIDS = [
    '218567228276934',   // your phone's LID (from logs)
];

function loadOwnerLids() {
    try {
        if (!fs.existsSync(LIDS_FILE)) return new Set();
        const raw = JSON.parse(fs.readFileSync(LIDS_FILE, 'utf8'));
        if (Array.isArray(raw)) return new Set(raw.map(String));
        if (raw && Array.isArray(raw.lids)) return new Set(raw.lids.map(String));
        return new Set();
    } catch { return new Set(); }
}

function saveOwnerLids(set) {
    try {
        fs.mkdirSync(path.dirname(LIDS_FILE), { recursive: true });
        fs.writeFileSync(LIDS_FILE, JSON.stringify([...set], null, 2));
    } catch {}
}

const OWNER_LIDS = loadOwnerLids();
let changed = false;
for (const lid of SEED_LIDS) {
    if (!OWNER_LIDS.has(lid)) { OWNER_LIDS.add(lid); changed = true; }
}
if (changed) saveOwnerLids(OWNER_LIDS);

// ---- Main check ----
async function isOwnerOrSudo(senderId, sock = null, chatId = null) {
    if (!senderId) return false;

    const ownerNumberClean = String(settings.ownerNumber || '').split(':')[0].split('@')[0];
    const ownerJid = ownerNumberClean + '@s.whatsapp.net';

    const senderStr = String(senderId);
    const senderClean = senderStr.split(':')[0].split('@')[0];
    const senderIsLid = senderStr.includes('@lid');
    const senderLidNumeric = senderIsLid ? senderStr.split('@')[0].split(':')[0] : '';

    // 1) Direct phone-number match
    if (senderStr === ownerJid) return true;
    if (senderClean === ownerNumberClean) return true;

    // 2) LID match (from persistent list)
    if (senderLidNumeric && OWNER_LIDS.has(senderLidNumeric)) return true;

    // 3) Substring fallback (contains owner number anywhere)
    if (senderStr.includes(ownerNumberClean)) return true;

    // 4) Group LID / bot-LID match
    if (sock && chatId && chatId.endsWith('@g.us') && senderIsLid) {
        try {
            const botLid = sock.user?.lid || '';
            const botLidNumeric = botLid.includes(':')
                ? botLid.split(':')[0]
                : (botLid.includes('@') ? botLid.split('@')[0] : botLid);

            if (senderLidNumeric && botLidNumeric && senderLidNumeric === botLidNumeric) {
                return true;
            }

            const metadata = await sock.groupMetadata(chatId);
            const participants = metadata.participants || [];

            for (const p of participants) {
                const pLid = p.lid || '';
                const pLidNumeric = pLid.includes(':')
                    ? pLid.split(':')[0]
                    : (pLid.includes('@') ? pLid.split('@')[0] : pLid);
                const pId = p.id || '';
                const pIdClean = pId.split(':')[0].split('@')[0];

                // Is this participant the owner?
                const isOwnerParticipant =
                    p.id === ownerJid ||
                    pIdClean === ownerNumberClean ||
                    (pLidNumeric && OWNER_LIDS.has(pLidNumeric));

                if (!isOwnerParticipant) continue;

                // Does the sender match this owner participant?
                if (
                    p.lid === senderId ||
                    p.id === senderId ||
                    pLidNumeric === senderLidNumeric ||
                    pIdClean === senderClean
                ) {
                    return true;
                }
            }
        } catch (e) {
            console.error('❌ [isOwner] group check failed:', e?.message);
        }
    }

    return false;
}

module.exports = isOwnerOrSudo;