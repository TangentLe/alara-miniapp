const theme = require('../../../utils/theme')
// 错题复习卡：单词卡 3D 翻转 + 左右滑动切换
const store = require('../../../utils/store')
const bank = require('../../../utils/bank')

// 横向滑动判定阈值（px）
const SWIPE_MIN = 60

// 与错题列表一致：错次降序 → 最近答错降序 → id 升序
function sortWrongIds(wrong) {
  const list = []
  for (const id in wrong) {
    if (!bank.byId(id)) continue
    const rec = wrong[id] || {}
    list.push({ id: id, c: rec.c || 0, last: rec.last || 0 })
  }
  list.sort(function (a, b) {
    if (b.c !== a.c) return b.c - a.c
    if (b.last !== a.last) return b.last - a.last
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return list.map(function (it) { return it.id })
}

function makeCard(id, wrong, progress) {
  const q = bank.byId(id)
  if (!q) return null
  const rec = wrong[id] || {}
  const prog = progress[id] || {}
  // 正确项全部标绿（q-card 的 right 状态会显示 ✓）
  const states = {}
  q.ans.forEach(function (k) { states[k] = 'right' })
  return {
    id: q.id,
    q: q,
    opts: q.opts,
    states: states,
    typeLabel: q.type === 'single' ? '单选' : '多选',
    ansText: q.ans.join('、'),
    times: rec.c || 0,
    lastWrong: prog.s === 2
  }
}

Page({
  data: {
    darkMode: theme.isDark(),
    current: null,
    total: 0,
    idx: 0,
    flipped: false,
    single: false,
    hasPrev: false,
    hasNext: false,
    posText: '',
    empty: false
  },

  onShow() { theme.sync(this) },

  onLoad(options) {
    const opts = options || {}
    const singleId = opts.id || ''
    this._wrong = store.getWrong()
    this._progress = store.getProgress()
    this._touch = null
    this._swipedAt = 0

    let ids
    if (singleId) {
      ids = bank.byId(singleId) ? [singleId] : []
    } else {
      ids = sortWrongIds(this._wrong)
    }
    this._ids = ids

    if (!ids.length) {
      this.setData({
        empty: true,
        single: !!singleId,
        total: 0,
        current: null
      })
      return
    }

    this.setData({ total: ids.length, single: !!singleId })
    this.render(0)
  },

  // 渲染第 i 张卡（翻回正面）
  render(i) {
    const ids = this._ids || []
    if (i < 0 || i >= ids.length) return
    const card = makeCard(ids[i], this._wrong || {}, this._progress || {})
    if (!card) return
    this.setData({
      current: card,
      idx: i,
      flipped: false,
      hasPrev: i > 0,
      hasNext: i < ids.length - 1,
      posText: (i + 1) + ' / ' + ids.length
    })
  },

  onFlip() {
    if (!this.data.current) return
    // 滑动结束后可能触发的 tap 不当作翻牌
    if (Date.now() - (this._swipedAt || 0) < 300) return
    this.setData({ flipped: !this.data.flipped })
  },

  onPrev() {
    if (!this.data.hasPrev) return
    this.render(this.data.idx - 1)
  },

  onNext() {
    if (!this.data.hasNext) return
    this.render(this.data.idx + 1)
  },

  onTouchStart(e) {
    const t = e.touches && e.touches[0]
    if (!t) return
    this._touch = { x: t.clientX, y: t.clientY }
  },

  onTouchEnd(e) {
    const start = this._touch
    this._touch = null
    const t = e.changedTouches && e.changedTouches[0]
    if (!start || !t || !this.data.current) return
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    // 只处理水平位移超过 60px、且横向大于纵向的滑动
    if (Math.abs(dx) <= SWIPE_MIN || Math.abs(dx) <= Math.abs(dy)) return
    if (this.data.single) return
    this._swipedAt = Date.now()
    if (dx < 0) {
      if (this.data.hasNext) this.onNext()
      else wx.showToast({ title: '已经是最后一张', icon: 'none', duration: 1000 })
    } else {
      if (this.data.hasPrev) this.onPrev()
      else wx.showToast({ title: '已经是第一张', icon: 'none', duration: 1000 })
    }
  },

  // 正面配图放大
  previewImg(e) {
    const src = e.currentTarget.dataset.src
    const card = this.data.current
    if (!src || !card) return
    const q = card.q
    const urls = (q.imgs || []).slice()
    ;(q.opts || []).forEach(function (o) { if (o.i) urls.push(o.i) })
    wx.previewImage({ current: src, urls: urls.length ? urls : [src] })
  },

  // 背面选项区点击不翻回正面
  noop() {},

  goPractice() {
    wx.reLaunch({ url: '/pages/index/index' })
  },

  goBack() {
    wx.navigateBack({ delta: 1 })
  }
})
