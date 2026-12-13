// node tools/test-backup.js
const assert = require('node:assert/strict')
const bank = require('../utils/bank')
const backup = require('../utils/backup')
const store = require('../utils/store')
const files = require('../utils/backup-file')
const { K } = store
const today = store.dayKey(new Date())
const [a, b, c] = bank.all()
const earlier = '2025-02-28'
const secret = 'PRIVATE-DO-NOT-EXPORT'
const ts = Date.now()
let db = {
  [K.exam]: '2028-01-01',
  [K.progress]: { [a.id]: { s: 2, t: ts, n: 3, stem: secret }, [b.id]: { s: 1, n: 1, t: ts } },
  [K.position]: { order: 2, id: c.id, answers: [secret] },
  [K.daily]: { [today]: 4, [earlier]: 10 },
  [K.results]: { [today]: { count: 4, right: 3, extra: secret }, [earlier]: { count: 3, right: 1 } },
  [K.fav]: { [a.id]: ts },
  [K.wrong]: { [a.id]: { c: 2, last: ts, src: 'exam', note: secret } },
  [K.history]: [{ date: '2025-03-01 12:30', score: 100, pass: true, right: 40, wrong: 10, detail: [secret] }],
  [K.settings]: { name: secret, openid: secret, darkMode: true },
  qz_lastExam: { detail: [secret] }, other: secret
}
let dialog, file, sent, disk, picker, message, refreshed = 0
const fs = {
  writeFileSync(path, text) { file = { path, text } },
  readFileSync(path) { assert.equal(path, 'chosen'); return sent },
  unlinkSync() { file = null }
}
global.wx = {
  getStorageSync: k => db[k],
  setStorageSync: (k, v) => { db[k] = v },
  removeStorageSync: k => { delete db[k] },
  showModal: opts => { dialog = opts },
  showToast: opts => { message = opts.title },
  env: { USER_DATA_PATH: 'wxfile://usr' },
  getDeviceInfo: () => ({ platform: 'ios' }),
  getFileSystemManager: () => fs,
  shareFileMessage(o) {
    assert.match(o.fileName, /\.backup$/)
    assert.equal(o.filePath, file.path)
    sent = file.text
    o.success()
    o.complete()
  },
  saveFileToDisk(o) { disk = file.text; o.complete() },
  chooseMessageFile(o) { picker = o }
}
const text = backup.snapshot()
for (const s of [secret, a.stem, a.opts[0].t, String(ts), 'openid', 'qz_settings']) assert(!text.includes(s))
const data = backup.decode(text)
assert.equal(JSON.parse(text).daily[today].accuracy, 75)
assert.equal(JSON.parse(text).wrong[a.id].num, a.num)
assert.equal(data.results[today].right, 3)
assert(!data.results[earlier])
assert.deepEqual(JSON.parse(text).distribution, [1, 0, 0, 0])
files.download()
assert.equal(file, null)
assert.equal(sent, text)
wx.getDeviceInfo = () => ({ platform: 'windows' })
files.download()
assert.equal(disk, text)
assert.equal(file, null)

// 不同设备的原设置保留，必须确认后才能覆盖。
db = { [K.settings]: { darkMode: false }, [K.exam]: '2027-03-10', other: 42 }
const before = JSON.stringify(db)
const restore = () => files.choose(() => refreshed++)
restore()
picker.fail({ errMsg: 'chooseMessageFile:fail cancel' })
assert.equal(JSON.stringify(db), before)
const pick = (size = sent.length) => picker.success({ tempFiles: [{ name: 'file.backup', size, path: 'chosen' }] })
restore()
pick(backup.MAX_BYTES + 1)
assert(!dialog)
pick()
assert.match(dialog.content, /替换/)
dialog.success({ confirm: false })
assert.equal(JSON.stringify(db), before)
const write = wx.setStorageSync
wx.setStorageSync = (k, v) => { if (k === K.wrong) throw new Error('full'); write(k,v) }
dialog.success({ confirm: true })
assert.equal(JSON.stringify(db), before)
assert.equal(refreshed, 0)
wx.setStorageSync = write
dialog.success({ confirm: true })
assert.equal(refreshed, 1)
assert.equal(store.getExamDate(), '2028-01-01')
assert.equal(store.todayAnswered(), 2)
assert.equal(store.getPosition().id, c.id)
assert.deepEqual(store.getDailyResults()[today], { count: 4, right: 3 })
assert.equal(store.getDaily()[earlier], 10)
assert.equal(store.getWrong()[a.id].c, 2)
assert.equal(store.getWrong()[a.id].src, 'exam')
assert.equal(store.getHistory()[0].score, 100)
assert(store.isFav(a.id))
assert.equal(db.other, 42)
assert.equal(db[K.settings].darkMode, false)
assert.equal(backup.snapshot(), text)
store.markAnswer(a.id, true)
assert.deepEqual(store.getDailyResults()[today], { count: 5, right: 4 })
const after = JSON.stringify(db)
for (const change of [
  o => { o.version = 2 }, o => { delete o.favorites }, o => { o.exam = '2027-02-29' },
  o => { o.progress[a.id].n = -1 }, o => { o.daily[today].right = 100 },
  o => { o.wrong[a.id].c = 1.1 }, o => { o.favorites = ['__proto__'] },
  o => { o.history[0].date = secret }, o => { o.position.id = 'missing' },
  o => { o.daily[today].accuracy = 95 }, o => { o.wrong[a.id].num = -1 }
]) {
  const raw = JSON.parse(text)
  change(raw)
  sent = JSON.stringify(raw)
  dialog = null
  restore()
  pick()
  assert(!dialog && message)
  assert.equal(JSON.stringify(db), after)
}
assert.throws(() => backup.decode('not a backup'))
delete db[K.results]
delete db[K.daily]
assert.equal(backup.decode(backup.snapshot()).daily[today], 2)
db = {}
for (const q of bank.all()) {
  const key = q.id
  ;(db[K.progress] ||= {})[key] = { s: 2, n: 7, t: ts }
  ;(db[K.wrong] ||= {})[key] = { c: 7, last: ts }
  ;(db[K.fav] ||= {})[key] = ts
}
const all = backup.snapshot()
assert(all.length < backup.MAX_BYTES)
assert.equal(Object.keys(backup.decode(all).progress).length, bank.TOTAL)
console.log('备份字段白名单、跨设备往返、旧数据、文件选择与取消、损坏拦截和写失败回滚通过')
