const previewUtil = require('../../utils/preview.js')
const imgDims = require('../../data/image-dims.js')


Component({
  properties: {
    q: { type: Object, value: null, observer: 'onQChange' },
    opts: { type: Array, value: [] },
    // 选项状态映射 { A: 'normal'|'sel'|'right'|'wrong'|'missed' }
    states: { type: Object, value: {} },
    disabled: { type: Boolean, value: false },
    // 可用高度(px)：题目固定顶部，选项在剩余空间里垂直居中；0 表示不限制
    avail: { type: Number, value: 0 }
  },

  data: {
    figs: []
  },

  methods: {
    /** 题干配图按真实比例算出显示尺寸（高度上限 220rpx），避免留白边 */
    onQChange(q) {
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

    onTapOption(e) {
      if (this.data.disabled) return
      const k = e.currentTarget.dataset.k
      this.triggerEvent('choose', { k })
    },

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
