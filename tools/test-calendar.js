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
  return hm
}
const normal = calendar('2026-11-17')
assert(!normal.dense)
assert.equal(normal.cells.find(c => c.key === '2026-11-08').label, 8)
let hm = calendar('2026-11-18')
assert(hm.dense)
assert.equal(hm.cells.filter(c => !c.empty).length, 22)
assert.equal(new Set(hm.cells.map(c => c.key)).size, hm.cells.length)
assert.equal(hm.cells.find(c => c.key === '2026-10-29').label, '')
assert.equal(hm.cells.find(c => c.key === '2026-10-28').label, 28)
assert.equal(hm.cells.find(c => c.key === '2026-11-01').label, 1)
assert.equal(hm.cells.find(c => c.key === '2026-11-02').label, 2)
assert.equal(hm.cells.find(c => c.key === '2026-11-06').label, 6)
assert.equal(hm.cells.find(c => c.key === '2026-11-08').label, '')
assert.equal(hm.cells.at(-1).label, 18)
assert.equal(calendar('2026-11-22').cells.at(-1).label, 22)
hm = calendar('2027-12-31')
// 超过一年也不拆页，首尾和中间的每一天都能在同一份网格中找到。
assert(!('page' in hm || 'pages' in hm))
assert.equal(hm.anchor, '')
const allDays = hm.cells.filter(c => !c.empty)
assert.equal(allDays[0].key, '2026-10-28')
assert.equal(allDays.at(-1).key, '2027-12-31')
assert(allDays.at(-1).exam)
assert.equal(hm.weeks, Math.ceil(hm.cells.length / 7))
assert.equal(hm.rows, Math.ceil(hm.cells.length / 14))
for (let i = 1; i < allDays.length; i++) {
  assert.equal(Date.parse(allDays[i].key) - Date.parse(allDays[i - 1].key), 86400000)
}
memory.qz_daily = { '2026-07-19': 13 }
hm = calendar('2026-11-05')
assert.equal(hm.cells.find(c => !c.empty).key, '2026-07-19')
assert.equal(hm.cells.at(-1).key, '2026-11-05')
assert.equal(hm.anchor, '2026-10-14')
const anchor = hm.cells.findIndex(c => c.key === hm.anchor)
assert(anchor >= 0)
assert.equal(hm.cells.findIndex(c => c.isToday) - anchor, 14)
assert.equal(hm.cells.filter(c => c.month).length, 5)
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
assert.equal(today.label, '')
assert.equal(today.count, 1)
assert(yesterday.heat > today.heat)
store.markAnswer('first', true)
assert(calendar('2027-01-30').cells.find(c => c.isToday).heat > today.heat)
assert.equal(store.todayAnswered(), 1)
console.log('21天分界、夏令时、跨年连续日历、今天定位、密集标签、跨日重做和动态色阶通过')
