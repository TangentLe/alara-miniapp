const theme = require('../../../utils/theme')
// 成绩页：得分 / 及格判定 / 单选多选拆解 / 错题逐题回看
const bank = require('../../../utils/bank')

const LETTERS = 'ABCDE'
const { KEY: PAPER_KEY } = require('../../../utils/exam-session')
const preview = require('../../../utils/poster-preview')
const scorePoster = require('./score-poster')
const share = require('../../../utils/share')

function sortKeys(keys) {
  return (keys || []).slice().sort((a, b) => LETTERS.indexOf(a) - LETTERS.indexOf(b))
}

function keysText(keys) {
  const ks = sortKeys(keys)
  return ks.length ? ks.join('、') : '未作答'
}

/** 把一道错题的作答记录还原成展示所需的题目 / 选项 / 状态 */
function buildReview(d) {
  const q = bank.byId(d.qid)
  if (!q) return null
  const map = (d.map && d.map.length) ? d.map : q.opts.map(o => o.k)
  const opts = map.map((origin, i) => {
    const o = q.opts.filter(x => x.k === origin)[0] || { t: '', i: '' }
    return { k: LETTERS[i], t: o.t, i: o.i }
  })
  const states = {}
  opts.forEach(o => { states[o.k] = 'normal' })
  // 正确答案标绿；选错的选项标红；漏选的正确项保持绿色描边（right）
  ;(d.right || []).forEach(k => { states[k] = 'right' })
  ;(d.sel || []).forEach(k => {
    if (states[k] !== 'right') states[k] = 'wrong'
  })
  return {
    qid: d.qid,
    i: d.i,
    q: Object.assign({}, q, { num: d.i }),
    opts: opts,
    states: states,
    myText: keysText(d.sel),
    myEmpty: !(d.sel && d.sel.length),
    ansText: (d.right && d.right.length) ? sortKeys(d.right).join('、') : keysText(q.ans)
  }
}

Page({
  data: {
    ...preview.data,
    nav: { statusBarHeight: 0, navHeight: 0 },
    darkMode: theme.isDark(),
    loaded: false,
    totalScore: 120,
    score: 0,
    pass: false,
    date: '',
    singleScore: 0,
    multiScore: 0,
    singleRight: 0,
    multiRight: 0,
    rightCount: 0,
    totalCount: 50,
    wrongCount: 0,
    wrongs: [],
    showWrong: false,
    wrongBtnText: '查看错题'
  },

  onShow() {
    theme.sync(this)
    // 成绩只在本人本机，别人点开没有意义；只提供转发，落地到首页。
    share.showMenu(['shareAppMessage'])
  },

  onShareAppMessage() {
    if (this.data.loaded && this.data.totalCount) {
      return share.message({
        title: '我在辐射防护 RT 刷题模拟考了 ' + this.data.score + ' 分，来试试？',
        path: share.HOME
      })
    }
    return share.message({ title: share.TITLE, path: share.HOME })
  },

  onLoad() {
    let last = null
    try { last = wx.getStorageSync(PAPER_KEY) } catch (e) { last = null }
    if (!last || !last.done) {
      this.setData({ loaded: false })
      return
    }

    const detail = Array.isArray(last.detail) ? last.detail : []
    const wrongs = detail
      .filter(d => d && !d.ok && d.qid)
      .map(buildReview)
      .filter(Boolean)

    this.setData({
      loaded: true,
      totalScore: last.totalScore || 120,
      score: last.score || 0,
      pass: !!last.pass,
      date: last.date || '',
      singleScore: last.singleScore || 0,
      multiScore: last.multiScore || 0,
      singleRight: last.singleRight || 0,
      multiRight: last.multiRight || 0,
      rightCount: typeof last.right === 'number' ? last.right : detail.length - wrongs.length,
      totalCount: detail.length || 50,
      wrongCount: wrongs.length,
      wrongs: wrongs,
      showWrong: false,
      wrongBtnText: wrongs.length ? '查看错题（' + wrongs.length + '）' : '查看错题'
    })
  },

  toggleWrong() {
    if (!this.data.wrongCount) {
      wx.showToast({ title: '本次没有错题', icon: 'none' })
      return
    }
    const show = !this.data.showWrong
    this.setData({
      showWrong: show,
      wrongBtnText: show ? '收起错题' : '查看错题（' + this.data.wrongCount + '）'
    })
  },

  ...preview.actions,

  onUnload() { this._posterTask = null },

  shareScore() {
    if (this.data.loaded) preview.open.call(this, '分享成绩', canvas => scorePoster.generate(canvas, this.data))
  },

  again() {
    wx.redirectTo({ url: '/pkg/pages/paper/paper?fresh=1' })
  },

  home() {
    wx.reLaunch({ url: '/pages/index/index' })
  }
})
