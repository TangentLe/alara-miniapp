// node tools/test-theme.js — 在内存中模拟微信页面和本地设置，不读写用户数据。
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const css = readFileSync(join(__dirname, '../app.wxss'), 'utf8')
function palette(selector) {
  const block = css.split(selector + ' {')[1].split('}')[0]
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(m => [m[1], m[2]]))
}
const day = palette('page')
const night = palette('.theme-dark')
const startup = require('../app.json').window
assert.equal(day.brand, '#00568E')
assert.equal(day.bad, '#B81C22')
assert.equal(day.warn, '#E29300')
assert.equal(startup.backgroundColor, day.bg)
assert.equal(startup.navigationBarBackgroundColor, day.card)

// 校验正文、按钮和答题状态在各自底色上的对比度。
function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const x = parseInt(pair, 16) / 255
    return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4
  })
  return .2126 * r + .7152 * g + .0722 * b
}
for (const colors of [day, night]) {
  for (const [fg, bg] of [
    ['text', 'bg'], ['text-2', 'card'], ['text-3', 'bg'], ['text-3', 'card'],
    ['brand', 'brand-weak'], ['on-accent', 'brand'], ['warn-text', 'multi-bg'],
    ['on-accent', 'ok'], ['ok', 'ok-weak'], ['ok-text', 'ok-weak'],
    ['on-accent', 'bad'], ['bad', 'bad-weak'], ['bad-text', 'bad-weak']
  ]) {
    const a = luminance(colors[fg]) + .05
    const b = luminance(colors[bg]) + .05
    assert(Math.max(a, b) / Math.min(a, b) >= 4.5, fg + ' / ' + bg)
  }
}
const quizMarkup = readFileSync(join(__dirname, '../pkg/pages/quiz/quiz.wxml'), 'utf8')
const button = quizMarkup.match(/<view class="quiz-theme"[^>]*>/)[0]
const tap = button.match(/catchtap="([^"]+)"/)[1]
assert.doesNotMatch(button, /catchtouch/)
assert.match(quizMarkup, /<view [^>]*class="stage"[^>]*bindtouchstart="\{\{paging\.start\}\}"/)
assert.doesNotMatch(quizMarkup.split('class="stage"')[0], /bindtouchstart="\{\{paging\.start\}\}"/)
const storage = { qz_settings: { vibrate: false }, qz_examDate: '2030-01-01' }
let width = 375
let front, navigation, background
global.wx = {
  getStorageSync: key => storage[key],
  setStorageSync: (key, value) => { storage[key] = value },
  getWindowInfo: () => ({ windowWidth: width, statusBarHeight: 47 }),
  getMenuButtonBoundingClientRect: () => ({ top: 53, left: width - 100, height: 32 }),
  setNavigationBarColor: options => { front = options.frontColor; navigation = options.backgroundColor },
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
assert.equal(navigation, night.card)
assert.equal(background, night.bg)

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
assert.equal(navigation, day.card)
assert.equal(background, day.bg)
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
