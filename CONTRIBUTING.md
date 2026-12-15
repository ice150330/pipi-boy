# Contributing to Fan Soule

欢迎一起打磨 **梵·醺儿（Fan Soule）**！下面是本地开发、测试与发版的标准流程。

## 开发环境要求

- **macOS 14.2+**（Apple Silicon 推荐；需要 Xcode Command Line Tools 提供 `swiftc`）
- **[Bun](https://bun.sh/) 1.1+**

## 目录结构

```text
fan-soule/
├── macos/          # 原生 Swift NSPanel / WKWebView / CoreAudio / 快捷键宿主
├── daemon/         # Bun HTTP/WebSocket 本地守护进程（状态机、酒单轮盘、记忆、LLM、音乐、Magpie/Herdr）
├── web/            # 透明浮窗主舞台、悬浮吧台、63张图鉴、收工账单与偏好设置 UI
├── config/         # 默认状态配置 (states.json) 与本地运行时数据（已 gitignore）
├── assets/gifs/    # 63 张全透明底动图与梗图素材
├── integrations/   # Pi / OMP / Zsh / Git 联动脚本
├── scripts/        # 独立 .app / .dmg / .zip 打包发布脚本
├── tests/          # bun:test 自动化测试套件
└── bin/fan-soule   # 开发者 CLI 启动与调试工具
```

## 本地开发与校验

```bash
# 启动开发模式（自动编译 Swift + 启动本地 Bun 守护进程）
bun run start

# 改完代码后一键重启
bun run restart

# 跑全量测试 + Swift 编译检查（与 CI 一致）
bun run check

# 仅跑单元测试与语法检查
bun test

# 本地打一份双击即用的独立 .app + .dmg + .zip（输出到 dist/）
bun run package:mac
```

## 提交与 PR 规范

1. 遵循 [Conventional Commits](https://www.conventionalcommits.org/)（如 `feat: ...`、`fix: ...`、`refactor: ...`、`docs: ...`）。
2. 提交前请确保 `bun run check` 全部通过。
3. 切勿提交 `config/user-settings.json`、`config/memory.json`、`config/bac-state.json` 或任何 API Key（已在 `.gitignore` 中排除）。

## 发布新版本（Release）

1. 更新 `package.json` 中的 `version` 与 `CHANGELOG.md`。
2. 提交变更并打上 `v` 开头的语义化标签：
   ```bash
   git tag v0.2.0
   git push origin main --tags
   ```
3. GitHub Actions（`.github/workflows/release.yml`）会自动运行测试、编译独立 `FanSoule.app`、打包 `.dmg` / `.zip` 与 `SHA256SUMS.txt` 并发布 GitHub Release。
