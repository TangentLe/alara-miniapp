// 在纽约夏令时切换日附近生成日历，验证本地日期、补位和连续日期范围。
const assert = require('node:assert/strict')
process.env.TZ = 'America/New_York'
const RealDate = Date
let now = new RealDate('2026-10-28T12:00:00').getTime()
global.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])) }
  static now() { return now }
}
const memory = {}
global.wx = {
  getStorageSync: key => memory[key],
  setStorageSync: (key, val) => { memory[key] = val }
}
const store = require('../utils/store')
const practice = require('../pages/index/practice')
const home = { data: {}, setData(data) { Object.assign(this.data, data) } }
function calendar(end) {
  store.setExamDate(end)
  practice.refresh.call(home)
  const hm = home.data.hm
  assert.equal(hm.cells.filter(c => c.isToday).length, 1)
  assert.equal(hm.cells.find(c => c.isToday).key, hm.todayKey)
  for (const c of hm.cells) {
    if (c.empty) assert.equal(c.day, undefined)
    else assert.equal(c.day, Number(c.key.slice(-2)))
  }
  assert.deepEqual(hm.weekLabel, ['一', '二', '三', '四', '五', '六', '日'])
  assert.equal(hm.weeks, Math.ceil(hm.cells.length / hm.weekLabel.length))
  return hm
}
const normal = calendar('2026-11-17')
assert(!normal.weekColumns)
assert.equal(normal.cells.find(c => c.key === '2026-11-08').label, 8)
assert.equal(normal.cells.find(c => c.key === '2026-10-31').nextMonth, false)
assert.equal(normal.cells.find(c => c.key === '2026-11-01').nextMonth, true)
let hm = calendar('2026-11-18')
assert(!hm.weekColumns)
assert.equal(hm.cells.filter(c => !c.empty).length, 22)
assert.equal(new Set(hm.cells.map(c => c.key)).size, hm.cells.length)
assert(hm.cells.every(c => c.empty || c.label === c.day))
// 周三起算，首周不满七天。第七周的周一即使总天数不足 42 天也切换。
hm = calendar('2026-12-06')
assert.equal(hm.weeks, 6)
assert(!hm.weekColumns)
hm = calendar('2026-12-07')
assert.equal(hm.weeks, 7)
assert(hm.weekColumns)
// 当前周跨月，其他周的周一、周五和考试日不再额外显示数字。
const labels = hm => hm.cells.filter(c => c.label).map(c => c.label)
assert.deepEqual(labels(hm), [28, 29, 30, 31, 1, 10, 20, 30, 1])
assert(hm.cells.at(-1).exam)
assert.equal(hm.cells.at(-1).label, '')
hm = calendar('2027-12-31')
// 超过一年也不拆页，首尾和中间的每一天都能在同一份网格中找到。
assert(!('page' in hm || 'pages' in hm))
assert.equal(hm.anchor, '')
const allDays = hm.cells.filter(c => !c.empty)
assert.equal(allDays[0].key, '2026-10-28')
assert.equal(allDays.at(-1).key, '2027-12-31')
assert(allDays.at(-1).exam)
assert.equal(allDays.filter(c => c.nextMonth).length, 30)
assert(!allDays.at(-1).nextMonth)
for (let i = 1; i < allDays.length; i++) {
  assert.equal(Date.parse(allDays[i].key) - Date.parse(allDays[i - 1].key), 86400000)
}
// 竖屏定位今天，横屏仅在按列显示时设置横向滚动锚点。
memory.qz_daily = { '2026-09-28': 1 }
hm = calendar('2026-11-01')
assert.equal(hm.weeks, 5)
assert.equal(hm.todayKey, '2026-10-28')
assert.equal(hm.anchor, '')
hm = calendar('2026-11-08')
assert.equal(hm.weeks, 6)
assert(!hm.weekColumns)
assert.equal(hm.anchor, '')
assert(hm.cells.every(c => c.label === c.day))
hm = calendar('2026-11-09')
assert.equal(hm.weeks, 7)
assert(hm.weekColumns)
assert.equal(hm.anchor, '2026-10-14')
memory.qz_daily = { '2026-07-19': 13 }
hm = calendar('2026-11-05')
assert.equal(hm.cells.find(c => !c.empty).key, '2026-07-19')
assert.equal(hm.cells.at(-1).key, '2026-11-05')
assert.equal(hm.anchor, '2026-10-14')
const anchor = hm.cells.findIndex(c => c.key === hm.anchor)
assert(anchor >= 0)
assert.equal(hm.cells.findIndex(c => c.isToday) - anchor, 14)
assert.equal(hm.cells.filter(c => c.month).length, 5)
assert(hm.cells.every(c => !c.month || c.label))
assert.equal(hm.cells.find(c => !c.empty).label, '')
assert.deepEqual(hm.cells.filter(c => c.portraitMonth).map(c => [c.portraitMonth, c.day]),
  [[7, 19], [8, 1], [9, 1], [10, 1], [11, 1]])
assert.deepEqual(labels(hm).slice(-10), [1, 10, 20, 26, 27, 28, 29, 30, 31, 1])
// 平年和闰年二月，以及 30、31 天的月份。
const months = calendar('2028-03-02')
for (const [key, label] of [['2027-02-28', 28], ['2027-04-30', 30], ['2027-12-31', 31],
  ['2028-02-28', ''], ['2028-02-29', 29], ['2028-03-01', 1]]) {
  assert.equal(months.cells.find(c => c.key === key).label, label)
}
delete memory.qz_daily
memory.qz_progress = { first: { s: 1, n: 2, t: now } }
store.markAnswer('first', true)
assert.equal(store.getDaily()['2026-10-28'], 2)
for (let i = 0; i < 50; i++) store.markAnswer('test' + i, true)
now += 86400000
store.markAnswer('first', false)
hm = calendar('2027-01-30')
const yesterday = hm.cells.find(c => c.key === '2026-10-28')
const today = hm.cells.find(c => c.isToday)
assert.equal(yesterday.count, 52)
assert.equal(today.label, 29)
assert.equal(today.count, 1)
assert(yesterday.heat > today.heat)
store.markAnswer('first', true)
assert(calendar('2027-01-30').cells.find(c => c.isToday).heat > today.heat)
assert.equal(store.todayAnswered(), 1)
// 当地时间周日仍属本周，到周一切换至下一周。
now = new RealDate('2026-11-01T23:30:00').getTime()
assert.deepEqual(labels(calendar('2026-12-07')), [28, 29, 30, 31, 1, 10, 20, 30, 1])
now = new RealDate('2026-11-02T00:30:00').getTime()
assert.deepEqual(labels(calendar('2026-12-07')), [31, 1, 2, 3, 4, 5, 6, 7, 8, 10, 20, 30, 1])
// 12 月末的下月为次年 1 月。刷新资料时保留当天手势状态，跨日重新淡显。
now = new RealDate('2026-12-31T12:00:00').getTime()
hm = calendar('2027-02-01')
assert.deepEqual(hm.cells.filter(c => c.nextMonth).map(c => c.key),
  hm.cells.filter(c => c.key.startsWith('2027-01-')).map(c => c.key))
assert.equal(hm.cells.filter(c => c.nextMonth).length, 31)
home.data.landscape = true
practice.actions.onCalendarSwipe.call(home)
assert.notEqual(home.data.calendarRevealedOn, hm.todayKey)
home.data.landscape = false
practice.actions.onCalendarSwipe.call(home)
assert.equal(home.data.calendarRevealedOn, calendar('2027-02-01').todayKey)
now += 86400000
hm = calendar('2027-02-01')
assert.notEqual(home.data.calendarRevealedOn, hm.todayKey)
assert.deepEqual(hm.cells.filter(c => c.nextMonth).map(c => c.key), ['2027-02-01'])
console.log('横屏六周分界、夏令时、跨年连续日历、自然周切换、月末标签、竖屏逐日显示、次月淡显、跨日重做和动态色阶通过')
