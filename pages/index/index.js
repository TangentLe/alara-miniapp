const store = require('../../utils/store')
const tabSwipe = require('../../utils/tabswipe')
const navbar = require('../../utils/navbar')
const pkg = require('../../utils/pkg')
const bank = require('../../utils/bank')

const DAY = 86400000
const WEEK_LABEL = ['一', '二', '三', '四', '五', '六', '日']

function ymd(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

function levelOf(n) {
  if (!n) return 0
  if (n <= 2) return 1
  if (n <= 5) return 2
  if (n <= 9) return 3
  return 4
}

/** 生成「开始做题 → 考试」的打卡格子（按周一对齐，最多 8 周） */
function buildHeatmap(examDate) {
  const daily = store.getDaily()
  const today = new Date(); today.setHours(0, 0, 0, 0)
  let start = today
  Object.keys(daily).forEach(k => {
    const d = new Date(k + 'T00:00:00')
    if (!isNaN(d) && d < start) start = d
  })
  let end = today
  const exam = examDate ? new Date(examDate + 'T00:00:00') : null
  if (exam && !isNaN(exam) && exam > today) end = exam

  let rangeDays = Math.round((end - start) / DAY) + 1
  // 超过 2 个月（60 天）改用密集排版：每行 2 周（14 格），格子更小
  const dense = rangeDays > 60
  const rows = dense ? 6 : 3                      // 固定行数，卡片高度不随日期多少变化
  const cols = dense ? 14 : 7
  const cap = rows * cols
  if (rangeDays > cap) {
    start = new Date(end.getTime() - (cap - 1) * DAY)
    rangeDays = cap
  }

  const cells = []
  const pad = (start.getDay() + 6) % 7   // 周一=0
  for (let i = 0; i < pad; i++) cells.push({ key: 'pad' + i, empty: true })
  let lastMonth = -1
  let firstReal = true
  for (let t = start.getTime(); t <= end.getTime(); t += DAY) {
    const d = new Date(t)
    const key = ymd(d)
    const n = daily[key] || 0
    const m = d.getMonth() + 1
    const showMonth = firstReal || d.getDate() === 1 || m !== lastMonth
    if (showMonth) lastMonth = m
    firstReal = false
    cells.push({
      month: showMonth ? m : 0,
      monthCell: dense && showMonth && d.getDate() === 1,
      key,
      label: d.getDate(),
      count: n,
      level: levelOf(n),
      isToday: key === ymd(today),
      future: d > today,
      exam: exam && key === ymd(exam)
    })
  }
  const totalDays = Math.round((end - start) / DAY) + 1
  const weekLabel = dense ? WEEK_LABEL.concat(WEEK_LABEL) : WEEK_LABEL
  // 正方形格子 + 铺满卡片内宽：间距由 内宽 和 格子大小 反算
  const innerW = 638                              // 卡片内宽（686 - 左右 padding 24*2）
  const cell = dense ? 32 : 64
  const gap = Math.round(((innerW - cols * cell) / (cols - 1)) * 10) / 10
  const gridW = innerW
  const gridH = rows * cell + (rows - 1) * gap
  return { cells, weekLabel, totalDays, dense, cell, gap, gridW, gridH }
}

Page({
  data: {
    dragX: 0,
    enterHide: false,
    navTop: 0,
    dragging: false,
    stats: null,
    todayLabel: '',
    hm: null
  },

  onShow() {
    tabSwipe.enter(this, 0)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 })
    }
    const s = store.getStats(bank.TOTAL)
    this.setData({ stats: s, hm: buildHeatmap(s.examDate) })
    // 首次进入且未设置考试日期，直接引导
    if (!s.examDate) {
      setTimeout(() => this.goSetup(), 120)
    }
  },
  onLoad() {
    this.setData({ navTop: navbar.topPadding() })
  },

  onHide() {
    tabSwipe.leave(this)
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
,

  ...tabSwipe.handlers(0)
})
