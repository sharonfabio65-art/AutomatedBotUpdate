const fs = require('fs');
const path = require('path');

function getPhone(sock) {
    if (!sock?.user?.id) return null;
    return String(sock.user.id).split(':')[0].split('@')[0] || null;
}

function filePath(phone) {
    if (!phone) return path.join(__dirname, '../data/prefix.json');
    const dir = path.join(__dirname, '../data/accounts', phone);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'prefix.json');
}

function getPrefixForPhone(phone) {
    try {
        const p = filePath(phone);
        if (!fs.existsSync(p)) return '.';
        const data = JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
        return String(data.prefix || '.').slice(0, 3) || '.';
    } catch { return '.'; }
}

function getPrefixFor(sock) {
    return getPrefixForPhone(getPhone(sock));
}

function setPrefixFor(sock, prefix) {
    const phone = getPhone(sock);
    const p = String(prefix || '').trim().slice(0, 3) || '.';
    try {
        fs.writeFileSync(filePath(phone), JSON.stringify({ prefix: p }, null, 2));
    } catch (e) {
        console.error('[prefix] write:', e?.message);
    }
    return p;
}

function getPrefix() { return '.'; }
function setPrefix() {}

module.exports = {
    getPhone,
    getPrefixForPhone,
    getPrefixFor,
    setPrefixFor,
    getPrefix,
    setPrefix,
};