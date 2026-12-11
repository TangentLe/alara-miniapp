const navbar = require('../../utils/navbar')

Component({
  data: { statusBarHeight: 20, navHeight: 44, rightPad: 96 },
  lifetimes: {
    attached() { this.setData(navbar.metrics()) }
  },
  pageLifetimes: {
    resize() { this.setData(navbar.metrics()) }
  }
})
