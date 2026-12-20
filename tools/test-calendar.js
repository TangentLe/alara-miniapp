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
  const future = hm.cells.filter(c => c.future)
  if (future.length > 1) {
    assert.equal(future[0].opacity, .25)
    for (let i = 1; i < future.length; i++) {
      assert(future[i].opacity > future[i - 1].opacity, future[i].key)
    }
  }
  for (const c of hm.cells) {
    if (c.empty) assert.equal(c.day, undefined)
    else assert.equal(c.day, Number(c.key.slice(-2)))
    if (c.exam) assert.equal(c.label, c.day)
    if (!c.empty) assert(c.opacity >= .25 && c.opacity <= 1)
    if (c.exam || c.isToday) assert.equal(c.opacity, 1)
  }
  assert.deepEqual(hm.weekLabel, ['一', '二', '三', '四', '五', '六', '日'])
  assert.equal(hm.weeks, Math.ceil(hm.cells.length / hm.weekLabel.length))
  return hm
}
// 变化跨月和夏令时，数字只按自然日渐变，与做题数量无关。
memory.qz_daily = { '2026-10-24': 100, '2026-10-26': 1 }
const gradient = calendar('2026-11-02').cells.filter(c => !c.empty)
assert.deepEqual(gradient.map(c => c.opacity),
  [.25, .4375, .625, .8125, 1, .25, .4375, .625, .8125, 1])
// 日夜两套底色都要能区分低、中、高题量，且不受其他日期的最高题量影响。
const samples = [1, 2, 10, 30, 75, 100, 150, 300]
memory.qz_daily = {}
samples.forEach((count, i) => { memory.qz_daily['2026-10-' + (21 + i)] = count })
const studied = calendar('2026-11-02').cells.filter(c => c.count)
for (const mode of ['light', 'dark']) {
  assert.equal(new Set(studied.map(c => c[mode])).size, samples.length)
  for (const stop of practice.data.heatScale) {
    const cell = studied.find(c => c.count === stop.count)
    const rgb = stop[mode].slice(1).match(/../g).map(v => parseInt(v, 16)).join(',')
    assert.equal(cell[mode], rgb)
  }
}
memory.qz_daily['2026-10-20'] = 1000
const extended = calendar('2027-01-01').cells.filter(c => c.count)
for (const mode of ['light', 'dark']) {
  assert.deepEqual(extended.slice(1).map(c => c[mode]), studied.map(c => c[mode]))
  assert.equal(extended[0][mode], studied.at(-1)[mode])
}
delete memory.qz_daily
for (const end of ['', '2026-10-28', '2026-10-29']) {
  assert(calendar(end).cells.every(c => c.empty || c.opacity === 1))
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
// 周三起算，首周不满七天。第五周的周一即使总天数不足 28 天也切换。
hm = calendar('2026-11-22')
assert.equal(hm.weeks, 4)
assert(!hm.weekColumns)
hm = calendar('2026-11-23')
assert.equal(hm.weeks, 5)
assert(hm.weekColumns)
// GitHub 式日历显示当周、每月 1 日和考试日。
const labels = hm => hm.cells.filter(c => c.label).map(c => c.label)
assert.deepEqual(labels(hm), [28, 29, 30, 31, 1, 23])
assert(hm.cells.at(-1).exam)
assert.equal(hm.cells.at(-1).label, 23)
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
memory.qz_daily = { '2026-10-05': 1 }
hm = calendar('2026-11-01')
assert.equal(hm.weeks, 4)
assert.equal(hm.todayKey, '2026-10-28')
assert(!hm.weekColumns)
assert.equal(hm.anchor, '')
assert(hm.cells.every(c => c.label === c.day))
hm = calendar('2026-11-02')
assert.equal(hm.weeks, 5)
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
assert.equal(hm.cells.filter(c => c.month).length, 4)
assert(hm.cells.every(c => !c.month || c.label))
assert.equal(hm.cells.find(c => !c.empty).label, '')
assert.deepEqual(hm.cells.filter(c => c.portraitMonth).map(c => [c.portraitMonth, c.day]),
  [[7, 19], [8, 1], [9, 1], [10, 1], [11, 1]])
assert.deepEqual(labels(hm), [1, 1, 1, 26, 27, 28, 29, 30, 31, 1, 5])
// 平年和闰年二月，以及 30、31 天的月份。
const months = calendar('2028-03-02')
for (const [key, label] of [['2027-02-28', ''], ['2027-04-30', ''], ['2027-12-31', ''],
  ['2028-02-28', ''], ['2028-02-29', ''], ['2028-03-01', 1]]) {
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
assert.deepEqual(labels(calendar('2026-12-07')), [28, 29, 30, 31, 1, 1, 7])
now = new RealDate('2026-11-02T00:30:00').getTime()
assert.deepEqual(labels(calendar('2026-12-07')), [1, 2, 3, 4, 5, 6, 7, 8, 1, 7])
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

// 点击只更新指定日期。模拟小程序的嵌套 setData 和独立定时器。
memory.qz_daily = { '2026-12-28': 12, '2026-12-30': 37 }
hm = calendar('2027-02-01')
const timers = new Map()
const realSetTimeout = global.setTimeout
const realClearTimeout = global.clearTimeout
global.setTimeout = (fn, ms) => { timers.set(fn, ms); return fn }
global.clearTimeout = id => timers.delete(id)
const page = {
  data: { hm },
  setData(patch) {
    for (const [key, value] of Object.entries(patch)) {
      const match = /^hm\.cells\[(\d+)\]\.flipped$/.exec(key)
      if (match) this.data.hm.cells[match[1]].flipped = value
      else this.data[key] = value
    }
  }
}
const tap = key => {
  const index = page.data.hm.cells.findIndex(c => c.key === key)
  assert(index >= 0)
  practice.actions.onCalendarTap.call(page, { currentTarget: { dataset: { index } } })
}
const visible = () => page.data.hm.cells.filter(c => c.flipped).map(c => c.count)
try {
  tap('2026-12-29')
  tap('2027-01-02')
  assert.deepEqual(visible(), [])
  tap('2026-12-30')
  tap('2026-12-28')
  assert.deepEqual(visible(), [12, 37])
  tap(hm.todayKey)
  assert.deepEqual(visible(), [12, 0])
  assert.deepEqual([...timers.values()], [4000, 4000])
  const expire = timers.keys().next().value
  timers.delete(expire)
  expire()
  assert.deepEqual(visible(), [0])
  tap(hm.todayKey)
  assert.deepEqual(visible(), [])
  assert.equal(timers.size, 0)
  tap(hm.todayKey)
  practice.refresh.call(page)
  assert.equal(timers.size, 0)
  assert.deepEqual(visible(), [])
} finally {
  global.setTimeout = realSetTimeout
  global.clearTimeout = realClearTimeout
}
console.log('日历翻转通过：可点日期、零题、按点击顺序收起、独立超时、再次点击和刷新清理')
console.log('横屏四周分界、考试日数字、夏令时、跨年连续日历、自然周切换、月末标签、竖屏逐日显示、次月淡显、跨日重做和动态色阶通过')
