Component({
  properties: {
    value: { type: Number, value: 0 },
    total: { type: Number, value: 100 },
    thin: { type: Boolean, value: false }
  },
  data: { percent: 0 },
  observers: {
    'value, total': function (v, t) {
      const p = t > 0 ? Math.max(0, Math.min(100, (v / t) * 100)) : 0
      this.setData({ percent: Math.round(p * 10) / 10 })
    }
  }
})
