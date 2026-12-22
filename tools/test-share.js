// node tools/test-share.js — 转发 / 分享到朋友圈官方接入
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.join(__dirname, '..')

const memory = {}
const calls = { menus: [], relaunch: [], back: 0, modal: [] }
global.wx = {
  getStorageSync: k => memory[k],
  setStorageSync: (k, v) => { memory[k] = v },
  removeStorageSync: k => { delete memory[k] },
  getWindowInfo: () => ({ windowWidth: 393, windowHeight: 852, statusBarHeight: 47 }),
  getMenuButtonBoundingClientRect: () => ({ left: 294, top: 52, height: 32 }),
  showShareMenu: opts => { calls.menus.push(opts) },
  showToast() {},
  showModal: opts => { calls.modal.push(opts) },
  reLaunch: opts => { calls.relaunch.push(opts.url) },
  navigateBack: () => { calls.back++ }
}
global.getCurrentPages = () => [{}, {}]
const bank = require('../utils/bank')
const share = require('../utils/share')

// ── 1. 分享配置工具 ──
assert.equal(share.COVER, '/assets/share-cover.jpg')
assert.equal(share.TIMELINE_COVER, '/assets/share-timeline.jpg')
assert.deepEqual(share.message(), { title: share.TITLE, path: '/pages/index/index', imageUrl: share.COVER })
assert.deepEqual(share.timeline({ title: '标题', query: 'a=1' }),
  { title: share.TITLE, imageUrl: share.TIMELINE_COVER, query: 'a=1' })
assert.equal('query' in share.timeline(), false, '没有 query 时不返回空 query')
assert.equal(share.quizLink('f1 dx/1'), '/pkg/pages/quiz/quiz?mode=search&id=f1%20dx%2F1&from=share')
assert.equal(share.TITLE, '辐射安全与防护考核')
assert.equal(share.message({ title: '旧标题' }).title, share.TITLE)

// showShareMenu：官方要求 menus 同时包含 shareAppMessage 和 shareTimeline 才显示朋友圈入口
assert.equal(share.showMenu(), true)
assert.deepEqual(calls.menus[0].menus, ['shareAppMessage', 'shareTimeline'])
assert.equal(typeof calls.menus[0].fail, 'function', '低版本不支持时要有 fail 兜底')
assert.equal(share.showMenu(['shareAppMessage']), true)
assert.deepEqual(calls.menus[1].menus, ['shareAppMessage'])
const savedShare = wx.showShareMenu
wx.showShareMenu = undefined
assert.equal(share.showMenu(), false)
wx.showShareMenu = () => { throw new Error('unsupported') }
assert.equal(share.showMenu(), false)
wx.showShareMenu = savedShare

// 单页模式（朋友圈打开，场景值 1154）
wx.getEnterOptionsSync = () => ({ scene: 1154 })
assert.equal(share.isSinglePage(), true)
wx.getEnterOptionsSync = () => ({ scene: 1001 })
assert.equal(share.isSinglePage(), false)
wx.getEnterOptionsSync = undefined
wx.getLaunchOptionsSync = () => ({ scene: 1154 })
assert.equal(share.isSinglePage(), true)
wx.getLaunchOptionsSync = () => { throw new Error('blocked') }
assert.equal(share.isSinglePage(), false)
delete wx.getLaunchOptionsSync

// 分享封面：官方比例 5:4（好友）与 1:1（朋友圈）
function jpegSize(file) {
  const buf = fs.readFileSync(file)
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xFF) break
    const marker = buf[i + 1]
    if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), bytes: buf.length }
    }
    i += 2 + buf.readUInt16BE(i + 2)
  }
  return null
}
const cover = jpegSize(path.join(root, share.COVER))
const timeline = jpegSize(path.join(root, share.TIMELINE_COVER))
assert.deepEqual({ w: cover.w, h: cover.h }, { w: 500, h: 400 })
assert.deepEqual({ w: timeline.w, h: timeline.h }, { w: 500, h: 500 })
assert(cover.bytes < 120 * 1024 && timeline.bytes < 120 * 1024, '分享图不要过大')

// ── 2. 页面 handlers ──
let captured
global.Page = def => { captured = def }
function pageDef(file) {
  captured = null
  require(file)
  assert(captured, file)
  return captured
}

// 首页（index / exam / wrong 共用 home 工厂）
const home = require('../pages/index/home')(0)
assert.equal(home.onShareAppMessage().path, '/pages/index/index')
assert.equal(home.onShareAppMessage().title, share.TITLE)
assert.equal(home.onShareAppMessage().imageUrl, share.COVER)
assert.deepEqual(home.onShareTimeline(), { title: share.TITLE, imageUrl: share.TIMELINE_COVER })
assert.match(fs.readFileSync(path.join(root, 'pages/index/home.js'), 'utf8'), /onShow\(\) \{\s*\n\s*share\.showMenu\(\)/)

// 从任一入口切换到其他主页面，封面和接收人打开的模块都应一致。
const routes = ['/pages/index/index', '/pages/exam/exam', '/pages/wrong/wrong']
const images = new Set()
function entry(initial) {
  const page = require('../pages/index/home')(initial)
  page.setData = patch => Object.assign(page.data, patch)
  return page
}
for (const initial of [0, 1, 2]) {
  const page = entry(initial)
  for (const index of [0, 1, 2]) {
    page.onSelect({ index })
    const friend = page.onShareAppMessage()
    const feed = page.onShareTimeline()
    assert.equal(friend.title, share.TITLE)
    assert.equal(feed.title, share.TITLE)
    assert.equal(friend.path, routes[index])
    const landing = entry(initial)
    landing.onLoad(feed.query ? { tab: feed.query.split('=')[1] } : {})
    assert.equal(landing.data.initial, index)
    assert.equal(landing.data.active, index)
    assert.equal(friend.imageUrl, entry(index).onShareAppMessage().imageUrl)
    assert.equal(feed.imageUrl, entry(index).onShareTimeline().imageUrl)
    for (const [card, h] of [[friend, 400], [feed, 500]]) {
      const file = path.join(root, card.imageUrl)
      const size = jpegSize(file)
      assert.equal(size.h, h)
      assert.equal(size.w, 500)
      assert(size.bytes < 120 * 1024)
      images.add(fs.readFileSync(file).toString('base64'))
    }
  }
}
assert.equal(images.size, 6)
const badLink = entry(1)
badLink.onLoad({ tab: '999' })
assert.equal(badLink.data.active, 1)

// 做题页：分享当前题（query 不能换路径）；返回按钮 / 单页返回兜底；结束页分享首页
const quiz = pageDef('../pkg/pages/quiz/quiz')
quiz.setData = (patch, cb) => { Object.assign(quiz.data, patch); if (cb) cb() }
const question = bank.byId('f1-dx-0001')
quiz.onLoad({ mode: 'search', id: question.id, from: 'share' })
assert.equal(quiz.data.q.id, question.id)
assert.equal(quiz.data.modeName, '题目练习')
assert.equal(quiz.data.fromShare, true)
const msg = quiz.onShareAppMessage()
assert.equal(msg.path, '/pkg/pages/quiz/quiz?mode=search&id=' + question.id + '&from=share')
assert.equal(msg.imageUrl, share.COVER)
assert.equal(msg.title, share.TITLE)
const tl = quiz.onShareTimeline()
assert.equal(tl.query, 'mode=search&id=' + question.id + '&from=share')
assert.equal(tl.imageUrl, share.TIMELINE_COVER)
assert.equal(tl.title, share.TITLE)
// 分享进入时页面栈只有当前页：返回首页；正常栈走 navigateBack
global.getCurrentPages = () => [quiz]
calls.relaunch.length = 0
quiz.back()
assert.deepEqual(calls.relaunch, ['/pages/index/index'])
assert.equal(calls.back, 0)
global.getCurrentPages = () => [{}, quiz]
quiz.back()
assert.equal(calls.back, 1)
// 结束页：分享本轮成绩，落到首页；朋友圈仍是当前页面的 query
quiz.setData({ stat: { right: 1, wrong: 0 }, rate: 100 })
quiz.finish()
const done = quiz.onShareAppMessage()
assert.equal(done.path, '/pages/index/index')
assert.equal(done.title, share.TITLE)
assert.equal(quiz.onShareTimeline().title, share.TITLE)
assert.equal(quiz.onShareTimeline().query, 'mode=search&id=' + question.id + '&from=share')

// 错题列表 / 复习卡 / 设置：可转发、可朋友圈
const wronglist = pageDef('../pkg/pages/wronglist/wronglist')
assert.equal(wronglist.onShareAppMessage().path, '/pkg/pages/wronglist/wronglist')
assert.equal(wronglist.onShareAppMessage().title, share.TITLE)
assert.equal(wronglist.onShareTimeline().title, wronglist.onShareAppMessage().title)
const cards = pageDef('../pkg/pages/cards/cards')
assert.equal(cards.onShareAppMessage().path, '/pkg/pages/cards/cards')
assert.equal(cards.onShareAppMessage().title, share.TITLE)
assert.equal(cards.onShareTimeline().imageUrl, share.timeline({ tab: 2 }).imageUrl)
const setup = pageDef('../pages/setup/setup')
assert.equal(setup.onShareAppMessage().path, '/pages/setup/setup')
assert.equal(setup.onShareTimeline().title, share.TITLE)
// 模拟作答页与成绩页：只转发，不开放朋友圈（避免把不可复用的状态页发出去）
const paper = pageDef('../pkg/pages/paper/paper')
assert.equal(paper.onShareAppMessage().path, '/pages/exam/exam')
assert.equal(paper.onShareTimeline, undefined)
const result = pageDef('../pkg/pages/result/result')
assert.equal(result.onShareTimeline, undefined)
assert.equal(result.onShareAppMessage({}).path, '/pages/index/index')
assert.equal(result.onShareAppMessage({}).title, share.TITLE)
assert.equal(result.onShareAppMessage.call({ data: { loaded: true, totalCount: 50, score: 104 } }).path, '/pages/index/index')
assert.equal(result.onShareAppMessage.call({ data: { loaded: true, totalCount: 50, score: 104 } }).title, share.TITLE)

// 所有页面都在显示时开启菜单，且朋友圈只在支持页面启用
const sources = {
  'pages/index/home.js': 'both',
  'pkg/pages/quiz/quiz.js': 'both',
  'pkg/pages/wronglist/wronglist.js': 'both',
  'pkg/pages/cards/cards.js': 'both',
  'pages/setup/setup.js': 'both',
  'pkg/pages/paper/paper.js': 'message',
  'pkg/pages/result/result.js': 'message'
}
for (const [file, kind] of Object.entries(sources)) {
  const text = fs.readFileSync(path.join(root, file), 'utf8')
  assert.match(text, /share\.showMenu\(/, file + ' 需要 showShareMenu')
  assert.match(text, /onShareAppMessage\s*\(/, file + ' 需要 onShareAppMessage')
  if (kind === 'both') {
    assert.match(text, /onShareTimeline\s*\(/, file + ' 需要 onShareTimeline')
    assert.match(text, /share\.showMenu\(\)/, file + ' 应同时开启转发和朋友圈入口')
  } else {
    assert.doesNotMatch(text, /onShareTimeline\s*\(/, file + ' 不应开放朋友圈')
    assert.match(text, /share\.showMenu\(\['shareAppMessage'\]\)/, file + ' 只开启转发入口')
  }
}

// ── 3. 不添加页面内分享按钮：只使用右上角菜单 ──
assert.equal(fs.existsSync(path.join(root, 'components/share-entry')), false)
const shelfWxml = fs.readFileSync(path.join(root, 'pages/index/shelf.wxml'), 'utf8')
assert.doesNotMatch(shelfWxml, /share-entry|转发给朋友|分享到朋友圈/)
for (const json of ['pages/index/index.json', 'pages/exam/exam.json', 'pages/wrong/wrong.json']) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, json), 'utf8'))
  assert.equal(cfg.usingComponents['share-entry'], undefined)
}
const setupWxml = fs.readFileSync(path.join(root, 'pages/setup/setup.wxml'), 'utf8')
assert.doesNotMatch(setupWxml, /转发给朋友|分享到朋友圈|open-type="share"/)
for (const file of Object.keys(sources)) {
  assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /open-type="share"/, file + ' 不放页面内分享按钮')
}
assert.match(fs.readFileSync(path.join(root, 'pkg/pages/quiz/quiz.wxml'), 'utf8'), /fromShare \? '返回首页'/)
assert.match(fs.readFileSync(path.join(root, 'pkg/pages/quiz/quiz.wxml'), 'utf8'), /fromShare: false|fromShare/)
assert.match(fs.readFileSync(path.join(root, 'docs/Design.md'), 'utf8'), /5\.6 转发与分享到朋友圈/)

console.log('转发 / 朋友圈：官方菜单启用、5:4 与 1:1 分享图、当前题与三页独立封面、单页返回兜底，且不放置页面内分享按钮通过')
