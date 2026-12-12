const poster = require('./poster')
const { WIDTH, LEFT, INNER, BLUE, INK, font, box } = poster

const COL = 70
const GRID_TOP = 110
const CELL_HEIGHT = 76

function accuracy(cell, results) {
  const row = results[cell.key]
  if (!cell.count || cell.future || !row || row.count !== cell.count) return '—'
  return Math.round(row.right * 100 / cell.count) + '%'
}

function render(canvas, week, results, images) {
  const bottom = GRID_TOP + CELL_HEIGHT
  const ctx = poster.setup(canvas, WIDTH, bottom + poster.FOOTER_HEIGHT)
  function text(value, x, y, size, color, bold = false, align = 'left', maxWidth) {
    ctx.font = font(size, bold)
    ctx.fillStyle = color
    ctx.textAlign = align
    if (maxWidth) ctx.fillText(value, x, y, maxWidth)
    else ctx.fillText(value, x, y)
  }
  const [year, month] = week.todayKey.split('-')
  text(year + '年' + Number(month) + '月', LEFT, 38, 26, INK, true)
  poster.logo(ctx, images[poster.LOGO], WIDTH - LEFT - 32, 22)
  ctx.fillStyle = '#D9E4EB'
  ctx.fillRect(LEFT, 72, INNER, 1)

  week.cells.forEach((cell, i) => {
    const x = LEFT + i * COL
    const y = GRID_TOP
    text(week.weekLabel[i], x + 32, 92, 15, '#405B70', true, 'center')
    const bg = cell.count ? 'rgba(116,172,207,' + cell.heat + ')' : cell.future ? '#F6F8FA' : '#EAF0F5'
    box(ctx, x, y, 64, CELL_HEIGHT, 9, bg)
    if (cell.isToday || cell.exam) {
      ctx.strokeStyle = cell.isToday ? BLUE : '#E29300'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    const center = x + 32
    const date = Number(cell.key.slice(5, 7)) + '/' + cell.day
    const muted = cell.future ? '#778997' : '#405B70'
    text(date, center, y + 16, 14, cell.isToday ? BLUE : muted, cell.isToday, 'center')
    text(cell.count + ' 题', center, y + 39, 17, cell.count ? INK : muted, true, 'center', 56)
    text(accuracy(cell, results), center, y + 61, 14, cell.count ? INK : muted, false, 'center')
    if (cell.exam) text('★', x + 55, y + 9, 10, '#925800', false, 'center')
  })
  ctx.textAlign = 'left'
  poster.footer(ctx, images[poster.QR], WIDTH, bottom)
}

function generate(canvas, week, results) {
  return poster.generate(canvas, [], images => render(canvas, week, results, images))
}

module.exports = { generate, accuracy }
