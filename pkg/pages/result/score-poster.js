const poster = require('../../../utils/poster')
const { WIDTH, LEFT, INNER, BLUE, INK, LOGO, FOOTER_HEIGHT, font, box } = poster

// 分享图只绘制成绩摘要，不带题目、作答或错题明细。
function generate(canvas, score) {
  return poster.generate(canvas, [], images => {
    const bottom = 462
    const ctx = poster.setup(canvas, WIDTH, bottom + FOOTER_HEIGHT)
    function text(value, x, y, size, color, bold = false, align = 'left') {
      ctx.textAlign = align
      ctx.font = font(size, bold)
      ctx.fillStyle = color
      ctx.fillText(String(value), x, y)
    }
    const muted = '#586F81'
    const accent = score.pass ? '#2D7064' : '#B81C22'
    text('模拟考试成绩', LEFT, 43, 25, INK, true)
    poster.logo(ctx, images[LOGO], WIDTH - LEFT - 32, 26)
    box(ctx, LEFT, 82, INNER, 168, 22, '#EAF0F5')
    text(score.score, 54, 148, 78, accent, true)
    text('/ ' + score.totalScore + ' 分', 228, 164, 23, muted)
    box(ctx, 383, 126, 104, 44, 22, score.pass ? '#E5F3EE' : '#FBECEB')
    text(score.pass ? '及格' : '不及格', 435, 149, 21, accent, true, 'center')
    text('交卷时间  ' + score.date, 55, 215, 18, muted)
    function row(y, title, right, count, points, max, color) {
      text(title, LEFT, y, 21, INK, true)
      text('答对 ' + right + ' / ' + count + ' 题', 130, y, 19, muted)
      text(points + ' / ' + max + ' 分', WIDTH - LEFT, y, 21, INK, true, 'right')
      box(ctx, LEFT, y + 24, INNER, 10, 5, '#EAF0F5')
      if (right) box(ctx, LEFT, y + 24, INNER * right / count, 10, 5, color)
    }
    row(287, '单选题', score.singleRight, 40, score.singleScore, 80, BLUE)
    row(365, '多选题', score.multiRight, 10, score.multiScore, 40, '#529185')
    text('共答对 ' + score.rightCount + ' / ' + score.totalCount + ' 题', LEFT, 441, 19, muted)
    text('错题 ' + score.wrongCount + ' 道', WIDTH - LEFT, 441, 19, muted, false, 'right')
    poster.footer(ctx, images, bottom)
  })
}

module.exports = { generate }
