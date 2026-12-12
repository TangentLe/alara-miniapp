// 陀螺仪给出角速度。短时间累积转动量并逐步衰减，防止静止时光带漂移。
const LIMIT = 18
const FRAME_MS = 50

function start(page) {
  if (page._navLight || !wx.startGyroscope || !wx.onGyroscopeChange ||
      !wx.offGyroscopeChange || !wx.stopGyroscope) return

  let previous = 0
  let offset = 0
  let landscape = page.data.landscape
  const onChange = ({ x, y, z }) => {
    if (page._navLight !== onChange) return
    const now = Date.now()
    if (landscape !== page.data.landscape || page.data.posterPath) {
      landscape = page.data.landscape
      previous = now
      offset = 0
      if (page.data.lightShift) page.setData({ lightShift: 0 })
      return
    }
    const elapsed = previous ? now - previous : 60
    if (elapsed >= 0 && elapsed < FRAME_MS) return
    previous = now
    if (elapsed > 250 || elapsed < 0) offset = 0
    const dt = Math.min(100, Math.max(0, elapsed)) / 1000
    // 横屏交换俯仰和侧倾轴，也给绕屏幕法线的转动少量反馈。
    const rate = (landscape ? x - y * .45 : y + x * .45) + z * .25
    if (!Number.isFinite(rate)) return
    const delta = Math.abs(rate) < .04 ? 0 : rate * dt * 58
    offset = Math.max(-LIMIT, Math.min(LIMIT, offset * Math.exp(-dt / .42) + delta))
    const lightShift = Math.round(offset) || 0
    if (page.data.lightShift !== lightShift) page.setData({ lightShift })
  }

  page._navLight = onChange
  const fail = () => {
    if (page._navLight === onChange) page._navLight = null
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
    fail()
  }
}

function stop(page) {
  const listener = page._navLight
  if (!listener) return
  page._navLight = null
  wx.offGyroscopeChange(listener)
  wx.stopGyroscope()
}

module.exports = { start, stop }
