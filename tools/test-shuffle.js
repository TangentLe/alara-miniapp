// node tools/test-shuffle.js — 验证字母选项不打乱、普通题仍打乱、判分映射正确。
const assert = require('node:assert/strict')
const sh = require('../utils/shuffle')
const bank = require('../utils/bank')

const all = bank.all()
const letters = all.filter(q => sh.keepOriginalOrder(q))
assert.deepEqual(letters.map(q => q.id), [
  't-dx-0054', 't-dx-0078', 't-dx-0079', 't-dx-0080', 't-dx-0081', 't-duo-0193', 't-duo-0194'
])

// 字母选项：展示顺序与原始 a/b/c/d 一致，多次生成都不变
for (const q of letters) {
  for (let n = 0; n < 5; n++) {
    const opts = sh.makeOptions(q)
    assert.deepEqual(opts.map(o => o.origin), q.opts.map(o => o.k))
    assert.deepEqual(opts.map(o => o.t), q.opts.map(o => o.t))
    assert.deepEqual(opts.map(o => o.k), 'ABCDE'.slice(0, q.opts.length).split(''))
    // 选原始答案对应的展示字母应判对
    const picked = q.ans.map(a => opts.find(o => o.origin === a).k)
    assert.equal(sh.judge(q, opts, picked), true, q.id)
  }
}

// 普通题：仍然打乱，但答案映射与判分正确
const normal = all.filter(q => !sh.keepOriginalOrder(q))
assert.ok(normal.length > 700)
let shuffledCount = 0
for (const q of normal.slice(0, 120)) {
  const opts = sh.makeOptions(q)
  assert.equal(opts.length, q.opts.length)
  assert.deepEqual(opts.map(o => o.origin).sort(), q.opts.map(o => o.k).sort())
  if (opts.map(o => o.origin).join('') !== q.opts.map(o => o.k).join('')) shuffledCount++
  const picked = q.ans.map(a => opts.find(o => o.origin === a).k)
  assert.equal(sh.judge(q, opts, picked), true, q.id)
  if (q.ans.length < opts.length) {
    const wrong = opts.filter(o => q.ans.indexOf(o.origin) < 0).slice(0, 1).map(o => o.k)
    assert.equal(sh.judge(q, opts, wrong), false, q.id + ' 错选应判错')
  }
}
assert.ok(shuffledCount > 60, '普通题应保持打乱，实际只打乱了 ' + shuffledCount + ' 题')

console.log('选项顺序通过：7 道字母题不打乱，普通题仍打乱且判分正确')
