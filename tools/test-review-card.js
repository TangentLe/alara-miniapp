const assert = require('node:assert/strict')
const bank = require('../utils/bank')
const { eligible } = require('../utils/review-card')
const sample = { cat: '基础知识', imgs: [], opts: [{ t: '一'.repeat(29) }, { t: '二' }] }
assert(eligible(sample))
assert(!eligible({ ...sample, opts: sample.opts.concat({ t: '三' }) }))
assert(!eligible({ ...sample, cat: '图片题' }))
assert(!eligible({ ...sample, imgs: ['image.jpg'] }))
assert(!eligible({ ...sample, opts: [{ t: '一', i: 'image.jpg' }] }))
assert(eligible({ ...sample, opts: [{ t: 'H_{T}' + '字'.repeat(28) }] }))

const qs = bank.all()
const wrong = Object.fromEntries(qs.map((q, i) => [q.id, { c: i + 1, last: i }]))
const eligibleQuestions = qs.filter(eligible)
assert(eligibleQuestions.some(q => q.type === 'single'))
assert(eligibleQuestions.some(q => q.type === 'multi'))
assert(eligibleQuestions.length < qs.length)
const store = require('../utils/store')
store.getWrong = () => wrong
let def, url
global.Page = x => { def = x }
global.wx = {
  getStorageSync: () => null,
  navigateTo: opts => { url = opts.url }
}
require('../pkg/pages/cards/cards')
const page = { ...def, data: {...def.data}, setData(patch) { Object.assign(this.data, patch) } }
page.onLoad({})
assert.equal(page.data.total, eligibleQuestions.length)
for (let i = 0; i < page.data.total; i++) {
  page.render(i)
  const card = page.data.current
  const q = bank.byId(card.id)
  assert(eligible(q))
  assert.equal(card.stem, q.stem)
  assert.deepEqual(card.answers.map(o => o.text), q.opts.filter(o => q.ans.includes(o.k)).map(o => o.t))
  page.onFlip()
  assert(page.data.flipped)
}
const excluded = qs.find(q => !eligible(q))
page.onLoad({ id: excluded.id })
assert.equal(page.data.current, null)
assert.equal(page.data.empty, true)
require('../pkg/pages/wronglist/wronglist')
def.onRow({currentTarget:{dataset:{id:excluded.id}}})
assert.equal(url, '/pkg/pages/quiz/quiz?mode=search&from=wronglist&id=' + excluded.id)
def.onRow({currentTarget:{dataset:{id:eligibleQuestions[0].id}}})
assert.equal(url, '/pkg/pages/cards/cards?id=' + eligibleQuestions[0].id)
console.log('复习卡筛选、30 字边界、正反面内容、单卡和错题入口通过：' + eligibleQuestions.length + ' 道')
