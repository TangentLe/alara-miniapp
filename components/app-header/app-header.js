// 小程序品牌头：头像 + 名称（第二行留空），位置与微信胶囊对齐
Component({
  properties: {
    title: { type: String, value: '辐射防护RT刷题' }
  },

  data: {
    statusBarHeight: 20,
    navHeight: 44,
    rightPad: 96
  },

  lifetimes: {
    attached() {
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      const sb = win.statusBarHeight || 20
      let mb = null
      try { mb = wx.getMenuButtonBoundingClientRect() } catch (e) { mb = null }
      const navHeight = mb && mb.height ? (mb.top - sb) * 2 + mb.height : 44
      const rightPad = mb && mb.left ? (win.windowWidth - mb.left) + 12 : 100
      this.setData({ statusBarHeight: sb, navHeight: navHeight, rightPad: Math.round(rightPad) })
    }
  }
})
