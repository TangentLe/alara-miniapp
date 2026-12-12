const poster = require('./poster')
const { WIDTH, LEFT, INNER, BLUE, INK, font, box } = poster

const COL = 70
const ROW = 82
const GRID_TOP = 144

function accuracy(cell, results) {
  const row = results[cell.key]
  if (!cell.count || cell.future || !row || row.count !== cell.count) return '—'
  return Math.round(row.right * 100 / cell.count) + '%'
}

function render(canvas, hm, results, images) {
  // 保留全部自然周。超长日历分栏排在同一张图上，避免把一整年压成细长条。
  const columns = Math.ceil(hm.weeks / 24)
  const rows = Math.ceil(hm.weeks / columns)
  const width = WIDTH * columns
  const bottom = GRID_TOP + ROW * rows
  // 分栏后整图会缩小，同步放大页脚以保留二维码细节。
  const footerScale = Math.sqrt(columns)
  const ctx = poster.setup(canvas, width, bottom + 36 + Math.ceil(poster.FOOTER_HEIGHT * footerScale))
  function text(value, x, y, size, color, bold = false, align = 'left', maxWidth) {
    ctx.font = font(size, bold)
    ctx.fillStyle = color
    ctx.textAlign = align
    if (maxWidth) ctx.fillText(value, x, y, maxWidth)
    else ctx.fillText(value, x, y)
  }
  const start = hm.cells.find(c => !c.empty).key
  const end = hm.cells[hm.cells.length - 1].key
  const total = hm.cells.reduce((n, c) => n + (c.count || 0), 0)
  text('刷题日历', LEFT, 38, 26, INK, true)
  text('累计 ' + total + ' 题', LEFT + 120, 40, 17, BLUE, true)
  text(start + '  —  ' + end, LEFT, 78, 15, '#586F81')
  text('日期  /  刷题量  /  正确率', width - LEFT, 78, 15, '#586F81', false, 'right')
  poster.logo(ctx, images[poster.LOGO], width - LEFT - 32, 22)
  ctx.fillStyle = '#D9E4EB'
  ctx.fillRect(LEFT, 101, width - 2 * LEFT, 1)

  for (let col = 0; col < columns; col++) {
    hm.weekLabel.forEach((day, i) => {
      text(day, col * WIDTH + LEFT + i * COL + 32, 123, 15, '#405B70', true, 'center')
    })
  }
  hm.cells.forEach((cell, i) => {
    if (cell.empty) return
    const week = Math.floor(i / 7)
    const x = LEFT + Math.floor(week / rows) * WIDTH + (i % 7) * COL
    const y = GRID_TOP + (week % rows) * ROW
    const bg = cell.count ? 'rgba(116,172,207,' + cell.heat + ')' : cell.future ? '#F6F8FA' : '#EAF0F5'
    box(ctx, x, y, 64, 76, 9, bg)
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
  text('蓝框为今天，★ 为考试日。未刷题或记录不全时，正确率显示为 —', LEFT, bottom + 16, 14, '#586F81', false, 'left', INNER)
  ctx.save()
  ctx.translate(0, bottom + 36)
  ctx.scale(footerScale, footerScale)
  poster.footer(ctx, images[poster.QR], width / footerScale, 0)
  ctx.restore()
}

function generate(canvas, hm, results) {
  return poster.generate(canvas, [], images => render(canvas, hm, results, images))
}

module.exports = { generate, accuracy }
