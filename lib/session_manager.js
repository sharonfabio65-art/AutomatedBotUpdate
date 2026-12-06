// Central registry for one active WhatsApp socket per phone number.
class SessionManager {
    constructor() { this.accounts = new Map() }
    normalizePhone(phone) { return String(phone || '').replace(/[^0-9]/g, '') }
    get(phone) { return this.accounts.get(this.normalizePhone(phone)) || null }
    register(phone, sessionId, authPath) {
        const cleanPhone = this.normalizePhone(phone)
        if (!cleanPhone) throw new Error('A valid phone number is required')
        const existing = this.accounts.get(cleanPhone)
        if (existing) return { account: existing, created: false }
        const account = {
            phone: cleanPhone, sessionId, authPath, socket: null, store: null,
            storeWriteTimer: null, reconnectTimer: null, reconnectAttempts: 0,
            status: 'starting', stopRequested: false, createdAt: Date.now(), lastConnectedAt: null
        }
        this.accounts.set(cleanPhone, account)
        return { account, created: true }
    }
    setSocket(phone, socket) {
        const account = this.get(phone)
        if (!account) return false
        account.socket = socket || null
        account.status = socket ? 'connecting' : 'disconnected'
        return true
    }
    markConnected(phone) {
        const account = this.get(phone)
        if (!account) return false
        account.status = 'connected'; account.reconnectAttempts = 0
        account.lastConnectedAt = Date.now(); account.stopRequested = false
        return true
    }
    scheduleReconnect(phone, callback, waitMs = 5000) {
        const account = this.get(phone)
        if (!account || account.stopRequested || account.reconnectTimer) return false
        account.status = 'reconnecting'; account.reconnectAttempts += 1
        account.reconnectTimer = setTimeout(async () => {
            account.reconnectTimer = null
            if (account.stopRequested || this.get(phone) !== account) return
            try { await callback() } catch (error) { console.error(`Reconnect failed for ${account.phone}:`, error) }
        }, waitMs)
        if (typeof account.reconnectTimer.unref === 'function') account.reconnectTimer.unref()
        return true
    }
    clearReconnect(phone) {
        const account = this.get(phone)
        if (account?.reconnectTimer) { clearTimeout(account.reconnectTimer); account.reconnectTimer = null }
    }
    cleanupMemory(phone) {
        const account = this.get(phone)
        if (!account) return null
        const before = account.store?.getStats?.() || null
        if (account.store?.clearData) account.store.clearData()
        if (account.socket?.msgRetryCounterCache?.clear) account.socket.msgRetryCounterCache.clear()
        return { phone: account.phone, before, after: account.store?.getStats?.() || null }
    }
    remove(phone) {
        const cleanPhone = this.normalizePhone(phone)
        const account = this.accounts.get(cleanPhone)
        if (!account) return null
        account.stopRequested = true; this.clearReconnect(cleanPhone)
        if (account.storeWriteTimer) clearInterval(account.storeWriteTimer)
        if (account.pairingTimeout) clearTimeout(account.pairingTimeout)
        if (account.store?.clear) account.store.clear()
        this.accounts.delete(cleanPhone)
        return account
    }
    list() {
        return Array.from(this.accounts.values()).map(account => ({
            phone: account.phone, status: account.status, createdAt: account.createdAt,
            lastConnectedAt: account.lastConnectedAt, reconnectAttempts: account.reconnectAttempts,
            storeStats: account.store?.getStats?.() || null
        }))
    }
}
module.exports = new SessionManager()
