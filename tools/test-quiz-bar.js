// node tools/test-quiz-bar.js — 今日进度条「拳皇」多层算法
const assert = require('node:assert/strict')
const { BAR_COLORS, LAYER_MAX, calcBar } = require('../utils/quiz-bar')

const brand = BAR_COLORS[0]
const innerOf = layers => (layers.length ? 100 - layers.length * Math.min(2, 10 / layers.length) : 100)

// 未开始
assert.deepEqual(calcBar(0, 10), { barLayers: [], barTopColor: '', barTopW: 0 })
assert.deepEqual(calcBar(0, 0), { barLayers: [], barTopColor: '', barTopW: 0 })

// 第一轮：单层主色
let b = calcBar(5, 10)
assert.equal(b.barLayers.length, 0)
assert.equal(b.barTopColor, brand)
assert.equal(b.barTopW, 50)
b = calcBar(10, 10)
assert.equal(b.barLayers.length, 0)
assert.equal(b.barTopColor, brand)
assert.equal(b.barTopW, 100)

// 超额 1 题：第一轮颜色必须保留为底层，不能被当前轮细条挤掉
b = calcBar(11, 10)
assert.equal(b.barLayers.length, 1)
assert.equal(b.barLayers[0].c, brand)
assert.equal(b.barLayers[0].w, 100)
assert.equal(b.barTopColor, BAR_COLORS[1])
assert(b.barTopW > 0 && b.barTopW < 10, '第二阶宽度应约 9.8%，实际 ' + b.barTopW)

// 超额 1 题在任意应刷题量下都保留底层
for (const [target, done] of [[75, 76], [3, 4], [100, 101], [1, 2], [2, 3]]) {
  b = calcBar(done, target)
  assert.equal(b.barLayers.length, 1, done + '/' + target)
  assert.equal(b.barLayers[0].c, brand)
  assert.equal(b.barLayers[0].w, 100)
  assert(b.barTopColor && b.barTopW > 0 && b.barTopW < 100)
}

// 第一轮内逐点增长：第一轮颜色不消失，宽度单调递增
let prev = -1
for (const done of [11, 12, 15, 19, 20]) {
  b = calcBar(done, 10)
  assert.equal(b.barLayers.length, 1)
  assert.equal(b.barLayers[0].c, brand)
  assert(b.barTopW >= prev)
  prev = b.barTopW
}
// 刚好 200%：第一轮铺满 + 第二轮 98% 盖在上面
b = calcBar(20, 10)
assert.equal(b.barTopColor, BAR_COLORS[1])
assert.equal(b.barTopW, 98)
assert.deepEqual(b.barLayers.map(l => l.w), [100])

// 第三阶起叠层，右侧露出上一轮
b = calcBar(21, 10)
assert.deepEqual(b.barLayers.map(l => l.c), [BAR_COLORS[0], BAR_COLORS[1]])
assert.deepEqual(b.barLayers.map(l => l.w), [100, 98])
assert.equal(b.barTopColor, BAR_COLORS[2])
assert.equal(b.barTopW, 9.6) // 内层 96% × 10%

// 每层宽度严格递减，底层始终 100%；最多 6 层；当前层宽度不超过内层宽
for (const ratio of [2.5, 3.4, 5.2, 6.9, 7.1, 10.05, 12.3, 25.7]) {
  const target = 10
  const done = Math.round(ratio * target)
  b = calcBar(done, target)
  const tier = Math.ceil(done / target - 1e-9) - 1
  assert.equal(b.barLayers.length, Math.min(tier, LAYER_MAX), done + '/' + target)
  assert.equal(b.barLayers[0].w, 100)
  for (let i = 1; i < b.barLayers.length; i++) {
    assert.ok(b.barLayers[i].w < b.barLayers[i - 1].w, done + '/' + target + ' 层宽递减')
  }
  assert.ok(b.barLayers[b.barLayers.length - 1].w >= 90, '合计内缩不超过 10%')
  assert.ok(b.barTopW <= innerOf(b.barLayers) + 0.1)
}

// 层数达到上限后颜色继续轮转；第 11 阶（1000% 起）循环回主色
b = calcBar(71, 10) // 710%: tier 7，底层 1~6 阶，顶层 7 阶
assert.equal(b.barLayers.length, 6)
assert.deepEqual(b.barLayers.map(l => l.c), BAR_COLORS.slice(1, 7))
assert.equal(b.barTopColor, BAR_COLORS[7])
assert.equal(b.barTopW, 9)

b = calcBar(110, 10) // 1100%: tier 10 → 顶层主色，底层为 4~9 阶
assert.equal(b.barLayers.length, 6)
assert.deepEqual(b.barLayers.map(l => l.c), BAR_COLORS.slice(4, 10))
assert.equal(b.barTopColor, brand)
assert.equal(b.barTopW, 90) // 刚好 1100%：整轮铺满内层 90%
assert.ok(b.barLayers[5].w >= 90)

// 连续增长：每一档的底层层数、色阶与顶层颜色都正确；前 6 阶底层始终是第一轮主色
for (let done = 10; done <= 130; done++) {
  b = calcBar(done, 10)
  const tier = Math.ceil(done / 10 - 1e-9) - 1
  const n = Math.min(tier, LAYER_MAX)
  assert.equal(b.barLayers.length, n, done + '/' + 10)
  assert.equal(b.barTopColor, BAR_COLORS[tier % BAR_COLORS.length], done + '/' + 10 + ' 顶层色阶')
  if (n) assert.equal(b.barLayers[0].c, BAR_COLORS[(tier - n) % BAR_COLORS.length], done + '/' + 10 + ' 底层色阶')
  if (tier >= 1 && tier <= 6) assert.equal(b.barLayers[0].c, brand)
  assert.ok(b.barTopW <= innerOf(b.barLayers) + 0.1)
}
console.log('今日进度条：超额保留底层色、逐阶堆叠、上限 6 层与颜色循环通过')
