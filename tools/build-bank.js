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

/* ── 角标排版标记 ──────────────────────────────────────────────
 * 构建时把下面这些平铺写法转成 ^{上标} / _{下标}，由 components/iso-text 渲染：
 *   60Co → ^{60}Co          22286Ra → ^{222}_{86}Ra
 *   1×106eV → 1×10^{6}eV    10-19C → 10^{-19}C
 *   50m2 → 50m^{2}          T1/2 → T_{1/2}
 * ─────────────────────────────────────────────────────────────── */
const ISO_SIMPLE = ['1H', '2H', '3H', '3He', '14C', '18F', '60Ni', '60Co', '60mCo',
  '90Sr', '91Y', '99Te', '137Cs', '192Ir', '206Pb', '208Pb', '210Pb', '214Pb',
  '208Tl', '210Po', '226Ra', '252Cf']
const ISO_EXPLICIT = {
  '22286Ra': '^{222}_{86}Ra',
  '21484Po': '^{214}_{84}Po',
  '178O': '^{17}_{8}O',
  '179O': '^{17}_{9}O',
  '179F': '^{17}_{9}F',
  '178F': '^{17}_{8}F',
  '73Li4': '^{7}_{3}Li_{4}'
}
const ISO_MAP = Object.assign({}, ISO_EXPLICIT)
ISO_SIMPLE.forEach(tok => {
  const m = tok.match(/^(\d{1,3})(m?)([A-Z][a-z]?)$/)
  if (m) ISO_MAP[tok] = '^{' + m[1] + (m[2] || '') + '}' + m[3]
})
const ISO_ENTRIES = Object.entries(ISO_MAP).sort((a, b) => b[0].length - a[0].length)
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// 科学计数法里常见的固定写法（避免误伤 100MeV、100mSv 这类普通数值）
const SCI_EXPLICIT = { '103mGy': '10^{3}mGy', '106eV': '10^{6}eV', '103eV': '10^{3}eV' }

/** 题干结尾的「（  ）」和句号不属于正文，去掉，让题干更干净 */
function stripStemTail(text) {
  if (!text) return text
  return text
    .replace(/[（(]\s*[）)]\s*[。．.]?\s*$/, '')
    .replace(/[。]+\s*$/, '')        // 结尾句号也去掉
    .replace(/\s+$/, '')
    .trim()
}

/** 选项末尾的句号不显示 */
function stripOptionTail(text) {
  if (!text) return text
  return text.replace(/[。]+\s*$/, '').trim()
}

function prettyText(text) {
  if (!text) return text
  let out = text

  // 1) 同位素（前后不能紧贴数字/字母）
  for (const [plain, rich] of ISO_ENTRIES) {
    out = out.replace(new RegExp(`(?<![0-9A-Za-z])${esc(plain)}(?![0-9A-Za-z])`, 'g'), rich)
  }

  // 2) 固定写法的科学计数
  for (const [plain, rich] of Object.entries(SCI_EXPLICIT)) {
    out = out.split(plain).join(rich)
  }

  // 3) ×10ⁿ ：指数 1~2 位，可带负号
  out = out.replace(/×10(-?)(\d{1,2})(?!\d)/g, (m, sign, exp) => '×10^{' + sign + exp + '}')

  // 3.5) 通用科学计数法：103mGy、107μGy、10-19C
  out = out.replace(/(?<![0-9])10(?!0)(-?)(\d{1,2})(?![0-9])(?=[A-Za-zμ])/g,
    (m, sign, exp) => '10^{' + sign + exp + '}')

  // 4) 单位指数：m2 / cm2 / m3 …
  out = out.replace(/(?<![A-Za-z])(m|cm|mm|km|nm)([23])(?![0-9A-Za-z])/g,
    (m, unit, exp) => '{{U}}' + unit + '^{' + exp + '}')
  out = out.split('{{U}}').join('')

  // 5) 半衰期符号
  out = out.split('T1/2').join('T_{1/2}')
  out = out.split('1/2T').join('^{1/2}T')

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
    stem: prettyText(stripStemTail(stem)),
    opts: opts.map(o => ({ k: o.k, t: prettyText(stripOptionTail(o.t)), i: o.i })),
    ans, imgs
  }
  const exp = col(row, '解析')
  if (exp) item.exp = prettyText(exp)   // 没有解析就不写这个字段，省体积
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
