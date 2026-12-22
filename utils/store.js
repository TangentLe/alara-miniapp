// 全局存储层：考试日期 / 刷题进度 / 错题本 / 组卷历史
const K = {
  exam: 'qz_examDate',
  rounds: 'qz_rounds',
  daily: 'qz_daily',
  results: 'qz_daily_results',
  progress: 'qz_progress',   // { [qid]: {s:0|1|2, n:次数, t:时间戳} }
  position: 'qz_position',   // { order: n }
  wrong: 'qz_wrong',         // { [qid]: {c:错次, last:时间, src:'quiz'|'exam'} }
  review: 'qz_review',       // 错题复习排期 { [qid]: {s:阶段, d:到期日, r:复习次数} }
  history: 'qz_examHistory', // [{date, score, pass, right, wrong}]
  settings: 'qz_settings',
  fav: 'qz_fav'              // { [qid]: 收藏时间戳 }
}

function read(key, def) {
  try {
    const v = wx.getStorageSync(key)
    return (v === '' || v === undefined || v === null) ? def : v
  } catch (e) {
    return def
  }
}

function write(key, val) {
  try { wx.setStorageSync(key, val) } catch (e) {}
}

// ── 考试日期 ───────────────────────────────
function getExamDate() { return read(K.exam, '') }

function setExamDate(d) { write(K.exam, d || '') }

// 设置页默认提供 1～10 轮。完成后可继续追加，计数范围与备份的答题次数一致。
const MAX_ROUNDS = 10
function validRounds(n) { return Number.isInteger(n) && n >= 1 && n <= 10000000 }
function getRounds() {
  const n = read(K.rounds, 1)
  return validRounds(n) ? n : 1
}
function setRounds(n) { if (validRounds(n)) write(K.rounds, n) }

// 旧记录可能只有答题状态。某题超出目标的练习次数不能代替其他题。
function attempts(row) {
  if (!row || !row.s) return 0
  return Number.isInteger(row.n) && row.n > 0 ? row.n : 1
}

// 累计次数保留在 n。主动开新轮时，往轮多刷的次数不抵扣新一轮。
function roundAttempts(row) {
  return attempts(row) - (row && row.extra || 0)
}

function startNextRound(queue, completed) {
  const progress = getProgress()
  for (const id of queue) {
    const row = progress[id]
    if (roundAttempts(row) > completed) row.extra = attempts(row) - completed
  }
  write(K.progress, progress)
  const next = completed + 1
  if (next > getRounds()) setRounds(next)
  setPosition({ order: 0, id: queue[0] })
  return next
}

function daysLeft(examDate) {
  const d = examDate === undefined ? getExamDate() : examDate
  if (!d) return null
  const target = new Date(d + 'T00:00:00')
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const ms = target.getTime() - today.getTime()
  return Math.ceil(ms / 86400000)
}

// ── 刷题进度 ───────────────────────────────
function getProgress() { return read(K.progress, {}) }

function markAnswer(qid, correct) {
  const p = getProgress()
  const old = p[qid] || { s: 0, n: 0, t: 0 }
  const now = Date.now()
  // 首次升级先从旧进度还原每天的可用记录，再覆盖题目的最后作答时间。
  const daily = getDaily(p)
  const key = dayKey(new Date(now))
  const results = getDailyResults(p)
  const row = results[key] || { count: 0, right: 0 }
  results[key] = { count: row.count + 1, right: row.right + (correct ? 1 : 0) }
  write(K.results, results)
  daily[key] = (daily[key] || 0) + 1
  write(K.daily, daily)
  p[qid] = { s: correct ? 1 : 2, n: attempts(old) + 1, t: now }
  if (old.extra) p[qid].extra = old.extra
  write(K.progress, p)
  return p[qid]
}

function todayStart() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** 今天做过的题数（按最近一次作答时间算） */
function todayAnswered(progress) {
  const p = progress || getProgress()
  const t0 = todayStart()
  let n = 0
  for (const k in p) {
    if (p[k] && p[k].t >= t0) n++
  }
  return n
}

function answeredCount(progress, round = 1) {
  const p = progress || getProgress()
  let n = 0
  for (const k in p) { if (roundAttempts(p[k]) >= round) n++ }
  return n
}

function getPosition() { return read(K.position, { order: 0 }) }

function setPosition(pos) { write(K.position, Object.assign(getPosition(), pos)) }

// ── 错题本 ─────────────────────────────────
function getWrong() { return read(K.wrong, {}) }

function addWrong(qid, src) {
  const w = getWrong()
  const old = w[qid] || { c: 0, last: 0, src: src || 'quiz' }
  w[qid] = { c: (old.c || 0) + 1, last: Date.now(), src: src || old.src || 'quiz' }
  write(K.wrong, w)
}

function removeWrong(qid) {
  const w = getWrong()
  if (w[qid]) { delete w[qid]; write(K.wrong, w) }
}

function wrongCount() { return Object.keys(getWrong()).length }

// ── 组卷历史 ───────────────────────────────
function getHistory() { return read(K.history, []) }

function addHistory(rec) {
  const h = getHistory()
  h.unshift(rec)
  write(K.history, h.slice(0, 50))
}

// ── 汇总 ───────────────────────────────────
// 每次答题后都会调用，进度和考试日期各只读一次。
// rounds 不传时按设置里保存的刷题轮次计算：今日应刷 = ceil(剩余题次 / 剩余天数)。
function getStats(total, rounds, currentRound = 1) {
  if (rounds === undefined) rounds = getRounds()
  if (!validRounds(rounds)) rounds = 1
  const progress = getProgress()
  const examDate = getExamDate()
  // 主页按题去重，顺序刷题页的分子和本轮答题卡一致。
  const answered = answeredCount(progress, currentRound)
  const goal = total * rounds
  let completed = answered
  if (rounds > 1) {
    completed = 0
    for (const id in progress) completed += Math.min(rounds, roundAttempts(progress[id]))
  }
  // 剩余题次与总进度同口径：已完成一轮后设 2 轮，仍剩一轮的题次要排进每日任务。
  const left = Math.max(goal - completed, 0)
  const d = daysLeft(examDate)
  let target = left
  if (d !== null) {
    const days = Math.max(d, 1)
    target = Math.ceil(left / days)
  }
  return {
    total: total,
    answered: answered,
    completed, goal,
    percent: goal ? Math.min(completed < goal ? 99 : 100, Math.round(completed * 100 / goal)) : 0,
    wrong: wrongCount(),
    daysLeft: d,
    todayTarget: target,
    todayDone: todayAnswered(progress),
    examDate
  }
}

function dayKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

/** 日历按提交次数累计。任务进度仍按当天做过的不同题目统计。 */
function getDaily(progress) {
  const saved = read(K.daily, null)
  if (saved) return saved
  const p = progress || getProgress()
  const out = {}
  for (const id in p) {
    const t = p[id] && p[id].t
    if (!t) continue
    const key = dayKey(new Date(t))
    out[key] = (out[key] || 0) + 1
  }
  return out
}

// 旧进度仅能找回每道题最后一次作答。首次写入前先保留这部分记录，
// 导出时按日核对总次数，缺失任何一次都不推算正确率。
function getDailyResults(progress) {
  const saved = read(K.results, null)
  if (saved) return saved
  const out = {}
  for (const entry of Object.values(progress || getProgress())) {
    if (!entry || !entry.t || (entry.s !== 1 && entry.s !== 2)) continue
    const key = dayKey(new Date(entry.t))
    const row = out[key] || (out[key] = { count: 0, right: 0 })
    row.count++
    if (entry.s === 1) row.right++
  }
  return out
}

/** 收藏 */
function getFavs() { return read(K.fav, {}) }

function isFav(id) { return !!getFavs()[id] }

function setFav(id, on) {
  const m = Object.assign({}, getFavs())
  if (on) m[id] = Date.now()
  else delete m[id]
  write(K.fav, m)
  return on
}

function toggleFav(id) {
  const on = !isFav(id)
  setFav(id, on)
  return on
}

function favCount() { return Object.keys(getFavs()).length }

function getSettings() { return read(K.settings, { vibrate: true }) }

function setSettings(s) { write(K.settings, Object.assign(getSettings(), s)) }

module.exports = {
  K, getExamDate, setExamDate, daysLeft, MAX_ROUNDS, validRounds, getRounds, setRounds, attempts,
  roundAttempts, startNextRound,
  getProgress, markAnswer, answeredCount, todayAnswered, getPosition, setPosition,
  getWrong, addWrong, removeWrong, wrongCount,
  getHistory, addHistory,
  getFavs, isFav, setFav, toggleFav, favCount, getDaily, getDailyResults, dayKey,
  getStats, getSettings, setSettings
}
