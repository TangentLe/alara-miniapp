const theme = require('../../../utils/theme')
const store = require('../../../utils/store')
const bank = require('../../../utils/bank')
const { eligible } = require('../../../utils/review-card')
const share = require('../../../utils/share')

// 与错题列表一致：错次降序 → 最近答错降序 → id 升序
function sortWrongIds(wrong) {
  const list = []
  for (const id in wrong) {
    if (!eligible(bank.byId(id))) continue
    const rec = wrong[id] || {}
    list.push({ id: id, c: rec.c || 0, last: rec.last || 0 })
  }
  list.sort(function (a, b) {
    if (b.c !== a.c) return b.c - a.c
    if (b.last !== a.last) return b.last - a.last
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return list.map(function (it) { return it.id })
}

function makeCard(id, turn) {
  const q = bank.byId(id)
  return {
    id, turn, stem: q.stem,
    answer: q.opts.filter(o => q.ans.includes(o.k)).map(o => o.t).join('、')
  }
}

Page({
  data: {
    darkMode: theme.isDark(),
    cards: [],
    total: 0,
    remaining: 0,
    flipped: false,
    hint: true,
    single: false,
    turn: 0
  },

  onShow() {
    theme.sync(this)
    share.showMenu()
  },

  onShareAppMessage() {
    return share.message({ title: '复习卡｜辐射防护 RT 刷题', path: '/pkg/pages/cards/cards' })
  },

  onShareTimeline() {
    return share.timeline({ title: '复习卡｜辐射防护 RT 刷题' })
  },

  onLoad(options) {
    const id = options && options.id
    this._all = id ? (eligible(bank.byId(id)) ? [id] : []) : sortWrongIds(store.getWrong())
    this.startRound({ single: !!id, hint: true })
  },

  startRound(extra) {
    this._queue = this._all.slice()
    this.render({ total: this._queue.length, ...extra })
  },

  restart() { this.startRound({ hint: false }) },

  // 只渲染顶部两张。下一张沿用原节点，回到队尾的卡则重新从正面开始。
  render(extra) {
    const turn = this.data.turn + 1
    const cards = this._queue.slice(0, 2).map((id, i) => makeCard(id, turn + i))
    this.setData({ turn, cards, remaining: this._queue.length, flipped: false, ...extra })
  },

  onFlip({ turn }) {
    if (!this.data.remaining || turn !== this.data.turn) return
    this.setData({ flipped: !this.data.flipped, hint: false })
  },

  // 只改变本轮队列，不改错题记录和错题重做的复习间隔。
  onRate({ turn, known }) {
    if (!this.data.remaining || turn !== this.data.turn) return
    const id = this._queue.shift()
    if (!known) this._queue.push(id)
    this.render({ hint: false })
  },

  goPractice() {
    wx.reLaunch({ url: '/pages/index/index' })
  },

  goBack() {
    wx.navigateBack({ delta: 1 })
  }
})
