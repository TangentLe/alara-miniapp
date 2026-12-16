// node tools/test-question-poster.js
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const poster = require('../utils/question-poster')
const bank = require('../data/questions')
const dims = require('../data/image-dims')
const { makeOptions } = require('../utils/shuffle')
const wordmark = fs.readFileSync(path.join(__dirname, '../assets/share-wordmark.png'))
const markSize = [wordmark.readUInt32BE(16), wordmark.readUInt32BE(20)]

const canvas = {
  getContext() { return ctx },
  createImage() {
    return {
      set src(src) {
        this.path = src
        assert(fs.existsSync(path.join(__dirname, '..', src)), src)
        const [w, h] = src === '/assets/share-wordmark.png' ? markSize : dims[path.basename(src)] || [1254, 1254]
        this.width = w
        this.height = h
        this.onload()
      }
    }
  }
}
let scale, text, images, logos, footer, qr
const ctx = {
  measureText(s) { return { width: parseFloat(this.font.replace('bold ', '')) * s.length } },
  scale(factor) { scale = factor; text = ''; images = 0; logos = 0; footer = qr = null },
  fillText(s, x, y) {
    assert(x >= 0 && (x + this.measureText(s).width) * scale <= canvas.width + 1, s)
    assert(y > 0 && y * scale < canvas.height, s)
    assert.notEqual(s, 'RT辐射防护刷题')
    text += s
  },
  drawImage(img, x, y, w, h) {
    assert(w > 0 && h > 0)
    if (img.path === '/assets/share-wordmark.png') {
      assert.equal(footer, null)
      assert.equal(h, w * img.height / img.width)
      footer = { x, y, w, h }
      return
    }
    if (img.path === '/assets/quiz-qr.jpg') {
      assert.equal(qr, null)
      qr = { x, y, w, h }
      return
    }
    if (img.path === '/assets/logo.png') {
      assert.deepEqual([x, y, w, h], [480, 26, 32, 32])
      logos++
      return
    }
    images++
  },
  save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, closePath() {},
  moveTo() {}, arcTo() {}, clip() {}, fill() {}, fillRect() {}
}
global.wx = {
  canvasToTempFilePath(o) {
    assert.equal(o.canvas, canvas)
    assert(o.destWidth > 0 && o.destHeight <= 4000)
    o.success({ tempFilePath: 'wxfile://poster.png' })
  },
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844 }),
  getStorageSync: () => '',
  createSelectorQuery: () => ({
    in() { return this }, select() { return this }, fields() { return this },
    exec(cb) { return cb([{ node: canvas }]) }
  })
}

async function test() {
  for (const q of bank) {
    const opts = makeOptions(q)
    const states = {}
    for (const o of opts) states[o.k] = q.ans.includes(o.origin) ? 'right' : 'wrong'
    const data = { q, opts, states, submitted: true, correct: false }
    assert.equal(poster.content({ ...data, submitted: false }), null)
    assert.equal(poster.content({ ...data, correct: true }), null)
    const card = poster.content(data)
    assert.deepEqual(card.right.map(o => o.origin).sort(), q.ans.slice().sort())
    assert.deepEqual(card.wrong, opts.filter(o => !q.ans.includes(o.origin)))
    await poster.generate(canvas, card)
    assert.equal(logos, 1, q.id)
    assert(qr && footer, q.id)
    assert.equal(footer.x, 28)
    assert.equal(footer.y + footer.h / 2, qr.y + qr.h / 2)
    assert(footer.x + footer.w < qr.x && footer.h <= qr.h)
    assert.equal(qr.w, qr.h)
    assert.equal(qr.x + qr.w, 540 - 28)
    assert((qr.y + qr.h + 16) * scale <= canvas.height)
    assert(text.includes(q.cat) && text.includes('第 ' + q.num + ' 题'))
    assert(text.includes('正确答案'))
    assert.equal(text.includes('解析'), !!q.exp, q.id)
    if (q.id === 't-duo-0175') {
      assert(text.includes('剂量（mGy）关联症状/效应备注'))
      assert(text.includes('暂时性脱发') && text.includes('血小板减少'))
      assert(!text.includes('|'))
    }
    assert.equal(images, q.imgs.length + opts.filter(o => o.i).length, q.id)
  }

  const q = bank.find(q => q.type === 'multi' && q.ans.length > 1 && q.exp)
  const opts = makeOptions(q)
  const states = {}
  opts.filter(o => q.ans.includes(o.origin)).forEach(o => { states[o.k] = 'right' })
  const data = { q, opts, submitted: true, selected: [Object.keys(states)[0]], states, correct: false }
  const partial = poster.content(data)
  assert.equal(partial.wrong.length, 0)
  assert.equal(partial.right.length, q.ans.length)
  await poster.generate(canvas, partial)
  assert(!text.includes('错选项'))

  let quiz, task, forwarded, saved, previewed, prompted
  global.Page = p => { quiz = p }
  require('../pkg/pages/quiz/quiz')
  quiz.setData = (patch, cb) => { Object.assign(quiz.data, patch); if (cb) cb() }
  const query = wx.createSelectorQuery()
  query.exec = cb => { task = cb([{ node: canvas }]) }
  wx.createSelectorQuery = () => query
  quiz.setData({ ...data, correct: true })
  quiz.makePoster()
  assert.equal(task, undefined)
  quiz.setData({ reviewing: true, banner: null, selected: Object.keys(states) })
  quiz.makePoster()
  await task
  assert(!text.includes('错选项') && text.includes('解析'))
  assert.equal(quiz.data.posterPath, 'wxfile://poster.png')
  wx.showShareImageMenu = o => { forwarded = o.path }
  wx.saveImageToPhotosAlbum = o => { saved = o.filePath; o.complete() }
  quiz.forwardPoster()
  quiz.savePoster()
  assert.equal(forwarded, quiz.data.posterPath)
  assert.equal(saved, forwarded)
  delete wx.showShareImageMenu
  wx.previewImage = o => { previewed = o.current }
  quiz.forwardPoster()
  assert.equal(previewed, forwarded)
  wx.saveImageToPhotosAlbum = o => { o.fail({ errMsg: 'saveImageToPhotosAlbum:fail auth deny' }); o.complete() }
  wx.showModal = o => { prompted = o.confirmText }
  quiz.savePoster()
  assert.equal(prompted, '去设置')
  quiz.closePoster()
  assert.equal(quiz.data.posterPath, '')
  assert.equal(quiz.data.opts, opts)
  quiz.makePoster()
  quiz.closePoster()
  await task
  assert.equal(quiz.data.posterPath, '', '生成中关闭后不应被旧回调重新打开')
  assert(!quiz.data.makingPoster)
  console.log(bank.length + ' 道题排版、洗牌、图片、漏选、回看、转发和保存权限检查通过')
}

test().catch(err => { console.error(err); process.exitCode = 1 })
