// 回看、拖动中断和返回现场不能触发第二次洗牌。
const assert = require('node:assert/strict')
const memory = {}
global.wx = {
  getStorageSync: k => memory[k],
  setStorageSync: (k,v) => { memory[k] = v },
  getWindowInfo: () => ({windowWidth: 393, windowHeight: 852, statusBarHeight: 47})
}
let quiz
global.Page = p => {
  quiz = p
  p.setData = (data, cb) => { Object.assign(p.data, data); if (cb) cb() }
}
const shuffle = require('../utils/shuffle')
const bank = require('../utils/bank')
let count = 0
const make = shuffle.makeOptions
shuffle.makeOptions = q => { count++; return make(q) }
require('../pkg/pages/quiz/quiz')
quiz.onLoad({mode:'order'})
quiz.finishAnswer(['A'],false)
quiz.load(quiz.data.queue.findIndex(id => bank.byId(id).type === 'multi'))
quiz.onChoose({ detail: { id: quiz.data.q.id, keys: ['A', 'B'] } })
assert.deepEqual(quiz.data.selected, ['A', 'B'])
assert(!quiz.data.submitted)
quiz.onChoose({ detail: { id: 'old', keys: [] } })
assert.deepEqual(quiz.data.selected, ['A', 'B'])
quiz.onChoose({ detail: { id: quiz.data.q.id, keys: [] } })
quiz.onChoose({ detail: { k: 'B' } })
const before = count
const live = quiz.data.opts
for (let i = 0; i < 3; i++) {
  quiz.showSnapshot(0)
  for (let n = 0; n < 3; n++) {
    const peek = quiz.sideTarget('next')
    assert.equal(peek.opts, live)
    assert.equal(peek.states.B, 'sel')
    assert.deepEqual(peek.selected, ['B'])
  }
  quiz.backToLive()
  assert.equal(quiz.data.opts, live)
  assert.deepEqual(quiz.data.selected, ['B'])
  assert.equal(quiz.data.states.B, 'sel')
}
quiz.finishAnswer(['B'],false)
const banner = quiz.data.banner
assert.equal(quiz.sideTarget('prev').idx, 0)
quiz.showSnapshot(0)
assert.equal(quiz.sideTarget('next').banner, banner)
quiz.backToLive()
assert.equal(quiz.data.banner, banner)
assert.equal(count,before)
// 走完整手势与翻页定时器，确保提交前不跳题，提交后只前进一次。
const store = require('../utils/store')
const timers = []
const realTimeout = global.setTimeout
function drag(dx, cancel = false) {
  const finger = clientX => ({ clientX, clientY: 100 })
  quiz.onTouchStart({ touches: [finger(180)] })
  quiz.onTouchMove({ touches: [finger(180 + dx)] })
  const peek = quiz.data.sidePane
  if (cancel) quiz.onTouchCancel()
  else quiz.onTouchEnd({ changedTouches: [finger(180 + dx)] })
  while (timers.length) timers.shift()()
  assert.equal(quiz.data.sidePane, null)
  assert.equal(quiz.data.dragX, 0)
  return peek
}
try {
  global.setTimeout = fn => timers.push(fn)
  const queue = ['f2-dx-0020', 'f1-dx-0001', 'f2-dx-0090', 'f1-dx-0002']
  for (const mode of ['order', 'random', 'fav', 'wrong']) {
    memory.qz_progress = { [queue[1]]: { s: 1 } }
    quiz.setData({ mode, queue, total: queue.length, history: [], finished: false })
    quiz.load(0)
    assert.equal(drag(-140), null)
    assert.equal(quiz.data.idx, 0)
    quiz.finishAnswer(['A'], false)
    const firstOpts = quiz.data.opts
    const firstBanner = quiz.data.banner
    const position = { ...store.getPosition() }
    assert.equal(drag(140), null)
    drag(-35)
    drag(-120, true)
    assert.equal(quiz.data.opts, firstOpts)
    assert.equal(quiz.data.banner, firstBanner)
    assert.deepEqual(store.getPosition(), position)
    const beforeSwipe = count
    const target = drag(-140)
    assert.equal(count, beforeSwipe + 1)
    assert.equal(quiz.data.idx, mode === 'order' ? 2 : 1)
    assert.equal(quiz.data.opts, target.opts)
    assert.equal(quiz.data.submitted, false)
    assert.equal(quiz.data.history.length, 1)
    if (mode === 'order') assert.equal(store.getPosition().id, queue[2])
    quiz.finishAnswer(['B'], false)
    const secondBanner = quiz.data.banner
    {
      const stats = { ...quiz.data.stat }
      const wrongCount = store.getWrong()[queue[0]].c
      const reviewBefore = JSON.stringify(memory.qz_review)
      const remain = quiz.data.todayRemain
      assert(firstBanner.exp)
      assert.deepEqual(drag(140).banner, firstBanner)
      assert.equal(quiz.data.idx, 0)
      assert.equal(quiz.data.opts, firstOpts)
      assert.deepEqual(quiz.data.banner, firstBanner)
      assert.equal(quiz.data.banner.exp, bank.byId(queue[0]).exp)
      drag(-140)
      assert.deepEqual(quiz.data.stat, stats)
      assert.equal(store.getWrong()[queue[0]].c, wrongCount)
      assert.equal(quiz.data.banner, secondBanner)
      assert.equal(JSON.stringify(memory.qz_review), reviewBefore)
      assert.equal(quiz.data.todayRemain, remain)
      assert.equal(quiz.data.opts, target.opts)
      assert.equal(quiz.data.reviewing, false)
    }
    drag(-140)
    assert.equal(quiz.data.idx, mode === 'order' ? 3 : 2)
    if (quiz.data.idx < 3) {
      // 用户须提交后才能进下一题，错题重做会自动补回漏答题。
      quiz.finishAnswer(['A'], false)
      quiz.next()
    }
    quiz.finishAnswer(['A'], false)
    drag(-140)
    assert.equal(quiz.data.finished, true)
  }
  // 错题重做中，未提交的多选题来回滑动和点「继续答题」均还原勾选。
  const multi = bank.all().find(q => q.type === 'multi')
  quiz.setData({ mode: 'wrong', queue: [...queue.slice(0, 2), multi.id], total: 3,
    history: [], stat: { right: 0, wrong: 0 }, finished: false })
  quiz.load(0)
  quiz.finishAnswer(['A'], false)
  drag(-140)
  quiz.finishAnswer(['B'], false)
  drag(-140)
  quiz.onChoose({ detail: { k: 'B' } })
  const liveOpts = quiz.data.opts
  const saved = JSON.stringify(memory)
  drag(140)
  assert.equal(quiz.data.idx, 1)
  drag(140)
  assert.equal(quiz.data.idx, 0)
  drag(-140)
  assert.equal(quiz.data.idx, 1)
  drag(-140)
  assert.equal(quiz.data.opts, liveOpts)
  assert.deepEqual(quiz.data.selected, ['B'])
  assert.equal(quiz.data.states.B, 'sel')
  drag(140)
  quiz.next()
  assert.equal(quiz.data.opts, liveOpts)
  assert.deepEqual(quiz.data.selected, ['B'])
  assert.equal(JSON.stringify(memory), saved)
} finally {
  global.setTimeout = realTimeout
}
// 真机 setData 异步送达：拖动途中只保留最新位置，松手后仍归零。
{
  const sync = quiz.setData
  const inflight = []
  const sent = []
  quiz.setData = (data, cb) => {
    if ('dragX' in data) sent.push(data.dragX)
    Object.assign(quiz.data, data)
    inflight.push(cb || (() => {}))
  }
  quiz.setData({ finished: false, submitted: false, correct: false, reviewing: false })
  inflight.length = 0
  const finger = clientX => ({ clientX, clientY: 100 })
  quiz.onTouchStart({ touches: [finger(180)] })
  for (const x of [160, 150, 140, 130]) quiz.onTouchMove({ touches: [finger(x)] })
  assert.equal(sent.length, 1)
  while (inflight.length) inflight.shift()()
  assert.equal(sent.length, 2)
  assert.equal(quiz.data.dragX, Math.round(-50 * 0.2))
  quiz.onTouchCancel()
  while (inflight.length) inflight.shift()()
  assert.equal(quiz.data.dragX, 0)
  assert.equal(quiz._dragBusy, false)
  quiz.setData = sync
}
console.log('回看、选项顺序、答错左滑、取消、跳过已答题和末题小结通过')
