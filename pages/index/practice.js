const store = require('../../utils/store')
const pkg = require('../../utils/pkg')
const bank = require('../../utils/bank')
const calendarPoster = require('../../utils/calendar-poster')
const preview = require('../../utils/poster-preview')

const DAY = 86400000
const FLIP_DURATION = 4000
const WEEK_LABEL = ['一', '二', '三', '四', '五', '六', '日']

// 用本地年月日对应的整日序号排周，避开夏令时的 23 / 25 小时日。
function dayNumber(key) {
  return Date.parse(key + 'T00:00:00Z') / DAY
}

// 首次刷题日至今天、明天至考试日分别渐显。考试日即使是明天也保持清晰。
function dateOpacity(day, start, today, exam) {
  if (day === today || day === exam) return 1
  const tomorrow = today + 1
  const strength = day < today
    ? (day - start) / (today - start)
    : (day - tomorrow) / (exam - tomorrow)
  return +(0.25 + 0.75 * strength).toFixed(4)
}

// 同样的题量始终同色。低题量用较短的区间，高题量也留出独立的蓝色色阶。
const heatScale = [
  { count: 1,   light: '#D5F1E5', dark: '#164035' },
  { count: 10,  light: '#A0E2C1', dark: '#195243' },
  { count: 30,  light: '#68CFB5', dark: '#115E58' },
  { count: 75,  light: '#5BC3D7', dark: '#086377' },
  { count: 150, light: '#60B2E6', dark: '#146694' },
  { count: 300, light: '#679ADC', dark: '#3465AD' }
]

function mixColor(from, to, ratio) {
  const channels = [1, 3, 5].map(i => {
    const start = parseInt(from.slice(i, i + 2), 16)
    const end = parseInt(to.slice(i, i + 2), 16)
    return Math.round(start + (end - start) * ratio)
  })
  return channels.join(',')
}

function heatFor(count) {
  if (!count) return { heat: 0 }
  let i = 0
  while (i < heatScale.length - 2 && count > heatScale[i + 1].count) i++
  const a = heatScale[i], b = heatScale[i + 1]
  const t = Math.min(1, (count - a.count) / (b.count - a.count))
  return {
    heat: (i + 1 + t) / heatScale.length,
    light: mixColor(a.light, b.light, t),
    dark: mixColor(a.dark, b.dark, t)
  }
}

// 分享截至本地今天。上个自然周有刷题记录时才保留第一行。
function calendarShareData() {
  const todayKey = store.dayKey(new Date())
  const today = dayNumber(todayKey)
  const monday = today - (new Date(today * DAY).getUTCDay() + 6) % 7
  const daily = store.getDaily()
  const exam = store.getExamDate()
  const cells = []
  for (let day = monday - 7; day <= today; day++) {
    const key = new Date(day * DAY).toISOString().slice(0, 10)
    const count = daily[key] || 0
    cells.push({
      key, count, ...heatFor(count), day: Number(key.slice(-2)),
      isToday: day === today, exam: key === exam
    })
  }
  const showLastWeek = cells.slice(0, 7).some(cell => cell.count > 0)
  return { todayKey, cells: showLastWeek ? cells : cells.slice(7), weekLabel: WEEK_LABEL }
}

function buildHeatmap(examDate) {
  const daily = store.getDaily()
  const todayKey = store.dayKey(new Date())
  const today = dayNumber(todayKey)
  const nextMonth = new Date(today * DAY)
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 1)
  const nextMonthKey = nextMonth.toISOString().slice(0, 7)
  const exam = dayNumber(examDate)
  const first = Object.keys(daily).filter(k => daily[k] > 0 && k <= todayKey).sort()[0]
  const start = first ? dayNumber(first) : today
  const end = exam > today ? exam : today
  const pad = (new Date(start * DAY).getUTCDay() + 6) % 7
  const origin = start - pad
  const weeks = Math.ceil((end - origin + 1) / 7)
  // 超过四个自然周可按周分列，首尾不足一周也各占一行。
  const weekColumns = weeks > 4
  // 从首行周一算出今天所在周的起点。
  const monday = today - (today - origin) % 7
  // 长日历从今天前两周开始显示。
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
    const isExam = day === exam
    const showDay = !weekColumns || thisWeek || label === 1 || isExam
    const month = date.getUTCMonth() + 1
    cells.push({
      key, count: n, ...heatFor(n), day: label, label: showDay ? label : '',
      canFlip: day === today || (day < today && n > 0),
      opacity: dateOpacity(day, start, today, exam),
      portraitMonth: day === start || label === 1 ? month : 0,
      nextMonth: key.startsWith(nextMonthKey),
      month: showDay && month !== lastShownMonth ? month : 0,
      isToday: day === today, future: day > today, exam: isExam
    })
    if (showDay) lastShownMonth = month
  }
  return {
    cells, weekColumns, weeks, todayKey,
    anchor: weekColumns && anchor > start ? cells[anchor - origin].key : '',
    weekLabel: WEEK_LABEL
  }
}

// 改考试日期和调整窗口时使用相同的布局及手势方向。
function calendarAxis(hm, landscape, tabletPortrait) {
  if (hm && hm.weekColumns && (landscape || tabletPortrait)) return 'x'
  return landscape ? '' : 'y'
}

// 只更新翻动的格子，避免重传日历和重置滚动位置。
function flipPath(index) {
  return `hm.cells[${index}].flipped`
}

function clearFlips() {
  if (!this.calendarFlips) return
  this.calendarFlips.forEach(timer => clearTimeout(timer))
  this.calendarFlips.clear()
}

module.exports = {
  data: {
    heatScale,
    stats: { answered: 0, total: bank.TOTAL },
    hm: null,
    calendarAxis: 'y',
    calendarRevealedOn: ''
  },

  refresh() {
    clearFlips.call(this)
    const stats = store.getStats(bank.TOTAL, store.getRounds())
    const hm = buildHeatmap(stats.examDate)
    this.setData({ stats, hm, calendarAxis: calendarAxis(hm, this.data.landscape, this.data.tabletPortrait) })
  },

  clearFlips,
  calendarAxis,

  actions: {
    shareCalendar() {
      const calendar = calendarShareData()
      const results = store.getDailyResults()
      preview.open.call(this, '刷题日历', canvas => calendarPoster.generate(canvas, calendar, results))
    },

    onCalendarTap(event) {
      const index = Number(event.currentTarget.dataset.index)
      const cell = this.data.hm && this.data.hm.cells[index]
      if (!cell || !cell.canFlip) return

      // Map 保留点击顺序，每格单独计时。再次轻点可提前翻回。
      if (!this.calendarFlips) this.calendarFlips = new Map()
      const flips = this.calendarFlips
      const patch = {}
      const close = i => {
        clearTimeout(flips.get(i))
        flips.delete(i)
        patch[flipPath(i)] = false
      }
      if (flips.has(index)) {
        close(index)
      } else {
        if (flips.size === 2) close(flips.keys().next().value)
        patch[flipPath(index)] = true
        flips.set(index, setTimeout(() => {
          flips.delete(index)
          this.setData({ [flipPath(index)]: false })
        }, FLIP_DURATION))
      }
      this.setData(patch)
    },

    onCalendarSwipe() {
      const { hm, landscape, calendarRevealedOn } = this.data
      if (!landscape && hm && calendarRevealedOn !== hm.todayKey) {
        this.setData({ calendarRevealedOn: hm.todayKey })
      }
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
