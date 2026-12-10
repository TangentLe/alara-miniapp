const store = require('../../utils/store')
const bank = require('../../utils/bank')

Page({
  data: {
    stats: null,
    todayLabel: ''
  },

  onShow() {
    const s = store.getStats(bank.TOTAL)
    this.setData({ stats: s })
    // 首次进入且未设置考试日期，直接引导
    if (!s.examDate) {
      setTimeout(() => this.goSetup(), 120)
    }
  },

  goSetup() {
    wx.navigateTo({ url: '/pages/setup/setup' })
  },

  startOrder() {
    wx.navigateTo({ url: '/pkg/pages/quiz/quiz?mode=order' })
  },

  startRandom() {
    wx.navigateTo({ url: '/pkg/pages/quiz/quiz?mode=random' })
  }
})
