// 未交卷的本机进度与最后一次成绩共用一个槽位。交卷后只读成绩。
const bank = require('./bank')
const KEY = 'qz_lastExam'
const SINGLE = 40
const MULTI = 10
const SIZE = SINGLE + MULTI

function readDraft() {
  let saved
  try { saved = wx.getStorageSync(KEY) } catch (e) { return null }
  if (!saved || saved.done !== false) return null
  const { qids, maps, answers } = saved
  if (![qids, maps, answers].every(a => Array.isArray(a) && a.length === SIZE) ||
      new Set(qids).size !== SIZE) return null
  // 题库更新、损坏的映射或无效答案都不能套用到另一道题上。
  for (let i = 0; i < SIZE; i++) {
    const q = bank.byId(qids[i])
    const map = maps[i], chosen = answers[i]
    if (!q || q.type !== (i < SINGLE ? 'single' : 'multi') ||
        !Array.isArray(map) || map.length !== q.opts.length || !q.opts.every(o => map.includes(o.k)) ||
        !Array.isArray(chosen) || new Set(chosen).size !== chosen.length ||
        (q.type === 'single' && chosen.length > 1) || !chosen.every(k => map.includes(k))) return null
  }
  const idx = Number.isInteger(saved.idx) && saved.idx >= 0 && saved.idx < SIZE
    ? saved.idx : Math.max(0, answers.findIndex(row => !row.length))
  return { qids, maps, answers, idx }
}

module.exports = { KEY, SINGLE, MULTI, SIZE, readDraft }
