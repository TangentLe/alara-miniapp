// node tools/test-nav-light.js — 模拟陀螺仪和首页显隐，不需要真实传感器。
const assert = require('node:assert/strict')
const light = require('../utils/nav-light')
const createHome = require('../pages/index/home')
const memory = { qz_examDate: '2030-01-01' }
global.wx = {
  getStorageSync: k => memory[k],
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844 })
}
const home = createHome(0)
const updates = []
home.setData = patch => {
  Object.assign(home.data, patch)
  updates.push(patch)
}
home.onShow()
assert.deepEqual(home.data.navLight, light.rest)
home.onHide()
let listener, starts = 0, stops = 0
wx.startGyroscope = ({ interval, success }) => {
  assert.equal(interval, 'ui')
  starts++
  success()
}
wx.onGyroscopeChange = fn => { listener = fn }
wx.offGyroscopeChange = fn => { if (listener === fn) listener = null }
wx.stopGyroscope = () => { stops++ }

let now = 1000
const originalNow = Date.now
Date.now = () => now
function sample(x, y, z = 0, dt = 60) {
  now += dt
  listener({ x, y, z })
}
try {
  home.onShow()
  home.onShow()
  assert.equal(starts, 1)
  const before = updates.length
  for (let i = 0; i < 30; i++) sample(.01, -.01)
  assert.equal(updates.length, before)
  sample(0, 1)
  assert(home.data.navLight.x > 0)
  assert.equal(home.data.navLight.y, 0)
  assert(home.data.navLight.angle > 0)
  assert(home.data.navLight.opacity > light.rest.opacity)
  sample(0, 20, 0, 5)
  assert.equal(updates.length, before + 1)
  sample(0, 20)
  assert.equal(home.data.navLight.x, 18)
  sample(0, -20)
  assert.equal(home.data.navLight.x, -18)
  for (let i = 0; i < 36; i++) sample(0, 0)
  assert.deepEqual(home.data.navLight, light.rest)
  sample(20, 0)
  assert.equal(home.data.navLight.x, 0)
  assert.equal(home.data.navLight.y, 32)
  assert(home.data.navLight.opacity < light.rest.opacity)
  sample(-20, 0)
  assert.equal(home.data.navLight.y, -32)
  assert(home.data.navLight.opacity > light.rest.opacity)
  for (let i = 0; i < 36; i++) sample(0, 0)
  sample(0, 0, 20)
  assert.deepEqual(home.data.navLight, { ...light.rest, angle: 18 })
  sample(0, 0, -20)
  assert.deepEqual(home.data.navLight, { ...light.rest, angle: -18 })
  sample(20, 20, 20)
  assert.deepEqual(home.data.navLight, { x: 18, y: 32, angle: 24, opacity: .73 })
  for (let i = 0; i < 36; i++) sample(0, 0)
  assert.deepEqual(home.data.navLight, light.rest)
  assert(updates.slice(before).every(p => Object.keys(p).join() === 'navLight'))
  assert.equal(home.data.active, 0)
  sample(0, 2)
  home.onResize({ size: { windowWidth: 844, windowHeight: 390 } })
  sample(0, 0)
  assert.deepEqual(home.data.navLight, light.rest)
  sample(1, 0)
  assert(home.data.navLight.x > 0)
  assert.equal(home.data.navLight.y, 0)
  sample(0, 1)
  assert(home.data.navLight.y < 0)
  home.data.posterPath = 'preview.png'
  sample(1, 0)
  assert.deepEqual(home.data.navLight, light.rest)
  home.data.posterPath = ''
  const old = listener
  home.onHide()
  home.onUnload()
  assert.equal(listener, null)
  assert.equal(stops, 1)
  old({ x: 2, y: 2, z: 2 })
  assert.deepEqual(home.data.navLight, light.rest)

  let late
  wx.startGyroscope = ({ success }) => { late = success }
  light.start(home)
  light.stop(home)
  late()
  assert.equal(listener, null)
  wx.startGyroscope = ({ fail }) => fail()
  light.start(home)
  assert.equal(home._navLight, null)
  wx.startGyroscope = () => { throw Error('unsupported') }
  light.start(home)
  assert.equal(home._navLight, null)
  let attempts = 0
  wx.startGyroscope = ({ fail }) => { attempts++; fail({ errno: 104 }) }
  light.start(home)
  light.start(home)
  assert.equal(attempts, 1)
  assert.equal(home._navLight, null)
  assert.deepEqual(home.data.navLight, light.rest)
} finally {
  Date.now = originalNow
}
console.log('导航光带：静止、限频、三轴、明暗、限幅、回正、横屏、预览、显隐与启动失败通过')
