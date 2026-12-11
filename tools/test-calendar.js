// 在纽约夏令时切换日附近生成日历，验证本地日期、补位和分页。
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
assert(!calendar('2026-11-17').dense)
let hm = calendar('2026-11-18')
assert(hm.dense)
assert.equal(hm.cells.filter(c => !c.empty).length, 22)
assert.equal(new Set(hm.cells.map(c => c.key)).size, hm.cells.length)
assert.equal(hm.cells.find(c => c.key === '2026-10-29').label, '')
assert.equal(hm.cells.find(c => c.key === '2026-10-28').label, 28)
assert.equal(hm.cells.find(c => c.key === '2026-11-01').label, 1)
assert.equal(hm.cells.find(c => c.key === '2026-11-02').label, 2)
assert.equal(hm.cells.at(-1).label, 18)
hm = calendar('2027-12-31')
assert(hm.pages > 1)
const allDays = hm.cells.filter(c => !c.empty)
const rowCounts = [Math.ceil(hm.cells.length / 14)]
while (hm.page < hm.pages - 1) {
  assert(hm.cells.length <= 98)
  practice.actions.turnCalendar.call(home, { currentTarget: { dataset: { step: 1 } } })
  hm = home.data.hm
  rowCounts.push(Math.ceil(hm.cells.length / 14))
  allDays.push(...hm.cells)
}
assert(hm.cells.at(-1).exam)
assert(Math.max(...rowCounts) - Math.min(...rowCounts) <= 1)
for (let i = 1; i < allDays.length; i++) {
  assert.equal(Date.parse(allDays[i].key) - Date.parse(allDays[i - 1].key), 86400000)
}
memory.qz_daily = { '2026-07-19': 13 }
hm = calendar('2026-11-05')
assert(hm.page > 0 && hm.cells.length > 14)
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
console.log('21天分界、夏令时、今天定位、密集标签、跨日重做和动态色阶通过')
