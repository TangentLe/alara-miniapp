// 自定义导航统一使用微信胶囊的实际位置。窗口变化时重新计算，避免沿用旧坐标。
function metrics(size, compactPhone = false) {
  const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
  const width = (size && size.windowWidth) || win.windowWidth || 375
  const height = (size && size.windowHeight) || win.windowHeight
  const landscape = height > 0 && width > height
  const phoneLandscape = landscape && height < 550
  // 手机横屏时状态栏可能完全隐藏，0 是有效高度。
  const statusBarHeight = win.statusBarHeight == null ? 20 : win.statusBarHeight
  let menu
  try { menu = wx.getMenuButtonBoundingClientRect() } catch (e) {}
  const valid = menu && menu.height > 0 && menu.left > 0 && menu.left < width &&
    (compactPhone && phoneLandscape
      ? menu.left > width / 2 && menu.top >= 0 && menu.top < 60
      : menu.top >= statusBarHeight && menu.top - statusBarHeight < 32)
  const buttonSize = valid ? menu.height : 32
  const menuLeft = valid ? menu.left : width - 96
  const navHeight = valid && menu.top >= statusBarHeight ? (menu.top - statusBarHeight) * 2 + buttonSize : 44
  const buttonRight = width - menuLeft + 8
  // 标题通常在屏幕中央。小屏上仅向左挪动避开按钮所需的距离。
  const buttonLeft = width - buttonRight - buttonSize
  const titleCenter = Math.min(width / 2, buttonLeft - 10 - width * 64 / 750)
  const tablet = landscape && height >= 550
  const tabletPortrait = !landscape && width >= 550
  // 横屏旋转时状态栏可能暂时仍返回竖屏高度，紧凑栏优先跟随胶囊中心。
  const menuCenter = valid ? menu.top + buttonSize / 2 : (statusBarHeight < 32 ? statusBarHeight : 0) + 22
  const compactTop = Math.max(0, menuCenter - 20)
  return { landscape, tablet, tabletPortrait, phoneLandscape, compactTop, statusBarHeight, navHeight, buttonSize, buttonRight, titleCenter, rightPad: buttonRight + 4 }
}

module.exports = { metrics, quizMetrics: size => metrics(size, true) }
