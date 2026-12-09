// 题库访问层：加载、索引、组卷、出题队列
const questions = require('../data/questions.js')

const CATS = ['基础知识', '法律法规', '专业实务', '图片题']

const TOTAL = questions.length
const BY_ID = {}
const BY_CAT = { 基础知识: [], 法律法规: [], 专业实务: [], 图片题: [] }

questions.forEach(q => {
  BY_ID[q.id] = q
  if (BY_CAT[q.cat]) BY_CAT[q.cat].push(q)
})

// 组卷配额（见 Design.md 7.3）
const PAPER = [
  { cat: '图片题', type: 'single', n: 8 },
  { cat: '基础知识', type: 'single', n: 10 },
  { cat: '法律法规', type: 'single', n: 10 },
  { cat: '专业实务', type: 'single', n: 12 },
  { cat: '图片题', type: 'multi', n: 2 },
  { cat: '基础知识', type: 'multi', n: 3 },
  { cat: '法律法规', type: 'multi', n: 3 },
  { cat: '专业实务', type: 'multi', n: 2 }
]

function shuffle(arr) {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = a[i]; a[i] = a[j]; a[j] = t
  }
  return a
}

function byId(id) { return BY_ID[id] || null }

function pool(cat, type) {
  return questions.filter(q => q.cat === cat && q.type === type)
}

function counts() {
  const c = {}
  CATS.forEach(cat => {
    c[cat] = { total: BY_CAT[cat].length }
    BY_CAT[cat].forEach(q => {
      const k = cat + '_' + q.type
      c[k] = (c[k] || 0) + 1
    })
  })
  return c
}

/** 生成一套 50 题的卷子 */
function makePaper() {
  const picked = []
  const used = {}
  PAPER.forEach(rule => {
    const p = shuffle(pool(rule.cat, rule.type)).filter(q => !used[q.id])
    p.slice(0, rule.n).forEach(q => { used[q.id] = 1; picked.push(q.id) })
  })
  return picked
}

/** 刷题队列
 * mode: 'order' 顺序 | 'random' 随机 | 'wrong' 错题重做
 */
function buildQueue(mode, ids) {
  if (mode === 'wrong') {
    return (ids && ids.length) ? ids.slice() : Object.keys(require('./store').getWrong())
  }
  if (mode === 'random') {
    return shuffle(questions.map(q => q.id))
  }
  return questions.map(q => q.id) // order
}

module.exports = {
  CATS, TOTAL, PAPER,
  all: () => questions,
  byId, pool, counts, shuffle,
  makePaper, buildQueue,
  byCat: cat => BY_CAT[cat] || []
}
