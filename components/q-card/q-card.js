const previewUtil = require('../../utils/preview.js')

Component({
  properties: {
    q: { type: Object, value: null },
    opts: { type: Array, value: [] },
    // 选项状态映射 { A: 'normal'|'sel'|'right'|'wrong'|'missed' }
    states: { type: Object, value: {} },
    disabled: { type: Boolean, value: false },
    // 可用高度(px)：题目固定顶部，选项在剩余空间里垂直居中；0 表示不限制
    avail: { type: Number, value: 0 }
  },

  methods: {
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
