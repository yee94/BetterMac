# BetterMac

[![CI](https://github.com/yee94/BetterMac/actions/workflows/ci.yml/badge.svg)](https://github.com/yee94/BetterMac/actions/workflows/ci.yml)

基于 **NSH (Native Shell)** `TSX + Rust` 混合架构构建的 macOS 原生液态玻璃（Liquid Glass）菜单栏效率工具，融合三大高频能力与全套淡雅 SVG 矢量插画说明。

## 核心能力

### 1. 窗口操控
- **双触发模式**：支持 `修饰键 + 鼠标左/右键拖动`（默认 `Ctrl + Cmd`）与 `按住修饰键免点击直接滑动`。
- **智能象限缩放（Quadrants）**：3×3 九宫格自动定位最近的边或角（8 方向），也支持经典右下角缩放。
- **手感与保护**：操作时自动置顶、忽略全屏窗口、Electron / Chrome 流畅模式（拖动时临时关闭 `AXEnhancedUserInterface`）、按 `Esc` 一键取消回弹原位、按应用排除名单。

### 2. 鼠标增强
- **滚轮方向独立分离**：垂直/水平滚轮独立反转，仅作用于离散滚轮鼠标，触控板与妙控鼠标保持系统原生。
- **120Hz 物理惯性平滑滚动**：独立 Condvar 唤醒渲染线程（空闲 0% CPU），内置「利落 / 均衡 / 丝滑 / 自定义」四档手感，支持速度、时长、连滚加速，以及 `Shift + 滚轮` 横滚、`Option + 滚轮` 精细慢滚。
- **指针与微动**：IOKit 禁用/还原 macOS 指针加速度、指针速度倍率；微动防双击消抖（15~120ms）。
- **按键映射**：侧键 4/5 与中键自由绑定通用前进/后退、调度中心、切换桌面空间、App Exposé、显示桌面或禁用；支持按应用排除。

### 3. 快捷启动
- **按住空格 + 字母直达**：支持 `Space 空格`、`Caps Lock`、`右 Option ⌥`、`右 Command ⌘` 四种先导键，一键启动/切换应用、打开网页、目录或执行 Shell 命令；目标应用已在前台时支持自动隐藏切回上一个应用。
- **三层 Tap-Hold 防高速打字误触**：
  - **Prior-Idle 打字冷却保护**：刚输入常规字符后的快速空格连打自动直通打字，不吞空格。
  - **Tap-Hold-Release Rollover 判定**：先松空格再松字母按原序补发「空格 + 字母」；按住空格内轻点字母立刻瞬时触发。
  - **原生直通保护**：`⌘Space`（Spotlight）、`⌃Space`（输入法）、`⇧Space`（连打空格）及 `Space + 鼠标拖拽`（Figma / Photoshop 平移画布）全部无感直通。
- **液态玻璃浮动 HUD**：长按超过延迟时间后跨桌面空间无焦点悬浮显示键位地图，肌肉记忆盲按不闪烁。

### 4. 原生 Liquid Glass 与淡雅 SVG 插画
- 透明窗口 + macOS 原生 `NSVisualEffectView` + macOS 26/27 原生 `NSGlassEffectView`，随系统深浅色自适应。
- 全套 14 幅主题自适应淡雅 SVG 矢量插画，直观呈现每个核心交互机制与时序原理。
- `activationPolicy: "accessory"` 菜单栏常驻，托盘菜单内置全部模块快捷开关。

## 开发与打包

```bash
# 热更新开发（启动 nsh dev server + macOS 原生开发宿主，支持 TSX HMR 与 Rust 自动重编）
bun run dev
# 或指定端口 / 仅启动 dev server / 显示 FPS 浮层：
# bun run dev -- --port 8792 --fps
# bun run dev:server

# 类型与 Rust 编译检查
bun run check

# 运行 Rust 单元测试（14 项）+ TSX 界面测试
bun run test

# 打包为独立 BetterMac.app
bun run package
```

热更新说明：
- 修改 `App.tsx` / `src/**/*.tsx` 后约 120ms 推送 HMR 补丁，保留页面状态；点击窗口顶部 **Update ready · Reload** 或按 `Cmd+R` 立即生效。
- 修改 `ext/bettermac-native/src/**/*.rs` 后后台自动重新编译 Rust 原生引擎，编译完成后提示重载。
- `bun run dev` 启动前会自动停掉正在运行的打包版 `BetterMac.app`，避免双 `CGEventTap` 冲突（如需保留可加 `--keep-app`）。

## CI / CD

- **CI**（`.github/workflows/ci.yml`）：push 到 `main`、Pull Request 或手动触发时，在 `macos-26` 上安装 Node.js、Rust 与固定版本 NSH（`v0.9.0`），依次执行 `check`、`test`、`package`，并将 `BetterMac.app` 压缩为 `BetterMac-macos-arm64.zip`（含 SHA-256）上传到 Actions Artifact，保留 14 天。
- **Release**（`.github/workflows/release.yml`）：推送形如 `v1.0.0` 的 tag（需与 `nsh.json` 中的 `version` 一致），或在 Actions 页面手动指定 tag 触发；自动完成校验、测试、打包、Developer ID 签名、Apple 公证与 stapler 装订，并创建 GitHub Release，附带已公证的 `BetterMac-<version>-macos-arm64.zip` 与 `.sha256` 校验文件。
  - 所需仓库 Secrets：`APPLE_TEAM_ID`、`APP_STORE_CONNECT_KEY_ID`、`APP_STORE_CONNECT_ISSUER_ID`、`APP_STORE_CONNECT_PRIVATE_KEY_BASE64`、`CSC_LINK`、`CSC_KEY_PASSWORD`。

## 权限说明

首次运行时需在 **系统设置 → 隐私与安全性 → 辅助功能** 中勾选 BetterMac；若此前开启过系统隐藏选项 `defaults write -g NSWindowShouldDragOnGesture -bool true`，可在「总览」或「通用」页一键关闭冲突。
