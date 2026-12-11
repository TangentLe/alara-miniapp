// 悬浮胶囊导航（自定义 tabBar）
Component({
  data: {
    selected: 0,
    list: [
      { path: '/pages/index/index', label: '刷题', icon: 'tab-quiz' },
      { path: '/pages/exam/exam', label: '考试', icon: 'tab-exam' },
      { path: '/pages/wrong/wrong', label: '错题', icon: 'tab-wrong' }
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
