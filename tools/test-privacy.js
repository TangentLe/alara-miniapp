const assert = require('node:assert/strict')
const { showPrivacy } = require('../utils/privacy')
const { actions } = require('../utils/poster-preview')

let dialog, toast, opened = 0, settings = 0
global.wx = {
  showModal: opts => { dialog = opts },
  showToast: opts => { toast = opts.title },
  openSetting: () => { settings++ }
}
showPrivacy()
assert.match(dialog.content, /备份.*相册.*陀螺仪/s)
assert.equal(dialog.showCancel, false)
dialog.success({ confirm: true })
wx.openPrivacyContract = () => { opened++ }
showPrivacy()
dialog.success({ confirm: false })
assert.equal(opened, 0)
showPrivacy()
dialog.success({ confirm: true })
assert.equal(opened, 1)

const page = { data: { posterPath: 'poster.png' } }
function saveError(errno) {
  dialog = toast = undefined
  wx.saveImageToPhotosAlbum = ({ fail, complete }) => {
    fail({ errno, errMsg: 'saveImageToPhotosAlbum:fail' })
    complete()
  }
  actions.savePoster.call(page)
  assert.equal(page._savingPoster, false)
}
saveError(112)
assert.match(toast, /更新隐私指引/)
saveError(104)
assert.match(toast, /未同意隐私指引/)
assert.equal(dialog, undefined)
saveError(103)
assert.equal(settings, 0)
dialog.success({ confirm: true })
assert.equal(settings, 1)
console.log('隐私指引、旧版微信降级、相册授权提示通过')
