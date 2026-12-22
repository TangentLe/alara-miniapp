const { font, box, setup, loadImage, INK, BLUE } = require('../../../utils/poster')
const { lines } = require('../../../utils/question-poster')

const WIDTH = 500
const PAD = 28

// 版面只接收题干信息。复用长图的上下标排版，长题逐级缩小，保留完整题意。
function draw(canvas, q, square, figure) {
  const height = square ? 500 : 400
  const ctx = setup(canvas, WIDTH, height)
  const band = ctx.createLinearGradient(0, 0, WIDTH, 74)
  band.addColorStop(0, '#092E58')
  band.addColorStop(1, '#007DA4')
  ctx.fillStyle = band
  ctx.fillRect(0, 0, WIDTH, 74)
  function label(t, x, y, size, color, bold) {
    ctx.fillStyle = color
    ctx.font = font(size, bold)
    ctx.fillText(t, x, y)
  }
  label(q.cat, PAD, 37, 24, '#FFFFFF', true)
  label('第 ' + q.num + ' 题', PAD + 115, 37, 20, '#CBE7FA')
  const multi = q.type === 'multi'
  box(ctx, 390, 18, 82, 38, 12, multi ? '#FFE4A0' : '#C8F3F0')
  label(multi ? '多选题' : '单选题', 401, 37, 20, '#10375C', true)

  const top = 91
  const room = height - 24 - top
  const width = WIDTH - PAD * 2
  const stem = q.stem.replace(/\s+/g, ' ').trim()
  let rows, size, spacing
  for (size = 34; size >= 10; size--) {
    spacing = Math.round(size * 1.42)
    rows = lines(ctx, stem, size, width - size, true)
    if (rows.length * spacing > room * (figure ? .55 : 1)) continue
    // 移动换行点，避免末行只有一条填空线或一个字。
    if (rows.length > 1 && rows[rows.length - 1].filter(run => /[^_\s]/.test(run.text)).length < 2) {
      const balanced = lines(ctx, stem, size, width - size * 3, true)
      if (balanced.length === rows.length) rows = balanced
      else if (size > 10) continue
    }
    break
  }
  if (size < 10) throw new Error('题干超出分享卡片容量')
  const textHeight = rows.length * spacing
  const scale = figure ? Math.min(width / figure.width, (room - textHeight - 14) / figure.height) : 0
  const imageHeight = figure ? figure.height * scale : 0
  let y = top + (room - textHeight - (figure ? imageHeight + 14 : 0)) / 2
  for (const row of rows) {
    for (const run of row) {
      ctx.font = run.face
      ctx.fillStyle = INK
      const cy = y + spacing / 2 + run.dy
      if (/^_+$/.test(run.text)) {
        ctx.fillStyle = BLUE
        ctx.fillRect(PAD + run.x, cy + size * .42, ctx.measureText(run.text).width, 2)
      } else {
        ctx.fillText(run.text, PAD + run.x, cy)
      }
    }
    y += spacing
  }
  if (figure) {
    const w = figure.width * scale
    ctx.drawImage(figure, (WIDTH - w) / 2, y + 14, w, imageHeight)
  }
}

function canvasFor(page) {
  return new Promise((resolve, reject) => {
    wx.createSelectorQuery().in(page).select('#question-cover').fields({ node: true }).exec(res => {
      const canvas = res && res[0] && res[0].node
      if (canvas) resolve(canvas)
      else reject(new Error('题干画布不可用'))
    })
  })
}

async function generate(page, q, square) {
  const canvas = await canvasFor(page)
  const figure = q.image ? await loadImage(canvas, q.image) : null
  draw(canvas, q, square, figure)
  return new Promise((resolve, reject) => wx.canvasToTempFilePath({
    canvas, fileType: 'jpg', quality: .91,
    width: canvas.width, height: canvas.height,
    destWidth: canvas.width, destHeight: canvas.height,
    success: result => resolve(result.tempFilePath), fail: reject
  }))
}

// 只在用户发起分享时绘制。按点击时的题目截取数据，防止自动切题后封面与链接错位。
// 同一页面的两种尺寸串行导出。超时或旧客户端直接使用同步返回的默认封面。
function attach(page, q, card, square) {
  if (!q.stem || !wx.createSelectorQuery || !wx.canvasToTempFilePath) return card
  const snapshot = { cat: q.cat, num: q.num, type: q.type, stem: q.stem, image: q.imgs && q.imgs[0] }
  const task = (page._shareDrawing || Promise.resolve())
    .then(() => generate(page, snapshot, square))
    .then(imageUrl => imageUrl ? { ...card, imageUrl } : card, () => card)
  page._shareDrawing = task
  return { ...card, promise: task }
}

module.exports = { draw, attach }
