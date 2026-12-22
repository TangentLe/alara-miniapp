// 只在这里定义可交换的学习数据。不要序列化整个 Storage、题目或试卷。
const store = require('./store')
const bank = require('./bank')
const { K } = store
const VERSION = 1
const MAX_BYTES = 512 * 1024
const ids = new Set(bank.all().map(q => q.id))
const fields = ['exam', 'position', 'progress', 'daily', 'results', 'wrong', 'review', 'fav', 'history', 'rounds']

function check(ok) {
  if (!ok) throw new Error('备份数据无效')
}

function integer(value, max = 10000000) {
  check(Number.isInteger(value) && value >= 0 && value <= max)
  return value
}

function day(value) {
  check(typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value))
  const time = Date.parse(value + 'T00:00:00Z')
  check(Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value)
  return value
}

function localDay(ts) {
  return ts ? store.dayKey(new Date(ts)) : ''
}
function localTime(key) {
  return key === '' ? 0 : new Date(day(key) + 'T00:00:00').getTime()
}

function question(id) {
  if (!ids.has(id)) throw new Error('备份与当前题库不匹配')
  return id
}

function record(value) {
  check(value && typeof value === 'object' && !Array.isArray(value))
  return value
}

function distribution(wrong) {
  const counts = bank.CATS.map(() => 0)
  for (const id of Object.keys(wrong)) counts[bank.CATS.indexOf(bank.byId(question(id)).cat)]++
  return counts
}

// 时间只保留刷题日期。模拟考试沿用成绩单的日期和分钟，不转存作答明细。
function examRecord(row) {
  check(typeof row.date === 'string' && /^20\d\d-\d\d-\d\d( ([01]\d|2[0-3]):[0-5]\d)?$/.test(row.date))
  day(row.date.slice(0, 10))
  const score = integer(row.score, 120)
  const entry = { date: row.date, score, pass: score >= 90 }
  if (row.right != null && row.wrong != null) {
    entry.right = integer(row.right, 50)
    entry.wrong = integer(row.wrong, 50)
    check(entry.right + entry.wrong === 50)
  }
  return entry
}

function snapshot() {
  // 与存储层平时的空值回退区分开，读盘失败时不能生成空备份。
  const saved = {}
  for (const key of fields) saved[key] = wx.getStorageSync(K[key])
  const pos = saved.position || {}
  const progress = {}
  for (const [id, row] of Object.entries(saved.progress || {})) {
    progress[question(id)] = { s: row.s, n: row.n, day: localDay(row.t) }
    if (row.extra) progress[id].extra = row.extra
  }
  const wrong = {}
  for (const [id, row] of Object.entries(saved.wrong || {})) {
    wrong[question(id)] = { num: bank.byId(id).num, c: row.c, day: localDay(row.last), exam: row.src === 'exam' }
  }
  // 错题复习排期（艾宾浩斯阶段 / 到期日 / 复习次数）；只保存仍在错题本里的题。
  const review = {}
  for (const [id, row] of Object.entries(saved.review || {})) {
    if (!(id in wrong)) continue
    const entry = record(row)
    review[question(id)] = { s: integer(entry.s, 10), day: day(entry.d), r: integer(entry.r, 1000000) }
    if (entry.passed !== undefined) review[id].passed = day(entry.passed)
  }
  const daily = {}
  const results = saved.results || store.getDailyResults(saved.progress || {})
  for (const [key, count] of Object.entries(saved.daily || store.getDaily(saved.progress || {}))) {
    const result = results[key]
    const entry = { count }
    // 只保留可核实的答对数。正确率由整数重算，旧记录缺失时仍留空。
    if (result && count > 0 && result.count === count) {
      entry.right = result.right
      entry.accuracy = Math.round(result.right * 100 / count)
    }
    daily[day(key)] = entry
  }
  const data = {
    format: 'rt-study', version: VERSION, exam: saved.exam || '',
    rounds: store.validRounds(saved.rounds) ? saved.rounds : 1,
    position: { order: pos.order == null ? 0 : pos.order, id: pos.id || '' },
    progress, wrong, review, daily, distribution: distribution(wrong),
    favorites: Object.keys(saved.fav || {}).filter(id => saved.fav[id]),
    history: (saved.history || []).map(examRecord)
  }
  const text = JSON.stringify(data)
  decode(text)
  return text
}

function decode(text) {
  check(typeof text === 'string' && text.length <= MAX_BYTES)
  const raw = record(JSON.parse(text))
  check(raw.format === 'rt-study' && raw.version === VERSION)
  const exam = raw.exam === '' ? '' : day(raw.exam)
  const rounds = raw.rounds === undefined ? 1 : raw.rounds
  check(store.validRounds(rounds))
  const pos = record(raw.position)
  const position = { order: integer(pos.order, bank.TOTAL) }
  if (pos.id !== '') {
    position.id = question(pos.id)
    position.order = bank.all().findIndex(q => q.id === pos.id)
  }
  const progress = {}, wrong = {}, review = {}, daily = {}, results = {}, fav = {}
  for (const [id, row] of Object.entries(record(raw.progress))) {
    check(row.s === 1 || row.s === 2 || row.s === 0)
    progress[question(id)] = { s: row.s, n: integer(row.n), t: localTime(row.day) }
    if (row.extra !== undefined) {
      check(row.s !== 0)
      progress[id].extra = integer(row.extra, row.n - 1)
    }
  }
  for (const [id, row] of Object.entries(record(raw.wrong))) {
    check(bank.byId(question(id)).num === row.num && typeof row.exam === 'boolean' && integer(row.c) > 0)
    wrong[question(id)] = { c: row.c, last: localTime(row.day), src: row.exam ? 'exam' : 'quiz' }
  }
  check(JSON.stringify(raw.distribution) === JSON.stringify(distribution(wrong)))
  // 旧版备份没有 review 字段：恢复后全部错题按到期处理。
  if (raw.review !== undefined) {
    for (const [id, row] of Object.entries(record(raw.review))) {
      const entry = record(row)
      question(id)
      review[id] = { s: integer(entry.s, 10), d: day(entry.day), r: integer(entry.r, 1000000) }
      if (entry.passed !== undefined) review[id].passed = day(entry.passed)
    }
  }
  for (const [key, row] of Object.entries(record(raw.daily))) {
    const count = integer(row.count)
    daily[day(key)] = count
    if (row.right !== undefined || row.accuracy !== undefined) {
      check(count > 0 && row.accuracy === Math.round(row.right * 100 / count))
      results[key] = { count, right: integer(row.right, count) }
    }
  }
  check(Array.isArray(raw.favorites) && raw.favorites.length <= bank.TOTAL)
  for (const id of raw.favorites) fav[question(id)] = 1
  check(Array.isArray(raw.history) && raw.history.length <= 50)
  const history = raw.history.map(examRecord)
  return { exam, rounds, position, progress, daily, results, wrong, review, fav, history }
}

// 先读齐旧值，再逐项覆盖。留在当前设备的主题和其他设置不参与恢复。
function restore(data) {
  const old = fields.map(key => wx.getStorageSync(K[key]))
  let i = 0
  try {
    for (; i < fields.length; i++) {
      const key = fields[i]
      wx.setStorageSync(K[key], data[key])
    }
  } catch (error) {
    let failed = false
    while (i-- > 0) {
      try {
        if (old[i] == null || old[i] === '') wx.removeStorageSync(K[fields[i]])
        else wx.setStorageSync(K[fields[i]], old[i])
      } catch (e) { failed = true }
    }
    throw new Error(failed ? '回滚不完整，请保留备份并重试' : '恢复失败，原进度已保留')
  }
}

module.exports = { snapshot, decode, restore, MAX_BYTES }
