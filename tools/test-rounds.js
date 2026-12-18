// node tools/test-rounds.js
const assert = require('node:assert/strict')
const memory = {}
global.wx = {
  getStorageSync: k => memory[k],
  setStorageSync: (k, v) => { memory[k] = v },
  getWindowInfo: () => ({ windowWidth: 393, windowHeight: 852, statusBarHeight: 47 }),
  showToast() {},
  navigateBack() {}
}
global.getCurrentPages = () => [{}, {}]
let page
global.Page = p => {
  page = p
  p.setData = (patch, cb) => { Object.assign(p.data, patch); if (cb) cb() }
}
const store = require('../utils/store')
const bank = require('../utils/bank')
const backup = require('../utils/backup')
const practice = require('../pages/index/practice')
const ids = bank.buildQueue('order')
const { K } = store
const home = { data: {}, setData(patch) { Object.assign(this.data, patch) } }
function stats() {
  practice.refresh.call(home)
  return home.data.stats
}

require('../pages/setup/setup')
page.onLoad()
assert.equal(page.data.rounds, 1)
assert.equal(page.data.roundOptions[1], '2 轮')
page.onRoundsChange({ detail: { value: '1' } })
assert.equal(store.getRounds(), 1, '未保存时不写入')
page.save()
assert.equal(store.getRounds(), 2)
page.onLoad()
assert.equal(page.data.rounds, 2)
// 轮次也决定今日应刷：完成一轮 747 题后把轮次改为 2，剩余题次应为 747 而不是 0。
const exam = new Date()
exam.setDate(exam.getDate() + 10)
store.setExamDate(store.dayKey(exam))
const twoDaysAgo = Date.now() - 2 * 86400000
memory[K.progress] = Object.fromEntries(ids.map(id => [id, { s: 1, n: 1, t: twoDaysAgo }]))
const one = store.getStats(bank.TOTAL, 1)
const two = stats()
assert.equal(one.percent, 100)
assert.equal(one.todayTarget, 0)
assert.equal(two.total, 747)
assert.equal(two.answered, 747)
assert.equal(two.completed, 747)
assert.equal(two.goal, 1494)
assert.equal(two.percent, 50)
assert.equal(two.todayDone, 0)
assert.equal(two.daysLeft, 10)
assert.equal(two.todayTarget, Math.ceil(747 / two.daysLeft), '两轮目标下今日应刷按剩余题次计算')
assert(two.todayTarget > 0, '完成一轮后改 2 轮，今日应刷不能为 0')
for (const field of ['daysLeft', 'wrong', 'examDate']) assert.equal(two[field], one[field], field)
memory[K.progress][ids[0]].n = 50
assert.equal(stats().completed, 748, '超出两次的重复作答不替代其他题')
const saved = JSON.parse(backup.snapshot())
store.setRounds(5)
backup.restore(backup.decode(JSON.stringify(saved)))
assert.equal(store.getRounds(), 2)
delete saved.rounds
assert.equal(backup.decode(JSON.stringify(saved)).rounds, 1)
assert.throws(() => backup.decode(JSON.stringify({ ...saved, rounds: -1 })))
assert.equal(store.attempts({ s: 2 }), 1)
assert.equal(store.attempts({ s: 0, n: 4 }), 0)

// 首轮断点在末尾时，第二轮从本轮第一道未答题开始，答题卡不沿用首轮结果。
store.setPosition({ order: ids.length })
require('../pkg/pages/quiz/quiz')
page.onLoad({ mode: 'order' })
assert.equal(page.data.q.id, ids[1])
assert.equal(page.data.todayTarget, stats().todayTarget, '刷题页今日应刷与首页同源')
assert.equal(page.data.todayRemain, page.data.todayTarget - page.data.todayDone, '刷题页今日剩余按轮次剩余题次计算')
assert(page.data.todayRemain > 0, '完成一轮后改 2 轮，刷题页今日剩余不能为 0')
page.onOpenSheet()
assert.equal(page.data.sheetDone, 1)
page.onCloseSheet()
page.finishAnswer(['A'], false)
assert.equal(stats().completed, 749)
assert.equal(page.data.todayDone, 1)
assert.equal(page.data.todayRemain, stats().todayTarget - 1)
page.onLoad({ mode: 'order' })
assert.equal(page.data.q.id, ids[2])
for (const id of ids.slice(3)) memory[K.progress][id].n = 2
assert.equal(stats().percent, 99)
page.finishAnswer(['A'], false)
page.next()
assert(page.data.finished)
assert.equal(stats().percent, 100)
store.setRounds(3)
page.restart()
assert.equal(page.data.q.id, ids[1])
assert.equal(stats().percent, 67)
store.setRounds(1)
assert.equal(stats().percent, 100)
assert.equal(stats().total, 747)
console.log('轮次默认值、保存、逐题封顶、首页计数、跨轮续做、答题卡和备份兼容通过')
