// node tools/test-compact-answer.js
const assert = require('node:assert/strict')
const memory = {}
let pending
global.wx = {
  getStorageSync: key => memory[key],
  setStorageSync: (key, value) => { memory[key] = value },
  getWindowInfo: () => ({ windowWidth: 393, windowHeight: 852, statusBarHeight: 59 }),
  createSelectorQuery() {
    const selectors = []
    return {
      in() { return this },
      select(key) { selectors.push(key); return this },
      boundingClientRect() {},
      exec(cb) {
        pending = rects => cb(selectors.map(s => rects[s]))
      }
    }
  }
}
let quiz
global.Page = page => {
  quiz = page
  quiz.setData = (patch, cb) => { Object.assign(quiz.data, patch); if (cb) cb() }
}
require('../pkg/pages/quiz/quiz')
const d = quiz.data
quiz.onLoad({ mode: 'order' })
const load = id => quiz.load(d.queue.indexOf(id), null, true)
const choose = right => {
  const option = d.opts.find(o => d.q.ans.includes(o.origin) === right)
  quiz.onChoose({ detail: { k: option.k } })
  return option
}
function layout(height, offset = 0) {
  return {
    '.stage': { top: 150, height: 630 },
    '.footer': { top: 750 },
    '#answer-content': { top: 150 - offset },
    '#answer-end': { top: 150 - offset + height }
  }
}
quiz.onReady()
pending({ '.navbar': { height: 150 }, '.footer': { height: 72 } })
const id = 'f2-dx-0065'
load(id)
const full = d.opts
const right = full.find(o => d.q.ans.includes(o.origin))
const wrong = choose(false)
pending(layout(615, 100))
assert.deepEqual(d.comparison.opts, [wrong, right])
assert.equal(d.comparison.room, 600)
assert.equal(d.opts, full)
assert.equal(d.answerText, right.k)
assert.equal(d.history.at(-1).opts, full)
quiz.showSnapshot(0)
assert.equal(d.comparison, null)
assert.equal(d.banner.exp, d.q.exp)
pending(layout(615))
assert.deepEqual(d.comparison.opts, [wrong, right])
assert.deepEqual(quiz.sideTarget('next').comparison.opts, [wrong, right])
quiz.backToLive()
assert.deepEqual(d.comparison.opts, [wrong, right])

quiz.onResize({ size: { windowWidth: 852, windowHeight: 393 } })
assert.equal(d.comparison, null)
assert.equal(d.opts, full)
quiz.onResize({ size: { windowWidth: 393, windowHeight: 852 } })
pending({ '.navbar': { height: 150 }, '.footer': { height: 102 } })
pending(layout(600))
assert.equal(d.comparison, null, '全套选项刚好能放下')

load(id)
choose(false)
const late = pending
load('f1-dx-0001')
late(layout(800))
assert.equal(d.comparison, null, '上一题的测量结果不能影响下一题')
pending = null
choose(true)
assert.equal(pending, null)
load('f3-duo-0102')
choose(true)
quiz.onConfirm()
assert(!d.correct && !pending && !d.comparison)
load('f1-dx-0002')
const first = choose(false)
pending(layout(710))
assert.equal(d.comparison.opts[0], first)
assert.equal(d.states[d.comparison.opts[1].k], 'right')
quiz.onUnload()
console.log('竖屏单选答错按可见高度显示错选和正解，切题、回看、旋转及多选隔离通过')
