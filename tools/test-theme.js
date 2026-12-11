// node tools/test-theme.js — 在内存中模拟微信页面和本地设置，不读写用户数据。
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const quizMarkup = readFileSync(join(__dirname, '../pkg/pages/quiz/quiz.wxml'), 'utf8')
const button = quizMarkup.match(/<view class="quiz-theme"[^>]*>/)[0]
const tap = button.match(/catchtap="([^"]+)"/)[1]
assert.doesNotMatch(button, /catchtouch/)
assert.match(quizMarkup, /<view [^>]*class="stage"[^>]*bindtouchstart="onTouchStart"/)
assert.doesNotMatch(quizMarkup.split('class="stage"')[0], /bindtouchstart="onTouchStart"/)
const storage = { qz_settings: { vibrate: false }, qz_examDate: '2030-01-01' }
let width = 375
let front, background
global.wx = {
  getStorageSync: key => storage[key],
  setStorageSync: (key, value) => { storage[key] = value },
  getWindowInfo: () => ({ windowWidth: width, statusBarHeight: 47 }),
  getMenuButtonBoundingClientRect: () => ({ top: 53, left: width - 100, height: 32 }),
  setNavigationBarColor: options => { front = options.frontColor },
  setBackgroundColor: options => { background = options.backgroundColor }
}

const navbar = require('../utils/navbar')
for (width of [320, 360, 375, 390, 428, 768]) {
  const nav = navbar.metrics()
  const menu = wx.getMenuButtonBoundingClientRect()
  assert.equal(nav.statusBarHeight + nav.navHeight / 2, menu.top + menu.height / 2)
  const right = width - nav.buttonRight
  assert.equal(menu.left - right, 8)
  assert(nav.titleCenter + 60 * width / 750 < right - nav.buttonSize)
  assert(nav.titleCenter - 60 * width / 750 > 96 * width / 750)
}
width = 375

let current
global.Page = options => {
  current = Object.assign({}, options, {
    setData(data, done) {
      Object.assign(this.data, data)
      if (done) done()
    }
  })
}
require('../pages/index/index')
const home = current
home.onLoad()
home.onShow()
assert.equal(home.data.darkMode, false)
home.onSelect({ index: 2 })
home.toggleTheme()
assert.equal(home.data.active, 2)
assert.deepEqual(storage.qz_settings, { vibrate: false, darkMode: true })
assert.equal(front, '#ffffff')
assert.equal(background, '#11151D')

require('../pkg/pages/quiz/quiz')
const quiz = current
quiz.onLoad({ mode: 'order' })
quiz.onShow()
assert.equal(quiz.data.darkMode, true)
const bank = require('../utils/bank')
quiz.load(quiz.data.queue.findIndex(id => bank.byId(id).type === 'multi' && bank.byId(id).exp))
quiz.onChoose({ detail: { k: 'A' } })
function checkToggle() {
  const before = JSON.stringify(quiz.data)
  const expected = JSON.parse(before)
  expected.darkMode = !expected.darkMode
  quiz[tap]()
  assert.deepEqual(JSON.parse(JSON.stringify(quiz.data)), expected)
}
checkToggle()
assert.equal(front, '#000000')
assert.equal(background, '#F5F6F8')
quiz.onConfirm()
assert.equal(quiz.data.banner.exp, quiz.data.q.exp)
checkToggle()
checkToggle()
home.onShow()
assert.equal(home.data.darkMode, false)
assert.equal(home.data.active, 2)

home.toggleTheme()
delete require.cache[require.resolve('../utils/theme')]
assert.equal(require('../utils/theme').isDark(), true)
for (const path of ['pages/exam/exam', 'pages/wrong/wrong', 'pages/setup/setup',
  'pkg/pages/paper/paper', 'pkg/pages/result/result', 'pkg/pages/wronglist/wronglist', 'pkg/pages/cards/cards']) {
  require('../' + path)
  current.onShow()
  assert.equal(current.data.darkMode, true, path)
}
wx.getMenuButtonBoundingClientRect = () => { throw Error('unavailable') }
assert.equal(navbar.metrics().navHeight, 44)
assert.equal(navbar.metrics().buttonRight, 104)
console.log('日夜模式通过：胶囊位置、跨页同步、答题和解析状态、重启恢复、其余入口')
