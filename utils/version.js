// 页面显示的版本号：
// - 正式版直接读取微信后台填写的线上版本号（发布后自动同步）；
// - 体验版、开发版微信不返回线上版本号，回退到本文件的常量，发版前记得同步修改。
const FALLBACK = '6.3.2'

function current() {
  try {
    const info = wx.getAccountInfoSync && wx.getAccountInfoSync()
    const mp = info && info.miniProgram
    if (mp && mp.envVersion === 'release' && mp.version) return String(mp.version)
  } catch (e) {}
  return FALLBACK
}

module.exports = { current, FALLBACK }
