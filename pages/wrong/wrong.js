// 错题回顾入口（tabBar 页）：总错题 / 待复习统计 + 错题分布 + 入口
const store = require('../../utils/store')
const tabSwipe = require('../../utils/tabswipe')
const navbar = require('../../utils/navbar')
const bank = require('../../utils/bank')
const pkg = require('../../utils/pkg')

// 错题记录中「做错次数 <= 2」的题视为待复习
const PENDING_LIMIT = 2

function countPending(wrong) {
  let n = 0
  for (const id in wrong) {
    const rec = wrong[id]
    if (rec && (rec.c || 0) <= PENDING_LIMIT) n++
  }
  return n
}

Page({
  data: {
    dragX: 0,
    enterHide: false,
    navTop: 0,
    dragging: false,
    total: 0,
    pending: 0,
    hasWrong: false,
    favCount: 0,
    dist: []          // 各部分错题数量与占比
  },

  onShow() {
    tabSwipe.enter(this, 2)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 })
    }
    // 从刷题 / 组卷 / 复习卡返回时都要刷新统计
    const wrong = store.getWrong()
    const ids = Object.keys(wrong)
    const total = ids.length

    // 按四个部分统计错题分布
    const cnt = {}
    bank.CATS.forEach(c => { cnt[c] = 0 })
    ids.forEach(id => {
      const q = bank.byId(id)
      if (q && cnt[q.cat] !== undefined) cnt[q.cat]++
    })
    const dist = bank.CATS.map(c => ({
      name: c,
      n: cnt[c],
      pct: total ? Math.round((cnt[c] / total) * 100) : 0
    }))

    this.setData({
      total: total,
      pending: countPending(wrong),
      hasWrong: total > 0,
      favCount: store.favCount(),
      dist: dist
    })
  },
  onLoad() {
    this.setData({ navTop: navbar.topPadding() })
  },

  onHide() {
    tabSwipe.leave(this)
  },


  goCards() {
    pkg.ensure(ok => { if (ok) wx.navigateTo({ url: '/pkg/pages/cards/cards' }) })
  },

  goList() {
    pkg.ensure(ok => { if (ok) wx.navigateTo({ url: '/pkg/pages/wronglist/wronglist' }) })
  },

  goRedo() {
    pkg.ensure(ok => { if (ok) wx.navigateTo({ url: '/pkg/pages/quiz/quiz?mode=wrong' }) })
  },

  goFav() {
    if (!this.data.favCount) {
      wx.showToast({ title: '还没有收藏的题', icon: 'none' })
      return
    }
    pkg.ensure(ok => { if (ok) wx.navigateTo({ url: '/pkg/pages/quiz/quiz?mode=fav' }) })
  },

  goPractice() {
    wx.switchTab({ url: '/pages/index/index' })
  }
,

  ...tabSwipe.handlers(2)
})
