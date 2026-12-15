// 陀螺仪给出角速度。短时间累积转动量并逐步衰减，防止静止时光带漂移。
const FRAME_MS = 50
const { privacyError } = require('./privacy')
const rest = { x: 0, y: 0, angle: 0, opacity: .8 }

function clamp(value, limit) {
  return Math.max(-limit, Math.min(limit, value))
}

function reset(page) {
  const { x, y, angle } = page.data.navLight
  if (x || y || angle) page.setData({ navLight: rest })
}

function start(page) {
  reset(page)
  if (page._navLight || page._lightDeclined || !wx.startGyroscope || !wx.onGyroscopeChange ||
      !wx.offGyroscopeChange || !wx.stopGyroscope) return

  let previous = 0
  let roll = 0, pitch = 0, twist = 0
  let landscape = page.data.landscape
  const onChange = ({ x = 0, y = 0, z = 0 }) => {
    if (page._navLight !== onChange) return
    if (![x, y, z].every(Number.isFinite)) return
    const now = Date.now()
    if (landscape !== page.data.landscape || page.data.posterPath) {
      landscape = page.data.landscape
      previous = now
      roll = pitch = twist = 0
      reset(page)
      return
    }
    const elapsed = previous ? now - previous : 60
    if (elapsed >= 0 && elapsed < FRAME_MS) return
    previous = now
    if (elapsed > 250 || elapsed < 0) roll = pitch = twist = 0
    const dt = Math.min(100, Math.max(0, elapsed)) / 1000
    const decay = Math.exp(-dt / .42)
    const integrate = (value, rate) =>
      clamp(value * decay + (Math.abs(rate) < .04 ? 0 : rate * dt * 58), 18)
    // 三个轴独立积分，横屏时交换屏幕的横、纵方向。
    roll = integrate(roll, landscape ? x : y)
    pitch = integrate(pitch, landscape ? -y : x)
    twist = integrate(twist, z)
    const left = Math.round(roll) || 0
    const top = Math.round(pitch * 1.8) || 0
    const angle = clamp(Math.round(twist + roll * .6), 24) || 0
    const last = page.data.navLight
    if (last.x === left && last.y === top && last.angle === angle) return
    const opacity = Math.min(100, 80 + Math.round((left - top) * .5)) / 100
    page.setData({ navLight: { x: left, y: top, angle, opacity } })
  }

  page._navLight = onChange
  const fail = err => {
    if (page._navLight !== onChange) return
    page._navLight = null
    // 拒绝授权后保留静态光效，返回首页不再重复弹窗。
    const privacy = privacyError(err)
    if (privacy === 'declined' || privacy === 'denied') page._lightDeclined = true
  }
  try {
    wx.startGyroscope({
      interval: 'ui',
      success() {
        if (page._navLight === onChange) wx.onGyroscopeChange(onChange)
      },
      fail
    })
  } catch (err) {
    fail(err)
  }
}

function stop(page) {
  const listener = page._navLight
  if (!listener) return
  page._navLight = null
  wx.offGyroscopeChange(listener)
  wx.stopGyroscope()
}

module.exports = { rest, start, stop }
