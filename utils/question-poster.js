const angles = require('./symbol-angles')
const SYMBOL = '/assets/radiation-symbol.png'
const poster = require('./poster')
const explanationTable = require('./explanation-table')
const { WIDTH, LEFT, INNER, INK, BLUE, font, box } = poster

// 只取已经判过的展示选项。回看时 banner 为空，解析仍从该题快照中读取。
function content({ q, opts, states, submitted, correct, reviewing, finished }) {
  if (!q || finished || !submitted || (!reviewing && correct)) return null
  return {
    q,
    wrong: opts.filter(o => states[o.k] === 'wrong'),
    right: opts.filter(o => states[o.k] === 'right')
  }
}

// 把核素的上下标排在同一列，数值、英文缩写和填空线尽量不在中间断开。
function lines(ctx, text, size, width, bold) {
  const chunks = text.match(/(?:[\^_]\{[^}]+\}){1,2}|\n|[A-Za-z0-9.]+|_+|./g) || []
  const rows = [[]]
  let x = 0
  for (const chunk of chunks) {
    if (chunk === '\n') {
      rows.push([])
      x = 0
      continue
    }
    const script = /^[\^_]\{/.test(chunk)
    const face = font(script ? Math.round(size * .65) : size, bold)
    ctx.font = face
    const parts = script ? chunk.match(/[\^_]\{[^}]+\}/g) : [chunk]
    const runs = parts.map(part => ({
      text: script ? part.slice(2, -1) : part,
      dy: script ? (part[0] === '^' ? -.32 : .28) * size : 0
    }))
    const advance = Math.max(...runs.map(run => ctx.measureText(run.text).width))
    if (x && x + advance > width && !/^[，。；：？！、）】”]/.test(chunk)) {
      rows.push([])
      x = 0
    }
    if (!x && chunk === ' ') continue
    runs.forEach(run => rows[rows.length - 1].push({ ...run, x, face }))
    x += advance
  }
  return rows
}

// 先测量整张图，再一次性设置画布大小。高度与设备方向、页面滚动位置无关。
function render(canvas, card, images) {
  const { q, wrong, right } = card
  const ctx = canvas.getContext('2d')
  const draw = []
  let y = 26
  function rect(x, top, w, h, radius, color) {
    draw.push(() => box(ctx, x, top, w, h, radius, color))
  }
  function label(text, x, cy, color, size, bold = false) {
    draw.push(() => {
      ctx.font = font(size, bold)
      ctx.fillStyle = color
      ctx.fillText(text, x, cy)
    })
  }
  function paragraph(text, x, width, size, spacing, bold = false) {
    for (const row of lines(ctx, text, size, width, bold)) {
      const cy = y + spacing / 2
      draw.push(() => {
        ctx.fillStyle = INK
        for (const run of row) {
          ctx.font = run.face
          ctx.fillText(run.text, x + run.x, cy + run.dy)
        }
      })
      y += row.length ? spacing : spacing / 2
    }
  }
  function tableRows(rows) {
    const widths = [128, 150, INNER - 278]
    y += 10
    rows.forEach((row, i) => {
      const cells = row.map((cell, j) => lines(ctx, cell, 16, widths[j] - 22, !i))
      const height = Math.max(...cells.map(cell => cell.length)) * 23 + 16
      const top = y
      let left = LEFT
      rect(LEFT, top, INNER, height, 0, i === 0 ? '#E4F0F8' : i % 2 ? '#F2F6F9' : '#FEFEFE')
      cells.forEach((cell, j) => {
        if (j) rect(left, top, 1, height, 0, '#D9E4EB')
        const x = left + 8
        cell.forEach((runs, line) => {
          const cy = top + 19 + line * 23
          for (const run of runs) label(run.text, x + run.x, cy, i ? INK : BLUE, 16, !i)
        })
        left += widths[j]
      })
      y += height
    })
  }
  function figure(src, x, width, maxHeight) {
    const img = images[angles[src] ? SYMBOL : src]
    const ratio = Math.min(width / img.width, maxHeight / img.height)
    const w = img.width * ratio
    const h = img.height * ratio
    const cy = y + h / 2
    draw.push(() => {
      ctx.save()
      ctx.translate(x + width / 2, cy)
      if (angles[src]) ctx.rotate(parseInt(angles[src], 10) * Math.PI / 180)
      ctx.drawImage(img, -w / 2, -h / 2, w, h)
      ctx.restore()
    })
    y += h
  }
  function chip(text, x, bg, fg) {
    ctx.font = font(16, false)
    const w = Math.ceil(ctx.measureText(text).width) + 22
    rect(x, y, w, 32, 8, bg)
    label(text, x + 11, y + 16, fg, 16)
    return x + w + 10
  }
  function options(items, title, color, bg) {
    if (!items.length) return
    y += 22
    label(title, LEFT, y + 10, color, 17, true)
    y += 32
    for (const o of items) {
      const top = y
      const index = draw.length
      y += 12
      if (o.i) figure(o.i, LEFT + 50, INNER - 68, 152)
      if (o.t && o.i) y += 8
      if (o.t) paragraph(o.t, LEFT + 50, INNER - 76, 19, 30)
      const height = y - top + 12
      draw.splice(index, 0, () => {
        box(ctx, LEFT, top, INNER, height, 13, bg)
        ctx.save()
        ctx.clip()
        ctx.fillStyle = color
        ctx.fillRect(LEFT, top, 4, height)
        ctx.restore()
      })
      label(o.k, LEFT + 18, top + 27, color, 19, true)
      y += 20
    }
    y -= 8
  }
  const multi = q.type === 'multi'
  const typeX = chip(q.cat, LEFT, '#EAF0F5', '#405B70')
  const numberX = chip(multi ? '多选' : '单选', typeX, multi ? '#FFF1D6' : '#E4F0F8', multi ? '#925800' : BLUE)
  label('第 ' + q.num + ' 题', numberX + 3, y + 16, '#586F81', 16)
  const logoY = y
  draw.push(() => poster.logo(ctx, images[poster.LOGO], WIDTH - LEFT - 32, logoY))
  y += 52
  paragraph(q.stem, LEFT, INNER - 14, 22, 35, true)
  for (const src of q.imgs || []) {
    y += 14
    figure(src, LEFT, INNER, 320)
  }
  options(wrong, '错选项', '#B81C22', '#FBECEB')
  options(right, '正确答案', '#2D7064', '#E5F3EE')
  if (q.exp) {
    y += 14
    rect(LEFT, y, INNER, 1, 0, '#D9E4EB')
    label('解析', LEFT, y + 30, BLUE, 17, true)
    y += 49
    const table = explanationTable(q.exp)
    paragraph(table ? table.intro : q.exp, LEFT, INNER - 12, 18, 29)
    if (table) tableRows(table.rows)
  }
  poster.setup(canvas, WIDTH, Math.ceil(y) + poster.FOOTER_HEIGHT)
  draw.forEach(paint => paint())
  poster.footer(ctx, images, Math.ceil(y))
}

function generate(canvas, card) {
  const optionImages = card.wrong.concat(card.right).map(o => o.i).filter(Boolean)
  const sources = [...(card.q.imgs || []), ...optionImages].map(src => angles[src] ? SYMBOL : src)
  return poster.generate(canvas, sources, images => render(canvas, card, images))
}

module.exports = { content, generate, lines }
