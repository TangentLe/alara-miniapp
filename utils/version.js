// 页面显示的版本号：正式版直接读取微信后台填写的线上版本号（发布后自动同步）；
// 微信不向开发版和体验版返回线上版本号，只能用环境名兜底。
function current() {
  try {
    const info = wx.getAccountInfoSync && wx.getAccountInfoSync()
    const mp = info && info.miniProgram
    if (!mp) return ''
    if (mp.version) return String(mp.version)
    if (mp.envVersion === 'trial') return '体验版'
    if (mp.envVersion === 'develop') return '开发版'
    return ''
  } catch (e) {
    return ''
  }
}

module.exports = { current }
