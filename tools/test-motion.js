// node tools/test-motion.js — 在可控的帧时钟下执行首页 WXS。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const src = fs.readFileSync(require.resolve('../pages/index/motion.wxs'), 'utf8')
let now = 0
const context = { module: { exports: {} }, getDate: () => new Date(now) }
vm.runInNewContext(src, context)
const motion = context.module.exports

function gesture(initial, vertical = false) {
  const state = {}
  const frames = []
  const styles = {}
  const selections = []
  let calendarSwipes = 0
  const content = { top: 0, bottom: 300 }
  const owner = {
    getState: () => state,
    requestAnimationFrame: fn => frames.push(fn),
    callMethod(name, data) {
      if (name === 'openShelf') {
        state.opens = (state.opens || 0) + 1
        return
      }
      if (name === 'onCalendarSwipe') {
        calendarSwipes++
        return
      }
      assert.equal(name, 'onSelect')
      selections.push(data.index)
    },
    selectComponent: key => ({
      getBoundingClientRect() {
        if (key === '.exam-panel' || key === '.wrong-panel') return content
        assert(['.deck', '.rail'].includes(key), '拖动距离只能按未变形的轨道尺寸换算')
        return key === '.deck' ? { width: 400, height: 300, top: -300 * state.pos } : { width: 240, height: 180 }
      },
      setStyle(style) { styles[key] = style.transform }
    })
  }
  function rotate(next) {
    motion.changeAxis(next, state.vertical, owner)
  }
  rotate(vertical)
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
    const shift = key => {
      const axes = styles[key].match(/translate3d\(([^)]+)\)/)[1].split(',')
      assert.equal(axes[state.vertical ? 0 : 1], '0')
      return parseFloat(axes[state.vertical ? 1 : 0]) / 100
    }
    const [sx, sy] = scale('.thumb')
    const [ix, iy] = scale('.ink')
    const near = (a, b) => assert(Math.abs(a - b) < 1e-8)
    near(sx * ix, 1)
    near(sy * iy, 1)
    near(shift('.deck'), -state.pos)
    near(shift('.thumb'), tab)
    near(shift('.ink'), -tab)
    near(shift('.glint'), (tab - 1) * 0.28)
    const main = state.vertical ? sy : sx
    near(main, 1 + state.stretch * .16)
    assert(tab - (main - 1) / 2 >= -0.046 && tab + (main - 1) / 2 <= 2.046)
  }
  function finish(index) {
    for (let i = 0; i < 40 && frames.length; i++) tick()
    assert.equal(frames.length, 0)
    assert.equal(state.pos, index)
    assert.equal(state.stretch, 0)
  }
  return { state, selections, send, tick, finish, rotate, content, get calendarSwipes() { return calendarSwipes } }
}

for (const vertical of [true, false]) {
  const g = gesture(0, vertical)
  for (const [dx, axis, action] of [[40, '', 'end'], [96, 'x', 'end'], [125, '', 'cancel']]) {
    g.send('start', 30, 0, 80, axis)
    g.send('move', 30 + dx, 80, 84)
    g.send(action, 30 + dx)
    assert(!g.state.opens)
  }
  g.send('start', 30, 0, 80)
  g.send('move', 180, 100, 83)
  g.send('end', 180)
  assert.equal(g.state.opens, 1)
  assert.equal(g.state.pos, 0)
  assert.deepEqual(g.selections, [])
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

const side = gesture(0, true)
side.send('startNav', 10, 0, 50)
side.send('move', 12, 40, 80)
side.tick()
assert.equal(side.state.pos, .5)
side.send('end', 12)
side.finish(1)
// 尚能滚动时只滚内容，到底后再上划才切到错题。
side.content.bottom = 400
side.send('start', 100, 0, 220)
side.send('move', 100, 100, 100)
side.send('end', 100)
side.finish(1)
side.content.top = -100
side.content.bottom = 300
side.send('start', 100, 0, 100)
side.send('move', 100, 100, 220)
side.send('end', 100)
side.finish(1)
side.send('start', 100, 0, 220)
side.send('move', 100, 100, 100)
side.send('end', 100)
side.finish(2)
side.content.top = 0
side.send('start', 100, 0, 100)
side.send('move', 100, 100, 220)
side.send('end', 100)
side.tick()
side.rotate(false)
side.finish(1)
assert.deepEqual(side.selections, [1, 2, 1])
side.rotate(true)
side.send('startNav', 0)
side.send('end', 0)
side.send('tap', 0)
side.finish(0)
side.send('start', 360, 0, 200, 'x')
side.send('move', 40, 100, 201)
side.send('end', 40)
side.finish(0)
side.send('start', 360, 0, 200, 'x')
side.send('move', 360, 100, 70)
side.send('end', 360)
side.finish(1)
console.log('横纵导航、滚动边界、日历手势隔离、滑块伸缩、图标对齐、反光、旋转中断和回弹复位通过')
