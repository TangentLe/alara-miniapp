// 按可见字符计算所有选项的总长度，角标标记和空白不计入。
function eligible(q) {
  if (!q || q.cat === '图片题' || (q.imgs && q.imgs.length)) return false
  if (!q.opts || q.opts.some(o => o.i)) return false
  const length = q.opts.reduce((sum, o) => {
    const text = (o.t || '').replace(/[\^_]\{([^}]+)\}/g, '$1').replace(/\s/g, '')
    return sum + Array.from(text).length
  }, 0)
  return length <= 30
}

module.exports = { eligible }
