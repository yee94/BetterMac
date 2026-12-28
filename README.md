<p align="center">
  <img src="assets/icon.png" alt="BetterMac" width="88" />
</p>

<h1 align="center">BetterMac</h1>

<p align="center">
  开源、轻量的 macOS 效率工具，基于 NSH 开发，体积约 12 MB。<br />
  将<strong>窗口拖移缩放</strong>、<strong>窗口切换预览</strong>、<strong>外接鼠标增强</strong>与<strong>快捷启动</strong>合于一身。
</p>

<p align="center">
  <a href="https://github.com/yee94/BetterMac/releases/latest">
    <img src="https://img.shields.io/github/v/release/yee94/BetterMac?style=flat-square&label=Release&color=1f2937" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/macOS-Apple%20Silicon-1f2937?style=flat-square&logo=apple&logoColor=white" alt="macOS" />
</p>

<p align="center">
  <img src="assets/screenshots/overview-v2.png" alt="BetterMac 总览界面" width="100%" />
</p>

---

## 核心功能

### 1. 窗口拖移、缩放与分屏

- **任意位置拖移与缩放**：不用瞄准标题栏或细边框，按住 `⌃ + ⌘` 即可在窗口任意位置拖动，加按 `⇧ Shift` 直接调整大小；支持「按键 + 鼠标拖动」和「免点击直接滑动」两种模式。
- **边缘吸附与键盘分屏**：拖动窗口靠近屏幕边缘或角落自动预览并吸附分屏（半屏、四分之一屏、铺满）；支持 `⌃ + ⌥ + ⌘` 配合方向键 / `F` / `C` 快捷分屏与自定义网格布局。
- **防误触与撤销**：中途按 `Esc` 立即取消并恢复原位，自动忽略全屏应用，支持按应用排除。

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/window-control.png" alt="窗口拖移与缩放" />
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/window-snap.png" alt="边缘吸附分屏" />
    </td>
  </tr>
</table>

### 2. 窗口切换与预览

针对 macOS 原生 `⌘ Tab` 只能按应用切换、同应用开多个窗口时难以直达的痛点（可在「窗口操控 → 窗口切换与预览」中按需开启）：

- **按窗口切换**：`⌘ Tab` 按最近使用顺序切换全部窗口，`` ⌘ ` `` 只切换当前应用的窗口；面板中直接展示窗口缩略图预览，支持键盘或鼠标点选，悬停可关闭或最小化对应窗口。
- **程序坞悬停预览**：鼠标停在 Dock 应用图标上即可查看该应用的全部窗口缩略图，点选即可切换或恢复，更接近 Windows 的窗口管理体验。

### 3. 外接鼠标增强

自动区分外接鼠标与触控板 / Magic Mouse，不干扰触控板原生体验：

- **120Hz 平滑滚轮与独立方向**：让非 Magic Mouse 鼠标也有跟手、顺滑的滚动手感，垂直和水平滚轮可独立反转；按住 `Shift` 滚轮横向滚动，按住 `Option` 滚轮精细慢滚。
- **手势切屏**：默认开启 `⌃ Control + 右键` 四向拖动（左右切换桌面空间、上滑调度中心、下滑当前应用窗口），普通鼠标也能实现类似 Magic Mouse 双指左右滑的效果。
- **指针与按键扩展**：支持关闭系统指针加速、微动防双击消抖，以及侧键和中键映射。

<p align="center">
  <img src="assets/screenshots/mouse-enhance.png" alt="鼠标增强设置" width="100%" />
</p>

### 4. 快捷启动

- **Space + 字母直达**：按住 `Space`（也可改为 `Caps Lock`、`右 ⌥` 或 `右 ⌘`）再按任意字母或数字，即可快速打开或切换到对应应用、目录、网页或终端命令；应用已在前台且有多个窗口时，连续按下可在它的多个窗口间循环切换。
- **多级分组与悬浮提示**：支持二级分组，长按先导键片刻会弹出居中键位提示面板（HUD），熟记键位后快按不会弹出打扰。
- **打字防误触**：内置冷却与松键容错，高速打字不吞空格，`⌘Space`、`⌃Space`、`Space + 鼠标拖拽` 平移画布等系统与应用操作正常直通。

<table>
  <tr>
    <td width="64%" align="center">
      <img src="assets/screenshots/space-launcher.png" alt="快捷启动配置" />
    </td>
    <td width="36%" align="center">
      <img src="assets/screenshots/launcher-hud.png" alt="快捷启动悬浮面板" />
    </td>
  </tr>
</table>

---

## 默认快捷键

所有修饰键与映射均可在应用内修改：

| 功能 | 默认操作 | 说明 |
| --- | --- | --- |
| 移动窗口 | `⌃ + ⌘` + 鼠标左键拖动 | 窗口任意位置生效（可切换为免点击滑动） |
| 缩放窗口 | `⌃ + ⇧ + ⌘` + 鼠标左键拖动 | 自动按靠近的边角调整宽高，按 `Esc` 取消 |
| 吸附 / 键盘分屏 | 拖到屏幕边缘，或 `⌃ + ⌥ + ⌘` + `←`/`→`/`↑`/`↓`/`F`/`C` | 半屏、四分之一屏、铺满、居中 |
| 窗口切换（可选开启） | `⌘ Tab` / `` ⌘ ` `` | 切换全部窗口 / 仅当前应用窗口 |
| 横向 / 精细滚动 | `Shift` + 滚轮 / `Option` + 滚轮 | 仅作用于外接鼠标 |
| 桌面与窗口手势 | `⌃ Control` + 鼠标右键四向拖动 | ←/→ 切桌面 · ↑ 调度中心 · ↓ 当前应用窗口 |
| 快捷启动（示例） | 按住 `Space` + 字母（如 `S`/`T`/`W`/`C`） | 跳转应用，再按一次隐藏；支持多级分组 |

---

## 为什么做 BetterMac

这个项目源于我之前长期付费使用的四款工具：

1. **窗口拖拽与缩放工具**：一直习惯按住 `Ctrl + Command` 拖移窗口、加按 `Shift` 调整窗口大小。升级到 macOS 27 后不少同类辅助工具失效了，于是干脆用 AI 自己做了这样一个功能集合。
2. **SpaceLauncher**：个人极高频使用的效率方式，按住 `Space` 加任意字母直达目标应用，再按一次就隐藏。
3. **BetterMouse**：使用非 Magic Mouse 鼠标时的必备软件，让机械滚轮顺滑滚动、支持横向滚动，并配合 `Ctrl + 右键滑动` 实现类似 Magic Mouse 双指左右滑的切屏手势。
4. **Contexts**：macOS 原生 `Command + Tab` 只在应用间切换，同一个应用开了多个窗口时很难切到目标窗口；做成按窗口切换加缩略图预览后，更贴近 Windows 的窗口管理体验。

BetterMac 把这些高频能力整合进一个基于 NSH 开发的原生应用里，安装包只有约 12 MB，开箱即用，也支持自动检查更新。如果你觉得其中有一两点用得上，欢迎装来试试，让 Mac 用起来更顺手一些。

---

## 安装与首次授权

1. 前往 [GitHub Releases](https://github.com/yee94/BetterMac/releases) 下载最新版本，解压后将 `BetterMac.app` 拖入「应用程序」并打开（后续可在应用内自动检查更新）。
2. 首次启动需在 **系统设置 → 隐私与安全性** 中授予两项权限（也可在应用「总览 / 通用」页一键跳转）：
   - **辅助功能**：用于窗口操控、鼠标增强与快捷启动。
   - **输入监控**：用于稳定监听全局键盘与外接鼠标侧键。
3. **屏幕录制**（可选）：仅在开启「窗口切换与预览」且希望显示窗口缩略图时需要；未授权时默认显示应用图标与标题，面板收起后不会持续录屏。
