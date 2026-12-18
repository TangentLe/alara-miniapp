// 错题重做：艾宾浩斯记忆曲线 + 考试日期约束的每日复习队列。
// 状态按题保存：s=复习阶段（0 起），d=下次到期日（YYYY-MM-DD），r=本次答错以来的复习次数，passed=最近复习答对日。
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
  const state = { s, r, d: v.d }
  if (s > 0 && validDay(v.passed)) state.passed = v.passed
  return state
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
function dailyLimit(today, total, info = examInfo(today)) {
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
    // 同一天重复提交不能连跳多个复习阶段。
    if (cur.passed === today) return cur
    const s = Math.min(cur.s + 1, MAX_STAGE)
    let due = shiftDay(today, INTERVALS[s - 1])
    const info = examInfo(today)
    if (info.coverUntil && due > info.coverUntil) due = info.coverUntil
    next = { s, r: cur.r + 1, d: due, passed: today }
  }
  saved[qid] = next
  writeState(saved)
  return next
}

// 首页待复习、重做页和继续复习共用排期。今天已通过的题占用今日名额，
// 未到期的题不提前进阶。考试日期被提前时，最晚在考前一天重新纳入。
function todayPlan(wrong = store.getWrong(), exclude) {
  const today = store.dayKey(new Date())
  const saved = readState()
  const info = examInfo(today)
  const deadline = info.days === 1 ? today : info.coverUntil
  const skip = exclude ? new Set(exclude) : null
  const items = []
  let done = 0, total = 0, nextDue = ''
  for (const id of Object.keys(wrong)) {
    if (!bank.byId(id)) continue
    total++
    const row = wrong[id] || {}
    const cur = stateOf(id, row, saved, today)
    const passed = cur.passed === today
    const due = !passed && deadline && cur.d > deadline ? deadline : cur.d
    if (passed) done++
    if (due > today && (!nextDue || due < nextDue)) nextDue = due
    if (passed || due > today || (skip && skip.has(id))) continue
    const fresh = cur.s === 0 && cur.d === today
    items.push({ id, fresh, unreviewed: cur.r === 0, due, c: row.c || 0, s: cur.s, last: row.last || 0 })
  }
  items.sort((a, b) => {
    if (a.fresh !== b.fresh) return a.fresh ? -1 : 1
    if (a.unreviewed !== b.unreviewed) return a.unreviewed ? -1 : 1
    if (a.due !== b.due) return a.due < b.due ? -1 : 1
    return b.c - a.c || a.s - b.s || b.last - a.last || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  })
  // 完成今日目标后，额外到期题通过「继续复习」分批领取。
  const remaining = Math.max(0, dailyLimit(today, total, info) - done)
  const due = items.map(item => item.id)
  return { today, done, queue: due.slice(0, remaining), due, nextDue }
}

function plan(limit, exclude) {
  const current = todayPlan(store.getWrong(), exclude)
  return limit == null ? current.queue : current.due.slice(0, limit)
}

function reset() {
  writeState({})
}

module.exports = {
  KEY, INTERVALS, DAILY_LIMIT, MORE_LIMIT,
  dailyLimit, examInfo, mark, todayPlan, plan, stateOf, reset
}
