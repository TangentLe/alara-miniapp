// node tools/test-version.js — 负一屏版本号来源
const assert = require('node:assert/strict')
const version = require('../utils/version')

global.wx = { getAccountInfoSync: () => ({ miniProgram: { envVersion: 'release', version: '6.1.4' } }) }
assert.equal(version.current(), '6.1.4')
// 后台填什么就显示什么（含前缀/多段版本号）
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'release', version: 'v6.2.0-beta.1' } })
assert.equal(version.current(), 'v6.2.0-beta.1')
// 正式版却拿不到版本号（低版本基础库 / 异常）：返回空串，界面不显示乱码
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'release', version: '' } })
assert.equal(version.current(), '')
// 体验版 / 开发版微信不返回线上版本号，只能显示环境名
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'trial', version: '' } })
assert.equal(version.current(), '体验版')
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'develop', version: '' } })
assert.equal(version.current(), '开发版')
// 即使开发版意外带了 version 也优先显示（兼容模拟数据）
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'develop', version: '6.1.4' } })
assert.equal(version.current(), '6.1.4')
// 旧基础库无接口 / 调用异常：安全返回空串
wx.getAccountInfoSync = undefined
assert.equal(version.current(), '')
wx.getAccountInfoSync = () => { throw new Error('blocked') }
assert.equal(version.current(), '')
console.log('版本号读取：正式版自动同步后台版本、体验/开发版兜底、异常降级通过')
