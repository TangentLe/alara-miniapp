// 今日任务进度条「拳皇」多层算法：每满 100% 换色并从左侧覆盖，已完成轮次保留在下方。
// 首阶与主按钮同色，其余九阶取手册辅助色的浅色，保留多轮堆叠的区分度。
const BAR_COLORS = [
  'var(--brand)', // 天坛蓝
  '#E9AE40', // 金橙
  '#8FC6B4', // 青绿
  '#D77C78', // 珊瑚红
  '#CA8AB6', // 玫紫
  '#6794B8', // 辅助蓝
  '#EDCA40', // 金黄
  '#E8B2D0', // 粉色
  '#A1C15E', // 草绿
  '#7DACA3'  // 松绿
]
const BAR_TIERS = BAR_COLORS.length
const STEP_MAX = 2       // 每层最多内缩 2%
const STEP_SUM_MAX = 10  // 所有层合计内缩不超过 10%
const LAYER_MAX = 6      // 最多叠 6 层

function calcBar(done, target) {
  const t = Math.max(target || 0, 1)
  const ratio = Math.max(done, 0) / t
  if (ratio <= 0) {
    return { barLayers: [], barTopColor: '', barTopW: 0 }
  }

  // 第几阶（0 起）：0~100% 为第 0 阶，100~200% 为第 1 阶……
  // 整数百分比归入上一阶，保证刚好完成时整条铺满。
  const tier = Math.max(0, Math.ceil(ratio - 1e-9) - 1)
  const frac = Math.min(Math.max(ratio - tier, 0), 1)

  // 已完成轮次作为底层保留（每层右侧内缩），当前轮从左侧盖在最上面。
  // 超额时底层仍在，不会只剩当前轮的细条。
  const n = Math.min(tier, LAYER_MAX)
  const step = n > 0 ? Math.min(STEP_MAX, STEP_SUM_MAX / n) : 0
  const layers = []
  for (let k = 0; k < n; k++) {
    layers.push({
      w: Math.round((100 - k * step) * 10) / 10,
      c: BAR_COLORS[(tier - n + k + BAR_TIERS * 2) % BAR_TIERS]
    })
  }
  const inner = n ? 100 - n * step : 100

  return {
    barLayers: layers,
    barTopColor: BAR_COLORS[tier % BAR_TIERS],
    barTopW: Math.round(frac * inner * 10) / 10
  }
}

module.exports = { BAR_COLORS, BAR_TIERS, LAYER_MAX, calcBar }
