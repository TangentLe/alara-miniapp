const theme = require('../../../utils/theme')
// 错题列表：按「错误次数降序 → 最近答错时间降序」排序
const store = require('../../../utils/store')
const bank = require('../../../utils/bank')
const { eligible } = require('../../../utils/review-card')
const share = require('../../../utils/share')

function pad2(n) {
  return n < 10 ? '0' + n : '' + n
}

function dayText(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const md = pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
  return d.getFullYear() === now.getFullYear() ? md : d.getFullYear() + '-' + md
}

// 排序：错次降序 → 最近答错降序 → id 升序（保证顺序稳定）
function sortWrong(list) {
  list.sort(function (a, b) {
    if (b.c !== a.c) return b.c - a.c
    if (b.last !== a.last) return b.last - a.last
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return list
}

function buildRows(wrong) {
  const list = []
  for (const id in wrong) {
    const q = bank.byId(id)
    if (!q) continue
    const rec = wrong[id] || {}
    list.push({
      id: id,
      cat: q.cat,
      typeLabel: q.type === 'single' ? '单选' : '多选',
      stem: q.stem,
      thumb: (q.imgs && q.imgs[0]) || '',
      c: rec.c || 0,
      last: rec.last || 0,
      srcLabel: rec.src === 'exam' ? '来自考试' : '来自刷题'
    })
  }
  sortWrong(list)
  return list.map(function (it) {
    it.dayText = dayText(it.last)
    return it
  })
}

Page({
  data: {
    darkMode: theme.isDark(),
    rows: [],
    total: 0,
    has: false
  },

  onShow() {
    theme.sync(this)
    share.showMenu()
    this.refresh()
  },

  onShareAppMessage() {
    return share.message({ title: '错题回顾｜辐射防护 RT 刷题', path: '/pkg/pages/wronglist/wronglist' })
  },

  onShareTimeline() {
    return share.timeline({ title: '错题回顾｜辐射防护 RT 刷题' })
  },

  refresh() {
    const rows = buildRows(store.getWrong())
    this.setData({ rows: rows, total: rows.length, has: rows.length > 0 })
  },

  onRow(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    const q = bank.byId(id)
    if (!q) return
    const url = eligible(q)
      ? '/pkg/pages/cards/cards?id=' + encodeURIComponent(id)
      : '/pkg/pages/quiz/quiz?mode=search&from=wronglist&id=' + encodeURIComponent(id)
    wx.navigateTo({ url })
  },

  goPractice() {
    wx.reLaunch({ url: '/pages/index/index' })
  }
})
