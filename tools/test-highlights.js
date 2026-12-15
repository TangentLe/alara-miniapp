// node tools/test-highlights.js
const assert = require('node:assert/strict')
const bank = require('../utils/bank')
const highlights = require('../pkg/pages/quiz/highlights')
const { parse } = require('../components/iso-text/iso.wxs')

for (const [id, mark] of Object.entries(highlights)) {
  const q = bank.byId(id)
  const words = Array.isArray(mark) ? mark : [mark]
  assert(q && words.length && words.every(word => word && q.stem.includes(word)), id)
  assert(q.cat !== '图片题' && !q.imgs.length && !q.opts.some(o => o.i), id)
  const parts = parse(q.stem, mark)
  assert.deepEqual(parts.filter(p => p.t === 'highlight').map(p => p.v), words, id)
  assert.deepEqual(parts.map(p => p.v).join(''), parse(q.stem).map(p => p.v).join(''), id)
}
const repeated = bank.byId('f1-dx-0075').stem
assert.equal(parse(repeated, '缺点')[0].v, repeated.slice(0, repeated.lastIndexOf('缺点')))
assert.deepEqual(parse('^{60}_{27}Co 的半衰期', '半衰期')[0], { t: 'stack', sup: '60', sub: '27' })

const memory = {}
global.wx = {
  getStorageSync: k => memory[k],
  setStorageSync: (k, v) => { memory[k] = v },
  getWindowInfo: () => ({ windowWidth: 393, windowHeight: 852, statusBarHeight: 47 })
}
let quiz
global.Page = page => {
  quiz = page
  quiz.setData = (data, cb) => { Object.assign(quiz.data, data); if (cb) cb() }
}
require('../pkg/pages/quiz/quiz')
const single = 'f1-dx-0051'
const multi = 'f3-duo-0102'
const choose = correct => {
  const { q, opts } = quiz.data
  const option = opts.find(o => q.ans.includes(o.origin) === correct)
  quiz.onChoose({ detail: { k: option.k } })
}

// 两种普通刷题首次答错就提示，收藏刷题不显示。
for (const mode of ['order', 'random', 'fav']) {
  memory.qz_wrong = {}
  quiz.setData({ mode, queue: [single, multi], total: 2 })
  quiz.load(0, null, true)
  assert.equal(quiz.data.banner, null)
  choose(false)
  assert.equal(quiz.data.banner.type, 'bad')
  assert.equal(quiz.data.banner.highlight, mode === 'fav' ? '' : '职业')
  quiz.load(1, null, true)
  choose(true)
  assert.equal(quiz.data.banner, null)
  quiz.onConfirm()
  assert.equal(quiz.data.banner.highlight, mode === 'fav' ? '' : '近距离')
  quiz.load(0, null, true)
  choose(true)
  assert.equal(quiz.data.banner.type, 'ok')
  assert(!quiz.data.banner.highlight)
}
quiz.setData({ mode: 'order', queue: ['f2-dx-0020', 'f2-dx-0090'], total: 2 })
for (const [i, expected] of [['转入', '所在地'], ['特别重大', '重大']].entries()) {
  quiz.load(i, null, true)
  choose(false)
  const { q, banner } = quiz.data
  const parts = parse(q.stem, banner.highlight)
  assert.deepEqual(parts.filter(p => p.t === 'highlight').map(p => p.v), expected)
  assert.equal(banner.exp, q.exp)
}
const store = require('../utils/store')
memory.qz_wrong = {}
for (const id of [single, multi, 'f3-dx-0071', 'f3-dx-0072', 't-dx-0045']) store.addWrong(id, 'exam')
quiz.onLoad({ mode: 'wrong' })
assert.equal(quiz.data.q.id, single)
assert.equal(quiz.data.banner, null)
choose(false)
assert.equal(quiz.data.banner.highlight, '职业')
assert.equal(quiz.data.banner.exp, bank.byId(single).exp)
quiz.restart()
assert.equal(quiz.data.banner, null)
choose(true)
assert.equal(quiz.data.banner.type, 'ok')
assert(!quiz.data.banner.highlight)
quiz.next()
assert.equal(quiz.data.q.id, multi)
choose(true) // 只勾选一个正确选项，确认后才判漏选
assert.equal(quiz.data.banner, null)
quiz.onConfirm()
assert.equal(quiz.data.banner.highlight, '近距离')
for (let i = 2; i < quiz.data.total; i++) {
  quiz.next()
  assert.equal(quiz.data.banner, null)
  choose(false)
  assert(!quiz.data.banner.highlight)
}
quiz.onUnload()
console.log(Object.keys(highlights).length + ' 道题的标记、顺序和随机刷题、错题重做、重复词、漏选、换题清除及排除项通过')
