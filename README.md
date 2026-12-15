# 辐射安全题库 · 小程序

放射治疗方向辐射安全考核题库的离线刷题小程序（微信原生框架）。

- 题库：**747 题**
  - 文字题 543：基础知识 167单选/57多选 · 法律法规 113/53 · 专业实务 101/52
  - 图片题 204：单选 94 · 多选 110
- 功能：刷题（顺序/随机）、模拟考试（40单选+10多选，120分/90及格）、错题回顾（复习卡/错题列表/错题重做）
- 数据全部本地存储，无后端、无网络请求

## 微信隐私声明

在[微信公众平台](https://mp.weixin.qq.com/)的「设置 → 服务内容声明 → 用户隐私保护指引」中，按下表填写用途。请核对当前小程序和版本，补齐运营者真实联系方式、信息保存期限及平台要求的其他项目，提交并确认生效。可上传 [UTF-8 格式的补充说明](docs/privacy-supplement.txt)。

| 信息或权限 | 对应接口 | 用途（可直接填写） |
| --- | --- | --- |
| 选中的文件 | `wx.chooseMessageFile` | 在你点击恢复进度后，在本机读取并校验你从微信聊天中选中的加密备份文件，用于恢复学习进度。文件不上传至开发者服务器。 |
| 相册（仅写入） | `wx.saveImageToPhotosAlbum` | 在你点击保存时，将你预览的题目、刷题日历或模拟考试成绩图片保存到系统相册。不读取相册中的照片。 |
| 陀螺仪传感器 | `wx.startGyroscope`、`wx.onGyroscopeChange` | 在首页根据设备转动调整导航栏的光影效果。仅在本机实时处理，不保存或上传传感器数据。 |

「考试日期」页和首页右滑面板提供指引入口。阅读说明不会代替用户授权。点击恢复进度后，支持的微信版本会先通过 [wx.requirePrivacyAuthorize](https://developers.weixin.qq.com/miniprogram/dev/api/open-api/privacy/wx.requirePrivacyAuthorize.html) 确认隐私授权，再调用文件选择器。已经同意过当前指引时，微信可以直接打开文件列表，无需单独申请相册权限。

遇到 112 时，先核对对应小程序微信指引正文中的「选中的文件」是否已生效。如果正文已有该项，请完全退出微信，再重新打开同一版本测试，保留本机学习数据。仍然失败时，请记录弹窗标题、微信版本和发生时间，区分隐私授权和文件选择两个阶段。

参考微信官方[隐私协议开发指南](https://developers.weixin.qq.com/miniprogram/dev/framework/user-privacy/PrivacyAuthorize.html)、[指引内容与接口对照表](https://developers.weixin.qq.com/miniprogram/dev/framework/user-privacy/miniprogram-intro.html)及 [wx.openPrivacyContract](https://developers.weixin.qq.com/miniprogram/dev/api/open-api/privacy/wx.openPrivacyContract.html)。

## 提交身份约定

所有提交的作者/提交者统一为 `TanGentLine <30646247+TangentLe@users.noreply.github.com>`（GitHub 关联邮箱，会正常计入 contributions）。

审核合并 GPT / Claude 等分支后、推送前执行：

```bash
tools/claim-commits.sh
```

脚本会把 `origin/main..HEAD` 范围内新增的提交作者统一为上述身份，只改作者/提交者信息、不改代码内容（会校验重写前后 tree 一致），然后正常推送即可。若在另一台电脑克隆，先执行一次脚本或手动设置 `git config user.name` / `user.email` 为同一身份。

## 加密备份与构建

本机第一次为新项目生成密钥时，执行 `node tools/init-backup-key.js`。脚本只创建一次 `utils/backup-key.local.js`，不会覆盖已有文件。该文件已从 Git 排除。测试环境可独立生成测试密钥。

**更新已发布的小程序时，务必沿用原密钥。** 在更换开发电脑或从 Git 重新检出时，先将安全保管的同一份密钥文件放回原路径，再编译或运行测试。丢失密钥后，原加密备份无法通过新密钥恢复。

导出和恢复均在本地完成。小程序包内含跨设备解密所需的密钥，可拦截直接编辑、损坏或明文伪装的文件。控制客户端的人仍可能提取密钥或修改本地学习数据，成绩仅供自测。旧版明文文件缺少认证信息，需在旧版恢复至本机，再升级并重新导出。

## 目录

```
app.js / app.json / app.wxss     小程序入口与全局样式
docs/REQUIREMENTS.md             需求（唯一事实来源）
docs/Design.md                   视觉与交互规范
data/questions.js                题库数据（自动生成，勿手改）
assets/images/                   题目配图（自动生成）
utils/store.js                   本地存储：考试日期/进度/错题/历史
utils/bank.js                    题库索引、抽题组卷、出题队列
utils/shuffle.js                 选项打乱与判分
components/q-card/               题目渲染组件（三处复用）
components/progress-bar/         进度条
pages/index                      刷题首页
pages/setup                      考试日期设置
pages/quiz                       做题（顺序/随机/错题重做）
pages/exam                       模拟考试入口
pages/paper                      考试答题
pages/result                     考试成绩
pages/wrong                      错题入口
pages/wronglist                  错题列表
pages/cards                      复习卡
```

## 题库维护（CSV）

题库源文件是 **`bank/questions.csv`**，可以直接用 Excel 打开编辑，改完执行：

```bash
node tools/build-bank.js     # 手动构建一次
node tools/watch-bank.js     # 监听模式：改了保存就自动重建，Ctrl+C 退出
```

脚本会校验并生成 `data/questions.js`（运行时用的模块）。校验不通过会指出具体行号和原因，不会覆盖原文件。

**CSV 列说明**

| 列 | 含义 |
|---|---|
| `id` | 题号，唯一，如 `f1-dx-0001` |
| `cat` | 分类：基础知识 / 法律法规 / 专业实务 / 图片题 |
| `type` | 题型：`single` 单选 / `multi` 多选 |
| `num` | 展示用序号 |
| `stem` | 题干 |
| `A`~`E` | 选项文字（没有的选项留空，必须从 A 开始连续） |
| `A_img`~`E_img` | 选项配图路径（`/pkg/assets/images/xxx.jpg`），没有则留空 |
| `ans` | 答案，单选 `B`，多选 `BCD` |
| `imgs` | 题干配图，多张用 `~` 分隔 |
| `解析` | 可选。答错时在做题页展示；留空则不显示解析 |

**校验规则**：id 不重复、分类/题型合法、选项连续、答案必须存在于选项中、单选只能 1 个答案、多选至少 2 个、图片路径存在。任何一条不通过都会报错并指出行号，不会生成文件。

> `bank/`、`tools/`、`docs/` 已在 `project.config.json` 的 `packOptions.ignore` 里排除，不打进小程序包。

## 分包结构

主包只放入口与不依赖图片的页面，**所有配图 + 用到图片的页面都在分包 `pkg`**：

```
主包                     分包 pkg（≤2MB）
├─ app.*                 ├─ pages/quiz       刷题做题
├─ pages/index  刷题      ├─ pages/paper      考试答题
├─ pages/exam   考试      ├─ pages/result     考试成绩
├─ pages/wrong  错题      ├─ pages/wronglist  错题列表
├─ pages/setup  设置      ├─ pages/cards      复习卡
├─ components/           └─ assets/images     全部配图
├─ data/
└─ utils/
```

> 微信限制：**主包不能引用分包里的图片**，所以用图的页面必须和图片放在同一个分包里。

| 部分 | 大小 | 上限 |
|---|---|---|
| 主包 | 0.35 MB | 2.00 MB |
| 分包 pkg | 1.71 MB | 2.00 MB |
| 合计 | 2.06 MB | 20 MB |

- `docs/` 与 `README.md` 已在 `project.config.json` 的 `packOptions.ignore` 中排除，不打进包。
- 图片在 2MB 分包上限内取最高画质：示意图 460px/质量54、照片 360px/质量46；PDF 原始渲染图共约 19MB，无法放进分包。
- 图片做过内容去重（同一张图只存一份），并去掉不需要配图的题目。
- 图片在小图上看不清时，点击图片可全屏缩放。注意 `wx.previewImage` **不能直接显示代码包内路径**，
  所以 `utils/preview.js` 会先用 `getFileSystemManager().readFile` 读成 base64、写入用户目录临时文件，
  再用临时路径调 `previewImage`（带缓存，同一张图只转一次）。

## 许可证

Copyright © 2026 TangentLe. All rights reserved.

本仓库采用 [PolyForm Strict License 1.0.0](LICENSE)，仅供**阅读和个人非商业学习**：

- 允许：阅读源码、个人非商业用途的本地研究/学习
- 禁止：商业使用、分发代码、修改后发布或基于本仓库创建衍生作品
- 需保留：版权声明与许可证声明

如需商业授权或合作，请联系作者。
