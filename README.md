<p align="center">
  <img src="assets/logo.png" width="140" height="140" alt="Fan Soule" />
</p>

<h1 align="center">Fan Soule（梵·醺儿）</h1>

<p align="center">
  一只住在 macOS 窗口边缘的微醺桌宠。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-14.2%2B-111111?style=flat&logo=apple&logoColor=white" alt="macOS 14.2+" />
  <img src="https://img.shields.io/badge/Swift-F05138?style=flat&logo=swift&logoColor=white" alt="Swift" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Bun-1.1%2B-000000?style=flat&logo=bun&logoColor=fbf0df" alt="Bun" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2ea44f?style=flat" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="#安装">安装</a> ·
  <a href="#功能">功能</a> ·
  <a href="#快捷键">快捷键</a> ·
  <a href="#开发工具联动">开发工具联动</a> ·
  <a href="#从源码运行">从源码运行</a>
</p>

<p align="center">
  <img src="assets/demo.gif" width="760" alt="Fan Soule 桌面陪伴、写代码联动与音乐摇摆演示" />
</p>

---

**Fan Soule** 是以独立游戏《酒鬼女神的酒诡（Femme Soule）》中的酒之恶魔「梵·醺儿」为原型制作的 macOS 桌面陪伴应用。

她平时蹲在你正在使用的窗口边上，不抢焦点，共享屏幕或录屏时自动隐藏；无聊时可以随时把吧台升起来和她拼两杯，或者按个快捷键找她聊两句。如果你平时用终端和 AI 写代码，她也能顺便帮你盯着后台任务。

## 功能

### 窗口陪伴
- 自动跟在当前聚焦窗口的边缘，也可以切换为贴靠屏幕右侧、底部 Dock 或自由摆放。
- 透明区域可直接点击穿透，不影响正常操作；录屏或投屏时自动隐身，也支持用老板键随时藏起来。
- 久坐超过设定时间后，她会在屏幕边缘提醒你起身喝水、活动一下。

### 吧台拼酒与特调
- 鼠标移到她身上即可直接拉起悬浮吧台，在桌面上玩一局《酒鬼女神的酒诡》同款轮盘拼酒，带有窥酒镜、加倍、换杯、冰块等道具；拼酒结果会影响她的醉酒度，也会记进她的小酒本。
- 吧台里顺手塞了一个决断转盘，拿不定主意吃什么或选哪个方案时可以让她代劳。
- 右键或菜单栏可给她点 6 款不同特调（红酒、百事×可口双拼、长岛冰红茶、粉红马提尼、生命之水、冰水），不同酒水会触发不同反应与醉酒变化。

### 图鉴与日常记录
- 内置 63 张透明底动图与梗图以及 13 项成就，平时互动会自动解锁，随时可以在图鉴里翻看并让她现场演一遍。
- 每天结束时可以打开「今日酒馆收工账单」，看看当天的活跃时长、听过的歌和专属称号。

### 对话与记忆
- 可接入本机 Magpie 或任意 OpenAI 兼容接口。按 `⌥⇧Space` 就能随时和她说话，她会记住你们聊过的事情和你的日常习惯。
- 聊天时可以直接吩咐她定倒计时、切歌、记事、点酒、开吧台，或者切回某个窗口。

### 听歌与写代码联动
- 播放 Apple Music、Spotify 或 Chrome 网页音乐时，她会跟着节拍摇摆，悬停可快捷切歌。
- 写代码时能感知 AI 助手和终端状态（思考中、写代码、报错、等待审批等）。后台任务跑完或卡在确认步骤时，会弹出提醒，按 `⌘.` 就能直接切回对应窗口。

## 安装

系统要求：**macOS 14.2 及以上**（Apple Silicon）。

### 方式一：下载安装包（推荐）

1. 前往 [Releases](../../releases) 下载最新版本的 `FanSoule-vX.Y.Z-macos-arm64.dmg`（或 `.zip`）。
2. 打开镜像，将 `FanSoule.app` 拖入「应用程序」文件夹。
3. 由于应用尚未经过苹果公证，首次打开如提示「已损坏」或「无法验证开发者」，在终端执行一次以下命令后重新打开：
   ```bash
   xattr -cr /Applications/FanSoule.app
   ```
4. 启动 `FanSoule.app`。如果需要她自动跟随窗口边缘，可在「系统设置 -> 隐私与安全性 -> 辅助功能」中允许 Fan Soule。

### 方式二：本地源码运行

见下方 [从源码运行](#从源码运行)。

## 快捷键

以下快捷键均可在菜单栏「偏好设置」中自定义：

| 快捷键 | 说明 |
| :--- | :--- |
| `⌥⇧Space` | 呼出快捷聊天框 |
| `⌘.` | 切回最近完成任务或等待审批的窗口 |
| `⇧⌘.` | 老板键，一键隐藏或恢复显示 |

## 开发工具联动

如果你平时使用 AI 编码助手或终端工具，可以根据需要启用联动；不配置也不影响桌宠的基础使用。

**开箱自动识别**（无需额外配置）：
- **Herdr**：本地运行后自动连接。
- **Magpie**：自动检测本机网关，支持通过它使用的 Antigravity、Claude、Codex、Cursor 等客户端。
- **T3 Code**：自动感知任务状态与完成提醒。

**可选手动接入**：

一行命令自动安装 Pi / OMP 扩展，并把 Zsh 与 Git 联动脚本下载到本地（无需 clone 仓库或安装 Bun；源码模式下也可运行 `bun run install:hooks`）：

```bash
curl -fsSL https://raw.githubusercontent.com/wakaka6/fan-soule/main/integrations/install-integrations.sh | bash
```

如需启用终端与 Git 联动，再按需执行：

```bash
# Zsh 命令耗时与报错联动（追加到 ~/.zshrc）
source "$HOME/Library/Application Support/FanSoule/integrations/shell/fan-soule-zsh.zsh"

# Git 提交吐槽钩子（在目标仓库根目录执行）
cp "$HOME/Library/Application Support/FanSoule/integrations/git/post-commit" .git/hooks/post-commit
chmod +x .git/hooks/post-commit
```

## 数据与隐私

- 所有状态、设置与记忆均保存在本地（`~/Library/Application Support/FanSoule/`）。
- 除你主动配置的对话模型接口外，应用不会向任何第三方服务器发送数据。

## 从源码运行

需要 macOS 14.2+、Xcode Command Line Tools 与 [Bun](https://bun.sh/)（1.1+）。

```bash
git clone https://github.com/wakaka6/fan-soule.git
cd fan-soule

# 首次运行会自动编译并启动
bun run start
```

常用开发命令：

```bash
bun run restart      # 重启应用
bun run stop         # 停止运行
bun test             # 运行测试
bun run check        # 运行测试与编译检查
bun run package:mac  # 打包独立的 .app / .dmg / .zip（输出到 dist/）
```

项目目录结构、提交规范与发版流程请参考 [CONTRIBUTING.md](CONTRIBUTING.md)，版本变更记录见 [CHANGELOG.md](CHANGELOG.md)。

## 致谢与许可

- 本项目代码采用 [MIT License](LICENSE) 开源。
- 角色动图与梗图素材源自 B 站 UP 主 `Katyushark` 分享的《酒鬼女神の酒诡梵醺儿GIF透明底第二版》（原作独立游戏《酒鬼女神的酒诡 / Femme Soule》），素材版权归原作者所有，仅供非商业个人娱乐与同人交流使用。
