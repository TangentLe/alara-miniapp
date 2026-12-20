// 用同一个时钟运行 WXS 及其依赖，逐帧模拟接手、取消和慢帧。
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

module.exports = function harness(file) {
  let now = 0
  const frames = []
  function load(filename) {
    const context = {
      module: { exports: {} },
      require: rel => load(path.resolve(path.dirname(filename), rel)),
      getDate: () => new Date(now)
    }
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename })
    return context.module.exports
  }
  function tick(ms = 16) {
    now += ms
    frames.splice(0).forEach(fn => fn())
  }
  function settle() {
    for (let i = 0; i < 32 && frames.length; i++) tick()
    if (frames.length) throw new Error('手势动画未收敛')
  }
  return {
    swipe: load(file), tick, settle, time: () => now,
    requestAnimationFrame: fn => frames.push(fn)
  }
}
