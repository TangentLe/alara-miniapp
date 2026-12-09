# 辐射安全题库 · 小程序

放射治疗方向辐射安全考核题库的离线刷题小程序（微信原生框架）。

- 题库：**747 题**
  - 文字题 543：基础知识 167单选/57多选 · 法律法规 113/53 · 专业实务 101/52
  - 图片题 204：单选 94 · 多选 110
- 功能：刷题（顺序/随机）、随机组卷（40单选+10多选，120分/90及格）、错题回顾（复习卡/错题列表/错题重做）
- 数据全部本地存储，无后端、无网络请求

## 目录

```
app.js / app.json / app.wxss     小程序入口与全局样式
docs/REQUIREMENTS.md             需求（唯一事实来源）
docs/Design.md                   视觉与交互规范
data/questions.js                题库数据（自动生成，勿手改）
assets/images/                   题目配图（自动生成）
utils/store.js                   本地存储：考试日期/进度/错题/历史
utils/bank.js                    题库索引、组卷、出题队列
utils/shuffle.js                 选项打乱与判分
components/q-card/               题目渲染组件（三处复用）
components/progress-bar/         进度条
pages/index                      刷题首页
pages/setup                      考试日期设置
pages/quiz                       做题（顺序/随机/错题重做）
pages/exam                       组卷入口
pages/paper                      组卷答题
pages/result                     组卷成绩
pages/wrong                      错题入口
pages/wronglist                  错题列表
pages/cards                      复习卡
```

## 数据重新生成（改了 PDF 才需要）

解析脚本在 DSH 工作区 `scripts/`：

```bash
cd <本地工具链>
.venv/bin/python scripts/parse_fangshe.py    # 文字题 -> build/questions_fangshe.json
.venv/bin/python scripts/parse_tupian.py     # 图片题 -> build/questions_tupian.json
.venv/bin/python scripts/assemble.py         # 合并答案 + 压缩图片 -> build/questions_all.json + assets/images
.venv/bin/python scripts/gen_data.py         # -> data/questions.js
```

`assemble.py` 会校验：题量、答案字母是否都在选项里、单选是否只有一个答案，任何一条不合格都会打印出来（当前为 0 个问题）。

## 体积

| 部分 | 大小 |
|---|---|
| `assets/images`（195 张） | 1.35 MB |
| `data/questions.js` | 0.31 MB |
| 代码（pages/components/utils） | 0.07 MB |
| **合计（打包）** | **1.73 MB / 上限 2.00 MB** |

- `docs/` 与 `README.md` 已在 `project.config.json` 的 `packOptions.ignore` 中排除，不打进包。
- 图片按用途压缩：示意图 400px/质量48，照片 300px/质量42，并做过内容去重（同一张图只存一份）。
- 图片在小图上看不清时，点击图片可全屏缩放（`wx.previewImage`）。
- **余量只有约 0.27MB**，后续大量加题或加图需要重新评估。
