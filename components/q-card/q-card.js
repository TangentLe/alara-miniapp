const previewUtil = require('../../utils/preview.js')
const imgDims = require('../../data/image-dims.js')
const store = require('../../utils/store.js')

const LONG_STEM_LIMIT = 120
const LONG_QUESTION_MIN = 200
const LETTER_TAP_SLOP = 14 // px，轻点字母时允许手指小幅移动

// 不计空白和核素上下标标记。使用题库原选项，避免打乱顺序或切题时混入上一题的选项。
function textLength(text) {
  return (text || '').replace(/[\s^_{}]/g, '').length
}

function isLongQuestion(q) {
  if (!q) return false
  const stem = textLength(q.stem)
  if (stem > LONG_STEM_LIMIT) return true
  const total = (q.opts || []).reduce((sum, option) => sum + textLength(option.t), stem)
  return total >= LONG_QUESTION_MIN
}

Component({
  properties: {
    q: { type: Object, value: null, observer: 'onQChange' },
    opts: { type: Array, value: [], observer: 'onOptsChange' },
    // 选项状态映射 { A: 'normal'|'sel'|'right'|'wrong'|'missed' }
    states: { type: Object, value: {} },
    disabled: { type: Boolean, value: false, observer(disabled) {
      if (disabled && this._range) this.rangeCancel()
    } },
    exam: { type: Boolean, value: false },
    split: { type: Boolean, value: false },
    tablet: { type: Boolean, value: false },
    // 可用高度(px)：题目固定顶部，选项在剩余空间里垂直居中；0 表示不限制
    avail: { type: Number, value: 0 },
    // 答题结果提示条（显示在选项上方）：{ type:'ok'|'bad'|'review', title, sub }
    banner: { type: Object, value: null }
  },

  data: {
    rangeStates: {},
    symbolAngles: require('../../utils/symbol-angles'),
    symbolPreview: -1,
    resetTop: 0,
    longStem: false,
    figs: [],
    fav: false,
    grid: false          // 选项全是图片时用 2×2 宫格
  },

  lifetimes: {
    detached() { this._range = null }
  },

  methods: {
    /** 所有选项都有配图时，改用宫格排版 */
    onOptsChange(opts) {
      const grid = !!(opts && opts.length && opts.every(o => o.i))
      if (grid !== this.data.grid) this.setData({ grid })
    },

    /** 题干配图按真实比例算出显示尺寸（高度上限 220rpx），避免留白边 */
    onQChange(q) {
      if (this._range && (!q || q.id !== this._range.id)) this.rangeCancel()
      // 试卷点选时也会更新 q，只有真正换题才复位左右两栏。
      if (q && q.id !== this._questionId) {
        this._questionId = q.id
        if (this.data.symbolPreview >= 0) this.setData({ symbolPreview: -1 })
        if (this.data.split) this.setData({ resetTop: this.data.resetTop ? 0 : 1 })
      }
      this.setData({ longStem: isLongQuestion(q), fav: !!(q && q.id && store.isFav(q.id)) })
      if (!q || !q.imgs || !q.imgs.length) {
        if (this.data.figs && this.data.figs.length) this.setData({ figs: [] })
        return
      }
      const MAX_H = 220
      const MAX_W = 660
      const figs = q.imgs.map(src => {
        const name = src.split('/').pop()
        const d = imgDims[name] || [4, 3]
        const s = Math.min(MAX_H / d[1], MAX_W / d[0])
        return { src, w: Math.round(d[0] * s), h: Math.round(d[1] * s) }
      })
      this.setData({ figs })
    },

    /** 点题头（分类/题型/题号）唤出答题卡 */
    onHeadTap() {
      this.triggerEvent('opensheet')
    },

    /** 收藏 / 取消收藏 */
    onToggleFav() {
      const q = this.data.q
      if (!q || !q.id) return
      const on = store.toggleFav(q.id)
      this.setData({ fav: on })
      wx.showToast({ title: on ? '已收藏' : '已取消收藏', icon: 'none', duration: 900 })
    },

    onTapOption(e) {
      if (this.data.disabled) return
      const k = e.currentTarget.dataset.k
      this.triggerEvent('choose', { k })
    },

    rangeStart(e) {
      if (this._range) this.rangeCancel()
      const { q, disabled, states } = this.data
      this._skipRangeTap = true
      if (disabled || !q || q.type !== 'multi' || e.touches.length !== 1) return
      const key = e.currentTarget.dataset.k
      const from = e.touches[0]
      this._range = { id: q.id, key, from, to: from, states, select: states[key] !== 'sel' }
    },

    rangeMove(e) {
      if (e.touches.length !== 1) return this.rangeCancel()
      if (!this._range) return
      this._range.to = e.touches[0]
      this.updateRange()
    },

    rangeEnd(e) {
      const drag = this._range
      if (!drag) return
      drag.to = e.changedTouches[0] || drag.to
      drag.ended = true
      this.updateRange()
    },

    updateRange() {
      const drag = this._range
      const { from, to, rects, states, select, ended } = drag
      const left = Math.min(from.clientX, to.clientX)
      const right = Math.max(from.clientX, to.clientX)
      const top = Math.min(from.clientY, to.clientY)
      const bottom = Math.max(from.clientY, to.clientY)
      if (!drag.dragging && Math.max(right - left, bottom - top) <= LETTER_TAP_SLOP) {
        // 字母层接管了 touch 事件，不能依赖微信随后一定派发 tap。
        if (ended) {
          this._range = null
          this.triggerEvent('choose', { k: drag.key })
        }
        return
      }
      if (!drag.dragging) {
        // 只有拖动才查询布局。快划松手后仍使用本次手势的最终位置。
        drag.dragging = true
        this.createSelectorQuery().selectAll(this.data.grid ? '.tile' : '.opt').boundingClientRect().exec(([rows]) => {
          if (this._range !== drag) return
          if (!rows || rows.length !== this.data.opts.length) return this.rangeCancel()
          drag.rects = rows
          this.updateRange()
        })
        return
      }
      if (!rects) return
      const hit = rects.map(r => r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom)
      // 以按下前的状态为基准，回拖缩小范围时自动还原退出范围的选项。
      if (!drag.active && hit.filter(Boolean).length < 2) {
        if (ended) this._range = null
        return
      }
      drag.active = true
      const rangeStates = {}
      const keys = []
      this.data.opts.forEach(({ k }, i) => {
        const on = hit[i] ? select : states[k] === 'sel'
        rangeStates[k] = on ? 'sel' : 'normal'
        if (on) keys.push(k)
      })
      if (ended) {
        this.triggerEvent('choose', { id: drag.id, keys })
        this.rangeCancel()
      } else if (drag.last !== keys.join('')) {
        drag.last = keys.join('')
        this.setData({ rangeStates })
      }
    },

    rangeCancel() {
      this._skipRangeTap = true
      this._range = null
      if (Object.keys(this.data.rangeStates).length) this.setData({ rangeStates: {} })
    },

    rangeTap(e) {
      // 消耗 touchend 后的合成点击，保留没有触摸序列的独立点按。
      if (!this._skipRangeTap) this.onTapOption(e)
      this._skipRangeTap = false
    },

    // 原生图片预览不保留选项的旋转角度，放大时复用同一张透明图和当前选项顺序。
    previewSymbol(e) {
      this.setData({ symbolPreview: Number(e.currentTarget.dataset.index) })
    },

    closeSymbolPreview() {
      this.setData({ symbolPreview: -1 })
    },

    stopPreviewTouch() {},

    preview(e) {
      const src = e.currentTarget.dataset.src
      if (!src) return
      const urls = []
      if (this.data.q && this.data.q.imgs) urls.push(...this.data.q.imgs)
      this.data.opts.forEach(o => { if (o.i) urls.push(o.i) })
      previewUtil.preview(src, urls)
    }
  }
})
