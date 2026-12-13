// 首次构建或隔离测试使用。更新已发布的小程序时务必沿用原密钥。
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const file = path.resolve(__dirname, '../utils/backup-key.local.js')
const bytes = Array.from(crypto.randomBytes(32))
fs.writeFileSync(file, 'module.exports = ' + JSON.stringify(bytes) + '\n', { flag: 'wx', mode: 0o600 })
console.log('已生成本地备份密钥，请单独安全保存，后续版本需使用同一份。')
