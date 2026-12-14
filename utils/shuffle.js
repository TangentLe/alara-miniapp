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

// 指向「前面所有选项」的兜底项：以上都对 / 上述所有 / 以上全错……固定放在最后，不参与随机。
// 必须从「以上 / 上述」开头，避免误伤「县级以上」「省级以上」「豁免活度以上」等正常表述。
const ALL_ABOVE = /^(?:以上|上述)(?:所有|全部|各项|选项|说法|答案|内容|均|都|全|各|几|两|三|四|五)/
function isLastOption(text) {
  return ALL_ABOVE.test((text || '').trim())
}

/**
 * 把题目的原始选项打乱，生成展示用选项。
 * 返回 [{k:'A'(展示字母), t, i, origin:'原始字母'}]
 */
function makeOptions(q) {
  const idx = q.opts.map((_, i) => i)
  let order
  if (keepOriginalOrder(q)) {
    order = idx
  } else {
    const rest = []
    const last = []
    for (const i of idx) (isLastOption(q.opts[i].t) ? last : rest).push(i)
    order = shuffle(rest).concat(last)
  }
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

// 单击切换一项，框选一次替换整组展示字母，拒绝上一题迟到的手势。
function nextSelection(q, opts, selected, { k, id, keys }) {
  if (!q) return null
  if (Array.isArray(keys)) {
    if (q.type !== 'multi' || id !== q.id) return null
    const next = opts.map(o => o.k).filter(key => keys.includes(key))
    return next.length === keys.length ? next : null
  }
  if (!opts.some(o => o.k === k)) return null
  if (q.type === 'single') return [k]
  return selected.includes(k) ? selected.filter(x => x !== k) : selected.concat(k)
}

module.exports = { shuffle, makeOptions, judge, keepOriginalOrder, isLastOption, nextSelection }
