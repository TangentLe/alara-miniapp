const store = require('../../utils/store')
const pkg = require('../../utils/pkg')
const bank = require('../../utils/bank')

const DAY = 86400000
const WEEK_LABEL = ['一', '二', '三', '四', '五', '六', '日']

// 用本地年月日对应的整日序号排周，避开夏令时的 23 / 25 小时日。
function dayNumber(key) {
  return Date.parse(key + 'T00:00:00Z') / DAY
}

function buildHeatmap(examDate) {
  const daily = store.getDaily()
  const todayKey = store.dayKey(new Date())
  const today = dayNumber(todayKey)
  const exam = dayNumber(examDate)
  const first = Object.keys(daily).filter(k => daily[k] > 0 && k <= todayKey).sort()[0]
  const start = first ? dayNumber(first) : today
  const end = exam > today ? exam : today
  const dense = end - start + 1 > 21
  const pad = (new Date(start * DAY).getUTCDay() + 6) % 7
  const origin = start - pad
  const weeks = Math.ceil((end - origin + 1) / 7)
  // origin 是周一。按自然周判断，密集模式的一行可能包含两周。
  const monday = today - (today - origin) % 7
  // 同一份日期在窄横屏按周排，其他密集布局每行两周。长日历从今天前两周开始显示。
  const anchor = today - 14
  const cells = []
  let lastShownMonth = 0
  for (let day = origin; day <= end; day++) {
    if (day < start) {
      cells.push({ key: 'pad' + day, empty: true })
      continue
    }
    const date = new Date(day * DAY)
    const key = date.toISOString().slice(0, 10)
    const n = daily[key] || 0
    const label = date.getUTCDate()
    const thisWeek = day >= monday && day < monday + 7
    const monthEnd = label >= 28 && new Date((day + 1) * DAY).getUTCDate() === 1
    const showDay = !dense || thisWeek || label === 1 || label === 10 || label === 20 || monthEnd
    const month = date.getUTCMonth() + 1
    // 连续色阶，刷题量超过十题后仍能体现差异。
    const heat = n ? +(0.14 + 0.85 * n / (n + 24)).toFixed(3) : 0
    cells.push({
      key, count: n, heat, label: showDay ? label : '',
      month: showDay && month !== lastShownMonth ? month : 0,
      isToday: day === today, future: day > today, exam: day === exam
    })
    if (showDay) lastShownMonth = month
  }
  return {
    cells, dense, weeks,
    rows: dense ? Math.ceil(weeks / 2) : weeks,
    anchor: weeks > 5 && anchor > start ? cells[anchor - origin].key : '',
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
