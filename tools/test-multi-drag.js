// node tools/test-multi-drag.js
const assert = require('node:assert/strict')
let definition, measured
global.Component = c => { definition = c }
require('../components/q-card/q-card')
const events = []
const opts = ['A', 'B', 'C', 'D'].map(k => ({ k }))
const card = {
  ...definition.methods,
  data: { ...definition.data, q: { id: 'm', type: 'multi' }, opts, states: { D: 'sel' } },
  setData(patch) { Object.assign(this.data, patch) },
  triggerEvent(name, detail) { assert.equal(name, 'choose'); events.push(detail) },
  createSelectorQuery() {
    return {
      selectAll(selector) { assert.equal(selector, card.data.grid ? '.tile' : '.opt'); return this },
      boundingClientRect() { return this },
      exec(cb) { measured = cb }
    }
  }
}
const rect = (left, top) => ({ left, top, right: left + 90, bottom: top + 40 })
const rows = opts.map((_, i) => rect(0, i * 50))
const target = k => ({ currentTarget: { dataset: { k } } })
const touch = (y, x = 20) => [{ clientX: x, clientY: y }]
const start = (k, y) => card.rangeStart({ ...target(k), touches: touch(y) })
const move = y => card.rangeMove({ touches: touch(y) })
const end = (y, x) => card.rangeEnd({ changedTouches: touch(y, x) })

start('A', 20)
measured([rows])
move(120)
assert.deepEqual(card.data.rangeStates, { A: 'sel', B: 'sel', C: 'sel', D: 'sel' })
move(70)
assert.equal(card.data.rangeStates.C, 'normal')
assert.equal(events.length, 0)
end(70)
card.rangeTap(target('A'))
assert.deepEqual(events, [{ id: 'm', keys: ['A', 'B', 'D'] }])
assert.deepEqual(card.data.rangeStates, {})

card.data.states = { A: 'sel', C: 'sel', D: 'sel' }
start('D', 170)
end(70)
measured([rows])
assert.deepEqual(events.pop().keys, ['A'])
start('B', 70)
end(71)
card.rangeTap(target('B'))
assert.deepEqual(events.pop(), { k: 'B' })
start('A', 20)
measured([rows])
move(120)
card.rangeCancel()
assert.deepEqual(card.data.rangeStates, {})
start('B', 70)
end(120)
definition.properties.disabled.observer.call(card, true)
measured([rows])
assert.equal(events.length, 1)

card.data.grid = true
card.data.states = {}
start('A', 20)
measured([[rect(0, 0), rect(100, 0), rect(0, 50), rect(100, 50)]])
end(70, 20)
assert.deepEqual(events.pop().keys, ['A', 'C'])
start('A', 20)
measured([[rect(0, 0), rect(100, 0), rect(0, 50), rect(100, 50)]])
end(70, 130)
assert.deepEqual(events.pop().keys, ['A', 'B', 'C', 'D'])
console.log('多选框选、缩回、取消、快划、点选、禁用及宫格通过')
