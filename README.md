# 🍷 Fan Soule — 梵·醺儿 macOS 桌宠

> 地狱酒吧「万魔殿」的酒之恶魔 **梵·醺儿（Femme Soule）** 偷偷溜到了你的屏幕边沿。  
> 基于原生 Swift `NSPanel` + 透明 `WKWebView` + Bun 本地守护进程打造，融合 **悬浮吧台轮盘拼酒**、**63 张全透明动图图鉴**、**KV-Cache 活人感 LLM 陪伴** 与 **Vibe Coding（Pi / OMP / Herdr / Magpie / Git）** 深度联动。

---

## 核心特性

1. **🎯 无感贴窗陪伴（零穿帮 · 零抢焦 · 录屏隐身）**
   - 原生 Swift 浮窗自动追踪当前聚焦窗口/输入框上沿，支持 5 种停靠模式（聚焦对话框 / 贴 Kitty 酒桌 / 右边缘 90° 横向探头 / 底部 Dock / 自由小酒台）与 3 种全屏策略。
   - 像素级透明鼠标穿透、老板键一键隐身（`⇧⌘.`）、共享屏幕/录屏自动防社死隐身（`sharingType = .none`）。
2. **🎲 桌面悬浮「万魔殿轮盘拼酒」& 决断转盘**
   - 鼠标悬停在醺儿身上点击 **「🍸 升起吧台 · 拼酒」**，无需开新窗口，深紫木纹霓虹吧台直接从透明悬浮层升起，面对面复刻《酒鬼女神的酒诡》：
   - 真实玻璃 Shot 酒杯、弹指抛酒杯动画、4 种酒桌道具（🔍 窥酒镜 / 🥃 加倍烈度 / 🔄 偷梁换柱 / 🧊 冰块醒神），支持直接点酒杯自饮、点醺儿敬酒，胜负实时联动她的真实醉酒度（BAC）与小酒本记忆。
   - 吧台原地可切换 **「🔮 决断转盘」**，纠结晚饭/代码方案时让醺儿替你拍板。
3. **🍸 特调酒单 & 63 张全表情图鉴与成就墙**
   - 右键或菜单栏提供 6 款万魔殿特调（招牌红酒 / 百事×可口禁忌双拼 / 长岛冰红茶 / 地狱粉红马提尼 / 99.5% 生命之水 / 冰水醒酒），点单触发对应梗图浮卡与动态台词。
   - 自动收录日常互动解锁的全部 **63 张动图/梗图** 与 **13 项酒馆成就**，在图鉴页可随时点选让桌面醺儿现场演绎。
4. **🧠 活人感 LLM 引擎 + 万魔殿小酒本**
   - 面向 Prompt Cache 设计的粘性会话（支持本机 Magpie 网关或任意 OpenAI 兼容接口），闲置时自动趁热缓存写酒记并定期蒸馏长期画像。
   - 按 `⌥⇧Space` 呼出快捷聊天，支持直接吩咐她：定倒计时、切歌、记事、点特调、开吧台拼酒、打开图鉴或切回指定窗口。
5. **🤖 Vibe Coding 全家桶联动 + 今日酒馆收工账单**
   - 深度联动 **Pi / OMP / Herdr / Magpie / Git / Zsh**：思考、疯狂施工、等待审批催促、报错雷劈、敷衍 commit 吐槽、高危命令灵魂出窍、Token/配额监控。
   - 后台任务完工或等审批时弹出切回提示，按 **`⌘.`** 一键跳回对应窗口。
   - 随时打开 **「📜 今日酒馆收工账单」** 查看当日活跃时长、Token、听歌与专属酒馆称号。
6. **🎵 音乐节拍联动 & 🐛 防久坐战术蠕动**
   - 自动识别 Apple Music、Spotify 及 Chrome 网页音乐，结合 CoreAudio 实时律动让醺儿踩点摇摆，支持悬浮药丸切歌。
   - 连续久坐达到阈值触发边缘「梵醺儿战术蠕动」全屏催喝水拉伸。

---

## 快速安装

### 方式一：下载独立 DMG（推荐 · 无需安装 Bun）
1. 前往 GitHub Releases 下载最新版 `FanSoule-vX.Y.Z-macos-arm64.dmg`（或 `.zip`）。
2. 将 `FanSoule.app` 拖入「应用程序 (`/Applications`)」。
3. 首次打开如遇 macOS 未公证提示，在终端执行一次放行即可：
   ```bash
   xattr -cr /Applications/FanSoule.app
   ```
4. 双击启动 `FanSoule.app`（内置守护进程会自动拉起与退出，个人数据保存在 `~/Library/Application Support/FanSoule/`）。

### 方式二：从源码运行（开发者模式）
需要 macOS 14.2+、Xcode Command Line Tools 与 [Bun](https://bun.sh/)：

```bash
git clone <your-repo-url> fan-soule
cd fan-soule

# 启动（首次会自动编译原生 macOS App 并启动本地守护进程）
bun run start

# 常用命令
bun run restart         # 重启 App 与守护进程
bun run stop            # 停止运行
bun test                # 运行单元测试、63图鉴校验与语法检查
bun run check           # 运行全部测试 + Swift 编译检查（与 CI 一致）
bun run package:mac     # 本地构建双击即用的独立 .app / .dmg / .zip（输出至 dist/）
```

---

## 可选 Vibe Coding 联动挂载

```bash
# 1. 一键挂载 Pi & OMP 扩展（软链至 ~/.pi 与 ~/.omp）
bun run install:hooks

# 2. Herdr（自动连接 ~/.config/herdr/herdr.sock，开箱即用）
# 3. Magpie（自动检测本机 magpie 网关，开箱即用）

# 4. 可选：Zsh 命令耗时/报错联动（追加到 ~/.zshrc）
source /path/to/fan-soule/integrations/shell/fan-soule-zsh.zsh

# 5. 可选：Git post-commit 损友吐槽钩子
cp /path/to/fan-soule/integrations/git/post-commit .git/hooks/post-commit
chmod +x .git/hooks/post-commit
```

## 默认全局快捷键（均可在偏好设置自定义）

| 快捷键 | 功能 |
| :--- | :--- |
| `⌥⇧Space` | 呼出快捷聊天框（支持自然语言调用本地工具） |
| `⌘.` | 一键切回最近完工 / 等待审批的后台窗口 |
| `⇧⌘.` | 老板键：一键隐身 / 恢复显示梵·醺儿 |

---

## 致谢与许可

- 代码部分基于 [MIT License](LICENSE) 开源。
- 角色动图与梗图素材源自 B 站 UP 主 `Katyushark` 分享的《酒鬼女神の酒诡梵醺儿GIF透明底第二版》（原作独立游戏《酒鬼女神的酒诡 / Femme Soule》），素材版权归原作者所有，仅供非商业个人娱乐与同人交流使用。
