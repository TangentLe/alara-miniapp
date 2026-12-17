// node tools/test-exam.js
const assert = require('node:assert/strict')
const bank = require('../utils/bank')
const store = require('../utils/store')
const session = require('../utils/exam-session')
const exam = require('../pages/index/exam')
const memory = {}
let redirect, modal, definition, toasts = [], back = false
global.wx = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, statusBarHeight: 47 }),
  getStorageSync: key => memory[key] && JSON.parse(JSON.stringify(memory[key])),
  setStorageSync: (key, value) => { memory[key] = JSON.parse(JSON.stringify(value)) },
  redirectTo: o => { redirect = o.url },
  navigateBack: () => { back = true },
  showModal: o => { modal = o },
  showToast: o => { toasts.push(o.title) }
}
global.Page = options => { definition = options }
require('../pkg/pages/paper/paper')
const paper = definition
require('../pkg/pages/result/result')
const result = definition
function mount(source, params) {
  const page = { ...source, data: JSON.parse(JSON.stringify(source.data)),
    setData(patch, done) {
      for (const [key, value] of Object.entries(patch)) {
        const path = key.match(/\w+/g)
        const field = path.pop()
        path.reduce((target, k) => target[k], this.data)[field] = value
      }
      if (done) done()
    }
  }
  if (page.onLoad) page.onLoad(params)
  return page
}
const home = mount(exam)
home.refresh()
assert.equal(home.data.resumeExam, false)
let page = mount(paper)
const swipe = current => page.onSwipe({ detail: { current, source: 'touch' } })
const pick = k => page.onChoose({ detail: { k }, currentTarget: { dataset: { index: page.data.idx } } })
assert.equal(page.data.slides.filter(s => s.q).length, 2)
assert.deepEqual(page.data.sections.map(s => [s.title, s.cells.length, s.cells[0].n]),
  [['单选题', 40, 1], ['多选题', 10, 41]])
swipe(-1)
assert.equal(page.data.idx, 0)
pick('A')
pick('C')
swipe(1)
assert.equal(page.data.idx, 1)
assert.equal(page.data.slides.filter(s => s.q).length, 3)
swipe(0)
assert.equal(page.data.states.C, 'sel')
assert.deepEqual(page.paper.answers[0], ['C'])
page.openSheet()
swipe(1)
assert.equal(page.data.idx, 0)
page.goTo({ currentTarget: { dataset: { n: 41 } } })
page.onSwipe({ detail: { current: 2, source: '' } })
assert.equal(page.data.idx, 40)
const range = keys => page.onChoose({ detail: { keys, id: page.data.q.id } })
range(['A', 'B', 'C'])
assert.equal(page.data.answered, 2)
assert.deepEqual(wx.getStorageSync(session.KEY).answers[40], ['A', 'B', 'C'])
range([])
assert.equal(page.data.answered, 1)
assert(!page.data.sections[1].cells[0].done)
pick('A')
pick('B')
pick('B')
pick('A')
assert.equal(page.data.answered, 1)
assert(!page.data.sections[1].cells[0].done)
pick('A')
pick('B')
assert.equal(page.data.slides[40].states.B, 'sel')
assert.equal(page.data.answered, 2)
assert(page.data.sections[1].cells[0].done)
page.onNext()
const draft = wx.getStorageSync(session.KEY)
assert.equal(draft.idx, 41)
page.onBack()
modal.success({confirm:true})
assert(back)
home.refresh()
assert(home.data.resumeExam)
page = mount(paper)
assert.equal(page.data.idx, 41)
assert.deepEqual(memory[session.KEY], draft)
page.onPrev()
assert.deepEqual(page.paper.answers[40], ['A', 'B'])
assert.equal(page.data.states.B, 'sel')
page.go(49)
swipe(50)
assert(page.data.isLast)
assert.equal(redirect, undefined)
const i = page.paper.qids.findIndex(id => bank.byId(id).exp)
assert(i >= 0)
// 按整卷随机映射答对其余题，保留一道有解析的未答题。
page.paper.answers = page.paper.qids.map((id, j) => j === i ? [] :
  bank.byId(id).ans.map(k => 'ABCDE'[page.paper.maps[j].indexOf(k)]))
page.render(i)
const save = wx.setStorageSync
wx.setStorageSync = () => { throw Error('full') }
page.finish()
assert(!page.data.submitting && session.readDraft())
assert.equal(store.getHistory().length, 0)
assert.equal(store.wrongCount(), 0)
assert.match(toasts.pop(), /交卷失败/)
wx.setStorageSync = save
page.finish()
page.finish()
assert.equal(redirect, '/pkg/pages/result/result')
assert.equal(session.readDraft(), null)
assert.equal(store.getHistory().length, 1)
assert.equal(store.wrongCount(), 1)
// 模拟考试答错也进入错题复习队列（当天到期）
{
  const wrongId = Object.keys(store.getWrong())[0]
  const rv = require('../utils/wrong-review')
  const today = store.dayKey(new Date())
  const st = rv.stateOf(wrongId, store.getWrong()[wrongId], memory[store.K.review] || {}, today)
  assert.equal(st.s, 0)
  assert.equal(st.r, 0)
  assert.equal(st.d, today)
}
home.refresh()
assert(!home.data.resumeExam)
const score = mount(result)
score.toggleWrong()
assert(score.data.showWrong)
assert.equal(score.data.wrongs[0].q.exp, bank.byId(draft.qids[i]).exp)
assert.equal(score.data.score, i < 40 ? 118 : 116)
assert.equal(score.data.rightCount, 49)
score.again()
assert.equal(redirect, '/pkg/pages/paper/paper?fresh=1')
memory[session.KEY] = draft
page = mount(paper, { fresh: '1' })
assert.equal(page.data.answered, 0)
assert.equal(page.data.idx, 0)
draft.maps[2] = []
memory[session.KEY] = draft
assert.equal(session.readDraft(), null)

async function checkPoster() {
  const text = [], images = []
  const ctx = {
    scale() {}, fillRect() {}, beginPath() {}, moveTo() {}, arcTo() {}, closePath() {}, fill() {},
    save() {}, clip() {}, restore() {}, fillText(s) { text.push(s) }, drawImage(img) { images.push(img.path) }
  }
  const canvas = {
    getContext: () => ctx,
    createImage: () => ({ width: 200, height: 40, set src(value) { this.path = value; this.onload() } })
  }
  wx.createSelectorQuery = () => ({
    in() { return this }, select() { return this }, fields() { return this }, exec(fn) { fn([{ node: canvas }]) }
  })
  wx.canvasToTempFilePath = o => o.success({tempFilePath: 'wxfile://score.png'})
  score.shareScore()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(score.data.posterPath, 'wxfile://score.png')
  assert(text.includes(String(score.data.score)) && text.includes('及格'))
  assert(!text.join('').includes(score.data.wrongs[0].q.exp))
  assert(images.includes('/assets/quiz-qr.jpg'))
  score.closePoster()
  assert(!score.data.posterPath)
  console.log('模拟卷双向滑动、分组跳题、退出续答、交卷判分、错题解析、成绩分享和重新组卷通过')
}
checkPoster().catch(error => { console.error(error); process.exitCode = 1 })
