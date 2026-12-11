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
quiz.showSnapshot(1)
assert.equal(quiz.sideTarget('next').banner, banner)
quiz.backToLive()
assert.equal(quiz.data.banner, banner)
assert.equal(count,before)
console.log('回看预览、选项顺序、多选和解析状态通过')
