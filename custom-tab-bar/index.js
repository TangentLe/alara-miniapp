// 悬浮胶囊导航（自定义 tabBar）：纯文字
Component({
  data: {
    selected: 0,
    list: [
      { path: '/pages/index/index', label: '刷题' },
      { path: '/pages/exam/exam', label: '模拟' },
      { path: '/pages/wrong/wrong', label: '错题' }
    ]
  },

  methods: {
    onTap(e) {
      const { path, index } = e.currentTarget.dataset
      if (index === this.data.selected) return
      wx.switchTab({ url: path })
    }
  }
})
