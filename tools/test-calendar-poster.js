// node tools/test-calendar-poster.js
const assert = require('node:assert/strict')
const store = require('../utils/store')
const { accuracy } = require('../utils/calendar-poster')
const home = require('../pages/index/home')
const memory = {}
const RealDate = Date
let today = new RealDate('2026-11-01T12:00:00')
global.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [today.getTime()])) }
  static now() { return today.getTime() }
}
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
  fillText(s, x, y) { commands.push({ s, x, y, align: this.textAlign, font: this.font, color: this.fillStyle }) },
  drawImage(img, x, y, w, h) { commands.push({ s: img.src, x, y, w, h }) },
  fillRect() {}, beginPath() {}, moveTo() {}, arcTo() {}, closePath() {},
  stroke() {}, fill() {}, clip() {}
}
const canvas = {
  getContext() { return ctx },
  createImage() {
    return { width: 1819, height: 393, set src(v) { this.url = v; this.onload() }, get src() { return this.url } }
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
  assert.equal(accuracy({ key: key(-2), count: 2 }, results), '')
  assert.equal(accuracy({ key: key(-1), count: 2 }, results), '50%')
  assert.equal(accuracy({ key: key(0), count: 3 }, results), '67%')
  assert.equal(accuracy({ key: key(0), count: 0 }, results), '')
  assert.equal(accuracy({ key: key(1), count: 0, future: true }, results), '')
  assert.equal(accuracy(todayCell, { [key(0)]: { count: 1 } }), '')

  // 跨年场景只有上周一刷过一道题，真实的 0% 仍要显示。
  memory.qz_daily['2026-12-21'] = 1
  memory.qz_daily_results['2026-12-21'] = { count: 1, right: 0 }
  memory.qz_daily['2026-12-05'] = 0
  memory.qz_daily['2026-12-08'] = 4
  memory.qz_daily_results['2026-12-08'] = { count: 4, right: 3 }
  memory.qz_daily['2026-12-09'] = 25
  memory.qz_daily_results['2026-12-09'] = { count: 25, right: 19 }

  const page = home(0)
  page.setData = (patch, cb) => { Object.assign(page.data, patch); if (cb) cb() }
  for (const [dateKey, days, title, firstDay, lastDay] of [
    ['2026-11-01', 0, '2026年11月', '10 / 26', '1'],
    ['2026-11-01', 98, '2026年11月', '10 / 26', '1'],
    ['2026-11-02', 0, '2026年11月', '10 / 26', '2'],
    ['2026-11-09', 0, '2026年11月', '11 / 9', '11 / 9'],
    ['2026-12-12', -7, '2026年12月', '12 / 7', '12'],
    ['2026-12-31', 365, '2026年12月', '12 / 21', '31'],
    ['2027-01-01', 1, '2027年1月', '12 / 21', '1']
  ]) {
    today = new RealDate(dateKey + 'T12:00:00')
    store.setExamDate(key(days))
    page.onShow()
    commands.length = 0
    ctx.factor = 1
    page.shareCalendar()
    await task
    assert.equal(page.data.posterTitle, '刷题日历')
    assert.equal(page.data.posterPath, 'wxfile://calendar.png')
    const dates = commands.filter(c => /^(?:\d+ \/ )?\d+$/.test(c.s))
    const thisMonday = -(today.getDay() + 6) % 7
    const first = dates.length > 7 ? thisMonday - 7 : thisMonday
    assert.equal(dates.length, 1 - first)
    assert.equal(dates[0].s, firstDay)
    assert.equal(dates[dates.length - 1].s, lastDay)
    if (dates.length > 7) assert(dates[7].y > dates[0].y)
    assert.equal(canvas.height, dates.length > 7 ? 862 : 696)
    assert(!commands.some(c => /^(0\s*题|[-—])$/.test(c.s)))
    assert.equal(commands[0].s, '刷题日历')
    assert.equal(commands[1].s, title)
    assert(commands[0].y < commands[1].y)
    assert(!commands.some(c => c.s === 'RT辐射防护刷题'))
    const mark = commands.find(c => c.s === '/assets/share-wordmark.png')
    const qr = commands.find(c => c.s === '/assets/quiz-qr.jpg')
    assert.equal(mark.x, 28)
    assert.equal(mark.y + mark.h / 2, qr.y + qr.h / 2)
    assert(mark.x + mark.w < qr.x)
    assert(!commands.some(c => /蓝框|累计|刷题量|正确率/.test(c.s)))
    dates.forEach((date, i) => {
      const day = key(first + i)
      const count = memory.qz_daily[day]
      const top = 140 + Math.floor(i / 7) * 83
      assert.equal(date.s, i === 0 ? firstDay : String(Number(day.slice(-2))))
      assert.equal(date.y, top + (count ? 16 : 38))
      assert.match(date.font, count ? /\b14px\b/ : /\b17px\b/)
      assert.equal(date.align, 'center')
      assert.equal(date.x, dates[i % 7].x)
      const lines = commands.filter(c => c.x === date.x && c.y > date.y && c.y < top + 76)
      const rate = ({
        '2026-10-31': '50%', '2026-11-01': '67%', '2026-12-21': '0%',
        '2026-12-08': '75%', '2026-12-09': '76%'
      })[day]
      const expected = count ? [count + ' 题'] : []
      if (rate) expected.push(rate)
      assert.deepEqual(lines.map(c => c.s), expected, day)
      if (count) assert.equal(lines[0].color, '#162F42')
      if (rate) assert.equal(lines[1].color, rate === '76%' ? '#245D54' : '#162F42')
    })
    assert.equal(commands.filter(c => c.s === '★').length, days >= first && days <= 0 ? 1 : 0)
    for (const s of ['/assets/share-wordmark.png', '/assets/quiz-qr.jpg', '/assets/logo.png']) {
      assert.equal(commands.filter(c => c.s === s).length, 1)
    }
    assert(commands.every(c => c.x >= 0 && c.y >= 0 && c.x * ctx.factor < canvas.width && c.y * ctx.factor < canvas.height))
    page.closePoster()
  }
  console.log('日历分享：空上周收起、单行和双行高度、跨月跨年、空值隐藏、真实 0% 通过')
}
test().catch(err => { console.error(err); process.exitCode = 1 })
