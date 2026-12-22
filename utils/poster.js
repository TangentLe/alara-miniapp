const LOGO = '/assets/logo.png'
const QR = '/assets/quiz-qr.jpg'
const WORDMARK = '/assets/share-wordmark.png'
const WIDTH = 540
const LEFT = 28
const INNER = WIDTH - LEFT * 2
const INK = '#162F42'
const BLUE = '#00568E'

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

function setup(canvas, width, height) {
  const scale = Math.min(2, 4000 / Math.max(width, height), Math.sqrt(8000000 / (width * height)))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.ceil(height * scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, width + 1, height + 1)
  return ctx
}

function logo(ctx, image, x, y) {
  ctx.save()
  box(ctx, x, y, 32, 32, 9, '#FFFFFF')
  ctx.clip()
  ctx.drawImage(image, x, y, 32, 32)
  ctx.restore()
}

const FOOTER_HEIGHT = 132

function footer(ctx, images, y) {
  // 二维码原图贴边，四周保留白色净空。
  const size = 74
  ctx.fillStyle = '#D9E4EB'
  ctx.fillRect(LEFT, y + 18, INNER, 1)
  const wordmark = images[WORDMARK]
  const width = 117
  const height = width * wordmark.height / wordmark.width
  const top = y + 36
  ctx.drawImage(wordmark, LEFT, top + (size - height) / 2, width, height)
  ctx.drawImage(images[QR], WIDTH - LEFT - size, top, size, size)
}

async function generate(canvas, sources, render) {
  const images = {}
  await Promise.all([...new Set([LOGO, QR, WORDMARK, ...sources])].map(async src => {
    images[src] = await loadImage(canvas, src)
  }))
  render(images)
  return new Promise((resolve, reject) => wx.canvasToTempFilePath({
    canvas, fileType: 'png', width: canvas.width, height: canvas.height,
    destWidth: canvas.width, destHeight: canvas.height,
    success: result => resolve(result.tempFilePath), fail: reject
  }))
}

module.exports = { WIDTH, LEFT, INNER, INK, BLUE, LOGO, FOOTER_HEIGHT, font, box, setup, logo, footer, loadImage, generate }
