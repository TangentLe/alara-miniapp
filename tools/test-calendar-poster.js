// node tools/test-calendar-poster.js
const assert = require('node:assert/strict')
const store = require('../utils/store')
const { accuracy } = require('../utils/calendar-poster')
const home = require('../pages/index/home')
const memory = {}
const today = new Date()
function offset(days) {
  const date = new Date(today)
  date.setDate(date.getDate() + days)
  return date
}
const key = n => store.dayKey(offset(n))
const commands = []
const ctx = {
  scale(s) { this.factor *= s },
  translate() {},
  save() { this.saved = this.factor },
  restore() { this.factor = this.saved },
  fillText(s, x, y) { commands.push({ s, x, y }) },
  drawImage(img, x, y) { commands.push({ s: img.src, x, y }) },
  fillRect() {}, beginPath() {}, moveTo() {}, arcTo() {}, closePath() {},
  stroke() {}, fill() {}, clip() {}
}
const canvas = {
  getContext() { return ctx },
  createImage() {
    return { set src(v) { this.url = v; this.onload() }, get src() { return this.url } }
  }
}
let task
global.wx = {
  getStorageSync: k => memory[k],
  setStorageSync: (k, v) => { memory[k] = v },
  getWindowInfo: () => ({ windowWidth: 820, windowHeight: 1180 }),
  createSelectorQuery: () => ({
    in() { return this },
    select(s) { assert.equal(s, '#share-poster'); return this },
    fields() { return this },
    exec(cb) { task = cb([{ node: canvas }]) }
  }),
  canvasToTempFilePath(o) {
    assert(o.destWidth <= 4000 && o.destHeight <= 4000)
    o.success({ tempFilePath: 'wxfile://calendar.png' })
  }
}

async function test() {
  // 旧记录中前天缺失一次，昨天可完整还原。今天重复提交不应改写昨天。
  memory.qz_daily = { [key(-2)]: 2, [key(-1)]: 2 }
  memory.qz_progress = {
    a: { t: offset(-2).getTime(), s: 1 },
    b: { t: offset(-1).getTime(), s: 1 },
    c: { t: offset(-1).getTime(), s: 2 }
  }
  store.markAnswer('b', false)
  const todayCell = { key: key(0), count: 1 }
  assert.equal(accuracy(todayCell, store.getDailyResults()), '0%')
  store.markAnswer('b', true)
  store.markAnswer('b', true)
  const results = store.getDailyResults()
  assert.deepEqual(results[key(0)], { count: 3, right: 2 })
  assert.equal(accuracy({ key: key(-2), count: 2 }, results), '—')
  assert.equal(accuracy({ key: key(-1), count: 2 }, results), '50%')
  assert.equal(accuracy({ key: key(0), count: 3 }, results), '67%')
  assert.equal(accuracy({ key: key(0), count: 0 }, results), '—')
  assert.equal(accuracy({ key: key(1), count: 0, future: true }, results), '—')

  const page = home(0)
  page.setData = (patch, cb) => { Object.assign(page.data, patch); if (cb) cb() }
  for (const days of [0, 98, 365]) {
    store.setExamDate(key(days))
    page.onShow()
    commands.length = 0
    ctx.factor = 1
    page.shareCalendar()
    await task
    assert.equal(page.data.posterTitle, '刷题日历')
    assert.equal(page.data.posterPath, 'wxfile://calendar.png')
    const dates = commands.filter(c => /^\d+\/\d+$/.test(c.s))
    assert.equal(dates.length, days + 3)
    const expected = ['—', '50%', '67%']
    dates.forEach((date, i) => {
      const j = commands.indexOf(date)
      assert.equal(commands[j + 1].s, (i < 2 ? 2 : i === 2 ? 3 : 0) + ' 题')
      assert.equal(commands[j + 2].s, expected[i] || '—')
    })
    for (const s of ['★', 'RT辐射防护刷题', '/assets/quiz-qr.jpg', '/assets/logo.png']) {
      assert.equal(commands.filter(c => c.s === s).length, 1)
    }
    assert(commands.every(c => c.x >= 0 && c.y >= 0 && c.x * ctx.factor < canvas.width && c.y * ctx.factor < canvas.height))
    page.closePoster()
  }
  console.log('日历分享：重复刷题、历史迁移、缺失值、14 周与跨年分栏、每格题量和正确率通过')
}
test().catch(err => { console.error(err); process.exitCode = 1 })
