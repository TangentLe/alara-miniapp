const angles = require('./symbol-angles')
const SYMBOL = '/assets/radiation-symbol.png'
const LOGO = '/assets/logo.png'
const QR = '/assets/quiz-qr.jpg'
const WIDTH = 540
const LEFT = 28
const INNER = WIDTH - LEFT * 2
const INK = '#162F42'
const BLUE = '#00568E'

// 只取已经判过的展示选项。回看时 banner 为空，解析仍从该题快照中读取。
function content({ q, opts, states, submitted, correct, reviewing, finished }) {
  if (!q || finished || !submitted || (!reviewing && correct)) return null
  return {
    q,
    wrong: opts.filter(o => states[o.k] === 'wrong'),
    right: opts.filter(o => states[o.k] === 'right')
  }
}

function loadImage(canvas, src) {
  return new Promise((resolve, reject) => {
    const img = canvas.createImage()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('题图加载失败'))
    img.src = src
  })
}

function font(size, bold) {
  return (bold ? 'bold ' : '') + size + 'px sans-serif'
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

function box(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
  ctx.fill()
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
  const logoSize = 32
  const logoX = WIDTH - LEFT - logoSize
  const logoY = y
  draw.push(() => {
    ctx.save()
    box(ctx, logoX, logoY, logoSize, logoSize, 9, '#FFFFFF')
    ctx.clip()
    ctx.drawImage(images[LOGO], logoX, logoY, logoSize, logoSize)
    ctx.restore()
  })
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
    paragraph(q.exp, LEFT, INNER - 12, 18, 29)
  }
  // 二维码原图贴边，四周保留白色净空，避免分隔线干扰识别。
  const qrSize = 74
  const qrTop = Math.ceil(y + 36)
  rect(LEFT, qrTop - 18, INNER, 1, 0, '#D9E4EB')
  label('RT辐射防护刷题', LEFT, qrTop + qrSize / 2, BLUE, 18, true)
  draw.push(() => ctx.drawImage(images[QR], WIDTH - LEFT - qrSize, qrTop, qrSize, qrSize))
  const height = qrTop + qrSize + 22
  const scale = Math.min(2, 4000 / height)
  canvas.width = Math.round(WIDTH * scale)
  canvas.height = Math.ceil(height * scale)
  ctx.scale(scale, scale)
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, WIDTH, height + 1)
  draw.forEach(paint => paint())
}

async function generate(canvas, card) {
  const optionImages = card.wrong.concat(card.right).map(o => o.i).filter(Boolean)
  const sources = [LOGO, QR, ...(card.q.imgs || []), ...optionImages]
  const images = {}
  await Promise.all([...new Set(sources.map(src => angles[src] ? SYMBOL : src))].map(async src => {
    images[src] = await loadImage(canvas, src)
  }))
  render(canvas, card, images)
  return new Promise((resolve, reject) => wx.canvasToTempFilePath({
    canvas, fileType: 'png', width: canvas.width, height: canvas.height,
    destWidth: canvas.width, destHeight: canvas.height,
    success: result => resolve(result.tempFilePath), fail: reject
  }))
}

module.exports = { content, generate }
