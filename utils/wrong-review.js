// 错题重做：艾宾浩斯记忆曲线 + 考试日期约束的每日复习队列。
// 状态按题保存：s=复习阶段（0 起），d=下次到期日（YYYY-MM-DD），r=本次答错以来的复习次数。
const store = require('./store')
const bank = require('./bank')

const KEY = store.K.review

// 每答对一次进阶，下一次复习的间隔（天）：1、2、4、7、15、30、60。
const INTERVALS = [1, 2, 4, 7, 15, 30, 60]
const MAX_STAGE = INTERVALS.length
const DAILY_LIMIT = 40 // 每日复习队列基准题量
const MORE_LIMIT = 20  // 点「继续复习」每次追加的题量

function parseDay(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}
function shiftDay(key, days) {
  const d = parseDay(key)
  d.setDate(d.getDate() + days)
  return store.dayKey(d)
}
// a - b 的自然日差（按本地日期，不受夏令时影响）
function dayDiff(a, b) {
  return Math.round((parseDay(a) - parseDay(b)) / 86400000)
}
function validDay(v) {
  return typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && !isNaN(parseDay(v).getTime())
}
function readState() {
  let raw
  try { raw = wx.getStorageSync(KEY) } catch (e) { raw = '' }
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
}
function writeState(state) {
  try { wx.setStorageSync(KEY, state) } catch (e) {}
}
function clean(v) {
  if (!v || typeof v !== 'object') return null
  const s = Number(v.s)
  const r = Number(v.r)
  if (!Number.isInteger(s) || s < 0 || s > MAX_STAGE) return null
  if (!Number.isInteger(r) || r < 0 || r > 1000000) return null
  if (!validDay(v.d)) return null
  return { s, r, d: v.d }
}
// 旧数据没有复习记录：按最后答错日视为到期，保证一进来就能复习到。
function baseState(row, today) {
  const last = row && row.last ? store.dayKey(new Date(row.last)) : today
  return { s: 0, r: 0, d: last > today ? today : last }
}
function stateOf(id, row, saved, today) {
  return clean(saved[id]) || baseState(row, today)
}

// 考试日期约束：距考试 ≥2 天时，下一次复习不晚于考前一天。
function examInfo(today) {
  const exam = store.getExamDate()
  if (!validDay(exam)) return { days: null, coverUntil: '' }
  const days = dayDiff(exam, today)
  if (days <= 0) return { days: null, coverUntil: '' }
  return { days, coverUntil: days >= 2 ? shiftDay(exam, -1) : '' }
}

/** 当天应复习的总题量：基准 40；考试临近时提高到能在考前一天前过完全部错题。 */
function dailyLimit(today, total) {
  const info = examInfo(today)
  if (!info.days || info.days <= 0 || total <= 0) return DAILY_LIMIT
  return Math.max(DAILY_LIMIT, Math.ceil(total / info.days))
}

/** 复习完一题后更新排期：kind = new-wrong | review-right | review-wrong */
function mark(qid, kind, now = Date.now()) {
  const today = store.dayKey(new Date(now))
  const wrong = store.getWrong()
  const row = wrong[qid]
  if (!row) return null
  const saved = readState()
  const cur = stateOf(qid, row, saved, today)
  let next
  if (kind === 'new-wrong') {
    // 新错题当天就进入今日复习队列。
    next = { s: 0, r: 0, d: today }
  } else if (kind === 'review-wrong') {
    // 复习时又答错：阶段归零，当天仍算到期（下一次打开可再练），次日也会是逾期题。
    next = { s: 0, r: cur.r + 1, d: today }
  } else {
    const s = Math.min(cur.s + 1, MAX_STAGE)
    let due = shiftDay(today, INTERVALS[s - 1])
    const info = examInfo(today)
    if (info.coverUntil && due > info.coverUntil) due = info.coverUntil
    next = { s, r: cur.r + 1, d: due }
  }
  saved[qid] = next
  writeState(saved)
  return next
}

/**
 * 生成今日复习队列（按优先级）：
 * 1) 今日答错且尚未复习的题；
 * 2) 到期/逾期题（未复习过的在前，再按逾期天数、错次、低阶段）；
 * 3) 尚未到期但错过多次的题；
 * 4) 其余错题（按到期日从近到远补足）。
 * limit 省略时用当天题量上限；exclude 用于「继续复习」跳过本轮已出现过的题。
 */
function plan(limit, exclude) {
  const today = store.dayKey(new Date())
  const wrong = store.getWrong()
  const saved = readState()
  const skip = exclude ? new Set(exclude) : null
  const items = []
  for (const id of Object.keys(wrong)) {
    if (skip && skip.has(id)) continue
    if (!bank.byId(id)) continue
    const row = wrong[id] || {}
    const cur = stateOf(id, row, saved, today)
    const lastDay = row.last ? store.dayKey(new Date(row.last)) : today
    const wrongToday = lastDay === today
    const overdue = dayDiff(today, cur.d)
    const due = overdue >= 0
    const c = row.c || 0
    const unreviewed = cur.r === 0
    let tier
    if (wrongToday && unreviewed) tier = 0
    else if (due) tier = 1
    else if (c >= 2) tier = 2
    else tier = 3
    items.push({ id, tier, overdue, dueDay: cur.d, c, s: cur.s, r: cur.r, last: row.last || 0, unreviewed })
  }
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const byDay = (a, b) => (a.dueDay < b.dueDay ? -1 : a.dueDay > b.dueDay ? 1 : 0)
  items.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier
    if (a.tier === 0) return b.c - a.c || b.last - a.last || byId(a, b)
    if (a.tier === 1) {
      // 未复习过的题优先，其次逾期越久越先，再按错次、阶段与最近答错时间。
      return (a.unreviewed === b.unreviewed ? 0 : a.unreviewed ? -1 : 1) ||
        b.overdue - a.overdue || b.c - a.c || a.s - b.s || b.last - a.last || byId(a, b)
    }
    if (a.tier === 2) return b.c - a.c || byDay(a, b) || b.last - a.last || byId(a, b)
    return byDay(a, b) || b.last - a.last || byId(a, b)
  })
  if (limit == null) limit = dailyLimit(today, Object.keys(wrong).length)
  return items.slice(0, limit).map(item => item.id)
}

function reset() {
  writeState({})
}

module.exports = {
  KEY, INTERVALS, DAILY_LIMIT, MORE_LIMIT,
  dailyLimit, examInfo, mark, plan, stateOf, reset
}
