// 三个主 tab 页之间的左右跟手滑动切换
// 微信原生 tabBar 不支持跟手切换，这里用「页面内容平移 + switchTab + 新页滑入」模拟：
// 拖动时内容跟手，松手过阈值就切到相邻 tab，新页面从对应方向带弹簧回弹滑入。
const TABS = ['/pages/index/index', '/pages/exam/exam', '/pages/wrong/wrong']
const TAB_COUNT = TABS.length

let winW = 0
function win() {
  if (!winW) {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    winW = info.windowWidth || 375
  }
  return winW
}

function appGlobal() {
  const app = getApp()
  if (!app.globalData) app.globalData = {}
  return app.globalData
}

/** 松手后切到目标 tab：dir = +1 表示新页从右侧进入，-1 表示从左侧进入 */
function switchTo(target, dir) {
  appGlobal().tabEnter = dir
  wx.switchTab({ url: TABS[target] })
}

/** 各 tab 页注册的触摸事件（index 为该页在 tab 中的序号） */
function handlers(index) {
  return {
    onSwipeStart(e) {
      const t = e.touches && e.touches[0]
      if (!t) return
      this._sx = t.clientX
      this._sy = t.clientY
      this._sliding = false
      this.setData({ dragging: true })
    },

    onSwipeMove(e) {
      if (this._sx == null) return
      const t = e.touches && e.touches[0]
      if (!t) return
      const dx = t.clientX - this._sx
      const dy = t.clientY - this._sy
      if (!this._sliding) {
        // 横向位移要明显大于纵向，避免和页面纵向滚动冲突
        if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.3) return
        this._sliding = true
      }
      const w = win()
      let v = dx
      if ((index === 0 && dx > 0) || (index === TAB_COUNT - 1 && dx < 0)) v = dx * 0.26 // 边缘阻尼
      this.setData({ dragX: Math.max(-w, Math.min(w, v)) })
    },

    onSwipeEnd() {
      if (this._sx == null) return
      this._sx = null
      const dx = this.data.dragX
      const sliding = this._sliding
      this._sliding = false
      if (!sliding) {
        this.setData({ dragging: false, dragX: 0 })
        return
      }
      this.setData({ dragging: false })
      const thresh = win() * 0.2
      if (dx > thresh && index > 0) {
        switchTo(index - 1, -1)
      } else if (dx < -thresh && index < TAB_COUNT - 1) {
        switchTo(index + 1, 1)
      } else {
        this.setData({ dragX: 0 }) // 弹簧回弹
      }
    }
  }
}

/** 页面 onShow 时调用：新页从对应方向（先隐藏）滑入 */
function enter(page, index) {
  const g = appGlobal()
  const dir = g.tabEnter
  g.tabEnter = 0
  const last = g.lastTab
  g.lastTab = index
  let d = dir
  if (!d && typeof last === 'number' && last !== index) d = index > last ? 1 : -1

  if (!d) {
    page.setData({ dragX: 0, dragging: false, enterHide: false })
    return
  }
  // 第一步：内容保持隐藏并挪到进入方向（此时屏幕上看不到内容，不会闪）
  page.setData({ dragX: d * win() * 0.32, dragging: true, enterHide: true })
  // 第二步：先恢复过渡并显示内容
  setTimeout(() => {
    page.setData({ dragging: false, enterHide: false })
    // 第三步：下一帧再归位，确保过渡真正生效
    setTimeout(() => page.setData({ dragX: 0 }), 32)
  }, 32)
}

/** 页面 onHide 时调用：把内容藏起来，下次回来第一帧不会显示在原位 */
function leave(page) {
  page.setData({ enterHide: true, dragX: 0 })
}

module.exports = { TABS, handlers, enter, leave }
