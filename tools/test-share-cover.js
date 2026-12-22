// node tools/test-share-cover.js
const assert = require('node:assert/strict')
const path = require('node:path')
const bank = require('../data/questions')
const dims = require('../data/image-dims')
const share = require('../utils/share')
const cover = require('../pkg/pages/quiz/share-cover')

let text, pictures, page
const canvas = {
  getContext: () => ctx,
  createImage() {
    return {
      set src(src) {
        this.srcPath = src
        const size = dims[path.basename(src)]
        if (!size) return this.onerror()
        this.width = size[0]
        this.height = size[1]
        this.onload()
      }
    }
  }
}
const ctx = {
  scale() { text = ''; pictures = [] },
  createLinearGradient: () => ({ addColorStop() {} }),
  beginPath() {}, moveTo() {}, arcTo() {}, closePath() {}, fill() {}, fillRect() {},
  measureText(t) {
    const size = parseFloat(this.font.replace('bold ', ''))
    return { width: Array.from(t).reduce((w, c) => w + (c.charCodeAt(0) < 128 ? .6 : 1) * size, 0) }
  },
  fillText(t, x, y) {
    assert(x >= 0 && x + this.measureText(t).width <= 500 && y > 0 && y < canvas.height / 2, t)
    text += t
  },
  drawImage(img, x, y, w, h) {
    assert(x >= 0 && y > 74 && w > 0 && h > 0 && x + w <= 500 && y + h < canvas.height / 2)
    pictures.push(img.srcPath)
  }
}

for (const q of bank) {
  const img = q.imgs[0] && canvas.createImage()
  if (img) {
    img.onload = () => {}
    img.src = q.imgs[0]
  }
  for (const square of [false, true]) {
    cover.draw(canvas, q, square, img)
    assert.equal(canvas.width, 1000)
    assert.equal(canvas.height, square ? 1000 : 800)
    const label = q.cat + '第 ' + q.num + ' 题' + (q.type === 'multi' ? '多选题' : '单选题')
    const stem = q.stem.replace(/[\^_]\{([^}]+)\}/g, '$1').replace(/_+/g, '')
    assert.equal(text.replace(/\s/g, ''), (label + stem).replace(/\s/g, ''), q.id)
    assert.deepEqual(pictures, q.imgs, '只绘制题干插图，不带 logo 或选项')
  }
}

global.Page = def => { page = def }
const files = []
global.wx = {
  getStorageSync() {},
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844 }),
  createSelectorQuery() {
    return {
      in(owner) { assert.equal(owner, page); return this },
      select(id) { assert.equal(id, '#question-cover'); return this },
      fields() { return this },
      exec(cb) { cb([{ node: canvas }]) }
    }
  },
  canvasToTempFilePath(opts) {
    const i = files.push({ text, pictures, height: opts.destHeight })
    setTimeout(() => opts.success({ tempFilePath: 'wxfile://card-' + i + '.jpg' }), 1)
  }
}
require('../pkg/pages/quiz/quiz')

async function test() {
  const a = bank.find(q => q.imgs.length)
  const b = bank[0]
  page.data.q = a
  page.data.reviewing = true
  const first = page.onShareAppMessage()
  page.data.q = b
  const second = page.onShareTimeline()
  page.data.q = null
  assert.equal(first.imageUrl, share.COVER)
  assert.equal(second.imageUrl, share.TIMELINE_COVER)
  assert.deepEqual(await first.promise, { title: share.TITLE, path: share.quizLink(a.id), imageUrl: 'wxfile://card-1.jpg' })
  assert.deepEqual(await second.promise, { title: share.TITLE, query: 'mode=search&id=' + b.id + '&from=share', imageUrl: 'wxfile://card-2.jpg' })
  assert.deepEqual(files.map(f => f.height), [800, 1000])
  assert.deepEqual(files[0].pictures, a.imgs)
  assert(files[1].text.includes(b.stem.slice(0, 8)))
  page.data.q = b
  wx.canvasToTempFilePath = opts => opts.fail()
  assert.deepEqual(await page.onShareAppMessage().promise, share.message({ path: share.quizLink(b.id) }))
  page.data.finished = true
  assert.equal(page.onShareAppMessage().promise, undefined)
  console.log(bank.length + ' 道题两种封面、上下标、题图、回看切换、独立导出与失败兜底通过')
}
test().catch(err => { console.error(err); process.exitCode = 1 })
