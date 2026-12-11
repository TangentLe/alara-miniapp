#!/usr/bin/env node
/**
 * 题库构建脚本：bank/questions.csv  ->  data/questions.js
 *
 * 用法：node tools/build-bank.js
 *
 * CSV 列（可用 Excel 直接编辑）：
 *   id      题号，唯一，如 f1-dx-0001
 *   cat     分类：基础知识 / 法律法规 / 专业实务 / 图片题
 *   type    题型：single（单选）/ multi（多选）
 *   num     展示用序号
 *   stem    题干
 *   A~E     选项文字（没有的选项留空）
 *   A_img~E_img  选项配图路径，留空表示没有
 *   ans     答案，单选如 B，多选如 BCD
 *   imgs    题干配图，多张用 ~ 分隔
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const CSV = path.join(ROOT, 'bank', 'questions.csv')
const OUT = path.join(ROOT, 'data', 'questions.js')

/* ── 同位素写法美化：60Co → ⁶⁰Co，226Ra → ²²⁶Ra ───────────────── */
const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', m: 'ᵐ' }
const SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' }
const toSup = s => String(s).split('').map(c => SUP[c] || c).join('')
const toSub = s => String(s).split('').map(c => SUB[c] || c).join('')

// 平铺写法 → 正确的上下标（同时含质量数与原子序数的写法单独列）
const ISO_EXPLICIT = {
  '22286Ra': toSup(222) + toSub(86) + 'Ra',
  '21484Po': toSup(214) + toSub(84) + 'Po',
  '178O': toSup(17) + toSub(8) + 'O',
  '179O': toSup(17) + toSub(9) + 'O',
  '179F': toSup(17) + toSub(9) + 'F',
  '178F': toSup(17) + toSub(8) + 'F',
  '73Li4': toSup(7) + toSub(3) + 'Li' + toSub(4)
}
// 只含质量数的常见核素
const ISO_SIMPLE = ['1H', '2H', '3H', '3He', '14C', '18F', '60Ni', '60Co', '60mCo',
  '90Sr', '91Y', '99Te', '137Cs', '192Ir', '206Pb', '208Pb', '210Pb', '214Pb',
  '208Tl', '210Po', '226Ra', '252Cf']
const ISO_MAP = Object.assign({}, ISO_EXPLICIT)
ISO_SIMPLE.forEach(tok => {
  const m = tok.match(/^(\d{1,3})(m?)([A-Z][a-z]?)$/)
  if (m) ISO_MAP[tok] = toSup(m[1]) + (m[2] ? SUP.m : '') + m[3]
})
const ISO_ENTRIES = Object.entries(ISO_MAP).sort((a, b) => b[0].length - a[0].length)
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function prettyIsotopes(text) {
  if (!text) return text
  let out = text
  for (const [plain, rich] of ISO_ENTRIES) {
    // 前后不能紧贴数字/字母，避免误伤 10MeV、1V 之类
    out = out.replace(new RegExp(`(?<![0-9A-Za-z])${esc(plain)}(?![0-9A-Za-z])`, 'g'), rich)
  }
  return out
}

const CATS = ['基础知识', '法律法规', '专业实务', '图片题']
const TYPES = ['single', 'multi']
const KEYS = ['A', 'B', 'C', 'D', 'E']
const HEADER = ['id', 'cat', 'type', 'num', 'stem', 'A', 'B', 'C', 'D', 'E',
  'A_img', 'B_img', 'C_img', 'D_img', 'E_img', 'ans', 'imgs', '解析']

/** 极简 CSV 解析：支持引号包裹、字段内逗号/换行、"" 转义 */
function parseCSV(text) {
  const rows = []
  let row = [], field = '', inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ }
        else inQuotes = false
      } else field += ch
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field); field = ''
    } else if (ch === '\n') {
      row.push(field); field = ''
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    } else if (ch !== '\r') {
      field += ch
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows
}

const raw = fs.readFileSync(CSV, 'utf8').replace(/^\uFEFF/, '')
const rows = parseCSV(raw)
const header = rows.shift().map(s => s.trim())
// 「解析」是可选的：老版本 CSV 没有这一列也能正常构建
const OPTIONAL = ['解析']
const missing = HEADER.filter(h => !OPTIONAL.includes(h) && !header.includes(h))
if (missing.length) {
  console.error('CSV 缺少列:', missing.join(', '))
  process.exit(1)
}
const idx = {}
header.forEach((h, i) => { idx[h] = i })
const col = (row, name) => (idx[name] === undefined ? '' : (row[idx[name]] || '')).trim()

const errors = []
const seen = new Set()
const out = []

rows.forEach((row, n) => {
  const line = n + 2                     // 表头占 1 行
  const id = col(row, 'id')
  if (!id) { errors.push(`第 ${line} 行：id 为空`); return }
  if (seen.has(id)) errors.push(`第 ${line} 行：id 重复 ${id}`)
  seen.add(id)

  const cat = col(row, 'cat')
  const type = col(row, 'type')
  if (!CATS.includes(cat)) errors.push(`第 ${line} 行(${id})：分类只能是 ${CATS.join('/')}，实际「${cat}」`)
  if (!TYPES.includes(type)) errors.push(`第 ${line} 行(${id})：题型只能是 single/multi，实际「${type}」`)

  const stem = col(row, 'stem')
  if (!stem) errors.push(`第 ${line} 行(${id})：题干为空`)

  const opts = []
  for (const k of KEYS) {
    const t = col(row, k)
    const i = col(row, k + '_img')
    if (!t && !i) continue
    opts.push({ k, t, i })
  }
  if (opts.length < 2) errors.push(`第 ${line} 行(${id})：至少要有 2 个选项`)
  const keys = opts.map(o => o.k)
  const expect = KEYS.slice(0, keys.length)
  if (JSON.stringify(keys) !== JSON.stringify(expect)) {
    errors.push(`第 ${line} 行(${id})：选项必须从 A 开始连续，实际 ${keys.join('')}`)
  }

  const ans = col(row, 'ans').replace(/[^A-E]/g, '').split('').filter(Boolean)
  if (!ans.length) errors.push(`第 ${line} 行(${id})：答案为空`)
  ans.forEach(k => { if (!keys.includes(k)) errors.push(`第 ${line} 行(${id})：答案 ${k} 不存在于选项中`) })
  if (type === 'single' && ans.length > 1) errors.push(`第 ${line} 行(${id})：单选题只能有 1 个答案`)
  if (type === 'multi' && ans.length < 2) errors.push(`第 ${line} 行(${id})：多选题应有多个答案`)

  const imgs = col(row, 'imgs').split('~').map(s => s.trim()).filter(Boolean)
  imgs.concat(opts.map(o => o.i)).filter(Boolean).forEach(p => {
    if (!p.startsWith('/pkg/')) errors.push(`第 ${line} 行(${id})：图片路径应以 /pkg/ 开头，实际 ${p}`)
    else if (!fs.existsSync(path.join(ROOT, p.slice(1)))) errors.push(`第 ${line} 行(${id})：图片不存在 ${p}`)
  })

  const item = {
    id, cat, type, num: Number(col(row, 'num')) || out.length + 1,
    stem: prettyIsotopes(stem),
    opts: opts.map(o => ({ k: o.k, t: prettyIsotopes(o.t), i: o.i })),
    ans, imgs
  }
  const exp = col(row, '解析')
  if (exp) item.exp = prettyIsotopes(exp)   // 没有解析就不写这个字段，省体积
  out.push(item)
})

if (errors.length) {
  console.error('❌ 发现 ' + errors.length + ' 个问题：')
  errors.slice(0, 30).forEach(e => console.error('  - ' + e))
  if (errors.length > 30) console.error('  ...还有 ' + (errors.length - 30) + ' 个')
  process.exit(1)
}

const js = '// 自动生成，勿手改。源文件：bank/questions.csv（用 Excel 编辑后执行 node tools/build-bank.js）\n' +
  'module.exports = ' + JSON.stringify(out) + '\n'
fs.writeFileSync(OUT, js)

const byCat = {}
out.forEach(q => { const k = q.cat + '/' + q.type; byCat[k] = (byCat[k] || 0) + 1 })
console.log(`✅ 已生成 data/questions.js：${out.length} 题，${(Buffer.byteLength(js) / 1024).toFixed(1)} KB`)
Object.entries(byCat).sort().forEach(([k, v]) => console.log(`   ${k}: ${v}`))
