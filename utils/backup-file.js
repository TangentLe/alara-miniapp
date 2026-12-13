const backup = require('./backup')
const theme = require('./theme')

function notice(title) {
  wx.showToast({ title, icon: 'none', duration: 2600 })
}

function cancelled(error) {
  return /cancel/i.test(error && error.errMsg || '')
}

// 电脑用系统另存为，手机由本人在微信里选择接收备份的会话。
function download() {
  const platform = wx.getDeviceInfo ? wx.getDeviceInfo().platform : wx.getSystemInfoSync().platform
  const desktop = ['mac', 'windows', 'linux'].includes(platform)
  const disk = desktop && wx.saveFileToDisk
  if (!wx.getFileSystemManager || (!disk && !wx.shareFileMessage)) {
    notice('当前微信不支持导出文件，请更新后重试')
    return
  }
  const fs = wx.getFileSystemManager()
  const fileName = 'RT-' + Date.now() + '.backup'
  const filePath = wx.env.USER_DATA_PATH + '/' + fileName
  const cleanup = () => {
    try { fs.unlinkSync(filePath) } catch (e) {}
  }
  try {
    fs.writeFileSync(filePath, backup.snapshot(), 'utf8')
    const options = {
      filePath,
      success: () => notice(disk ? '备份已保存' : '备份已发送'),
      fail: err => { if (!cancelled(err)) notice('未能导出，请检查微信版本和存储空间') },
      complete: cleanup
    }
    if (disk) wx.saveFileToDisk(options)
    else wx.shareFileMessage({ ...options, fileName })
  } catch (e) {
    cleanup()
    notice('备份生成失败，请检查进度和存储空间')
  }
}

function confirmRestore(data, onRestored) {
  const answered = Object.values(data.progress).filter(row => row.s).length
  const details = [
    '已刷 ' + answered + ' 题，错题 ' + Object.keys(data.wrong).length + ' 道，收藏 ' + Object.keys(data.fav).length + ' 道',
    '模拟考试 ' + data.history.length + ' 次，考试日' + (data.exam || '未设置'),
    '恢复将替换本机学习进度，无法合并。建议先下载本机备份。'
  ]
  wx.showModal({
    title: '恢复这份进度？',
    content: details.join('\n'),
    confirmText: '覆盖恢复',
    confirmColor: theme.modal.destructive,
    success(res) {
      if (!res.confirm) return
      try {
        backup.restore(data)
      } catch (e) {
        notice(e.message === '回滚不完整，请保留备份并重试' ? e.message : '恢复失败，请检查存储空间')
        return
      }
      onRestored(data.exam)
      notice('已恢复学习进度')
    }
  })
}

function choose(onRestored) {
  if (!wx.chooseMessageFile || !wx.getFileSystemManager) {
    notice('请更新微信后从聊天记录选择备份')
    return
  }
  wx.chooseMessageFile({
    count: 1, type: 'file', extension: ['backup'],
    success(res) {
      const file = res.tempFiles && res.tempFiles[0]
      if (!file || !/\.backup$/i.test(file.name) || !file.path ||
          !Number.isFinite(file.size) || file.size <= 0 || file.size > backup.MAX_BYTES) {
        notice('请选择有效的 .backup 进度文件')
        return
      }
      try {
        const text = wx.getFileSystemManager().readFileSync(file.path, 'utf8')
        confirmRestore(backup.decode(text), onRestored)
      } catch (e) {
        notice(e.message === '备份与当前题库不匹配' ? e.message : '文件无效或版本不兼容，未更改进度')
      }
    },
    fail(err) { if (!cancelled(err)) notice('无法读取文件，请从微信聊天中选择备份') }
  })
}

module.exports = { download, choose }
