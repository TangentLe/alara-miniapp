// 解析末尾的三列表格。题卡、成绩回看和分享图共用同一份 CSV 文本。
module.exports = function explanationTable(text) {
  if (!text) return null
  const start = text.indexOf('\n|')
  if (start < 0) return null
  const rows = text.slice(start + 1).split('\n').map(line => line.trim().split('|'))
  if (rows.length < 2 || rows.some(r => r.length !== 5 || r[0] || r[4])) return null
  return {
    intro: text.slice(0, start),
    rows: rows.map(r => r.slice(1, 4).map(cell => cell.trim()))
  }
}
