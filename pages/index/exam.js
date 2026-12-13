// 模拟考试入口：展示卷面构成、知识结构，并列出最近几次成绩
const store = require('../../utils/store')
const pkg = require('../../utils/pkg')

const session = require('../../utils/exam-session')
const RECENT_LIMIT = 5

module.exports = {
  data: {
    cats: [
      { name: '基础知识', pct: 30, color: 'var(--chart-blue)' },
      { name: '法律法规', pct: 30, color: 'var(--chart-green)' },
      { name: '专业实务', pct: 40, color: 'var(--chart-gold)' }
    ],
    recent: [],
    resumeExam: false
  },

  refresh() {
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
    this.setData({ recent, resumeExam: !!session.readDraft() })
  },

  actions: {
    start() {
      pkg.ensure(ok => {
        if (ok) wx.navigateTo({ url: '/pkg/pages/paper/paper' })
      })
    }
  }
}
