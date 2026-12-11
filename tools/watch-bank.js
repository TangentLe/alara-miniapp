#!/usr/bin/env node
/**
 * 题库监听构建：bank/questions.csv 一保存就自动重新生成 data/questions.js
 *
 * 用法：node tools/watch-bank.js
 *      Ctrl+C 退出
 *
 * 用轮询（fs.watchFile）而不是 fs.watch —— Excel/WPS 保存时会替换文件，
 * fs.watch 会直接失效，轮询更稳。默认 400ms 检查一次。
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const CSV = path.join(ROOT, 'bank', 'questions.csv')
const BUILD = path.join(__dirname, 'build-bank.js')

function ts() {
  const d = new Date()
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':')
}

function build(reason) {
  try {
    const out = execFileSync(process.execPath, [BUILD], { cwd: ROOT, encoding: 'utf8' })
    process.stdout.write(`\n[${ts()}] ${reason}\n${out}`)
    process.stdout.write(`[${ts()}] 完成，小程序里重新编译/刷新即可看到\n`)
  } catch (e) {
    process.stdout.write(`\n[${ts()}] ❌ 构建失败${reason ? '（' + reason + '）' : ''}\n`)
    process.stdout.write((e.stdout || '') + (e.stderr || ''))
    process.stdout.write(`[${ts()}] 已修改的文件不会生效，修好后保存即会自动重试\n`)
  }
}

if (!fs.existsSync(CSV)) {
  console.error('找不到 ' + CSV)
  process.exit(1)
}

console.log(`👀 正在监听 ${path.relative(ROOT, CSV)}`)
console.log('   保存 CSV 后会自动重新生成 data/questions.js，Ctrl+C 退出\n')

build('首次构建')

let last = fs.statSync(CSV).mtimeMs
let timer = null
fs.watchFile(CSV, { interval: 400 }, cur => {
  const changed = cur.mtimeMs !== last
  last = cur.mtimeMs
  if (!changed) return
  clearTimeout(timer)
  timer = setTimeout(() => build('检测到 CSV 变更'), 150)   // 防止保存时的连续事件
})
