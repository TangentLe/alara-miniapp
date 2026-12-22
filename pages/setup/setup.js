const theme = require('../../utils/theme')
const store = require('../../utils/store')
const files = require('../../utils/backup-file')
const share = require('../../utils/share')

function today() {
  const d = new Date()
  const p = n => (n < 10 ? '0' + n : '' + n)
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

Page({
  data: {
    darkMode: theme.isDark(),
    date: '',
    minDate: '',
    rounds: 1,
    roundOptions: [],
    roundIndex: 0,
    days: null
  },

  onShow() {
    theme.sync(this)
    share.showMenu()
  },

  onShareAppMessage() {
    return share.message({ title: '考试日期与刷题计划｜辐射防护 RT 刷题', path: '/pages/setup/setup' })
  },

  onShareTimeline() {
    return share.timeline({ title: '考试日期与刷题计划｜辐射防护 RT 刷题' })
  },

  showPrivacy: require('../../utils/privacy').showPrivacy,

  onLoad() {
    const d = store.getExamDate() || today()
    const rounds = store.getRounds()
    const choices = Array.from({ length: store.MAX_ROUNDS }, (_, i) => i + 1)
    if (rounds > store.MAX_ROUNDS) choices.push(rounds)
    this._roundChoices = choices
    this.setData({
      date: d,
      minDate: today(),
      rounds,
      roundOptions: choices.map(n => n + ' 轮'),
      roundIndex: choices.indexOf(rounds)
    })
    this.calc(d)
  },

  calc(d) {
    const target = new Date(d + 'T00:00:00')
    const t = new Date()
    t.setHours(0, 0, 0, 0)
    this.setData({ days: Math.ceil((target.getTime() - t.getTime()) / 86400000) })
  },

  onDateChange(e) {
    const d = e.detail.value
    this.setData({ date: d })
    this.calc(d)
  },

  onRoundsChange(e) {
    const roundIndex = Number(e.detail.value)
    const rounds = this._roundChoices[roundIndex]
    if (store.validRounds(rounds)) this.setData({ rounds, roundIndex })
  },

  restoreProgress() {
    files.choose(exam => {
      if (!exam) return
      if (getCurrentPages().length > 1) wx.navigateBack()
      else wx.reLaunch({ url: '/pages/index/index' })
    })
  },

  save() {
    store.setExamDate(this.data.date)
    store.setRounds(this.data.rounds)
    wx.showToast({ title: '已保存', icon: 'success' })
    setTimeout(() => {
      if (getCurrentPages().length > 1) {
        wx.navigateBack()
      } else {
        wx.reLaunch({ url: '/pages/index/index' })
      }
    }, 350)
  }
})
