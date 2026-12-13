// app.js
const store = require('./utils/store')
const bank = require('./utils/bank')

App({
  globalData: {
    total: bank.TOTAL
  },

  onLaunch() {
    require('./utils/backup-file').cleanExpired()
    // 首次进入若未设置考试日期，记录标记，由首页跳转设置页
    this.globalData.needSetup = !store.getExamDate()
  },

  onShow() {
    this.globalData.needSetup = !store.getExamDate()
  }
})
