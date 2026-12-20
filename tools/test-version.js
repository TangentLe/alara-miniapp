// node tools/test-version.js — 负一屏版本号来源：正式版读后台线上版本号，其余回退常量
const assert = require('node:assert/strict')
const version = require('../utils/version')

assert.equal(version.FALLBACK, '6.3.2')
// 正式版：显示微信后台的线上版本号（后台填什么就显示什么）
global.wx = { getAccountInfoSync: () => ({ miniProgram: { envVersion: 'release', version: '6.3.2' } }) }
assert.equal(version.current(), '6.3.2')
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'release', version: 'v6.3.2-beta.1' } })
assert.equal(version.current(), 'v6.3.2-beta.1')
// 体验版 / 开发版：微信不返回线上版本号，按本次发版常量显示
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'trial', version: '' } })
assert.equal(version.current(), '6.3.2')
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'develop', version: '' } })
assert.equal(version.current(), '6.3.2')
// 非正式版即使意外带了 version 也仍用常量
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'trial', version: '9.9.9' } })
assert.equal(version.current(), '6.3.2')
// 正式版拿不到版本号（旧基础库/异常）：回退常量
wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'release', version: '' } })
assert.equal(version.current(), '6.3.2')
// 无接口 / 调用异常：安全回退常量
wx.getAccountInfoSync = undefined
assert.equal(version.current(), '6.3.2')
wx.getAccountInfoSync = () => { throw new Error('blocked') }
assert.equal(version.current(), '6.3.2')
console.log('版本号读取：正式版自动同步后台版本，体验版/开发版回退常量 6.3.2，异常安全降级通过')
