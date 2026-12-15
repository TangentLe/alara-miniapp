const theme = require('./theme')
const { privacyError } = require('./privacy')

const data = {
  makingPoster: false,
  posterPath: '',
  posterRatio: 1,
  posterTitle: ''
}

// 预览关闭或页面卸载后，忽略尚未完成的绘制回调。
function open(title, generate) {
  if (this.data.makingPoster || this.data.posterPath) return
  const task = {}
  this._posterTask = task
  this.setData({ makingPoster: true, posterTitle: title }, () => {
    if (this._posterTask !== task) return
    wx.createSelectorQuery().in(this).select('#share-poster').fields({ node: true }).exec(async result => {
      if (this._posterTask !== task) return
      try {
        const canvas = result[0].node
        const path = await generate(canvas)
        if (this._posterTask !== task) return
        this.setData({ makingPoster: false, posterPath: path, posterRatio: canvas.height / canvas.width })
      } catch (err) {
        if (this._posterTask !== task) return
        this.closePoster()
        wx.showToast({ title: '图片生成失败，请重试', icon: 'none' })
      }
    })
  })
}

const actions = {
  stopPosterTap() {},

  closePoster() {
    this._posterTask = null
    this.setData({ makingPoster: false, posterPath: '' })
  },

  previewPoster() {
    const path = this.data.posterPath
    if (path) wx.previewImage({ current: path, urls: [path] })
  },

  forwardPoster() {
    const path = this.data.posterPath
    if (!path) return
    if (!wx.showShareImageMenu) return this.previewPoster()
    wx.showShareImageMenu({
      path,
      fail: err => {
        if (!/cancel/i.test(err.errMsg)) this.previewPoster()
      }
    })
  },

  savePoster() {
    const filePath = this.data.posterPath
    if (!filePath || this._savingPoster) return
    this._savingPoster = true
    wx.saveImageToPhotosAlbum({
      filePath,
      success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
      fail: err => {
        if (/cancel/i.test(err.errMsg)) return
        const privacy = privacyError(err)
        if (privacy === 'undeclared' || privacy === 'banned') {
          wx.showToast({ title: '相册写入暂不可用，请联系开发者更新隐私指引', icon: 'none' })
          return
        }
        if (privacy === 'declined') {
          wx.showToast({ title: '未同意隐私指引，图片未保存', icon: 'none' })
          return
        }
        if (privacy !== 'denied' && !/auth deny|auth denied|authorize|permission/i.test(err.errMsg)) {
          wx.showToast({ title: '保存失败，请重试', icon: 'none' })
          return
        }
        wx.showModal({
          title: '需要相册权限',
          content: '请在设置中允许保存到相册，然后再次点击保存。',
          confirmText: '去设置',
          confirmColor: theme.modal.confirm,
          success: res => { if (res.confirm) wx.openSetting({}) }
        })
      },
      complete: () => { this._savingPoster = false }
    })
  }
}

module.exports = { data, open, actions }
