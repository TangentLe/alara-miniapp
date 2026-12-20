// node tools/test-landscape.js — 用真实题库验证窗口变化不会触发重新组卷或打乱选项。
const assert = require('node:assert/strict')
const config = require('../app.json')
assert.equal(config.resizable, true)
assert.equal(config.window.pageOrientation, 'auto')
// 刷题页使用内部 scroll-view，外层滚动会带动自定义导航和日夜开关。
assert.equal(require('../pkg/pages/quiz/quiz.json').disableScroll, true)

const store = require('../utils/store')
const monday = new Date()
monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7)
function dateFromMonday(offset) {
  const day = new Date(monday)
  day.setDate(day.getDate() + offset)
  return store.dayKey(day)
}
const memory = { qz_examDate: dateFromMonday(98) }
let win = { windowWidth: 390, windowHeight: 844, statusBarHeight: 47 }
let pending
global.wx = {
  getStorageSync: key => memory[key],
  setStorageSync: (key, value) => { memory[key] = value },
  getWindowInfo: () => win,
  getMenuButtonBoundingClientRect: () => ({
    top: win.statusBarHeight + 6, height: 32, left: win.windowWidth - 98
  }),
  createSelectorQuery: () => ({
    in() { return this },
    select() { return this },
    boundingClientRect() {},
    exec(cb) { pending = cb }
  })
}
const bank = require('../utils/bank')
let current
global.Page = page => {
  page.setData = function (data, callback) {
    Object.assign(this.data, data)
    if (callback) callback()
  }
  current = page
}
function load(path) {
  require('../' + path)
  current.onLoad({ mode: 'order' })
  current.onShow()
  return current
}
const home = load('pages/index/index')
// 平板竖屏从设置页返回时，不依赖旋转事件就能在第四周和第五周之间切换。
home.onResize({ size: { windowWidth: 820, windowHeight: 1180 } })
assert.equal(home.data.calendarAxis, 'x')
win = { windowWidth: 820, windowHeight: 1180, statusBarHeight: 24 }
for (const [offset, axis] of [[27, 'y'], [28, 'x'], [27, 'y'], [98, 'x']]) {
  store.setExamDate(dateFromMonday(offset))
  home.onShow()
  assert.equal(home.data.calendarAxis, axis)
  assert.equal(home.data.hm.cells.at(-1).exam, true)
  assert.equal(home.data.hm.cells.at(-1).label, home.data.hm.cells.at(-1).day)
}
win = { windowWidth: 390, windowHeight: 844, statusBarHeight: 47 }
home.onResize({ size: win })
assert.equal(home.data.calendarAxis, 'y')
const quiz = load('pkg/pages/quiz/quiz')
const paper = load('pkg/pages/paper/paper')
home.onSelect({ index: 2 })
quiz.load(quiz.data.queue.findIndex(id => bank.byId(id).type === 'multi'))
quiz.onChoose({ detail: { k: 'B' } })
paper.render(40)
paper.onChoose({ detail: { k: 'C' } })
const session = JSON.stringify(paper.paper)
const options = quiz.data.opts
const qid = quiz.data.q.id
const originalStorage = JSON.stringify(memory)
function resize(width, height, status, wide) {
  win = { windowWidth: width, windowHeight: height, statusBarHeight: status }
  for (const page of [quiz, paper, home]) page.onResize({ size: win })
  assert.equal(home.data.active, 2)
  assert.equal(home.data.landscape, wide)
  assert.equal(home.data.phoneLandscape, wide && height < 550)
  if (home.data.phoneLandscape) {
    assert.equal(home.data.navTop, status + 4)
    assert.equal(home.data.menuSpace, 106)
  } else {
    assert.equal(home.data.navTop, status + 44 + (wide ? 2 : 8))
    assert.equal(home.data.menuSpace, 0)
  }
  assert.equal(quiz.data.nav.phoneLandscape, wide && height < 550)
  if (wide && height < 550) assert.equal(quiz.data.nav.compactTop + 20, status + 22)
  assert.equal(home.data.tabletPortrait, !wide && width >= 550)
  assert.equal(home.data.calendarAxis, wide || width >= 550 ? 'x' : 'y')
  for (const page of [quiz, paper]) {
    assert.equal(page.data.nav.landscape, wide)
    assert.equal(page.data.nav.tablet, wide && height >= 550)
    assert.equal(page.data.nav.statusBarHeight, status)
    assert.equal(page.data.nav.navHeight, 44)
  }
  assert.equal(quiz.data.q.id, qid)
  assert.equal(quiz.data.opts, options)
  assert.deepEqual(quiz.data.selected, ['B'])
  assert.equal(paper.data.idx, 40)
  assert.equal(paper.data.states.C, 'sel')
  assert.equal(JSON.stringify(paper.paper), session)
  assert.equal(JSON.stringify(memory), originalStorage)
}
quiz.onReady()
const swipeTurn = quiz.data.swipeTurn
quiz.onSwipePreview({ turn: swipeTurn, dir: 'prev', request: 1 })
assert(quiz.data.dragging)
resize(844, 390, 0, true)
// 旋转过程中仍可能拿到竖屏的状态栏高度，紧凑顶栏要按实际胶囊定位。
const menuRect = wx.getMenuButtonBoundingClientRect
wx.getMenuButtonBoundingClientRect = () => ({ left: 700, top: 6, height: 32 })
win.statusBarHeight = 47
home.onResize({ size: win })
assert.equal(home.data.navTop, 4)
assert.equal(home.data.menuSpace, 152)
wx.getMenuButtonBoundingClientRect = () => ({ left: 748, top: 6, height: 32 })
home.onResize({ size: win })
assert.equal(home.data.menuSpace, 104)
assert.equal(home.data.active, 2)
wx.getMenuButtonBoundingClientRect = () => ({ left: 700, top: 6, height: 32 })
quiz.onResize({ size: win })
assert.equal(quiz.data.nav.compactTop, 2)
assert.equal(quiz.data.nav.buttonRight, 152)
wx.getMenuButtonBoundingClientRect = menuRect
win.statusBarHeight = 0
assert(quiz.data.swipeTurn > swipeTurn)
quiz.onSwipeEnd({ turn: swipeTurn, dir: 'prev' })
assert.equal(quiz.data.sidePane, null)
assert(!quiz.data.dragging)
pending([{ height: 160 }, { height: 94 }])
assert.equal(quiz.data.bodyPx, 0, '过期的竖屏测量结果不得覆盖横屏')
paper.openSheet()
resize(960, 549, 24, true)
resize(960, 550, 24, true)
resize(740, 670, 24, true)
resize(670, 740, 24, false)
resize(1180, 820, 24, true)
resize(512, 820, 24, false)
resize(550, 820, 24, false)
resize(549, 820, 24, false)
resize(768, 1024, 24, false)
resize(600, 600, 24, false)
resize(568, 320, 0, true)
resize(390, 844, 47, false)
assert(paper.data.sheetOpen)
pending([{ height: 130 }, { height: 80 }])
assert.equal(quiz.data.bodyPx, 634)
assert.equal(quiz.data.bodyH, 586)
assert.equal(home.data.navTop, 99)
// 使用真实题卡的属性观察器，覆盖长短题连续切换及上下标符号。
let card
global.Component = component => {
  card = { ...component.methods, data: { ...component.data, split: true }, setData: current.setData }
}
require('../components/q-card/q-card')
function isLong(q) {
  card.onQChange(q)
  return card.data.longStem
}
const longQuestions = require('../data/questions').filter(isLong)
assert.equal(longQuestions.length, 15)
const law30 = bank.byId('f2-duo-0143')
assert(isLong(law30))
assert(!isLong({ ...law30, opts: [] }))
assert(isLong({ ...law30, opts: law30.opts.slice().reverse() }))
const boundary = { stem: '题'.repeat(100), opts: [{ t: '项'.repeat(99) }, { i: 'image.png' }] }
assert(!isLong(boundary))
assert(isLong({ ...boundary, opts: [...boundary.opts, { t: '字' }] }))
assert(isLong(bank.byId('f3-duo-0139')))
assert(!isLong({ stem: '题'.repeat(116) + ' ^{60}Co ' }))
assert(isLong({ stem: '题'.repeat(121) }))
assert(!isLong(null))
console.log('横竖屏、分屏、折叠、长短题切换、拖动中旋转、试卷和答题状态验证通过')
