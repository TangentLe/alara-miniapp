const store = require('../../utils/store')
const pkg = require('../../utils/pkg')
const bank = require('../../utils/bank')

const DAY = 86400000
const WEEK_LABEL = ['一', '二', '三', '四', '五', '六', '日']

// 用本地年月日对应的整日序号排周，避开夏令时的 23 / 25 小时日。
function dayNumber(key) {
  return Date.parse(key + 'T00:00:00Z') / DAY
}

function buildHeatmap(examDate, requestedPage) {
  const daily = store.getDaily()
  const todayKey = store.dayKey(new Date())
  const today = dayNumber(todayKey)
  const exam = dayNumber(examDate)
  const first = Object.keys(daily).filter(k => daily[k] > 0 && k <= todayKey).sort()[0]
  const start = first ? dayNumber(first) : today
  const end = exam > today ? exam : today
  const dense = end - start + 1 > 21
  const cols = dense ? 14 : 7
  const pad = (new Date(start * DAY).getUTCDay() + 6) % 7
  // 每页从周一开始，首行补位也占格子。普通模式最多 4 行，密集模式最多 7 行。
  const origin = start - pad
  const rows = Math.ceil((end - origin + 1) / cols)
  const pages = Math.ceil(rows / (dense ? 7 : 4))
  // 整行均分，避免最后一页只剩一行而看不到前几周的记录。
  const todayRow = Math.floor((today - origin) / cols)
  const current = Math.ceil((todayRow + 1) * pages / rows) - 1
  const page = requestedPage == null ? current : Math.max(0, Math.min(pages - 1, requestedPage))
  const from = origin + Math.floor(page * rows / pages) * cols
  const to = Math.min(end, origin + Math.floor((page + 1) * rows / pages) * cols - 1)
  const cells = []
  for (let day = from; day <= to; day++) {
    if (day < start) {
      cells.push({ key: 'pad' + day, empty: true })
      continue
    }
    const date = new Date(day * DAY)
    const key = date.toISOString().slice(0, 10)
    const n = daily[key] || 0
    const label = date.getUTCDate()
    const weekday = date.getUTCDay()
    const showDay = !dense || label === 1 || weekday === 1 || weekday === 0 || day === start || day === exam
    // 连续色阶，刷题量超过十题后仍能体现差异。
    const heat = n ? +(0.14 + 0.85 * n / (n + 24)).toFixed(3) : 0
    cells.push({
      key, count: n, heat, label: showDay ? label : '',
      month: day === start || day === from || label === 1 ? date.getUTCMonth() + 1 : 0,
      isToday: day === today, future: day > today, exam: day === exam
    })
  }
  return {
    cells, dense, page, pages, todayCount: daily[todayKey] || 0,
    weekLabel: dense ? WEEK_LABEL.concat(WEEK_LABEL) : WEEK_LABEL
  }
}

module.exports = {
  data: {
    stats: { answered: 0, total: bank.TOTAL },
    hm: null
  },

  refresh() {
    const stats = store.getStats(bank.TOTAL)
    this.setData({ stats, hm: buildHeatmap(stats.examDate) })
  },

  actions: {
    turnCalendar(e) {
      const page = this.data.hm.page + Number(e.currentTarget.dataset.step)
      this.setData({ hm: buildHeatmap(this.data.stats.examDate, page) })
    },


    goSetup() {
      wx.navigateTo({ url: '/pages/setup/setup' })
    },

    startOrder() {
      pkg.ensure(ok => {
        if (ok) wx.navigateTo({ url: '/pkg/pages/quiz/quiz?mode=order' })
      })
    },

    startRandom() {
      pkg.ensure(ok => {
        if (ok) wx.navigateTo({ url: '/pkg/pages/quiz/quiz?mode=random' })
      })
    }
  }
}
