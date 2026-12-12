// node tools/test-bank-format.js — 题库排版规范自检（题干 / 选项）
const assert = require('node:assert/strict')
const bank = require('../utils/bank')

const CJK = /[\u4e00-\u9fff]/
const ASCII = /[0-9A-Za-z\u03b1-\u03c9\u0391-\u03a9\u03bc\u00d7\u00f7]/
const stripMarkup = t => t.replace(/[\^_]\{[^}]*\}/g, '@') // 核素/上下标标记不参与排版判断

let checked = 0
const fails = []
function check(id, field, raw) {
  checked++
  const text = stripMarkup(raw || '')
  const fail = msg => fails.push(id + ' ' + field + ': ' + msg + ' | ' + raw)
  if (/\s{2,}/.test(raw)) fail('连续空格')
  if (new RegExp(CJK.source + ASCII.source).test(text) || new RegExp(ASCII.source + CJK.source).test(text)) fail('中文与数字/字母/符号紧贴')
  // 下划线按「普通文字」参与排版：标点检查时先去掉它两侧的空格
  const punctView = raw.replace(/ *_{7} */g, '_______')
  if (/ +[，。、；：？！）》】]/.test(punctView) || /[（《【] +/.test(punctView)) fail('中文标点旁有空格')
  if (/_{3,}/.test(raw) && !/_{7}(?!_)|(?<!_)_{7}/.test(raw)) fail('下划线长度不是 7')
  for (const m of raw.matchAll(/_{7}/g)) {
    const before = m.index > 0 ? raw[m.index - 1] : ''
    const after = raw[m.index + 7]
    if (before && before !== ' ') fail('下划线前缺空格')
    if (after !== undefined && after !== ' ') fail('下划线后缺空格')
    if (m.index > 1 && raw[m.index - 2] === ' ') fail('下划线前多空格')
    if (after === ' ' && raw[m.index + 8] === ' ') fail('下划线后多空格')
  }
  if (/[,;:](?![0-9])/.test(text)) fail('半角逗号/分号/冒号')
  if (/\.(?![0-9])(?<![0-9A-Za-z]\.)/.test(text.replace(/[A-Za-z0-9/.\-]*\.[A-Za-z0-9]+/g, ''))) fail('半角句点')
}

for (const q of bank.all()) {
  check(q.id, 'stem', q.stem)
  if (/[（(][\s_]*[）)]/.test(q.stem)) fails.push(q.id + ' stem: 仍有空白括号')
  if (!/_{7}/.test(q.stem) && /_{2,}/.test(q.stem)) fails.push(q.id + ' stem: 下划线长度不是 7')
  for (const opt of q.opts) {
    if (!opt.t) continue
    check(q.id, 'opt' + opt.k, opt.t)
    if (/^\s/.test(opt.t)) fails.push(q.id + ' opt' + opt.k + ': 首字前有空格')
  }
}

assert.deepEqual(fails.slice(0, 10), [], '排版问题共 ' + fails.length + ' 处：\n' + fails.slice(0, 10).join('\n'))
console.log('题库排版通过：' + checked + ' 个字段（中文与数字/符号间单空格、全角标点、无首空格、空白括号已变 _______)')
