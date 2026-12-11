// 错题回顾入口（tabBar 页）：总错题 / 待复习统计 + 三个入口
const store = require('../../utils/store')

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
    total: 0,
    pending: 0,
    hasWrong: false,
    favCount: 0
  },

  onShow() {
    // 从刷题 / 组卷 / 复习卡返回时都要刷新统计
    const wrong = store.getWrong()
    const total = Object.keys(wrong).length
    this.setData({
      total: total,
      pending: countPending(wrong),
      hasWrong: total > 0,
      favCount: store.favCount()
    })
  },

  goCards() {
    wx.navigateTo({ url: '/pkg/pages/cards/cards' })
  },

  goList() {
    wx.navigateTo({ url: '/pkg/pages/wronglist/wronglist' })
  },

  goRedo() {
    wx.navigateTo({ url: '/pkg/pages/quiz/quiz?mode=wrong' })
  },

  goFav() {
    if (!this.data.favCount) {
      wx.showToast({ title: '还没有收藏的题', icon: 'none' })
      return
    }
    wx.navigateTo({ url: '/pkg/pages/quiz/quiz?mode=fav' })
  },

  goPractice() {
    wx.switchTab({ url: '/pages/index/index' })
  }
})
