// node tools/test-shuffle.js — 验证字母选项不打乱、兜底选项固定最后、普通题仍打乱、判分映射正确。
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

// 「以上都对 / 上述所有 / 以上全错」这类兜底选项固定最后，其余选项照常随机
const lastIds = ['f1-dx-0013', 'f1-dx-0106', 'f1-duo-0194', 'f1-duo-0196', 'f3-dx-0020', 'f3-duo-0127']
assert.deepEqual(all.filter(q => q.opts.some(o => sh.isLastOption(o.t))).map(q => q.id), lastIds)
for (const id of lastIds) {
  const q = bank.byId(id)
  const specials = q.opts.filter(o => sh.isLastOption(o.t)).map(o => o.k)
  const normalCount = q.opts.length - specials.length
  let sawShuffled = false
  for (let n = 0; n < 40; n++) {
    const opts = sh.makeOptions(q)
    assert.deepEqual(opts.slice(normalCount).map(o => o.origin), specials, id + ' 兜底项应固定最后')
    assert.ok(opts.slice(normalCount).every(o => sh.isLastOption(o.t)), id)
    assert.equal(opts.length, q.opts.length)
    assert.deepEqual(opts.map(o => o.origin).sort(), q.opts.map(o => o.k).sort())
    if (opts.slice(0, normalCount).map(o => o.origin).join('') !== q.opts.map(o => o.k).filter(k => !specials.includes(k)).join('')) sawShuffled = true
    // 不论怎么排，判分映射都正确
    const picked = q.ans.map(a => opts.find(o => o.origin === a).k)
    assert.equal(sh.judge(q, opts, picked), true, id)
  }
  assert.ok(sawShuffled, id + ' 其余选项应仍在随机')
}

// 识别规则：只认「以上 / 上述」开头的兜底项，不误伤正常表述
for (const text of ['以上全错', '以上说法均不正确', '以上答案都不正确', '以上都不对', '以上都对', '以上均正确', '以上全部', '以上各项均正确', '以上四项均正确', '上述所有', '上述选项均正确']) {
  assert.equal(sh.isLastOption(text), true, text)
}
for (const text of ['县级以上', '省级以上', '所在地县级以上', '设区的市级以上', '豁免活度以上、半衰期大于或等于 60 天的放射源必须编码', '两个或两个以上不同原理、不同厂家', '以上海市', '以上级单位']) {
  assert.equal(sh.isLastOption(text), false, text)
}

// 合成题：两个兜底项保持原有先后并一起放在最后；正确答案映射不受影响
const fake = {
  id: 'fake', opts: [
    { k: 'A', t: '甲' }, { k: 'B', t: '以上都对' }, { k: 'C', t: '乙' }, { k: 'D', t: '以上都不对' }
  ], ans: ['C']
}
for (let n = 0; n < 30; n++) {
  const opts = sh.makeOptions(fake)
  assert.deepEqual(opts.slice(2).map(o => o.origin), ['B', 'D'])
  assert.equal(sh.judge(fake, opts, [opts.find(o => o.origin === 'C').k]), true)
}
console.log('选项顺序通过：7 道字母题不打乱、兜底项固定最后、普通题仍打乱且判分正确')
