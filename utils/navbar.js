// 自定义导航统一使用微信胶囊的实际位置。窗口变化时重新计算，避免沿用旧坐标。
function metrics() {
  const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
  const width = win.windowWidth || 375
  const statusBarHeight = win.statusBarHeight || 20
  let menu
  try { menu = wx.getMenuButtonBoundingClientRect() } catch (e) {}
  const valid = menu && menu.height > 0 && menu.left > 0 &&
    menu.left < width && menu.top >= statusBarHeight
  const buttonSize = valid ? menu.height : 32
  const menuLeft = valid ? menu.left : width - 96
  const navHeight = valid ? (menu.top - statusBarHeight) * 2 + buttonSize : 44
  const buttonRight = width - menuLeft + 8
  // 标题通常在屏幕中央。小屏上仅向左挪动避开按钮所需的距离。
  const buttonLeft = width - buttonRight - buttonSize
  const titleCenter = Math.min(width / 2, buttonLeft - 10 - width * 64 / 750)
  return { statusBarHeight, navHeight, buttonSize, buttonRight, titleCenter, rightPad: buttonRight + 4 }
}

function topPadding() {
  const { statusBarHeight, navHeight } = metrics()
  return Math.round(statusBarHeight + navHeight) + 8
}

module.exports = { metrics, topPadding }
