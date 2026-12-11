// 模拟考试入口：展示卷面构成、知识结构，并列出最近几次成绩
const store = require('../../utils/store')
const tabSwipe = require('../../utils/tabswipe')
const navbar = require('../../utils/navbar')
const pkg = require('../../utils/pkg')

const RECENT_LIMIT = 5

Page({
  data: {
    dragX: 0,
    enterHide: false,
    navTop: 0,
    dragging: false,
    cats: [
      { name: '基础知识', pct: 30, color: '#2B6BE4' },
      { name: '法律法规', pct: 30, color: '#12A150' },
      { name: '专业实务', pct: 40, color: '#E8A33D' }
    ],
    recent: []
  },

  onShow() {
    tabSwipe.enter(this, 1)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 })
    }
    this.loadRecent()
  },
  onLoad() {
    this.setData({ navTop: navbar.topPadding() })
  },

  onHide() {
    tabSwipe.leave(this)
  },


  loadRecent() {
    const raw = store.getHistory()
    const list = Array.isArray(raw) ? raw : []
    const recent = list.slice(0, RECENT_LIMIT).map((item, i) => {
      const score = typeof item.score === 'number' ? item.score : 0
      return {
        idx: i,
        date: item.date || '',
        score: score,
        pass: item.pass === true || (item.pass === undefined && score >= 90)
      }
    })
    this.setData({ recent: recent })
  },

  start() {
    pkg.ensure(ok => {
      if (ok) wx.navigateTo({ url: '/pkg/pages/paper/paper' })
    })
  }
,

  ...tabSwipe.handlers(1)
})
