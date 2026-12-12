const previewUtil = require('../../utils/preview.js')
const imgDims = require('../../data/image-dims.js')
const store = require('../../utils/store.js')

const LONG_STEM_LIMIT = 120
const LONG_QUESTION_MIN = 200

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
    disabled: { type: Boolean, value: false },
    split: { type: Boolean, value: false },
    tablet: { type: Boolean, value: false },
    // 可用高度(px)：题目固定顶部，选项在剩余空间里垂直居中；0 表示不限制
    avail: { type: Number, value: 0 },
    // 答题结果提示条（显示在选项上方）：{ type:'ok'|'bad'|'review', title, sub }
    banner: { type: Object, value: null }
  },

  data: {
    // 基础知识单选 2：按原图路径匹配朝向，洗牌和试卷回看都不依赖显示字母。
    symbolAngles: {
      '/pkg/assets/images/3612e7db5886.jpg': '0deg',
      '/pkg/assets/images/70997f3c5c0e.jpg': '180deg',
      '/pkg/assets/images/4bec42daf2b8.jpg': '90deg',
      '/pkg/assets/images/adc10f8ba050.jpg': '270deg'
    },
    symbolPreview: -1,
    resetTop: 0,
    longStem: false,
    figs: [],
    fav: false,
    grid: false          // 选项全是图片时用 2×2 宫格
  },

  methods: {
    /** 所有选项都有配图时，改用宫格排版 */
    onOptsChange(opts) {
      const grid = !!(opts && opts.length && opts.every(o => o.i))
      if (grid !== this.data.grid) this.setData({ grid })
    },

    /** 题干配图按真实比例算出显示尺寸（高度上限 220rpx），避免留白边 */
    onQChange(q) {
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
