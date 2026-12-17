<p align="center">
  <img src="assets/logo.png" width="140" height="140" alt="Pipi-Boy" />
</p>

<h1 align="center">Pipi-Boy（辐射4 避难所小子）</h1>

<p align="center">
  一只住在 macOS 窗口边缘的《辐射4》避难所小子彩色桌宠。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-14.2%2B-164E87?style=flat&logo=apple&logoColor=white" alt="macOS 14.2+" />
  <img src="https://img.shields.io/badge/Swift-F05138?style=flat&logo=swift&logoColor=white" alt="Swift" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Bun-1.1%2B-F7D117?style=flat&logo=bun&logoColor=0B2442" alt="Bun" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2ea44f?style=flat" alt="MIT License" /></a>
</p>

---

**Pipi-Boy** 是以《辐射4（Fallout 4）》避难所科技吉祥物「避难所小子（Vault Boy）」为主题打造的 macOS 原生透明浮窗桌宠，采用**避难所经典蓝黄复古海报风**视觉与 63 张**全彩色透明底经典动态图**。

它平时站在你当前聚焦窗口的边缘，不抢焦点，共享屏幕或录屏时自动隐身；独立运行在 `19528` 端口和 `~/Library/Application Support/PipiBoy/` 数据目录下，可与原版应用和平共存。

## 功能

- **63 张经典彩色避难所小子动图 & 13 项避难所成就**：涵盖招牌大拇指、派对小子、行动小子、机器人专家、书呆子之怒、狗肉互动、星空睡衣「精神饱满」、动力甲点赞、旋转核子可乐·量子等，随日常互动自动解锁。
- **RADS 辐射值 & 废土补给站**：支持 6 款经典废土补给（经典核子可乐、核子樱桃双拼、鲍勃罗夫特酿私酒、核子胜利·夕阳沙士、99.5% 核子可乐·量子、消辐宁 RadAway 清零辐射）。
- **悬浮避难所核子吧台 & S.P.E.C.I.A.L. 命运转盘**：悬停即可升起蓝黄复古吧台，带 `V.A.T.S. 扫描`、`赛柯过载`、`拆解报废`、`治疗针` 4 款道具与避难所小子对赌瓶盖。
- **50 年代复古播音腔 × 黑色幽默 LLM 对话**：支持本机 Magpie 或任意 OpenAI 兼容接口，按 `⌥⇧Space` 呼出快捷聊天，支持定倒计时、切歌、记日志、点补给与切窗。
- **钻石城电台节拍摇摆 & 开发工具联动**：自动感知 Apple Music / Spotify / 网易云 / QQ 音乐节奏，自动联动 Herdr / Magpie / T3 Code 以及可选的 Pi / OMP / Zsh / Git 钩子，按 `⌘.` 一键切回完成或待审批的窗口。

## 从源码运行

需要 macOS 14.2+、Xcode Command Line Tools 与 [Bun](https://bun.sh/)（1.1+）。

```bash
bun run start        # 编译 PipiBoy.app 并启动守护进程（端口 19528）
bun run restart      # 重启应用
bun run stop         # 停止运行
bun test             # 运行测试
bun run check        # 运行全部测试 + Swift 编译检查
bun run package:mac  # 打包独立 PipiBoy.app / .dmg / .zip（输出到 dist/）
```

## 数据与隔离

- 应用标识：`dev.pipi-boy.app`（`PipiBoy.app`）
- 默认端口：`19528`（可通过 `PIPI_BOY_PORT` 覆盖）
- 本地数据目录：`~/Library/Application Support/PipiBoy/`
