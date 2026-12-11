// 两个入口共用现有设置，只刷新配色，不重建题目或滑动面板。
const store = require('./store')
let darkMode = store.getSettings().darkMode === true

function isDark() { return darkMode }

function sync(page) {
  if (page.data.darkMode !== darkMode) page.setData({ darkMode })
  if (wx.setNavigationBarColor) {
    wx.setNavigationBarColor({
      frontColor: darkMode ? '#ffffff' : '#000000',
      backgroundColor: darkMode ? '#1C212B' : '#FFFFFF'
    })
  }
  if (wx.setBackgroundColor) {
    wx.setBackgroundColor({ backgroundColor: darkMode ? '#11151D' : '#F5F6F8' })
  }
}

function toggle() {
  darkMode = !darkMode
  store.setSettings({ darkMode })
  sync(this)
}

module.exports = { isDark, sync, toggle }
