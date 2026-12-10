// 图片预览：previewImage 不能直接显示代码包内的相对路径，
// 需要先读成 base64 写入用户目录，再用临时文件路径预览。
const cache = {}

function toTempFile(src) {
  return new Promise(resolve => {
    if (cache[src]) return resolve(cache[src])
    // 网络图片直接预览
    if (/^(https?:|wxfile:|http:\/\/tmp)/.test(src)) return resolve(src)

    const rel = src.replace(/^\//, '')
    const ext = (rel.split('.').pop() || 'jpg').split('?')[0]
    const tmp = `${wx.env.USER_DATA_PATH}/preview_${Object.keys(cache).length}_${Date.now()}.${ext}`
    const fs = wx.getFileSystemManager()
    fs.readFile({
      filePath: rel,
      encoding: 'base64',
      success: res => {
        fs.writeFile({
          filePath: tmp,
          data: res.data,
          encoding: 'base64',
          success: () => { cache[src] = tmp; resolve(tmp) },
          fail: () => resolve(src)
        })
      },
      fail: () => resolve(src)
    })
  })
}

/** src 为当前要显示的图，urls 为相册列表（都可为代码包路径） */
function preview(src, urls) {
  const list = (urls && urls.length) ? urls.slice() : [src]
  if (list.indexOf(src) < 0) list.unshift(src)
  Promise.all(list.map(toTempFile)).then(paths => {
    const i = list.indexOf(src)
    wx.previewImage({ current: paths[i >= 0 ? i : 0], urls: paths })
  })
}

module.exports = { preview }
