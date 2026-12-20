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
    // 分享图还要叠加题量和正确率，略微淡化同一套日间色阶。
    const bg = cell.count ? 'rgba(' + cell.light + ',.68)' : '#EAF0F5'
    box(ctx, x, y, 64, CELL_HEIGHT, 9, bg)
    if (cell.isToday || cell.exam) {
      ctx.strokeStyle = cell.isToday ? BLUE : '#E29300'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    const center = x + 32
    const date = i === 0 ? Number(cell.key.slice(5, 7)) + ' / ' + cell.day : String(cell.day)
    const hasPractice = cell.count > 0
    const dateY = y + (hasPractice ? 16 : CELL_HEIGHT / 2)
    text(date, center, dateY, hasPractice ? 14 : 17, cell.isToday ? BLUE : muted, cell.isToday, 'center')
    if (hasPractice) {
      text(cell.count + ' 题', center, y + 39, 17, INK, true, 'center', 56)
      const rate = accuracy(cell, results)
      if (rate) {
        const color = parseInt(rate, 10) > 75 ? '#245D54' : INK
        text(rate, center, y + 61, 14, color, false, 'center')
      }
    }
    if (cell.exam) text('★', x + 55, y + 9, 10, '#925800', false, 'center')
  })
  ctx.textAlign = 'left'
  poster.footer(ctx, images, bottom)
}

function generate(canvas, calendar, results) {
  return poster.generate(canvas, [], images => render(canvas, calendar, results, images))
}

module.exports = { generate, accuracy }
