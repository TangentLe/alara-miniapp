// 微信按需展示官方授权弹窗。阅读说明不代表授权，也不替代公众平台的隐私声明。
function showPrivacy() {
  const supported = typeof wx.openPrivacyContract === 'function'
  wx.showModal({
    title: '隐私与数据使用',
    content: [
      '刷题和考试记录保存在本机。',
      '恢复进度时仅读取你选中的加密备份，在本机校验，不上传服务器。',
      '保存分享图时只写入相册，不读取照片。',
      '陀螺仪仅用于导航光效，数据不保存。拒绝授权仍可刷题。'
    ].join('\n'),
    showCancel: supported,
    cancelText: '关闭',
    confirmText: supported ? '查看指引' : '知道了',
    success(res) {
      if (!res.confirm || !supported) return
      wx.openPrivacyContract({
        fail() { wx.showToast({ title: '微信暂时无法打开隐私保护指引', icon: 'none' }) }
      })
    }
  })
}

function privacyError(err) {
  const code = Number(err && (err.errno || err.errCode))
  const reason = (err && (err.errMsg || err.message)) || ''
  if (code === 112 || /scope is not declared in the privacy agreement/i.test(reason)) return 'undeclared'
  if (/appid privacy api banned/i.test(reason)) return 'banned'
  if (code === 104 || /privacy authorization|privacy agreement.*(?:deny|reject)|privacy permission is not authorized/i.test(reason)) return 'declined'
  if (code === 103) return 'denied'
  return ''
}

module.exports = { showPrivacy, privacyError }
