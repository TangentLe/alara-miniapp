// node tools/test-backup.js
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const codec = require('../utils/backup-crypto')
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
let dialog, shared, sent, disk, picker, message, refreshed = 0
const local = new Map()
const modified = new Map()
const fs = {
  statSync(path) { return { lastModifiedTime: modified.get(path) || ts } },
  writeFileSync(path, text) { local.set(path, text) },
  readFileSync(path) { return path === 'chosen' ? sent : local.get(path) },
  readdirSync(dir) { return [...local.keys()].map(path => path.slice(dir.length + 1)) },
  unlinkSync(path) { local.delete(path) }
}
global.wx = {
  getRandomValues: ({ length, success }) => success({ randomValues: Uint8Array.from(randomBytes(length)).buffer }),
  getStorageSync: k => db[k],
  setStorageSync: (k, v) => { db[k] = v },
  removeStorageSync: k => { delete db[k] },
  showModal: opts => { dialog = opts },
  showToast: opts => { message = opts.title },
  env: { USER_DATA_PATH: 'wxfile://usr' },
  getDeviceInfo: () => ({ platform: 'ios' }),
  getFileSystemManager: () => fs,
  shareFileMessage(o) {
    shared = o
    if (o.success) o.success()
    if (o.complete) o.complete()
  },
  saveFileToDisk(o) { disk = o.filePath; o.complete() },
  chooseMessageFile(o) { picker = o }
}
async function test() {
  const text = backup.snapshot()
  for (const s of [secret, a.stem, a.opts[0].t, String(ts), 'openid', 'qz_settings']) assert(!text.includes(s))
  const data = backup.decode(text)
  assert.equal(JSON.parse(text).daily[today].accuracy, 75)
  assert.equal(JSON.parse(text).wrong[a.id].num, a.num)
  assert.equal(data.results[today].right, 3)
  assert(!data.results[earlier])
  assert.deepEqual(JSON.parse(text).distribution, [1, 0, 0, 0])
  // 本地月日与十六进制后缀都应补零。强制重名，验证不会覆盖先前的加密副本。
  const RealDate = Date
  const random = Math.random
  let first
  try {
    global.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : [2026, 2, 7, 0, 1])) }
    }
    Math.random = () => 0x0a3f / 0x10000
    files.download(await files.prepare())
    assert.equal(shared.fileName, 'RTsafe-0307 0a3f.bak')
    first = shared.filePath
    files.download(await files.prepare())
    assert.equal(shared.fileName, 'RTsafe-0307 0a40.bak')
  } finally {
    global.Date = RealDate
    Math.random = random
  }
  assert.equal(shared.filePath, wx.env.USER_DATA_PATH + '/' + shared.fileName)
  assert.equal(message, undefined)
  // 模拟聊天在分享接口返回后才读取文件，并且此时用户又点了一次下载。
  assert.notEqual(shared.filePath, first)
  sent = fs.readFileSync(first)
  assert(sent instanceof ArrayBuffer)
  assert.equal(codec.open(sent), text)
  assert(!Buffer.from(sent).includes(a.id))
  assert(!Buffer.from(sent).includes('2028-01-01'))
  assert.equal(codec.open(fs.readFileSync(shared.filePath)), text)
  assert.notDeepEqual(sent, fs.readFileSync(shared.filePath))
  const stale = 'wxfile://usr/RT-study-' + (ts - 25 * 3600000) + '.txt'
  const expiredBackup = stale.replace('.txt', '.backup')
  const unrelated = 'wxfile://usr/notes.txt'
  local.set(stale, text)
  local.set(expiredBackup, text)
  local.set(unrelated, 'keep')
  const oldSeconds = 'wxfile://usr/RTsafe-1231FFFF.backup'
  const oldMillis = 'wxfile://usr/RTsafe-0101 beef.bak'
  const recent = 'wxfile://usr/RTsafe-1225 0001.bak'
  for (const path of [oldSeconds, oldMillis, recent]) local.set(path, text)
  modified.set(oldSeconds, Math.floor(ts / 1000) - 25 * 3600)
  modified.set(oldMillis, ts - 25 * 3600000)
  modified.set(recent, Math.floor(ts / 1000) - 23 * 3600)
  files.cleanExpired()
  assert(!local.has(oldSeconds) && !local.has(oldMillis) && local.has(recent))
  assert(!local.has(stale) && !local.has(expiredBackup))
  assert(local.has(first) && local.has(unrelated))
  const writeFile = fs.writeFileSync
  fs.writeFileSync = (path, value) => writeFile(path, value.slice(0, 30))
  shared = null
  await assert.rejects(files.prepare(), /生成失败/)
  assert.equal(shared, null)
  fs.writeFileSync = writeFile
  wx.getDeviceInfo = () => ({ platform: 'windows' })
  const desktop = await files.prepare()
  files.download(desktop)
  files.release(desktop)
  assert.match(disk, /\/RTsafe-\d{4} [0-9a-f]{4}\.bak$/)
  assert(!local.has(disk))
  assert.equal(codec.open(fs.readFileSync(first)), text)

  // 不同设备的原设置保留，必须确认后才能覆盖。
  db = { [K.settings]: { darkMode: false }, [K.exam]: '2027-03-10', other: 42 }
  const before = JSON.stringify(db)
  const restore = () => files.choose(() => refreshed++)
  // 微信先确认隐私授权。等待或拒绝期间不打开聊天列表，不更改进度。
  let auth, requests = 0
  wx.requirePrivacyAuthorize = opts => { requests++; auth = opts }
  restore()
  restore()
  assert.equal(requests, 1)
  assert(!picker)
  auth.fail({ errno: 104 })
  assert.match(message, /未同意隐私指引/)
  assert(!picker)
  restore()
  auth.fail({ errno: 112 })
  assert.match(dialog.title, /隐私授权/)
  assert(!picker)
  dialog = null
  assert.equal(JSON.stringify(db), before)
  restore()
  auth.success()
  assert.deepEqual(picker.extension, ['bak', 'backup'])
  picker.fail({ errno: 112 })
  assert.match(dialog.title, /文件选择/)
  assert.doesNotMatch(dialog.content, /尚未.*声明/)
  dialog = null
  // 已同意过指引时微信直接返回成功。
  wx.requirePrivacyAuthorize = opts => opts.success()
  // 选择器被微信拦截时，还没有拿到备份，不应报读取失败或进入覆盖确认。
  for (const err of [{ errno: 112 }, { errMsg: 'chooseMessageFile:fail api scope is not declared in the privacy agreement' }]) {
    restore()
    picker.fail(err)
    assert.match(dialog.content, /选中的文件.*112/)
    assert.equal(dialog.showCancel, false)
    assert.equal(dialog.success, undefined)
    dialog = null
  }
  restore()
  picker.fail({ errno: 103 })
  assert.match(message, /未获得文件选择授权/)
  restore()
  picker.fail({ errno: 104 })
  assert.match(message, /未获得文件选择授权/)
  assert.equal(JSON.stringify(db), before)
  delete wx.requirePrivacyAuthorize
  restore()
  picker.fail({ errCode: 999, errMsg: 'chooseMessageFile:fail' })
  assert.match(message, /打开文件列表.*999/)
  message = undefined
  restore()
  picker.fail({ errMsg: 'chooseMessageFile:fail cancel' })
  assert(!message && !dialog && !refreshed)
  assert.equal(JSON.stringify(db), before)
  const pick = (size = sent.byteLength, name = 'file.bak') => picker.success({ tempFiles: [{ name, size, path: 'chosen' }] })
  restore()
  assert.deepEqual(picker.extension, ['bak', 'backup'])
  const valid = sent
  for (let i = 0; i < valid.byteLength; i++) {
    sent = valid.slice(0)
    new Uint8Array(sent)[i] ^= 1
    pick()
    assert(!dialog)
  }
  sent = valid
  pick(codec.MAX_BYTES + 1)
  pick(valid.byteLength, 'file.txt')
  pick(valid.byteLength - 1)
  assert(!dialog)
  for (sent of [valid.slice(0, -1), Uint8Array.from(Buffer.from(text)).buffer,
    Uint8Array.from(Buffer.from(text.replace('2028-01-01', '2028-01-02'))).buffer]) {
    pick()
    assert(!dialog)
  }
  assert.equal(JSON.stringify(db), before)
  sent = valid
  pick(valid.byteLength, 'RT-study-' + ts + '.backup')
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
    sent = await codec.seal(JSON.stringify(raw))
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
  assert.equal(codec.open(await codec.seal(all)), all)
  const bytes = 'a'.repeat(backup.MAX_BYTES)
  const large = await codec.seal(bytes)
  assert.equal(large.byteLength, codec.MAX_BYTES)
  assert.equal(codec.open(large), bytes)
  wx.getDeviceInfo = () => ({ platform: 'ios' })
  wx.getRandomValues = ({fail}) => fail(new Error('random unavailable'))
  shared = null
  await assert.rejects(files.prepare(), /生成失败/)
  assert.equal(shared, null)
  console.log('加密备份、逐字节篡改、截断、明文伪装、随机数故障、全题库及上限测试通过')
}
test().catch(err => { console.error(err); process.exitCode = 1 })
