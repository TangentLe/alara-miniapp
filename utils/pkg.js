// 分包加载封装
// 说明：微信「正在下载分包」的全屏界面无法由代码替换；这里能做的是：
// 1) 尽量提前下载（app.json preloadRule 在进入 tab 页时后台预下载 pkg）
// 2) 若当前基础库仍提供 wx.loadSubpackage，就先自行下载并显示小 loading，
//    下载完成后再跳转，这样跳转时不会因为分包缺失而弹出微信的下载界面。
let ready = false

function loadSubpackage() {
  if (ready) return Promise.resolve(true)
  if (typeof wx.loadSubpackage !== 'function') return Promise.resolve(true)
  return new Promise(resolve => {
    wx.showLoading({ title: '加载中', mask: true })
    wx.loadSubpackage({
      name: 'pkg',
      success() {
        ready = true
        wx.hideLoading()
        resolve(true)
      },
      fail() {
        wx.hideLoading()
        wx.showToast({ title: '加载失败，请重试', icon: 'none' })
        resolve(false)
      }
    })
  })
}

/** 确保分包就绪再跳转，回调 ok 表示可以 continue */
function ensure(cb) {
  loadSubpackage().then(ok => cb(ok))
}

module.exports = { ensure }
