// node tools/test-shelf.js
const assert = require('node:assert/strict')
const bank = require('../utils/bank')
const store = require('../utils/store')
const { K } = store
const backup = require('../utils/backup')
const sample = bank.byId('f2-dx-0065')
const memory = {
  [K.exam]: '2027-02-21',
  [K.fav]: { [sample.id]: Date.now() },
  [K.wrong]: { [sample.id]: { c: 3, last: Date.now() } },
  [K.history]: [{ date: '2026-12-13 09:30', score: 104 }]
}
let url, picker, confirm, file, previous, quiz
global.wx = {
  getRandomValues: ({length, success}) => success({randomValues: new ArrayBuffer(length)}),
  getStorageSync: key => memory[key],
  setStorageSync: (key, value) => { memory[key] = value },
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, statusBarHeight: 47 }),
  getMenuButtonBoundingClientRect: () => ({ left: 294, top: 52, height: 32 }),
  navigateTo: options => { url = options.url },
  navigateBack: () => { previous = true },
  chooseMessageFile: options => { picker = options.success },
  getFileSystemManager: () => ({ readFileSync: () => file }),
  showModal: options => { confirm = options.success },
  showToast() {}
}
function attach(page) {
  page.setData = (patch, done) => { Object.assign(page.data, patch); if (done) done() }
  return page
}
async function test() {
  const home = attach(require('../pages/index/home')(0))
  store.markAnswer(sample.id, false)
  file = await require('../utils/backup-crypto').seal(backup.snapshot())
  for (const key of Object.keys(memory)) delete memory[key]
  memory[K.exam] = '2027-01-21'
  home.onLoad()
  home.onShow()
  home.onSelect({ index: 1 })
  home.openShelf()
  assert(!home.data.shelfOpen)
  home.onSelect({ index: 0 })
  home.openShelf()
  assert(home.data.shelfOpen)
  assert(!home.data.searchActive)
  home.startSearch()
  assert(home.data.searchActive && !home.data.searching)
  home.cancelSearch()
  assert(!home.data.searchActive && home.data.shelfOpen)
  home.startSearch()
  const search = value => home.searchInput({ detail: { value } })
  search('不会匹配的检索词123456789')
  assert.equal(home.data.found, 0)
  search('单选')
  assert(home.data.matches.length < home.data.found)
  home.moreResults()
  assert.equal(home.data.matches.length, 40)
  search('65')
  assert.equal(bank.byId(home.data.matches[0].id).num, 65)
  search('法律法规 单选 65')
  assert(home.data.matches.some(row => row.id === sample.id))
  search(sample.id.toUpperCase())
  assert.equal(home.data.found, 1)
  home.openMatch({ currentTarget: { dataset: { id: sample.id } } })
  await Promise.resolve()
  assert.equal(url, '/pkg/pages/quiz/quiz?mode=search&id=' + sample.id)
  global.Page = page => { quiz = attach(page) }
  require('../pkg/pages/quiz/quiz')
  quiz.onLoad({ mode: 'search', id: sample.id })
  assert.equal(quiz.data.q.id, sample.id)
  assert.equal(quiz.data.total, 1)
  assert.equal(store.answeredCount(), 0)
  const answer = quiz.data.opts.find(option => sample.ans.includes(option.origin))
  quiz.onChoose({ detail: { k: answer.k } })
  assert(quiz.data.correct && !quiz._nextTimer)
  assert.equal(quiz.data.banner.exp, sample.exp)
  assert.equal(store.getPosition().order, 0)
  quiz.back()
  assert(previous)
  home.onShow()
  assert.equal(home.data.matches[0].id, sample.id)
  // 中文元素名 ↔ 元素符号的双向联想：搜「钴」能找到写作 ⁶⁰Co / Co-60 的题
  const found = kw => { search(kw); return home.data.matches.map(row => row.id) }
  const has = (kw, id) => found(kw).includes(id)
  for (const [kw, id] of [
    ['钴', 'f1-dx-0159'], // Co-60 题干
    ['钴', 'f3-dx-0043'], // ^{60}Co 题干
    ['钴', 'f3-dx-0022'], // ^{60}Co 选项
    ['钴', 'f1-dx-0120'], // 选项含同位素列表
    ['铱', 'f3-dx-0066'], // ^{192}Ir 题干
    ['铱', 'f3-dx-0022'],
    ['氟', 'f2-duo-0120'], // F-18
    ['氟', 'f3-dx-0069'], // ^{18}F
    ['铯', 'f3-duo-0130'], // ^{137}Cs
    ['氦', 't-duo-0123'], // ^{3}He
    ['锂', 'f1-dx-0151'], // ^{7}_{3}Li_{4}
    ['碳', 'f3-dx-0069'], // ^{14}C
    ['铅', 't-dx-0022'],
    ['钋', 't-dx-0022'], // ^{210}Po
    ['镭', 't-dx-0069'], // ^{222}_{86}Ra
    ['锎', 'f3-duo-0130'] // ^{252}Cf
  ]) assert(has(kw, id), kw + ' 应联想命中 ' + id)
  // 题干里的符号只算题干匹配，选项里的符号仍标「选项匹配」
  search('钴')
  const isotope = home.data.matches.find(row => row.id === 'f3-dx-0043')
  assert(isotope.hasScript && isotope.stem.includes('^{60}Co'))
  assert(!home.data.matches.find(row => row.id === 'f1-dx-0159').hasScript)
  assert.equal(home.data.matches.find(row => row.id === 'f1-dx-0159').label.includes('选项匹配'), false)
  assert(home.data.matches.find(row => row.id === 'f3-dx-0022').label.includes('选项匹配'))
  search('锂')
  const lithium = home.data.matches.find(row => row.id === 'f1-dx-0151')
  assert(lithium.hasScript && lithium.stem.includes('^{7}_{3}Li_{4}'))
  // 反过来搜元素符号，也能找到用中文名写的题
  for (const [kw, id] of [
    ['Co', 'f3-dx-0007'], // 钴治疗机
    ['Co', 'f3-dx-0062'],
    ['co', 'f3-dx-0070'],
    ['Fe', 'f1-dx-0078'], // 聚乙烯铁铅屏蔽
    ['Au', 't-dx-0031'], // 金硅面垒探测器
    ['Na', 't-dx-0021'], // 碘化钠探测器
    ['I', 't-dx-0035'] // 碘化铯探测器
  ]) assert(has(kw, id), kw + ' 应联想命中 ' + id)
  // 非元素词不误联想：「金属」「资金」「铁路」里的字不算元素
  assert(!has('Au', 'f2-dx-0086'), '废旧金属不应命中 Au')
  assert(!has('Au', 'f2-duo-0114'), '资金不应命中 Au')
  assert(!has('Fe', 'f3-duo-0129'), '铁路不应命中 Fe')
  // 常见中文元素名仍按题干匹配优先
  search('钴')
  assert(home.data.matches.find(row => row.id === 'f3-dx-0007').rank === 1)
  home.clearSearch()
  assert(!home.data.searching && home.data.searchActive)
  home.cancelSearch()
  assert(!home.data.searchActive && !home.data.matches.length)
  home.startSearch()
  const motion = require('../pages/index/motion.wxs')
  const state = {}, style = {}
  const owner = {
    getState: () => state,
    selectComponent: () => ({
      getBoundingClientRect: () => ({ width: 360 }),
      setStyle: patch => Object.assign(style, patch)
    }),
    callMethod: name => home[name]()
  }
  const close = (x, y, cancel = false) => {
    const touches = [{ clientX: x, clientY: y }]
    motion.shelfStart({ currentTarget: { dataset: {} }, touches: [{ clientX: 210, clientY: 90 }] }, owner)
    motion.shelfMove({ touches }, owner)
    if (x === 90) assert.equal(style.transform, 'translate3d(-120px,0,0)')
    if (cancel) motion.shelfCancel({}, owner)
    else motion.shelfEnd({ changedTouches: touches }, owner)
  }
  close(200, 210)
  assert.equal(style.transform, undefined)
  close(175, 92)
  assert.equal(style.transform, motion.shift(0, false))
  close(90, 94, true)
  assert(home.data.shelfOpen && !home.data.shelfClosing)
  close(90, 94)
  assert.equal(style.opacity, 0)
  assert(home.data.shelfOpen && home.data.shelfClosing)
  await new Promise(resolve => setTimeout(resolve, 250))
  assert(!home.data.shelfOpen && !home.data.searchActive)
  home.openShelf()
  home.restoreProgress()
  picker({ tempFiles: [{ name: 'a.backup', path: 'a', size: file.byteLength }] })
  assert.equal(home.data.stats.answered, 1)
  assert.equal(home.data.stats.examDate, '2027-01-21')
  confirm({ confirm: true })
  assert(!home.data.shelfOpen)
  assert.equal(home.data.stats.examDate, '2027-02-21')
  assert.equal(home.data.stats.answered, 1)
  assert.equal(home.data.hm.cells.find(c => c.isToday).count, 1)
  assert.equal(home.data.favCount, 1)
  assert.equal(home.data.total, 1)
  assert.equal(home.data.dist.find(c => c.name === sample.cat).n, 1)
  assert.equal(home.data.recent[0].score, 104)
  home.onUnload()
  // 设置过考试日期也能从日期页恢复，取消覆盖时保留原日期。
  let setup
  global.Page = page => { setup = attach(page) }
  global.getCurrentPages = () => [home, setup]
  require('../pages/setup/setup')
  memory[K.exam] = '2027-01-21'
  setup.onLoad()
  previous = false
  const chooseBackup = () => {
    setup.restoreProgress()
    picker({ tempFiles: [{ name: 'a.backup', path: 'a', size: file.byteLength }] })
  }
  chooseBackup()
  confirm({ confirm: false })
  assert(!previous && store.getExamDate() === '2027-01-21')
  chooseBackup()
  confirm({ confirm: true })
  assert(previous && store.getExamDate() === '2027-02-21')
  console.log('负一屏开合、题目搜索分页、元素联想、指定题跳转、恢复确认和三个主页刷新通过')
}
test().catch(err => { console.error(err); process.exitCode = 1 })
