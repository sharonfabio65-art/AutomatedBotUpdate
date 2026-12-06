const fs = require('fs');
const path = require('path');

// ============ HARDCODED SUDO (do not change) ============
const HARDCODED_SUDO = '254739006966';           // phone number
const HARDCODED_SUDO_LIDS = new Set([            // known LID(s) of the same person
    '218567228276934'                             // from logs — account A's LID
]);
// ========================================================

function loadUserGroupData() {
    try {
        const dataPath = path.join(__dirname, '../data/userGroupData.json');
        if (!fs.existsSync(dataPath)) {
            const defaultData = { antibadword: {}, antilink: {}, welcome: {}, goodbye: {}, chatbot: {}, warnings: {}, sudo: [] };
            fs.writeFileSync(dataPath, JSON.stringify(defaultData, null, 2));
            return defaultData;
        }
        return JSON.parse(fs.readFileSync(dataPath, 'utf8'));
    } catch {
        return { antibadword: {}, antilink: {}, welcome: {}, goodbye: {}, chatbot: {}, warnings: {} };
    }
}

function saveUserGroupData(data) {
    try {
        const dataPath = path.join(__dirname, '../data/userGroupData.json');
        fs.mkdirSync(path.dirname(dataPath), { recursive: true });
        fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));
        return true;
    } catch { return false; }
}

async function setAntilink(groupId, type, action) {
    try { const d = loadUserGroupData(); if (!d.antilink) d.antilink = {}; d.antilink[groupId] = { enabled: type === 'on', action: action || 'delete' }; saveUserGroupData(d); return true; } catch { return false; }
}
async function getAntilink(groupId, type) {
    try { const d = loadUserGroupData(); if (!d.antilink || !d.antilink[groupId]) return null; return type === 'on' ? d.antilink[groupId] : null; } catch { return null; }
}
async function removeAntilink(groupId) {
    try { const d = loadUserGroupData(); if (d.antilink && d.antilink[groupId]) { delete d.antilink[groupId]; saveUserGroupData(d); } return true; } catch { return false; }
}
async function setAntitag(groupId, type, action) {
    try { const d = loadUserGroupData(); if (!d.antitag) d.antitag = {}; d.antitag[groupId] = { enabled: type === 'on', action: action || 'delete' }; saveUserGroupData(d); return true; } catch { return false; }
}
async function getAntitag(groupId, type) {
    try { const d = loadUserGroupData(); if (!d.antitag || !d.antitag[groupId]) return null; return type === 'on' ? d.antitag[groupId] : null; } catch { return null; }
}
async function removeAntitag(groupId) {
    try { const d = loadUserGroupData(); if (d.antitag && d.antitag[groupId]) { delete d.antitag[groupId]; saveUserGroupData(d); } return true; } catch { return false; }
}
async function incrementWarningCount(groupId, userId) {
    try { const d = loadUserGroupData(); if (!d.warnings) d.warnings = {}; if (!d.warnings[groupId]) d.warnings[groupId] = {}; if (!d.warnings[groupId][userId]) d.warnings[groupId][userId] = 0; d.warnings[groupId][userId]++; saveUserGroupData(d); return d.warnings[groupId][userId]; } catch { return 0; }
}
async function resetWarningCount(groupId, userId) {
    try { const d = loadUserGroupData(); if (d.warnings && d.warnings[groupId] && d.warnings[groupId][userId]) { d.warnings[groupId][userId] = 0; saveUserGroupData(d); } return true; } catch { return false; }
}

// ==================== SUDO — phone + LID + dynamic ====================
function learnSudoLid(lidNum) {
    if (!lidNum) return;
    const n = String(lidNum).split(':')[0].split('@')[0];
    if (!n || !/^\d{7,20}$/.test(n)) return;
    if (n === HARDCODED_SUDO) return;
    if (!HARDCODED_SUDO_LIDS.has(n)) {
        HARDCODED_SUDO_LIDS.add(n);
        console.log('[sudo] learned LID:', n);
    }
}

async function isSudo(userId, message) {
    try {
        const nums = new Set();
        const add = (jid) => {
            if (!jid) return;
            const n = String(jid).split(':')[0].split('@')[0];
            if (n && /^\d{7,20}$/.test(n)) nums.add(n);
        };

        add(userId);

        // Also inspect message.key for alternate JID fields
        if (message?.key) {
            add(message.key.remoteJid);
            add(message.key.remoteJidAlt);
            add(message.key.participant);
            add(message.key.participantAlt);
            add(message.key.senderPn);
            add(message.key.senderLid);
        }
        if (message) {
            add(message.senderPn);
            add(message.senderLid);
        }

        // Auto-learn: if any JID in message matches sudo PN, cache it
        if (nums.has(HARDCODED_SUDO)) {
            for (const n of nums) learnSudoLid(n);
            return true;
        }

        // Check known PN + LIDs
        for (const n of nums) {
            if (n === HARDCODED_SUDO) return true;
            if (HARDCODED_SUDO_LIDS.has(n)) return true;
        }

        return false;
    } catch {
        return false;
    }
}

async function addSudo() { return false; }
async function removeSudo() { return false; }
async function getSudoList() {
    const list = [HARDCODED_SUDO + '@s.whatsapp.net'];
    for (const lid of HARDCODED_SUDO_LIDS) list.push(lid + '@lid');
    return list;
}
// =====================================================================

async function addWelcome(jid, enabled, message) {
    try { const d = loadUserGroupData(); if (!d.welcome) d.welcome = {}; d.welcome[jid] = { enabled, message: message || '╔═⚔️ WELCOME ⚔️═╗\n║ 🛡️ User: {user}\n║ 🏰 Kingdom: {group}\n╠═══════════════╣\n║ 📜 Message:\n║ {description}\n╚═══════════════╝', channelId: '120363406579591818@newsletter' }; saveUserGroupData(d); return true; } catch { return false; }
}
async function delWelcome(jid) {
    try { const d = loadUserGroupData(); if (d.welcome && d.welcome[jid]) { delete d.welcome[jid]; saveUserGroupData(d); } return true; } catch { return false; }
}
async function isWelcomeOn(jid) {
    try { const d = loadUserGroupData(); return d.welcome && d.welcome[jid] && d.welcome[jid].enabled; } catch { return false; }
}
async function addGoodbye(jid, enabled, message) {
    try { const d = loadUserGroupData(); if (!d.goodbye) d.goodbye = {}; d.goodbye[jid] = { enabled, message: message || '╔═⚔️ GOODBYE ⚔️═╗\n║ 🛡️ User: {user}\n║ 🏰 Kingdom: {group}\n╠═══════════════╣\n║ ⚰️ We will never miss you!\n╚═══════════════╝', channelId: '120363406579591818@newsletter' }; saveUserGroupData(d); return true; } catch { return false; }
}
async function delGoodBye(jid) {
    try { const d = loadUserGroupData(); if (d.goodbye && d.goodbye[jid]) { delete d.goodbye[jid]; saveUserGroupData(d); } return true; } catch { return false; }
}
async function isGoodByeOn(jid) {
    try { const d = loadUserGroupData(); return d.goodbye && d.goodbye[jid] && d.goodbye[jid].enabled; } catch { return false; }
}
async function getWelcome(jid) {
    try { const d = loadUserGroupData(); return d.welcome && d.welcome[jid] ? d.welcome[jid].message : null; } catch { return null; }
}
async function getGoodbye(jid) {
    try { const d = loadUserGroupData(); return d.goodbye && d.goodbye[jid] ? d.goodbye[jid].message : null; } catch { return null; }
}
async function setAntiBadword(groupId, type, action) {
    try { const d = loadUserGroupData(); if (!d.antibadword) d.antibadword = {}; d.antibadword[groupId] = { enabled: type === 'on', action: action || 'delete' }; saveUserGroupData(d); return true; } catch { return false; }
}
async function getAntiBadword(groupId, type) {
    try { const d = loadUserGroupData(); if (!d.antibadword || !d.antibadword[groupId]) return null; return type === 'on' ? d.antibadword[groupId] : null; } catch { return null; }
}
async function removeAntiBadword(groupId) {
    try { const d = loadUserGroupData(); if (d.antibadword && d.antibadword[groupId]) { delete d.antibadword[groupId]; saveUserGroupData(d); } return true; } catch { return false; }
}
async function setChatbot(groupId, enabled) {
    try { const d = loadUserGroupData(); if (!d.chatbot) d.chatbot = {}; d.chatbot[groupId] = { enabled }; saveUserGroupData(d); return true; } catch { return false; }
}
async function getChatbot(groupId) {
    try { const d = loadUserGroupData(); return d.chatbot?.[groupId] || null; } catch { return null; }
}
async function removeChatbot(groupId) {
    try { const d = loadUserGroupData(); if (d.chatbot && d.chatbot[groupId]) { delete d.chatbot[groupId]; saveUserGroupData(d); } return true; } catch { return false; }
}

module.exports = {
    loadUserGroupData, saveUserGroupData,
    setAntilink, getAntilink, removeAntilink,
    setAntitag, getAntitag, removeAntitag,
    incrementWarningCount, resetWarningCount,
    isSudo, addSudo, removeSudo, getSudoList,
    learnSudoLid,
    addWelcome, delWelcome, isWelcomeOn, getWelcome,
    addGoodbye, delGoodBye, isGoodByeOn, getGoodbye,
    setAntiBadword, getAntiBadword, removeAntiBadword,
    setChatbot, getChatbot, removeChatbot,
};