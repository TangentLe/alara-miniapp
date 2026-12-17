const bank = require('../../utils/bank')
const pkg = require('../../utils/pkg')
const files = require('../../utils/backup-file')
const version = require('../../utils/version')

const PAGE_SIZE = 20
const emptySearch = { searchActive: false, searchText: '', searching: false, matches: [], found: 0, resultTop: 0 }
let index
function normalize(s) {
  return s.toLowerCase().replace(/[\s^_{}]/g, '')
}

// 元素中文名 ↔ 符号：搜「钴」时也能找到写作 ⁶⁰Co / Co-60 的题，搜 Co 时也能找到「钴」的题。
const ELEMENTS = [
  ['H', '氢'], ['He', '氦'], ['Li', '锂'], ['Be', '铍'], ['B', '硼'], ['C', '碳'], ['N', '氮'], ['O', '氧'], ['F', '氟'], ['Ne', '氖'],
  ['Na', '钠'], ['Mg', '镁'], ['Al', '铝'], ['Si', '硅'], ['P', '磷'], ['S', '硫'], ['Cl', '氯'], ['Ar', '氩'], ['K', '钾'], ['Ca', '钙'],
  ['Ti', '钛'], ['Cr', '铬'], ['Mn', '锰'], ['Fe', '铁'], ['Co', '钴'], ['Ni', '镍'], ['Cu', '铜'], ['Zn', '锌'], ['Ga', '镓'], ['Ge', '锗'],
  ['As', '砷'], ['Se', '硒'], ['Br', '溴'], ['Kr', '氪'], ['Rb', '铷'], ['Sr', '锶'], ['Y', '钇'], ['Zr', '锆'], ['Nb', '铌'], ['Mo', '钼'],
  ['Tc', '锝'], ['Ru', '钌'], ['Rh', '铑'], ['Pd', '钯'], ['Ag', '银'], ['Cd', '镉'], ['In', '铟'], ['Sn', '锡'], ['Sb', '锑'], ['Te', '碲'],
  ['I', '碘'], ['Xe', '氙'], ['Cs', '铯'], ['Ba', '钡'], ['La', '镧'], ['Ce', '铈'], ['Pr', '镨'], ['Nd', '钕'], ['Pm', '钷'], ['Sm', '钐'],
  ['Eu', '铕'], ['Gd', '钆'], ['Tb', '铽'], ['Dy', '镝'], ['Ho', '钬'], ['Er', '铒'], ['Tm', '铥'], ['Yb', '镱'], ['Lu', '镥'], ['Hf', '铪'],
  ['Ta', '钽'], ['W', '钨'], ['Re', '铼'], ['Os', '锇'], ['Ir', '铱'], ['Pt', '铂'], ['Au', '金'], ['Hg', '汞'], ['Tl', '铊'], ['Pb', '铅'],
  ['Bi', '铋'], ['Po', '钋'], ['At', '砹'], ['Rn', '氡'], ['Fr', '钫'], ['Ra', '镭'], ['Ac', '锕'], ['Th', '钍'], ['Pa', '镤'], ['U', '铀'],
  ['Np', '镎'], ['Pu', '钚'], ['Am', '镅'], ['Cm', '锔'], ['Bk', '锫'], ['Cf', '锎'], ['Es', '锿'], ['Fm', '镄'], ['Md', '钔'], ['No', '锘'], ['Lr', '铹']
]
const NAME_OF = {}
const SYM_OF = {}
ELEMENTS.forEach(([sym, name]) => { NAME_OF[sym] = name; SYM_OF[name] = sym })

/** 找出文本里提到的元素（核素符号或中文名），返回中英文对照的检索别名串 */
function elementAliases(text) {
  if (!text) return ''
  const found = {}
  function add(sym) {
    const name = NAME_OF[sym]
    if (!name) return
    found[sym] = 1
    found[name] = 1
  }
  // 1) 富文本核素：^{60}Co、^{222}_{86}Ra、^{60m}Co、^{7}_{3}Li_{4}
  let m
  const reSup = /\^\{(\d{1,3}m?)\}(?:_\{[^}]*\})?([A-Z][a-z]?)/g
  while ((m = reSup.exec(text))) add(m[2])
  // 2) 连写核素：60Co、99mTc、131I、14C（前面不能紧贴数字/字母/小数点）
  const rePlain = /(?<![0-9A-Za-z.])(\d{1,3}m?)([A-Z][a-z]?)(?![A-Za-z])/g
  while ((m = rePlain.exec(text))) add(m[2])
  // 3) 连字符核素：Co-60、F-18、Tc-99m、Ir-192
  const reHyphen = /(?<![0-9A-Za-z.])([A-Z][a-z]?)-(\d{1,3})m?(?![0-9A-Za-z])/g
  while ((m = reHyphen.exec(text))) add(m[1])
  // 4) 中文元素名：反向补上符号；「金属 / 资金 / 铁路」这类词里的字不是元素
  const plain = text.replace(/金属|资金|基金|金额|现金|奖金|金标准|铁路/g, '')
  for (const [sym, name] of ELEMENTS) {
    if (plain.indexOf(name) >= 0) add(sym)
  }
  return Object.keys(found).join('|')
}

function search(value) {
  const terms = value.trim().toLowerCase().split(/\s+/).map(normalize).filter(Boolean)
  if (!terms.length) return []
  if (!index) {
    index = bank.all().map(q => {
      const type = q.type === 'multi' ? '多选' : '单选'
      const label = q.cat + ' ' + type + ' 第 ' + q.num + ' 题'
      const stem = q.stem || ''
      const choices = q.opts.map(o => o.t || '').join('|')
      const stemAlias = elementAliases(stem)
      const choiceAlias = elementAliases(choices)
      // 别名分别并入题干串与选项串，保持「题干匹配 / 选项匹配」的排序口径。
      const head = normalize([q.id, label, q.cat + type + q.num, stem].join('|')) +
        (stemAlias ? '|' + normalize(stemAlias) : '')
      const key = head + '|' + normalize(choices) +
        (choiceAlias ? '|' + normalize(choiceAlias) : '')
      return { q, label, head, key }
    })
  }
  const matches = []
  for (const { q, label, head, key } of index) {
    if (!terms.every(word => key.includes(word))) continue
    const inChoice = terms.some(word => !head.includes(word))
    const rank = terms.includes(String(q.num)) ? 0 : inChoice ? 2 : 1
    const stem = q.stem || '图片题'
    matches.push({
      id: q.id, label: label + (inChoice ? ' · 选项匹配' : ''), stem, rank,
      hasScript: /[\^_]\{/.test(stem)
    })
  }
  return matches.sort((a, b) => a.rank - b.rank)
}

function showResults(page, value) {
  page._matches = search(value)
  page.setData({
    searchActive: true,
    searchText: value,
    searching: !!value.trim(),
    found: page._matches.length,
    matches: page._matches.slice(0, PAGE_SIZE),
    resultTop: page.data.resultTop ? 0 : 1
  })
}

module.exports = {
  search,
  data: { shelfOpen: false, shelfClosing: false, preparingBackup: false, backupFailed: false, version: '', ...emptySearch },
  actions: {
    showPrivacy: require('../../utils/privacy').showPrivacy,
    discardBackup() {
      files.release(this._backupFile)
      this._backupFile = null
      this._backupTask = null
    },
    async prepareBackup(retry = false) {
      this.discardBackup()
      this.setData({ preparingBackup: true })
      const task = files.prepare()
      this._backupTask = task
      try {
        const file = await task
        if (task !== this._backupTask) return files.release(file)
        this._backupFile = file
      } catch (err) {
        // 仅打开负一屏查题时，导出不可用也不打断用户。
        if (retry && task === this._backupTask) wx.showToast({ title: err.message, icon: 'none' })
      } finally {
        if (task === this._backupTask) {
          this._backupTask = null
          this.setData({ preparingBackup: false, backupFailed: !this._backupFile })
        }
      }
    },
    openShelf() {
      if (this.data.active !== 0 || this.data.posterPath || this.data.makingPoster) return
      this.setData({ shelfOpen: true, version: version.current() })
      return this.prepareBackup()
    },
    closeShelf() {
      clearTimeout(this._shelfTimer)
      this.discardBackup()
      this._matches = []
      this.setData({ shelfOpen: false, shelfClosing: false, ...emptySearch })
    },
    finishShelfSwipe() {
      if (!this.data.shelfOpen || this.data.shelfClosing) return
      this.setData({ shelfClosing: true })
      this._shelfTimer = setTimeout(() => this.closeShelf(), 220)
    },
    startSearch() {
      if (this.data.searchActive) return
      this.discardBackup()
      this.setData({ searchActive: true })
    },
    cancelSearch() {
      this._matches = []
      this.setData({ ...emptySearch })
      return this.prepareBackup()
    },
    searchInput(e) { showResults(this, e.detail.value) },
    clearSearch() { showResults(this, '') },
    moreResults() {
      const count = this.data.matches.length
      if (count < this.data.found) this.setData({ matches: this._matches.slice(0, count + PAGE_SIZE) })
    },
    openMatch(e) {
      const id = e.currentTarget.dataset.id
      if (!this.data.shelfOpen || !this.data.matches.some(row => row.id === id)) return
      pkg.ensure(ok => {
        if (ok && this.data.shelfOpen) wx.navigateTo({ url: '/pkg/pages/quiz/quiz?mode=search&id=' + encodeURIComponent(id) })
      })
    },
    downloadProgress() {
      if (!this.data.shelfOpen || this.data.searchActive || this._backupTask) return
      if (!this._backupFile) return this.prepareBackup(true)
      files.download(this._backupFile, () => this.prepareBackup(true))
    },
    restoreProgress() {
      files.choose(() => {
        this.closeShelf()
        this.refreshProgress()
      })
    }
  }
}
