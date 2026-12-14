// node tools/test-backup-tap.js
const assert = require('node:assert/strict')
const vm = require('node:vm')
const { randomBytes } = require('node:crypto')
const local = new Map()
const pending = []
const shares = []
const messages = []
const memory = { qz_examDate: '2027-02-21' }
const fs = {
  readdirSync() { return [] },
  writeFileSync(path, data) { local.set(path, data) },
  // 模拟开发者工具：readFileSync 返回 Uint8Array 视图而不是 ArrayBuffer。
  readFileSync(path) { const v = path === 'chosen' ? sent : local.get(path); return v instanceof ArrayBuffer ? new Uint8Array(v) : v },
  unlinkSync(path) { local.delete(path) }
}
let tapping = false
global.wx = {
  env: { USER_DATA_PATH: 'wxfile://usr' },
  getStorageSync: k => memory[k],
  getDeviceInfo: () => ({ platform: 'ios' }),
  getFileSystemManager: () => fs,
  getRandomValues({length, success, fail}) {
    pending.push(ok => ok
      ? success({randomValues: Uint8Array.from(randomBytes(length)).buffer})
      : fail(new Error('failed')))
  },
  shareFileMessage(o) { shares.push({ tapping, ...o }) },
  showToast(o) { messages.push(o.title) }
}
const shelf = require('../pages/index/shelf')
const crypto = require('../utils/backup-crypto')
const home = {
  ...shelf.actions,
  data: { ...shelf.data, active: 0 },
  setData(patch) { Object.assign(this.data, patch) }
}
function tap() {
  tapping = true
  const result = home.downloadProgress()
  tapping = false
  return result
}
async function test() {
  const first = home.openShelf()
  assert(home.data.preparingBackup)
  tap()
  assert.equal(pending.length, 1)
  pending.shift()(true)
  await first
  assert.equal(shares.length, 0)
  assert(!home.data.preparingBackup)
  tap()
  tap()
  assert.equal(shares.length, 1)
  const initial = shares[0]
  assert(initial.tapping)
  assert(local.has(initial.filePath))
  initial.fail({errMsg:'shareFileMessage:fail busy'})
  initial.complete()
  assert.match(messages.pop(), /正忙/)
  tap()
  assert.equal(shares.length, 2)
  assert.equal(shares[1].filePath, initial.filePath)
  shares[1].fail({errMsg:'shareFileMessage:fail cancel'})
  shares[1].complete()
  assert.equal(messages.length, 0)
  home.startSearch()
  tap()
  assert.equal(shares.length, 2)
  memory.qz_examDate = '2027-03-21'
  const afterSearch = home.cancelSearch()
  pending.shift()(true)
  await afterSearch
  tap()
  assert.equal(shares.length, 3)
  assert.equal(JSON.parse(crypto.open(local.get(shares[2].filePath))).exam, memory.qz_examDate)
  shares[2].complete()
  home.closeShelf()
  assert(local.has(shares[2].filePath))
  const kept = local.size

  // 迟到的回调不能覆盖新一轮结果，也不能在离开后自动分享。
  const old = home.openShelf()
  home.closeShelf()
  const fresh = home.openShelf()
  pending.pop()(true)
  await fresh
  const active = home._backupFile
  pending.shift()(true)
  await old
  assert.equal(active, home._backupFile)
  assert.equal(local.size, kept + 1)
  home.closeShelf()
  assert.equal(local.size, kept)
  const broken = home.openShelf()
  pending.shift()(false)
  await broken
  assert(home.data.backupFailed)
  const retry = tap()
  pending.shift()(true)
  await retry
  assert(!home.data.backupFailed)
  assert.equal(shares.length, 3)
  tap()
  assert.equal(shares.length, 4)
  assert(shares.every(s => s.tapping))
  assert.equal(messages.length, 0)
  // 视图偏移与非字节输入也按同一套格式校验处理。
  const raw = new Uint8Array(local.get(shares[shares.length - 1].filePath))
  const padded = new Uint8Array(raw.length + 8)
  padded.set(raw, 8)
  assert.equal(crypto.open(padded.subarray(8)), crypto.open(raw))
  // 开发者工具返回跨域 ArrayBuffer：instanceof 为 false，但仍应正常解密。
  const cross = vm.runInNewContext('new ArrayBuffer(' + raw.byteLength + ')')
  new Uint8Array(cross).set(raw)
  assert.equal(crypto.open(cross), crypto.open(raw))
  assert.throws(() => crypto.open({ byteLength: raw.byteLength }), /备份格式无效/)
  assert.throws(() => crypto.open('plain text'), /备份格式无效/)
  assert.throws(() => crypto.open(null), /备份格式无效/)
  console.log('异步加密后首次点击同步分享、重复点击、取消和重试、搜索后刷新、迟到回调及临时文件清理通过')
}
test().catch(err => { console.error(err); process.exitCode = 1 })
