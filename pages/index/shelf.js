const bank = require('../../utils/bank')
const pkg = require('../../utils/pkg')
const files = require('../../utils/backup-file')

const PAGE_SIZE = 20
const emptySearch = { searchActive: false, searchText: '', searching: false, matches: [], found: 0, resultTop: 0 }
let index
function normalize(s) {
  return s.toLowerCase().replace(/[\s^_{}]/g, '')
}

function search(value) {
  const terms = value.trim().toLowerCase().split(/\s+/).map(normalize).filter(Boolean)
  if (!terms.length) return []
  if (!index) {
    index = bank.all().map(q => {
      const type = q.type === 'multi' ? '多选' : '单选'
      const label = q.cat + ' ' + type + ' 第 ' + q.num + ' 题'
      const head = normalize([q.id, label, q.cat + type + q.num, q.stem].join('|'))
      const key = head + '|' + normalize(q.opts.map(o => o.t).join('|'))
      return { q, label, head, key }
    })
  }
  const matches = []
  for (const { q, label, head, key } of index) {
    if (!terms.every(word => key.includes(word))) continue
    const inChoice = terms.some(word => !head.includes(word))
    const rank = terms.includes(String(q.num)) ? 0 : inChoice ? 2 : 1
    matches.push({ id: q.id, label: label + (inChoice ? ' · 选项匹配' : ''), stem: q.stem || '图片题', rank })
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
  data: { shelfOpen: false, preparingBackup: false, backupFailed: false, ...emptySearch },
  actions: {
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
      this.setData({ shelfOpen: true })
      return this.prepareBackup()
    },
    closeShelf() {
      this.discardBackup()
      this._matches = []
      this.setData({ shelfOpen: false, ...emptySearch })
    },
    shelfStart(e) {
      this._shelfStart = e.touches.length === 1 ? e.touches[0] : null
    },
    shelfEnd(e) {
      const from = this._shelfStart
      this._shelfStart = null
      const to = e.changedTouches[0]
      if (!from || !to) return
      const dx = from.clientX - to.clientX
      if (dx > 54 && dx > Math.abs(to.clientY - from.clientY) * 1.5) this.closeShelf()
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
