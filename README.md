# 🍷 Fan Soule — 梵醺儿 Vibe Coding 桌宠

基于 UP 主 `Katyushark` 的《酒鬼女神の酒诡梵醺儿GIF透明底第二版》（56 张全透明底 GIF + 废稿/梗图）打造的 macOS 原生透明浮窗桌宠，深度联动 **Kitty + Herdr + Pi + OMP (oh-my-pi) + Git**。

## 核心特性

1. **🍺 酒桌模式（Window-Sticky）**
   - 原生 Swift `NSPanel` + 透明 `WKWebView`，通过 CoreGraphics 自动追踪当前活跃的 **Kitty** 窗口上沿，半身趴在窗口边框后“露头监工”（绝不抢键盘焦点、透明区域智能鼠标穿透）。
   - Kitty 未显示时自动切到屏幕右边缘探头偷看；也可从菜单栏 `🍷` 或右键随时切换：贴 Kitty / 右边缘偷看 / 底部 Dock / 自由拖拽。
2. **🤖 AI Agent 实时情绪状态机（Pi / OMP / Herdr）**
   - 待机、托腮思考、思考超 15 秒切**「梵醺儿战术蠕动」**、疯狂改代码、等你点 Approve 催促、测试全绿欢呼、报错白眼雷劈、连错 3 轮蚊香眼晕眩。
3. **🧪 Token 醉酒度（BAC）与 99.5% 生命之水警告**
   - 实时采集 `pi` / `omp` 的 Token 消耗与 Context 占用率换算成醉酒度（清醒 → 微醺 → 喝醉）。
   - Context 或 BAC ≥ 85% 时弹出 **「生命之水 99.5%」** 梗图提醒你 `/compact` 醒酒。
   - 右键或菜单栏可随时手动「倒一杯」「灌生命之水」「喝水醒酒」。
4. **👯 Herdr 多 Agent「酒桌开趴分身术」**
   - 自动连接 `~/.config/herdr/herdr.sock` 轮询活跃的 Agent/Pane（无需额外配置），多任务并发时在窗口上沿冒出迷你梵醺儿分身，各自带状态指示灯与标签，同时与 `pi`/`omp` 扩展事件按 `HERDR_PANE_ID` 自动合并。
5. **💬 Git & Kitty/Zsh 损友毒舌弹幕**
   - 敷衍 commit（`wip`/`fix`/`111`）触发死鱼眼吐槽；净删代码重构举杯欢呼；`git push --force` / `rm -rf` 触发黑化灵魂出窍；深夜编码劝睡。
6. **🐛 防久坐「梵醺儿战术蠕动」全屏整活**
   - 连续编码达到阈值（默认 45 分钟，可在 `config/states.json` 调整 `sedentaryMinutes`），梵醺儿直接切战术蠕动满屏横穿代码编辑器，点「🥂 干杯！我喝水了」才放过你（或先苟 10 分钟）。
7. **🎵 音乐联动（Apple Music / Spotify / Chrome 音乐页）**
   - 自动检测当前正在播放的曲目（支持 **Apple Music**、**Spotify**，以及 Chrome 里的 YouTube Music / 网易云 / QQ音乐 / Spotify Web / SoundCloud）。
   - 根据曲风与 BPM 自动让梵醺儿跟着节拍摇起来（摇滚/电音大摇、爵士/Lo-fi 微醺慢摇、emo 深夜听歌），配合 **漂浮音符 + 迷你三段均衡器歌名药丸**，并支持点药丸直接 `⏯` 播放暂停 / `⏭` 切歌！

## 快速启动

```bash
# 1. 启动后台守护进程 + 桌面悬浮窗（菜单栏出现 🍷）
./bin/fan-soule start

# 2. 跑一遍全状态演示（思考、多 Agent 分身、审批催促、敷衍 commit 吐槽、99.5% 生命之水）
./bin/fan-soule demo

# 3. 马上体验防久坐「战术蠕动」
./bin/fan-soule wiggle
```

## 挂载 Vibe Coding 联动

### Pi & OMP（一键软链扩展）
```bash
./bin/fan-soule install
```
这会把 `integrations/pi-omp/fan-soule-bridge.ts` 软链到：
- `~/.pi/agent/extensions/fan-soule.ts`
- `~/.omp/agent/extensions/fan-soule.ts`

（守护进程未启动时扩展会自动静默跳过，对 `pi`/`omp` 零延迟、零副作用。）

### Herdr（开箱即用）
守护进程默认读取 `~/.config/herdr/herdr.sock` 的 `session.snapshot`，只要 Herdr 在跑，多 Pane / 多 Agent 分身就会自动生效。

### Kitty / Zsh 终端钩子（可选）
在 `~/.zshrc` 末尾追加一行：
```zsh
source /Users/wkk/code/fun/fan-soule/integrations/shell/fan-soule-zsh.zsh
```

### Git `post-commit` 吐槽钩子（可选）
复制到任意仓库的 `.git/hooks/post-commit`（或放到你的全局 `core.hooksPath`）：
```bash
cp /Users/wkk/code/fun/fan-soule/integrations/git/post-commit .git/hooks/post-commit
chmod +x .git/hooks/post-commit
```

## 常用 CLI 命令

```bash
./bin/fan-soule start     # 启动（如未编译会自动编译 macOS App）
./bin/fan-soule stop      # 停止 App 与后台守护进程
./bin/fan-soule restart   # 重启
./bin/fan-soule status    # 查看当前状态、BAC、活跃分身与 Herdr 连接状态
./bin/fan-soule drink     # 倒一杯 (+12% BAC)
./bin/fan-soule ethanol   # 灌一瓶 99.5% 生命之水
./bin/fan-soule wiggle    # 立即触发防久坐战术蠕动
./bin/fan-soule sober     # 喝水醒酒（重置 BAC 和久坐计时）
./bin/fan-soule demo      # 跑一遍全特性演示
```
