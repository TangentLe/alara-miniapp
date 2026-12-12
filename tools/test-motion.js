// node tools/test-motion.js — 在可控的帧时钟下执行首页 WXS。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const src = fs.readFileSync(require.resolve('../pages/index/motion.wxs'), 'utf8')
let now = 0
const context = { module: { exports: {} }, getDate: () => new Date(now) }
vm.runInNewContext(src, context)
const motion = context.module.exports

function gesture(initial) {
  const state = {}
  const frames = []
  const styles = {}
  const selections = []
  let calendarSwipes = 0
  const owner = {
    getState: () => state,
    requestAnimationFrame: fn => frames.push(fn),
    callMethod(name, data) {
      if (name === 'onCalendarSwipe') {
        calendarSwipes++
        return
      }
      assert.equal(name, 'onSelect')
      selections.push(data.index)
    },
    selectComponent: key => ({
      getBoundingClientRect() {
        assert(['.deck', '.rail'].includes(key), '拖动距离只能按未变形的宽度换算')
        return { width: key === '.deck' ? 400 : 240 }
      },
      setStyle(style) { styles[key] = style.transform }
    })
  }
  function send(action, x, elapsed = 0, y = 0, calendarAxis) {
    now += elapsed
    motion[action]({
      timeStamp: now, touches: [{ clientX: x, clientY: y }],
      target: { dataset: { calendarAxis } },
      currentTarget: { dataset: { initial, index: x } }
    }, owner)
  }
  function tick(ms = 16) {
    now += ms
    frames.splice(0).forEach(fn => fn())
    const tab = Math.min(2.045, Math.max(-0.045, state.pos))
    const scale = key => styles[key].match(/scale\(([^)]+)\)/)[1].split(',').map(Number)
    const shift = key => Number(styles[key].match(/translate3d\(([^%]+)%/)[1]) / 100
    const [sx, sy] = scale('.thumb')
    const [ix, iy] = scale('.ink')
    const near = (a, b) => assert(Math.abs(a - b) < 1e-8)
    near(sx * ix, 1)
    near(sy * iy, 1)
    near(shift('.deck'), -state.pos)
    near(shift('.thumb'), tab)
    near(shift('.ink'), -tab)
    near(shift('.glint'), (tab - 1) * 0.28)
    assert(tab - (sx - 1) / 2 >= -0.046 && tab + (sx - 1) / 2 <= 2.046)
  }
  function finish(index) {
    for (let i = 0; i < 40 && frames.length; i++) tick()
    assert.equal(frames.length, 0)
    assert.equal(state.pos, index)
    assert.equal(state.stretch, 0)
  }
  return { state, selections, send, tick, finish, get calendarSwipes() { return calendarSwipes } }
}

const nav = gesture(0)
nav.send('startNav', 100)
nav.send('move', 140, 40)
nav.tick()
assert.equal(nav.state.pos, 0.5)
assert(nav.state.stretch > 0)
assert.deepEqual(nav.selections, [])
nav.send('end', 140)
nav.finish(1)
assert.deepEqual(nav.selections, [1])

const interrupted = gesture(2)
interrupted.send('tap', 0)
interrupted.tick(62)
assert(interrupted.state.stretch > 0)
const start = interrupted.state.pos
interrupted.send('startNav', 80)
interrupted.send('move', 100, 50)
assert.equal(interrupted.state.pos, start + 0.25)
interrupted.send('cancel', 100)
interrupted.finish(0)

const calendar = gesture(0)
calendar.send('start', 360, 0, 0, 'x')
calendar.send('move', 40, 180)
calendar.send('end', 40)
assert.deepEqual(calendar.selections, [])
assert.equal(calendar.state.pos, 0)
calendar.send('start', 360, 0, 0, 'y')
calendar.send('move', 40, 180)
calendar.send('end', 40)
calendar.finish(1)
assert.deepEqual(calendar.selections, [1])
assert.equal(calendar.calendarSwipes, 0)

const portrait = gesture(0)
for (const [axis, distance] of [[undefined, 80], ['y', 2], ['y', 60]]) {
  portrait.send('start', 120, 0, 0, axis)
  portrait.send('move', 120, 16, distance)
  portrait.send('move', 120, 16, distance)
  portrait.send('end', 120)
}
assert.equal(portrait.calendarSwipes, 1)
assert.deepEqual(portrait.selections, [])

const page = gesture(1)
page.send('start', 200)
page.send('move', 40, 180)
page.send('end', 40)
page.finish(2)
assert.deepEqual(page.selections, [2])
console.log('日历手势隔离、滑块伸缩、文字对齐、反光位置、拖动中断、回弹复位通过')
