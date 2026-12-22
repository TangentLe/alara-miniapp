const theme = require('../../utils/theme')
const navbar = require('../../utils/navbar')
const navLight = require('../../utils/nav-light')
const practice = require('./practice')
const exam = require('./exam')
const wrong = require('./wrong')
const preview = require('../../utils/poster-preview')
const shelf = require('./shelf')
const share = require('../../utils/share')

// 三条已有入口共用一套视图。滑动只移动视图，不改变路由或重新读取题库。
module.exports = function home(initial) {
  return {
    data: {
      darkMode: theme.isDark(),
      initial,
      active: initial,
      tabs: ['刷题', '模拟', '错题'],
      navTop: 0,
      menuSpace: 0,
      navLight: navLight.rest,
      dustVisible: false,
      landscape: false,
      phoneLandscape: false,
      tabletPortrait: false,
      ...preview.data,
      ...shelf.data,
      ...practice.data,
      ...exam.data,
      ...wrong.data
    },

    onLoad(query) {
      // 朋友圈保留原页面路径，滑动切页后需要从参数恢复分享时的模块。
      const tab = Number(query && query.tab)
      if (Number.isInteger(tab) && tab >= 0 && tab < this.data.tabs.length && tab !== initial) {
        this.setData({ initial: tab, active: tab })
      }
      this.updateLayout()
    },

    onShareAppMessage() {
      return share.message({ tab: this.data.active })
    },

    onShareTimeline() {
      const tab = this.data.active
      return share.timeline({ tab, query: tab === initial ? '' : 'tab=' + tab })
    },

    updateLayout(size) {
      const nav = navbar.metrics(size, true)
      const { landscape, phoneLandscape, tabletPortrait } = nav
      // 手机横屏把图标并入标题，右栏从侧面避开微信胶囊。
      const navTop = phoneLandscape
        ? Math.round(nav.compactTop) + 2
        : Math.round(nav.statusBarHeight + nav.navHeight) + (landscape ? 2 : 8)
      const menuSpace = phoneLandscape ? nav.buttonRight : 0
      if (navTop !== this.data.navTop || menuSpace !== this.data.menuSpace || landscape !== this.data.landscape ||
          phoneLandscape !== this.data.phoneLandscape || tabletPortrait !== this.data.tabletPortrait) {
        // 切换方向时用当前页作为新布局的起点，平时由 WXS 独立驱动动画。
        const initial = phoneLandscape !== this.data.phoneLandscape ? this.data.active : this.data.initial
        const calendarAxis = practice.calendarAxis(this.data.hm, landscape, tabletPortrait)
        this.setData({ navTop, menuSpace, landscape, phoneLandscape, tabletPortrait, calendarAxis, initial })
      }
    },

    onShow() {
      share.showMenu()
      if (!this.data.dustVisible) this.setData({ dustVisible: true })
      this.updateLayout()
      theme.sync(this)
      this.refreshProgress()
      if (this.data.active === 0 && !this.data.stats.examDate && !this.data.shelfOpen) {
        this.setupTimer = setTimeout(() => this.goSetup(), 120)
      } else {
        navLight.start(this)
      }
    },

    refreshProgress() {
      practice.refresh.call(this)
      exam.refresh.call(this)
      wrong.refresh.call(this)
    },

    toggleTheme: theme.toggle,

    onResize(event) {
      this.updateLayout(event && event.size)
    },

    onHide() {
      this.setData({ dustVisible: false })
      navLight.stop(this)
      clearTimeout(this.setupTimer)
      clearTimeout(this._shelfTimer)
      practice.clearFlips.call(this)
    },

    onUnload() {
      this.discardBackup()
      navLight.stop(this)
      this._posterTask = null
      clearTimeout(this.setupTimer)
      practice.clearFlips.call(this)
    },

    onSelect(selection) {
      this.setData({ active: selection.index })
    },

    ...preview.actions,
    ...shelf.actions,
    ...practice.actions,
    ...exam.actions,
    ...wrong.actions
  }
}
