// 自定义导航：计算状态栏 + 胶囊高度，供页面顶部留白
let cached = 0

function topPadding() {
  if (cached) return cached
  const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
  const sb = win.statusBarHeight || 20
  let mb = null
  try { mb = wx.getMenuButtonBoundingClientRect() } catch (e) { mb = null }
  const navH = mb && mb.height ? (mb.top - sb) * 2 + mb.height : 44
  cached = Math.round(sb + navH) + 8
  return cached
}

module.exports = { topPadding }
