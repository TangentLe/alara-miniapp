// 选项打乱与判分
const DIMS = require('../data/image-dims.js')

const IMG_H = 180      // 选项配图固定高度（rpx）
const IMG_MAX_W = 560  // 最宽不超过容器

/** 按图片真实比例算出显示宽度，保证只有图片本身可点放大 */
function imgWidth(path) {
  if (!path) return 0
  const d = DIMS[path.split('/').pop()]
  if (!d || !d[1]) return IMG_MAX_W
  return Math.min(IMG_MAX_W, Math.round(IMG_H * d[0] / d[1]))
}
function shuffle(arr) {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = a[i]; a[i] = a[j]; a[j] = t
  }
  return a
}

/**
 * 选项正文只有 a / b / c / d 的题（对应图中标号），保持原顺序不打乱，
 * 否则展示字母与图中标号错位，读图题就没法作答了。
 */
function keepOriginalOrder(q) {
  if (!q || !q.opts || q.opts.length < 2) return false
  return q.opts.every(o => !o.i && /^[a-dA-D]$/.test((o.t || '').trim()))
}

/**
 * 把题目的原始选项打乱，生成展示用选项。
 * 返回 [{k:'A'(展示字母), t, i, origin:'原始字母'}]
 */
function makeOptions(q) {
  const idx = q.opts.map((_, i) => i)
  const order = keepOriginalOrder(q) ? idx : shuffle(idx)
  return order.map((oi, i) => ({
    k: 'ABCDE'[i],
    t: q.opts[oi].t,
    i: q.opts[oi].i,
    iw: imgWidth(q.opts[oi].i),
    origin: q.opts[oi].k
  }))
}

/** 判定：展示层选中的字母集合 -> 原始字母集合，与答案集合完全一致 */
function judge(q, displayOpts, selectedKeys) {
  const originSet = selectedKeys
    .map(k => {
      const o = displayOpts.find(x => x.k === k)
      return o ? o.origin : null
    })
    .filter(Boolean)
  const a = originSet.slice().sort().join(',')
  const b = q.ans.slice().sort().join(',')
  return a === b && originSet.length === q.ans.length
}

module.exports = { shuffle, makeOptions, judge, keepOriginalOrder }
