// 两个入口共用现有设置，只刷新配色，不重建题目或滑动面板。
const store = require('./store')
let darkMode = store.getSettings().darkMode === true

function isDark() { return darkMode }

function sync(page) {
  if (page.data.darkMode !== darkMode) page.setData({ darkMode })
  if (wx.setNavigationBarColor) {
    wx.setNavigationBarColor({
      frontColor: darkMode ? '#ffffff' : '#000000',
      backgroundColor: darkMode ? '#182936' : '#FEFEFE'
    })
  }
  if (wx.setBackgroundColor) {
    wx.setBackgroundColor({ backgroundColor: darkMode ? '#0E1A24' : '#F2F6F9' })
  }
}

function toggle() {
  darkMode = !darkMode
  store.setSettings({ darkMode })
  sync(this)
}

// 微信原生对话框使用系统外观，按钮取手册中明暗背景均可辨认的辅助色。
const modal = { confirm: '#3471A1', destructive: '#CA514B' }

module.exports = { isDark, sync, toggle, modal }
