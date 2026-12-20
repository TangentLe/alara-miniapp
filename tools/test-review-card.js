const assert = require('node:assert/strict')
const harness = require('./swipe-harness')
const bank = require('../utils/bank')
const { eligible } = require('../utils/review-card')
const sample = { cat: '基础知识', imgs: [], opts: [{ t: '一'.repeat(29) }, { t: '二' }] }
assert(eligible(sample))
assert(!eligible({ ...sample, opts: sample.opts.concat({ t: '三' }) }))
assert(!eligible({ ...sample, cat: '图片题' }))
assert(!eligible({ ...sample, imgs: ['image.jpg'] }))
assert(!eligible({ ...sample, opts: [{ t: '一', i: 'image.jpg' }] }))
assert(eligible({ ...sample, opts: [{ t: 'H_{T}' + '字'.repeat(28) }] }))

const qs = bank.all()
const wrong = Object.fromEntries(qs.map((q, i) => [q.id, { c: i + 1, last: i }]))
const eligibleQuestions = qs.filter(eligible)
assert(eligibleQuestions.some(q => q.type === 'single'))
assert(eligibleQuestions.some(q => q.type === 'multi'))
assert(eligibleQuestions.length < qs.length)
const store = require('../utils/store')
store.getWrong = () => wrong
let def, url
global.Page = x => { def = x }
global.wx = {
  getStorageSync: () => null,
  navigateTo: opts => { url = opts.url }
}
require('../pkg/pages/cards/cards')
const page = { ...def, data: {...def.data}, setData(patch) { Object.assign(this.data, patch) } }
page.onLoad({})
assert.equal(page.data.total, eligibleQuestions.length)
assert(page.data.hint)
for (let i = 0; i < page.data.total; i++) {
  const card = page.data.cards[0]
  const q = bank.byId(card.id)
  assert(eligible(q))
  assert.equal(card.stem, q.stem)
  assert.equal(card.answer, q.opts.filter(o => q.ans.includes(o.k)).map(o => o.t).join('、'))
  assert(!page.data.flipped)
  assert.equal(page.data.hint, i === 0)
  page.onFlip(card)
  assert(page.data.flipped)
  assert(!page.data.hint)
  page.onRate({ turn: card.turn, known: true })
}
assert.equal(page.data.remaining, 0)
assert.equal(page.data.cards.length, 0)
page.restart()
assert.equal(page.data.remaining, eligibleQuestions.length)
assert(!page.data.hint)

// 直接运行视图层手势代码，检验离场前不换题、取消和重复点击。
const { swipe, tick, settle, time, requestAnimationFrame } = harness(require.resolve('../pkg/pages/cards/swipe.wxs'))
const state = {}, styles = {}
const owner = {
  getState: () => state,
  selectComponent: name => {
    if (name === '.under' && page.data.remaining < 2) return null
    return {
      getBoundingClientRect: () => ({ width: 390, height: 760 }),
      setStyle: patch => { styles[name] = patch }
    }
  },
  requestAnimationFrame,
  callMethod: (name, payload) => page[name](payload)
}
function send(name, x = 0, y = 0, action) {
  const points = [{ clientX: x, clientY: y }]
  swipe[name]({ timeStamp: time(), touches: points, changedTouches: points, currentTarget: { dataset: { turn: page.data.turn, action } } }, owner)
}
function drag(x, y) {
  const turn = page.data.turn
  send('start')
  send('move', x, y)
  send('end', x, y)
  send('tap')
  assert.equal(page.data.turn, turn)
  settle()
}
page.onLoad({})
const original = page._queue.slice()
send('start')
send('move', 80)
assert.match(styles['.active-card'].transform, /80px/)
send('cancel')
send('tap')
settle()
drag(20, 10)
assert(page.data.hint && !page.data.flipped)
assert.deepEqual(page._queue, original)
for (const [x, y] of [[-120, 0], [80, 10], [0, -90], [85, 65], [70, 70]]) {
  const before = page._queue.slice()
  drag(x, y)
  assert.deepEqual(page._queue, [...before.slice(1), before[0]])
  assert.equal(page.data.cards[0].id, before[1])
  assert(!page.data.hint && !page.data.flipped)
}
send('start')
send('end')
send('tap')
assert(page.data.flipped)
const before = page._queue.slice()
drag(-18, 90)
assert.deepEqual(page._queue, before.slice(1))
assert(!page.data.flipped)
// 同样 30px，慢拖或停住都回弹，快甩才移出。动画中抓回不能误记。
const untouched = page._queue.slice()
for (const [elapsed, hold] of [[180, 0], [24, 120]]) {
  send('start')
  tick(elapsed)
  send('move', 0, 30)
  tick(hold)
  send('end', 0, 30)
  settle()
  assert.deepEqual(page._queue, untouched)
}
send('start')
tick(24)
send('move', 0, 30)
send('end', 0, 30)
tick(32)
const held = state.y
assert(held > 30)
send('start', 0, held)
tick()
assert.equal(state.y, held)
send('move', 0, 2)
send('end', 0, 2)
send('tap')
settle()
assert.deepEqual(page._queue, untouched)
assert(!page.data.flipped)
send('start')
tick(24)
send('end', 0, 30)
settle()
assert.deepEqual(page._queue, untouched.slice(1))
send('start')
tick(24)
send('end', 30, 0)
settle()
assert.deepEqual(page._queue, [...untouched.slice(2), untouched[1]])
page.onLoad({ id: original[0] })
assert(page.data.hint)
drag(-100, 0)
assert.equal(page.data.remaining, 1)
assert(!page.data.hint)
send('choose', 0, 0, 'again')
send('choose', 0, 0, 'known')
settle()
assert.equal(page.data.remaining, 1)
send('choose', 0, 0, 'known')
settle()
assert.equal(page.data.remaining, 0)
assert.equal(page.data.total, 1)
assert.equal(Object.keys(wrong).length, qs.length)
const excluded = qs.find(q => !eligible(q))
page.onLoad({ id: excluded.id })
assert.equal(page.data.cards.length, 0)
assert.equal(page.data.total, 0)
require('../pkg/pages/wronglist/wronglist')
def.onRow({currentTarget:{dataset:{id:excluded.id}}})
assert.equal(url, '/pkg/pages/quiz/quiz?mode=search&from=wronglist&id=' + excluded.id)
def.onRow({currentTarget:{dataset:{id:eligibleQuestions[0].id}}})
assert.equal(url, '/pkg/pages/cards/cards?id=' + eligibleQuestions[0].id)
console.log('复习卡筛选、正反面、滑出方向、队尾重练、首张提示、单卡与完成状态通过：' + eligibleQuestions.length + ' 道')
