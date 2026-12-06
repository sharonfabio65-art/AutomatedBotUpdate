const fs = require('fs')
const path = require('path')

// Keep the existing settings.js option and default limit unchanged.
let MAX_MESSAGES = 20
try {
    const settings = require('../settings.js')
    if (settings.maxStoreMessages && typeof settings.maxStoreMessages === 'number') {
        MAX_MESSAGES = settings.maxStoreMessages
    }
} catch (e) {
    // Use the safe default if settings are unavailable.
}

function createStore(options = {}) {
    return {
        messages: {}, contacts: {}, chats: {},
        filePath: options.filePath || null,
        _listeners: [],
        readFromFile(filePath = this.filePath) {
            if (!filePath) return
            try {
                if (fs.existsSync(filePath)) {
                    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
                    this.contacts = data.contacts || {}
                    this.chats = data.chats || {}
                    this.messages = data.messages || {}
                    this.cleanupData()
                }
            } catch (e) { console.warn('Failed to read store file:', e.message) }
        },
        writeToFile(filePath = this.filePath) {
            if (!filePath) return
            try {
                fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true })
                fs.writeFileSync(filePath, JSON.stringify({ contacts: this.contacts, chats: this.chats, messages: this.messages }))
            } catch (e) { console.warn('Failed to write store file:', e.message) }
        },
        cleanupData() {
            if (!this.messages) this.messages = {}
            Object.keys(this.messages).forEach(jid => {
                const chatMessages = this.messages[jid]
                if (chatMessages && typeof chatMessages === 'object' && !Array.isArray(chatMessages)) {
                    this.messages[jid] = Object.values(chatMessages).slice(-MAX_MESSAGES)
                } else if (Array.isArray(chatMessages) && chatMessages.length > MAX_MESSAGES) {
                    this.messages[jid] = chatMessages.slice(-MAX_MESSAGES)
                }
            })
        },
        bind(ev) {
            const on = (event, handler) => { ev.on(event, handler); this._listeners.push({ ev, event, handler }) }
            on('messages.upsert', ({ messages = [] }) => {
                messages.forEach(msg => {
                    if (!msg.key?.remoteJid) return
                    const jid = msg.key.remoteJid
                    this.messages[jid] = this.messages[jid] || []
                    this.messages[jid].push(msg)
                    if (this.messages[jid].length > MAX_MESSAGES) this.messages[jid] = this.messages[jid].slice(-MAX_MESSAGES)
                })
            })
            on('contacts.update', (contacts = []) => {
                contacts.forEach(contact => {
                    if (contact.id) this.contacts[contact.id] = { id: contact.id, name: contact.notify || contact.name || '' }
                })
            })
            on('chats.set', (chats = []) => {
                this.chats = {}
                chats.forEach(chat => { this.chats[chat.id] = { id: chat.id, subject: chat.subject || '' } })
            })
        },
        unbind() {
            for (const { ev, event, handler } of this._listeners) {
                if (typeof ev.off === 'function') ev.off(event, handler)
                else if (typeof ev.removeListener === 'function') ev.removeListener(event, handler)
            }
            this._listeners.length = 0
        },
        clearData() { this.messages = {}; this.contacts = {}; this.chats = {} },
        clear() { this.unbind(); this.clearData() },
        async loadMessage(jid, id) { return this.messages[jid]?.find(m => m.key.id === id) || null },
        getStats() {
            let totalMessages = 0
            Object.values(this.messages).forEach(chatMessages => { if (Array.isArray(chatMessages)) totalMessages += chatMessages.length })
            return { messages: totalMessages, contacts: Object.keys(this.contacts).length, chats: Object.keys(this.chats).length, maxMessagesPerChat: MAX_MESSAGES }
        }
    }
}

// Backwards-compatible default store for existing command modules.
const defaultStore = createStore({ filePath: './baileys_store.json' })
defaultStore.createStore = createStore
module.exports = defaultStore
