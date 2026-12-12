const poster = require('./poster')
const { WIDTH, LEFT, INNER, BLUE, INK, font, box } = poster

const COL = 70
const GRID_TOP = 140
const CELL_HEIGHT = 76
const ROW_GAP = 7

function accuracy(cell, results) {
  const row = results[cell.key]
  if (!cell.count || cell.future || !row || row.count !== cell.count ||
      !Number.isInteger(row.right) || row.right < 0 || row.right > cell.count) return ''
  return Math.round(row.right * 100 / cell.count) + '%'
}

function render(canvas, calendar, results, images) {
  const rows = Math.ceil(calendar.cells.length / 7)
  const bottom = GRID_TOP + CELL_HEIGHT * rows + ROW_GAP * (rows - 1)
  const ctx = poster.setup(canvas, WIDTH, bottom + poster.FOOTER_HEIGHT)
  function text(value, x, y, size, color, bold = false, align = 'left', maxWidth) {
    ctx.font = font(size, bold)
    ctx.fillStyle = color
    ctx.textAlign = align
    if (maxWidth) ctx.fillText(value, x, y, maxWidth)
    else ctx.fillText(value, x, y)
  }
  const [year, month] = calendar.todayKey.split('-')
  text('刷题日历', LEFT, 37, 26, INK, true)
  text(year + '年' + Number(month) + '月', LEFT, 75, 17, '#586F81')
  poster.logo(ctx, images[poster.LOGO], WIDTH - LEFT - 32, 22)
  ctx.fillStyle = '#D9E4EB'
  ctx.fillRect(LEFT, 102, INNER, 1)

  const muted = '#405B70'
  calendar.weekLabel.forEach((label, i) => {
    text(label, LEFT + i * COL + 32, 122, 15, muted, true, 'center')
  })
  calendar.cells.forEach((cell, i) => {
    const x = LEFT + (i % 7) * COL
    const y = GRID_TOP + Math.floor(i / 7) * (CELL_HEIGHT + ROW_GAP)
    const bg = cell.count ? 'rgba(116,172,207,' + cell.heat + ')' : '#EAF0F5'
    box(ctx, x, y, 64, CELL_HEIGHT, 9, bg)
    if (cell.isToday || cell.exam) {
      ctx.strokeStyle = cell.isToday ? BLUE : '#E29300'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    const center = x + 32
    const hasPractice = cell.count > 0
    const dateY = y + (hasPractice ? 16 : CELL_HEIGHT / 2)
    const dateSize = hasPractice ? 14 : 17
    const dateColor = cell.isToday ? BLUE : muted
    if (i === 0) {
      // 已刷题时日期靠近上边缘，减少月份上移量以保留顶边间距。
      const parts = [String(Number(cell.key.slice(5, 7))), ' / ', String(cell.day)]
      const offsets = [hasPractice ? -6 : -10, 0, 2]
      ctx.font = font(dateSize, cell.isToday)
      const widths = parts.map(part => ctx.measureText(part).width)
      let left = center - (widths[0] + widths[1] + widths[2]) / 2
      parts.forEach((part, j) => {
        text(part, left, dateY + offsets[j], dateSize, dateColor, cell.isToday)
        left += widths[j]
      })
    } else {
      text(String(cell.day), center, dateY, dateSize, dateColor, cell.isToday, 'center')
    }
    if (hasPractice) {
      text(cell.count + ' 题', center, y + 39, 17, INK, true, 'center', 56)
      const rate = accuracy(cell, results)
      if (rate) text(rate, center, y + 61, 14, INK, false, 'center')
    }
    if (cell.exam) text('★', x + 55, y + 9, 10, '#925800', false, 'center')
  })
  ctx.textAlign = 'left'
  poster.footer(ctx, images[poster.QR], WIDTH, bottom)
}

function generate(canvas, calendar, results) {
  return poster.generate(canvas, [], images => render(canvas, calendar, results, images))
}

module.exports = { generate, accuracy }
