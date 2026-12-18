// node tools/test-wrong-review.js — 错题重做：艾宾浩斯排期 + 考试日期约束 + 继续复习
const assert = require('node:assert/strict')
process.env.TZ = 'America/New_York'
const RealDate = Date
let now = new RealDate(2026, 11, 1, 9, 0, 0).getTime()
global.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])) }
  static now() { return now }
}
function setDate(y, m, d, hour = 9) { now = new RealDate(y, m - 1, d, hour, 0, 0).getTime() }

const memory = {}
const toasts = []
global.wx = {
  getStorageSync: k => memory[k],
  setStorageSync: (k, v) => { memory[k] = v },
  removeStorageSync: k => { delete memory[k] },
  showToast: o => { toasts.push(o.title) },
  getWindowInfo: () => ({ windowWidth: 393, windowHeight: 852, statusBarHeight: 47 }),
  getMenuButtonBoundingClientRect: () => ({ left: 294, top: 52, height: 32 })
}
const bank = require('../utils/bank')
const store = require('../utils/store')
const review = require('../utils/wrong-review')
const backup = require('../utils/backup')
const { K } = store
const ids = bank.all().map(q => q.id)
const ts = (m, d, hour = 8) => new RealDate(2026, m - 1, d, hour, 0, 0).getTime()
function reset(y, m, d) { setDate(y, m, d); for (const k of Object.keys(memory)) delete memory[k]; toasts.length = 0 }

// ── 1. 艾宾浩斯间隔：1 / 2 / 4 / 7 / 15 / 30 / 60 天，答错归零 ──
reset(2026, 12, 1)
const idA = ids[0]
memory[K.wrong] = { [idA]: { c: 1, last: ts(12, 1), src: 'quiz' } }
assert.deepEqual(review.mark(idA, 'new-wrong'), { s: 0, r: 0, d: '2026-12-01' })
const steps = [
  ['2026-12-01', '2026-12-02'],
  ['2026-12-02', '2026-12-04'],
  ['2026-12-04', '2026-12-08'],
  ['2026-12-08', '2026-12-15'],
  ['2026-12-15', '2026-12-30'],
  ['2026-12-30', '2027-01-29'],
  ['2027-01-29', '2027-03-30']
]
steps.forEach(([day, due], i) => {
  const [y, m, d] = day.split('-').map(Number)
  setDate(y, m, d)
  const st = review.mark(idA, 'review-right')
  assert.equal(st.s, i + 1, '阶段 ' + (i + 1))
  assert.equal(st.d, due, day + ' 答对后到期日')
  assert.equal(st.r, i + 1)
})
// 阶段到顶后间隔维持 60 天
setDate(2027, 3, 30)
assert.deepEqual(review.mark(idA, 'review-right'), { s: 7, r: 8, d: '2027-05-29', passed: '2027-03-30' })
// 复习时答错：阶段归零、复习次数累加、当天仍标为到期
setDate(2027, 5, 29)
assert.deepEqual(review.mark(idA, 'review-wrong'), { s: 0, r: 9, d: '2027-05-29' })
// 普通刷题再次答错：重置为当天新错题
assert.deepEqual(review.mark(idA, 'new-wrong'), { s: 0, r: 0, d: '2027-05-29' })
// 不在错题本里的题不写排期
assert.equal(review.mark(ids[1], 'new-wrong'), null)

// ── 2. 每日队列：今日错题 → 到期题，未到期不提前复习；40 题上限；继续复习每次 +20 ──
reset(2026, 12, 1)
const w = {}
for (let i = 0; i < 10; i++) w[ids[i]] = { c: 1, last: ts(12, 1), src: 'quiz' }        // 今日新错题
for (let i = 10; i < 30; i++) w[ids[i]] = { c: 3, last: ts(11, 27), src: 'quiz' }       // 多次错、逾期 4 天
for (let i = 30; i < 100; i++) w[ids[i]] = { c: 1, last: ts(11, 29), src: 'quiz' }      // 旧错题、逾期 2 天
memory[K.wrong] = w
const first = review.plan()
assert.equal(first.length, review.DAILY_LIMIT)
assert.deepEqual(first.slice(0, 10), ids.slice(0, 10), '今日错题优先')
assert.deepEqual(first.slice(10, 30), ids.slice(10, 30), '多次错题优先于普通旧错题')
assert.deepEqual(first.slice(30, 40), ids.slice(30, 40), '其余按逾期与题号顺序')

// 今日错题复习并答对后，不再用未到期题补足今日队列
reset(2026, 12, 1)
memory[K.wrong] = { [ids[0]]: { c: 1, last: ts(12, 1) }, [ids[1]]: { c: 1, last: ts(12, 1) } }
review.mark(ids[0], 'review-right')
assert.deepEqual(review.plan(), [ids[1]])

// 继续复习：从剩余错题里按同样顺序每次取 20，不重复本轮已出现的题
reset(2026, 12, 1)
memory[K.wrong] = w
const seen = new Set(first)
const second = review.plan(review.MORE_LIMIT, seen)
assert.equal(second.length, 20)
assert.deepEqual(second, ids.slice(40, 60))
second.forEach(id => seen.add(id))
const third = review.plan(review.MORE_LIMIT, seen)
assert.deepEqual(third, ids.slice(60, 80))
third.forEach(id => seen.add(id))
assert.deepEqual(review.plan(review.MORE_LIMIT, seen), ids.slice(80, 100))
ids.slice(80, 100).forEach(id => seen.add(id))
assert.deepEqual(review.plan(review.MORE_LIMIT, seen), [])
// 每日上限随错题总数，不多于题量
assert.equal(review.plan(1000).length, 100)

// ── 3. 考试日期约束 ──
// 3.1 距考 2 天、错题 100 道：当天上限 50；次日（考前一天）100 道全部进入队列，且未复习的在前
reset(2026, 12, 1)
memory[K.exam] = '2026-12-03'
const oldTs = ts(11, 26)
const w100 = {}
for (let i = 0; i < 100; i++) w100[ids[i]] = { c: 1, last: oldTs, src: 'quiz' }
memory[K.wrong] = w100
assert.equal(review.dailyLimit('2026-12-01', 100), 50)
const day1 = review.plan()
assert.equal(day1.length, 50)
assert.deepEqual(day1, ids.slice(0, 50))
day1.forEach(id => review.mark(id, 'review-right'))
setDate(2026, 12, 2)
assert.equal(review.dailyLimit('2026-12-02', 100), 100)
const day2 = review.plan()
assert.equal(day2.length, 100, '考前一天全部错题都要复习到')
assert.deepEqual(new Set(day2), new Set(ids.slice(0, 100)))
assert.deepEqual(day2.slice(0, 50), ids.slice(50, 100), '未复习过的题排在前面')
assert.deepEqual(new Set(day2.slice(50)), new Set(ids.slice(0, 50)))
// 考试当天与考试结束后不再按考试加量
setDate(2026, 12, 3)
assert.equal(review.dailyLimit('2026-12-03', 100), 40)
setDate(2026, 12, 5)
assert.equal(review.dailyLimit('2026-12-05', 100), 40)

// 3.2 复习间隔不超过考前一天
reset(2026, 12, 1)
memory[K.exam] = '2026-12-08' // 7 天 → 最晚 12-07
memory[K.wrong] = { [ids[0]]: { c: 1, last: ts(12, 1) } }
memory[K.review] = { [ids[0]]: { s: 3, d: '2026-12-01', r: 1 } }
let st = review.mark(ids[0], 'review-right') // s=4，间隔 7 天 → 截到考前一天
assert.equal(st.s, 4)
assert.equal(st.d, '2026-12-07')
// 距考 30 天：7 天间隔不截断
reset(2026, 12, 1)
memory[K.exam] = '2026-12-31'
memory[K.wrong] = { [ids[0]]: { c: 1, last: ts(12, 1) } }
memory[K.review] = { [ids[0]]: { s: 3, d: '2026-12-01', r: 1 } }
assert.equal(review.mark(ids[0], 'review-right').d, '2026-12-08')
// 距考 2 天：最晚 12-02
reset(2026, 12, 1)
memory[K.exam] = '2026-12-03'
memory[K.wrong] = { [ids[0]]: { c: 1, last: ts(12, 1) } }
memory[K.review] = { [ids[0]]: { s: 3, d: '2026-12-01', r: 1 } }
assert.equal(review.mark(ids[0], 'review-right').d, '2026-12-02')
// 距考 1 天（今天就是最后复习日）：不再把到期日压回今天，避免考完还堆着到期题
reset(2026, 12, 1)
memory[K.exam] = '2026-12-02'
memory[K.wrong] = { [ids[0]]: { c: 1, last: ts(12, 1) } }
memory[K.review] = { [ids[0]]: { s: 3, d: '2026-12-01', r: 1 } }
assert.equal(review.mark(ids[0], 'review-right').d, '2026-12-08')
// 没有考试日期 / 日期无效：只用基准间隔
reset(2026, 12, 1)
memory[K.wrong] = { [ids[0]]: { c: 1, last: ts(12, 1) } }
memory[K.review] = { [ids[0]]: { s: 3, d: '2026-12-01', r: 1 } }
assert.equal(review.mark(ids[0], 'review-right').d, '2026-12-08')
memory[K.exam] = 'bad-date'
assert.equal(review.examInfo('2026-12-01').days, null)

// 3.3 距考 3 天、错题 130 道：每天按剩余天数加量，最后一天必须覆盖全部错题
reset(2026, 12, 1)
memory[K.exam] = '2026-12-04'
const w130 = {}
for (let i = 0; i < 130; i++) w130[ids[i]] = { c: 1, last: oldTs, src: 'quiz' }
memory[K.wrong] = w130
assert.equal(review.plan().length, 44) // ceil(130 / 3) = 44
setDate(2026, 12, 3) // 距考 1 天
const all = review.plan()
assert.equal(all.length, 130)
assert.deepEqual(new Set(all), new Set(ids.slice(0, 130)))

// ── 4. 备份带复习排期；旧备份仍可恢复 ──
reset(2026, 12, 1)
memory[K.exam] = '2026-12-20'
memory[K.wrong] = { [ids[0]]: { c: 2, last: ts(12, 1), src: 'quiz' } }
memory[K.review] = { [ids[0]]: { s: 2, d: '2026-12-05', r: 3 }, [ids[1]]: { s: 1, d: '2026-12-02', r: 1 } }
const text = backup.snapshot()
const saved = backup.decode(text)
assert.deepEqual(saved.review, { [ids[0]]: { s: 2, d: '2026-12-05', r: 3 } }) // 不在错题本里的排期不导出
const raw = JSON.parse(text)
delete raw.review
assert.deepEqual(backup.decode(JSON.stringify(raw)).review, {}, '旧版备份无 review 字段')
for (const k of Object.keys(memory)) delete memory[k]
backup.restore(saved)
assert.deepEqual(memory[K.review], { [ids[0]]: { s: 2, d: '2026-12-05', r: 3 } })
assert.equal(memory[K.wrong][ids[0]].c, 2)

// ── 5. 刷题页集成：错题重做队列、答题排期、结束页继续复习 +20 ──
reset(2026, 12, 1)
let quiz
global.Page = p => {
  quiz = p
  p.setData = (data, cb) => { Object.assign(p.data, data); if (cb) cb() }
}
require('../pkg/pages/quiz/quiz')
// 5.1 45 道旧错题、考试 19 天后：今日队列 40 题；答对排期 +1 天，答错归零
memory[K.exam] = '2026-12-20'
const w45 = {}
for (let i = 0; i < 45; i++) w45[ids[i]] = { c: 1, last: ts(11, 29), src: 'quiz' }
memory[K.wrong] = w45
quiz.onLoad({ mode: 'wrong' })
assert.equal(quiz.data.mode, 'wrong')
assert.equal(quiz.data.showGlobal, false)
assert.equal(quiz.data.queue.length, 40)
assert.equal(quiz.data.total, 40)
assert.equal(quiz._wrongSeen.size, 40)
assert.equal(quiz.data.q.id, ids[0])

function correctKeys(q, opts) { return opts.filter(o => q.ans.includes(o.origin)).map(o => o.k) }
const q0 = quiz.data.q
quiz.finishAnswer(correctKeys(q0, quiz.data.opts), true)
clearTimeout(quiz._nextTimer)
assert.deepEqual(memory[K.review][q0.id], { s: 1, r: 1, d: '2026-12-02', passed: '2026-12-01' })
quiz.load(1)
const q1 = quiz.data.q
const badOpt = quiz.data.opts.find(o => !q1.ans.includes(o.origin))
quiz.finishAnswer(badOpt ? [badOpt.k] : [], false)
assert.equal(store.getWrong()[q1.id].c, 2)
assert.deepEqual(memory[K.review][q1.id], { s: 0, r: 1, d: '2026-12-01' })

// 5.2 结束页：剩余 5 题 → 继续复习（+5）；再做一轮后全部复习完
quiz.setData({ stat: { right: 40, wrong: 0 } })
quiz.finish()
assert.equal(quiz.data.finished, true)
assert.equal(quiz.data.wrongMore, 5)
quiz.continueWrong()
assert.equal(quiz.data.finished, false)
assert.equal(quiz.data.wrongMore, 0)
assert.equal(quiz.data.queue.length, 5)
assert.equal(quiz.data.todayRemain, 5)
assert.deepEqual(quiz.data.queue, ids.slice(40, 45))
assert.equal(quiz._wrongSeen.size, 45)
assert.equal(quiz.data.q.id, ids[40])
quiz.setData({ stat: { right: 5, wrong: 0 } })
quiz.finish()
assert.equal(quiz.data.wrongMore, 0)
quiz.continueWrong()
assert.equal(quiz.data.finished, true)
assert.match(toasts.pop(), /今日错题已全部复习/)

// 5.3 100 道错题：继续复习每次 +20
reset(2026, 12, 1)
memory[K.exam] = '2026-12-31'
const w100b = {}
for (let i = 0; i < 100; i++) w100b[ids[i]] = { c: 1, last: ts(11, 29), src: 'quiz' }
memory[K.wrong] = w100b
quiz.onLoad({ mode: 'wrong' })
assert.equal(quiz.data.queue.length, 40)
quiz.setData({ stat: { right: 40, wrong: 0 } })
quiz.finish()
assert.equal(quiz.data.wrongMore, 20) // 每次最多加 20 题
quiz.continueWrong()
assert.equal(quiz.data.queue.length, 20)
assert.deepEqual(quiz.data.queue, ids.slice(40, 60))
assert.equal(quiz._wrongSeen.size, 60)

// 5.4 考试明天：45 道错题全部进入今日队列，确保考前一题不落
reset(2026, 12, 1)
memory[K.exam] = '2026-12-02'
memory[K.wrong] = w45
quiz.onLoad({ mode: 'wrong' })
assert.equal(quiz.data.queue.length, 45)
assert.deepEqual(new Set(quiz.data.queue), new Set(ids.slice(0, 45)))

// 5.5 普通刷题答错：当天进入复习队列；无错题时提示
reset(2026, 12, 1)
memory[K.exam] = ''
quiz.onLoad({ mode: 'search', id: ids[0] })
const qs = quiz.data.q
const wrongOpt = quiz.data.opts.find(o => !qs.ans.includes(o.origin))
quiz.finishAnswer(wrongOpt ? [wrongOpt.k] : [], false)
assert.equal(store.getWrong()[ids[0]].c, 1)
assert.deepEqual(memory[K.review][ids[0]], { s: 0, r: 0, d: '2026-12-01' })
reset(2026, 12, 1)
quiz.onLoad({ mode: 'wrong' })
assert.equal(quiz.data.finished, true)
assert.match(toasts.pop(), /暂无错题/)


// ── 6. 题库已刷完时，错题页、重做顶部、进度条、答题卡都只看复习计划 ──
const wrongPanel = require('../pages/index/wrong')
function pending() {
  let result
  wrongPanel.refresh.call({ setData(data) { result = data.pending } })
  return result
}
function answer(ok) {
  quiz.finishAnswer(ok ? correctKeys(quiz.data.q, quiz.data.opts) : [], ok)
  clearTimeout(quiz._nextTimer)
}
reset(2026, 12, 1)
memory[K.progress] = Object.fromEntries(ids.map(id => [id, { s: 2, n: 1, t: ts(12, 1) }]))
memory[K.wrong] = Object.fromEntries(ids.slice(0, 45).map(id => [id, { c: 4, last: ts(12, 1) }]))
assert.equal(store.getStats(bank.TOTAL).todayTarget, 0)
assert.equal(pending(), 40)
quiz.onLoad({ mode: 'wrong' })
assert.equal(quiz.data.todayRemain, 40)
assert.equal(quiz.data.barTopW, 0)
quiz.onOpenSheet()
assert.equal(quiz.data.sheetDone, 0)
quiz.onCloseSheet()
answer(true)
assert.equal(quiz.data.todayRemain, 39)
assert.equal(quiz.data.barTopW, 2.5)
assert.equal(pending(), 39)
const restored = backup.decode(backup.snapshot())
assert.equal(restored.review[ids[0]].passed, '2026-12-01')
backup.restore(restored)
quiz.onLoad({ mode: 'wrong' })
assert.equal(quiz.data.todayRemain, 39)
assert.equal(quiz.data.barTopW, 2.5)
assert(!quiz.data.queue.includes(ids[0]))
for (let n = 39; n > 0; n--) {
  answer(true)
  assert.equal(quiz.data.todayRemain, n - 1)
  quiz.next()
}
assert.equal(quiz.data.finished, true)
assert.equal(quiz.data.barTopW, 100)
assert.equal(quiz.data.wrongMore, 5)
assert.equal(pending(), 0)
quiz.onLoad({ mode: 'wrong' })
assert.equal(quiz.data.finished, true)
assert.equal(quiz.data.wrongMore, 5)
quiz.continueWrong()
assert.equal(quiz.data.todayRemain, 5)
assert.equal(quiz.data.todayTarget, 45)
for (let n = 0; n < 5; n++) { answer(true); quiz.next() }
assert.equal(quiz.data.wrongMore, 0)
assert.equal(quiz.data.nextDue, '2026-12-02')
assert.equal(review.plan().length, 0)
assert.equal(review.mark(ids[0], 'review-right').s, 1, '一天不能重复进阶')
setDate(2026, 12, 2)
quiz.onShow()
assert.equal(pending(), 40)
assert.equal(quiz.data.todayRemain, 40)
assert.equal(quiz.data.barTopW, 0)

// 答题卡跳到末题，提交后绕回漏题；回看不重复扣数，答错可再次进入复习。
reset(2026, 12, 1)
memory[K.wrong] = Object.fromEntries(ids.slice(0, 3).map(id => [id, { c: 5, last: ts(11, 30) }]))
quiz.onLoad({ mode: 'wrong' })
const jump = i => quiz.onSheetTap({ currentTarget: { dataset: { i } } })
jump(2)
answer(false)
assert.equal(quiz.data.todayRemain, 2)
quiz.next()
assert.equal(quiz.data.idx, 0)
answer(true)
quiz.next()
quiz.onOpenSheet()
assert.equal(quiz.data.sheetDone, 2)
assert.equal(quiz.data.sheetWrong, 1)
jump(2)
assert(quiz.data.submitted && quiz.data.reviewing)
assert.equal(quiz.data.todayRemain, 1)
quiz.next()
assert.equal(quiz.data.idx, 1)
answer(true)
quiz.next()
assert.equal(quiz.data.todayRemain, 0)
assert.equal(pending(), 1)
quiz.onLoad({ mode: 'wrong' })
assert.deepEqual(quiz.data.queue, [ids[2]])
assert.equal(quiz.data.todayRemain, 1)
answer(true)
quiz.next()
assert.equal(pending(), 0)
quiz.onLoad({ mode: 'wrong' })
assert.equal(quiz.data.nextDue, '2026-12-02')
assert.equal(quiz.data.total, 0)
assert.equal(toasts.length, 0)

// 即使临时修改了考试日期，也要在考前一天覆盖原来未到期的题。
setDate(2026, 12, 2)
for (const id of ids.slice(0, 3)) review.mark(id, 'review-right')
setDate(2026, 12, 3)
assert.equal(pending(), 0)
assert.equal(review.todayPlan().nextDue, '2026-12-04')
memory[K.exam] = '2026-12-04'
assert.equal(pending(), 3)
console.log('错题重做：复习间隔、独立计数、跨天续做、答题卡跳题、考前复习、追加题量与备份往返通过')
