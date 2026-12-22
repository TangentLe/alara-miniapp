// 转发给朋友 / 分享到朋友圈的官方接入。
// 文档：https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/share.html
//       https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/share-timeline.html
const COVER = '/assets/share-cover.jpg' // 好友转发卡片，5:4
const TIMELINE_COVER = '/assets/share-timeline.jpg' // 朋友圈，1:1
const HOME = '/pages/index/index'
const QUIZ = '/pkg/pages/quiz/quiz'
const TITLE = '辐射安全与防护考核'
const TABS = [
  { path: HOME, cover: COVER, square: TIMELINE_COVER },
  { path: '/pages/exam/exam', cover: '/assets/share-exam.jpg', square: '/assets/share-exam-timeline.jpg' },
  { path: '/pages/wrong/wrong', cover: '/assets/share-wrong.jpg', square: '/assets/share-wrong-timeline.jpg' }
]

function showMenu(menus) {
  if (!wx || typeof wx.showShareMenu !== 'function') return false
  try {
    wx.showShareMenu({
      menus: menus || ['shareAppMessage', 'shareTimeline'],
      fail() {}
    })
    return true
  } catch (e) {
    return false
  }
}

// onShareAppMessage 返回值：title / path / imageUrl（5:4）。
function message(opts) {
  const o = opts || {}
  const tab = TABS[o.tab] || TABS[0]
  return {
    title: TITLE,
    path: o.path || tab.path,
    imageUrl: o.imageUrl || tab.cover
  }
}

// onShareTimeline 返回值：title / query / imageUrl（1:1）；不能自定义页面路径。
function timeline(opts) {
  const o = opts || {}
  const tab = TABS[o.tab] || TABS[0]
  const out = { title: TITLE, imageUrl: o.imageUrl || tab.square }
  if (o.query) out.query = o.query
  return out
}

// 分享单题：按搜索练习打开，并标记 from=share（标题「题目练习」、返回首页）。
function quizLink(id) {
  return QUIZ + '?mode=search&id=' + encodeURIComponent(id) + '&from=share'
}

// 分享到朋友圈后打开的是微信「单页模式」，可按场景值 1154 判断（文档「页面适配」）。
function isSinglePage() {
  try {
    const opt = typeof wx.getEnterOptionsSync === 'function' ? wx.getEnterOptionsSync()
      : (typeof wx.getLaunchOptionsSync === 'function' ? wx.getLaunchOptionsSync() : null)
    return !!(opt && opt.scene === 1154)
  } catch (e) {
    return false
  }
}

module.exports = { COVER, TIMELINE_COVER, HOME, QUIZ, TITLE, showMenu, message, timeline, quizLink, isSinglePage }
