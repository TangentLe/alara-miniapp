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
// 走完整手势与翻页动画，确保提交前不跳题，提交后只前进一次。
const store = require('../utils/store')
const timers = []
const realTimeout = global.setTimeout
const harness = require('./swipe-harness')
const { swipe, tick, settle, time, requestAnimationFrame } = harness(require.resolve('../pkg/pages/quiz/paging.wxs'))
const state = {}
let transform, defer = false
const track = {
  setStyle: style => { transform = style.transform },
  getBoundingClientRect: () => ({ width: 393 })
}
const owner = {
  getState: () => state,
  requestAnimationFrame,
  callMethod: (name, value) => quiz[name](value)
}
function sync() {
  swipe.sync(quiz.data.swipeTurn + ':' + quiz.data.swipePane, '', owner, track)
}
const writes = []
quiz.setData = (data, cb) => {
  writes.push(data)
  Object.assign(quiz.data, data)
  if (!defer && ('swipeTurn' in data || 'swipePane' in data)) sync()
  if (cb) cb()
}
sync()
function send(name, x = 0, y = 0) {
  const points = [{ clientX: 180 + x, clientY: 100 + y }]
  const blocked = quiz.data.correct && !quiz.data.reviewing
  swipe[name]({ touches: points, changedTouches: points, timeStamp: time(), currentTarget: { dataset: { blocked } } }, owner)
}
function drag(dx, cancel = false) {
  send('start')
  send('move', dx)
  const peek = quiz.data.sidePane
  send(cancel ? 'cancel' : 'end', dx)
  settle()
  while (timers.length) timers.shift()()
  assert.equal(quiz.data.sidePane, null)
  assert.equal(state.x, 0)
  assert(!quiz.data.dragging)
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
    // 一次手势中反复换向，迟到的旧预览既不能提交，也不能重新洗牌。
    defer = true
    send('start')
    send('move', -95)
    const visible = quiz.data.sidePane.opts
    const stale = quiz.data.swipeTurn + ':' + quiz.data.swipePane
    send('move', 55)
    send('move', -100)
    assert.equal(quiz.data.sidePane.opts, visible)
    send('cancel')
    swipe.sync(stale, '', owner, track)
    assert.equal(state.pane, '')
    defer = false
    sync()
    settle()
    assert.equal(quiz.data.opts, firstOpts)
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
// 预览异步送达时，位移不经过 setData，松手也必须等预览就绪。
const position = quiz.data.idx
writes.length = 0
defer = true
send('start')
for (const x of [20, 30, 40, 50]) send('move', x)
assert.equal(writes.length, 1)
assert(state.x > 0 && state.x < 50)
send('end', 50)
tick(100)
assert.equal(quiz.data.idx, position)
defer = false
sync()
settle()
assert.equal(writes.length, 2)
assert.equal(state.x, 0)
assert.equal(quiz.data.idx, position)

// 纵向滚动、慢拖和快速回拉都不换题。
const savedOpts = quiz.data.opts
send('start')
send('move', 10, 40)
send('end', 160, 45)
assert(!quiz.data.dragging)
send('start')
tick(200)
send('move', 32)
send('end', 32)
settle()
assert.equal(quiz.data.idx, position)
send('start')
tick(120)
send('move', 145)
tick(20)
send('end', 85)
settle()
assert.equal(quiz.data.idx, position)

// 先快甩，再接住并拖回。原动画即使迟到也不能提交。
send('start')
tick(24)
send('move', 32)
send('end', 32)
tick(32)
const held = state.x
assert(held > 32 && held < 393)
const pose = transform
send('start', held)
tick(16)
assert.equal(transform, pose)
send('move', 3)
send('end', 3)
settle()
assert.equal(quiz.data.idx, position)
assert.equal(quiz.data.opts, savedOpts)
assert.deepEqual(quiz.data.selected, ['B'])

// 抓住回弹中的题目继续滑，松手后只提交一次。
send('start')
send('move', 38)
send('end', 38)
tick(32)
assert(state.x > 0 && state.x < 38)
const turn = quiz.data.swipeTurn
send('start')
tick(24)
send('end', 32)
settle()
assert.equal(quiz.data.idx, position - 1)
quiz.onSwipeEnd({ turn, dir: 'prev' })
assert.equal(quiz.data.idx, position - 1)
drag(-140)
assert.equal(quiz.data.opts, savedOpts)
assert.deepEqual(quiz.data.selected, ['B'])
console.log('回看、选项顺序、答错左滑、惯性、打断、异步预览、跳过已答题和末题小结通过')
