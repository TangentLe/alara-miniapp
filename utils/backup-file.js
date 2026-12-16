const backup = require('./backup')
const theme = require('./theme')
const { privacyError } = require('./privacy')

function notice(title) {
  wx.showToast({ title, icon: 'none', duration: 2600 })
}

function cancelled(error) {
  return /cancel/i.test(error && error.errMsg || '')
}

const RETAIN_MS = 24 * 60 * 60 * 1000

function nextFileName(fs) {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const used = new Set(fs.readdirSync(wx.env.USER_DATA_PATH).map(name => name.toLowerCase()))
  // 后缀只用于区分文件。碰到同名副本时顺延，避免覆盖微信仍在读取的文件。
  const start = Math.floor(Math.random() * 0x10000)
  for (let i = 0; i < 0x10000; i++) {
    const hex = ((start + i) % 0x10000).toString(16).padStart(4, '0')
    const name = 'RTsafe-' + month + day + ' ' + hex + '.bak'
    if (!used.has(name.toLowerCase())) return name
  }
  throw new Error('没有可用的备份文件名')
}

// 微信返回分享结果后仍可能读取源文件。只清理本程序生成且已过期的副本。
function cleanExpired() {
  if (!wx.getFileSystemManager || !wx.env || !wx.env.USER_DATA_PATH) return
  const dir = wx.env.USER_DATA_PATH
  const cutoff = Date.now() - RETAIN_MS
  try {
    const fs = wx.getFileSystemManager()
    for (const name of fs.readdirSync(dir)) {
      const legacy = /^RT-study-(\d{13})\.(?:backup|txt)$/.exec(name)
      if (!legacy && !/^RTsafe-\d{4} ?[0-9a-f]{4}\.(?:bak|backup)$/i.test(name)) continue
      const path = dir + '/' + name
      try {
        // 新文件名不含时间戳，按本地修改时间清理，兼容秒和毫秒。
        let time = legacy ? Number(legacy[1]) : fs.statSync(path).lastModifiedTime
        if (time < 1e12) time *= 1000
        if (time > 0 && time < cutoff) fs.unlinkSync(path)
      } catch (e) {} // 单个文件不可读时继续检查其他副本
    }
  } catch (e) {} // 清理失败不阻塞启动或导出
}

// 打开负一屏时生成并校验加密副本。这里只做本地准备，不打开分享面板。
async function prepare() {
  const platform = wx.getDeviceInfo ? wx.getDeviceInfo().platform : wx.getSystemInfoSync().platform
  const desktop = ['mac', 'windows', 'linux'].includes(platform)
  const disk = desktop && !!wx.saveFileToDisk
  if (!wx.getFileSystemManager || !wx.getRandomValues || (!disk && !wx.shareFileMessage)) {
    throw new Error('请更新微信后导出加密备份')
  }
  const fs = wx.getFileSystemManager()
  cleanExpired()
  let filePath
  try {
    const crypto = require('./backup-crypto')
    const text = backup.snapshot()
    const buffer = await crypto.seal(text)
    const fileName = nextFileName(fs)
    filePath = wx.env.USER_DATA_PATH + '/' + fileName
    fs.writeFileSync(filePath, buffer)
    if (crypto.open(fs.readFileSync(filePath)) !== text) throw new Error('备份写入不完整')
    return { filePath, fileName, disk }
  } catch (e) {
    if (filePath) {
      try { fs.unlinkSync(filePath) } catch (err) {}
    }
    throw new Error('备份生成失败，请检查进度和存储空间')
  }
}

function release(file) {
  if (!file || file.released) return
  file.released = true
  // 已交给微信的文件不能随页面一起删除。电脑另存期间也要等到回调结束。
  if (file.shared || file.busy) return
  try { wx.getFileSystemManager().unlinkSync(file.filePath) } catch (e) {}
}

// 保持在用户 tap 的同步调用栈内，不在这里取随机数、加密或读写文件。
function download(file, onMissing) {
  if (!file || file.busy || file.released) return
  const { filePath, fileName, disk } = file
  file.busy = true
  const complete = () => {
    file.busy = false
    if (disk && file.released) {
      try { wx.getFileSystemManager().unlinkSync(filePath) } catch (e) {}
    }
  }
  const fail = err => {
    if (cancelled(err) || file.released) return
    const reason = (err && err.errMsg) || ''
    if (/no such file|file not (found|exist)|file does not exist/i.test(reason) && onMissing) {
      onMissing()
      notice('备份文件已失效，正在重新准备')
      return
    }
    if (disk) return notice('备份保存失败，请重试')
    const code = err && (err.errCode || err.errno)
    const hint = /gesture|user tap/i.test(reason) ? '请直接点击下载进度打开分享'
      : /frequent|too fast|busy/i.test(reason) ? '微信正忙，请稍后重试'
      : '微信未打开分享，请重试'
    notice(hint + (Number.isInteger(code) ? '（' + code + '）' : ''))
  }
  try {
    if (disk) {
      wx.saveFileToDisk({ filePath, success: () => notice('备份已保存'), fail, complete })
    } else {
      file.shared = true
      wx.shareFileMessage({ filePath, fileName, fail, complete })
    }
  } catch (e) {
    fail(e)
    complete()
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

// 微信可能在文件列表打开前就拒绝请求，此时还没有读取任何备份。
function restoreFailed(err, authorizing = false) {
  if (cancelled(err)) return
  const code = Number(err && (err.errno || err.errCode))
  const reason = (err && (err.errMsg || err.message)) || ''
  const privacy = privacyError(err)
  if (privacy === 'undeclared') {
    wx.showModal({
      title: authorizing ? '微信未通过隐私授权' : '微信未开放文件选择',
      content: (authorizing ? '微信暂时无法确认隐私授权' : '微信暂未放行「选中的文件」') +
        '（112）。请完全退出微信，重新打开小程序后再试。本机进度未更改，请勿清除数据。',
      showCancel: false,
      confirmText: '知道了'
    })
    return
  }
  if (privacy === 'banned') return notice('微信已停用文件选择接口，请联系开发者')
  if (privacy === 'declined' || privacy === 'denied' || /auth deny|auth denied/i.test(reason)) {
    notice(authorizing ? '未同意隐私指引，已保留本机进度' : '未获得文件选择授权，已保留本机进度')
    return
  }
  const suffix = Number.isInteger(code) && code ? '（' + code + '）' : ''
  notice((authorizing ? '未能完成微信隐私授权，请重试' : '微信未能打开文件列表，请重试') + suffix)
}

let authorizingRestore = false

function choose(onRestored) {
  if (!wx.chooseMessageFile || !wx.getFileSystemManager) {
    notice('请更新微信后从聊天记录选择备份')
    return
  }
  // 分享图的写入相册权限不适用于聊天文件。先让微信核对当前指引的同意状态。
  if (typeof wx.requirePrivacyAuthorize !== 'function') return pickBackup(onRestored)
  if (authorizingRestore) return
  authorizingRestore = true
  wx.requirePrivacyAuthorize({
    success() {
      authorizingRestore = false
      pickBackup(onRestored)
    },
    fail(err) {
      authorizingRestore = false
      restoreFailed(err, true)
    }
  })
}

function pickBackup(onRestored) {
  wx.chooseMessageFile({
    count: 1, type: 'file', extension: ['bak', 'backup'],
    success(res) {
      const crypto = require('./backup-crypto')
      const file = res.tempFiles && res.tempFiles[0]
      if (!file || !/\.(?:bak|backup)$/i.test(file.name) || !file.path ||
          !Number.isFinite(file.size) || file.size <= 0 || file.size > crypto.MAX_BYTES) {
        notice('请选择有效的 .bak 或 .backup 加密备份')
        return
      }
      try {
        const buffer = wx.getFileSystemManager().readFileSync(file.path)
        if (buffer.byteLength !== file.size) throw new Error('文件不完整')
        confirmRestore(backup.decode(crypto.open(buffer)), onRestored)
      } catch (e) {
        const known = ['备份与当前题库不匹配', '请选择新版加密备份']
        notice(known.includes(e.message) ? e.message : '备份校验失败，未更改进度')
      }
    },
    fail: restoreFailed
  })
}

module.exports = { prepare, download, release, choose, cleanExpired }
