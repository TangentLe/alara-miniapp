const theme = require('../../../utils/theme')
// 错题列表：按「错误次数降序 → 最近答错时间降序」排序
const store = require('../../../utils/store')
const bank = require('../../../utils/bank')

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
    this.refresh()
  },

  refresh() {
    const rows = buildRows(store.getWrong())
    this.setData({ rows: rows, total: rows.length, has: rows.length > 0 })
  },

  onRow(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: '/pkg/pages/cards/cards?id=' + id })
  },

  onClear() {
    if (!this.data.has) return
    const that = this
    wx.showModal({
      confirmColor: theme.modal.destructive,
      title: '清空错题',
      content: '将删除全部 ' + this.data.total + ' 道错题记录，清空后不可恢复。',
      confirmText: '清空',
      cancelText: '取消',
      success: function (res) {
        if (!res.confirm) return
        try {
          wx.removeStorageSync(store.K.wrong)
        } catch (err) {
          const wrong = store.getWrong()
          Object.keys(wrong).forEach(function (qid) { store.removeWrong(qid) })
        }
        that.setData({ rows: [], total: 0, has: false })
        wx.showToast({ title: '已清空', icon: 'success' })
      }
    })
  },

  goPractice() {
    wx.reLaunch({ url: '/pages/index/index' })
  }
})
