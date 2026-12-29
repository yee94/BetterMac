import { expect, open, test } from "nsh/test";

function makeStatus(authorized: boolean, screenCaptureGranted = false) {
  return JSON.stringify({
    accessibilityTrusted: authorized,
    inputMonitoringGranted: authorized,
    screenCaptureGranted,
    tapRunning: authorized,
    masterEnabled: true,
    windowActive: authorized,
    mouseActive: authorized,
    launcherActive: authorized,
    systemDragGestureEnabled: false,
    pointerAccelOverridden: false,
    windowActionsCount: authorized ? 12 : 0,
    smoothScrollFrames: authorized ? 340 : 0,
    debouncedClicks: authorized ? 2 : 0,
    buttonRemapsCount: authorized ? 5 : 0,
    launcherTriggersCount: authorized ? 9 : 0,
    lastError: null,
  });
}

const MOCK_HUD = JSON.stringify({
  visible: false,
  leaderHeld: false,
  activeGroupPath: [],
  breadcrumb: [],
  lastTriggeredKey: null,
  lastTriggeredLabel: null,
  triggerSeq: 0,
});

const MOCK_APPS = JSON.stringify([
  { name: "Safari", bundleId: "com.apple.Safari" },
  { name: "Figma", bundleId: "com.figma.Desktop" },
  { name: "Xcode", bundleId: "com.apple.dt.Xcode" },
]);

function mockModules(authorized = true, screenCaptureGranted = false) {
  const statusJson = makeStatus(authorized, screenCaptureGranted);
  return {
    "bettermac-native": {
      "BetterMacEngine.defaultConfigJson": "{}",
      "BetterMacEngine.applyConfigJson": statusJson,
      "BetterMacEngine.getStatusJson": statusJson,
      "BetterMacEngine.getHudStateJson": MOCK_HUD,
      "BetterMacEngine.getHudVersion": 1,
      "BetterMacEngine.triggerLauncherBindingJson": true,
      "BetterMacEngine.setShortcutRecording": null,
      "BetterMacEngine.requestAccessibility": authorized,
      "BetterMacEngine.openAccessibilitySettings": null,
      "BetterMacEngine.requestInputMonitoring": authorized,
      "BetterMacEngine.requestScreenCapture": null,
      "BetterMacEngine.openInputMonitoringSettings": null,
      "BetterMacEngine.getSystemDragGesture": false,
      "BetterMacEngine.setSystemDragGesture": true,
      "BetterMacEngine.getRunningAppsJson": MOCK_APPS,
      "BetterMacEngine.pickApplicationJson": JSON.stringify({ name: "Figma", bundleId: "com.figma.Desktop" }),
      "BetterMacEngine.getTargetIconsJson": "{}",
      "BetterMacEngine.setLocalizedStringsJson": null,
      "BetterMacEngine.setDockIconVisible": true,
      "BetterMacEngine.shutdown": null,
    },
  };
}

test("previews resizing from the middle of the window on macOS", async () => {
  const app = await open("./App.tsx", {
    platform: "macos",
    locale: "zh-CN",
    modules: mockModules(true),
    width: 1060,
    height: 1000,
  });
  await app.press("窗口操控");
  await app.waitFor("调整窗口大小");
  await app.hover("缩放方向预览");
  await app.waitFor("↘ 右下角");
});

test("shows the snap preview before the window fills its target", async () => {
  const app = await open("./App.tsx", {
    locale: "zh-CN",
    modules: mockModules(true),
    width: 1060,
    height: 1500,
  });
  await app.press("窗口操控");
  await app.waitFor("拖到边缘");
  await app.waitFor("预览位置");
  await app.waitFor("松手吸附");
  expect(app.count("智能吸附")).toBe(1);
});

test("navigates across all sections including multi-level quick launcher groups", async () => {
  const app = await open("./App.tsx", {
    locale: "zh-CN",
    modules: mockModules(true),
    width: 1060,
    height: 760,
  });

  await app.waitFor("BetterMac");
  await app.waitFor("窗口操控");
  await app.waitFor("鼠标增强");
  await app.waitFor("快捷启动");

  await app.press("自定义窗口操控");
  await app.waitFor("触发方式与任意位置拖移");
  await app.waitFor("智能吸附");
  await app.waitFor("调整窗口大小");
  await app.press("按键直接滑动（免点击）");
  await app.waitFor("移动时按住 Shift 调整大小，松开 Shift 继续移动。");
  expect(app.shows("缩放定位方式")).toBe(false);

  await app.press("鼠标增强");
  await app.waitFor("滚轮方向与平滑滚动");
  await app.waitFor("120Hz 物理惯性平滑滚动");
  await app.press("自定义");
  await app.waitFor("滚动速度倍率");

  await app.press("快捷启动");
  await app.waitFor("先导键与触发方式");
  await app.waitFor("Tap-Hold 防高速打字误触引擎");
  await app.waitFor("按键直达映射");
  await app.waitFor("访达与目录");
  await app.waitFor("终端");
  await app.waitFor("微信");
  await app.press("展开分组 访达与目录");
  await app.waitFor("下载目录");
  await app.press("新增快捷键");
  await app.waitFor("添加新的快捷直达或分组");
  await app.press("选择应用…");
  await app.press("保存映射");
  await app.waitFor("Figma");
  await app.waitFor("com.figma.Desktop");

  await app.press("通用");
  await app.waitFor("通用与系统");
  await app.waitFor("登录 macOS 时自动启动");
});

test("records a trigger only while armed and checks conflicts within its group", async () => {
  // NSH 0.9's headless driver dispatches raw View key events in its Linux desktop mode.
  const app = await open("./App.tsx", { platform: "linux", locale: "zh-CN", modules: mockModules(), width: 1060, height: 760 });
  await app.press("快捷启动");
  await app.press("编辑 微信");
  await app.press("录入触发键");
  await app.keyboard.press("c");
  await app.waitFor("C 已用于「Chrome」，请换一个键");
  await app.press("录入触发键");
  await app.keyboard.press("escape");
  await app.keyboard.press("z");
  expect(app.shows("C 已用于「Chrome」，请换一个键")).toBe(true);
  await app.press("录入触发键");
  await app.keyboard.press("0");
  await app.press("更新映射");
  await app.waitFor("新增快捷键");
  await app.press("展开分组 访达与目录");
  await app.press("编辑 下载目录");
  await app.press("录入子按键");
  await app.keyboard.press("c");
  await app.waitFor("更新 F → C");
});

test("cancelling the application picker preserves the edited shortcut", async () => {
  const modules = mockModules();
  modules["bettermac-native"]["BetterMacEngine.pickApplicationJson"] = "null";
  const app = await open("./App.tsx", { locale: "zh-CN", modules, width: 1060, height: 760 });
  await app.press("快捷启动");
  await app.press("编辑 微信");
  await app.press("选择应用…");
  await app.press("更新映射");
  await app.waitFor("新增快捷键");
  await app.waitFor("微信");
  await app.waitFor("com.tencent.xinWeChat");
});

test("never displays active status before Accessibility permission is granted", async () => {
  const app = await open("./App.tsx", {
    locale: "zh-CN",
    modules: mockModules(false),
    width: 1060,
    height: 760,
  });

  await app.waitFor("BetterMac");
  await app.waitFor("待授权 · 未生效");
  expect(app.shows("运行中 · 3/3")).toBe(false);

  await app.press("窗口操控");
  await app.waitFor("调整窗口大小");
  expect(app.shows("已生效")).toBe(false);

  await app.press("快捷启动");
  await app.waitFor("访达与目录");
  expect(app.shows("已生效")).toBe(false);
});

// The headless driver cannot toggle AppKit's NSSwitch. Start from persisted
// settings so these cases also exercise migration of pre-switcher preferences.
function previewSettings(window: Record<string, boolean>, granted = false) {
  return open("./App.tsx", {
    platform: "linux", locale: "zh-CN", modules: mockModules(true, granted), width: 1060, height: 3000,
    storage: { "bettermac.config.v1": JSON.stringify({ window }) },
  });
}

test("previous window settings keep the system switcher and do not prompt for capture", async () => {
  const app = await previewSettings({ snapEnabled: false });
  await app.press("窗口操控");
  await app.waitFor("窗口切换与预览");
  await app.waitFor("⌘ Tab 切换全部窗口 · ⌘ ` 仅切换当前应用的窗口");
  const saved = JSON.parse(app.storage()["bettermac.config.v1"]).window;
  expect(saved.snapEnabled).toBe(false);
  expect(saved.switcherEnabled).toBe(false);
  expect(saved.dockPreviewEnabled).toBe(false);
  expect(app.shows("授权屏幕录制")).toBe(false);
});

test("Dock previews alone offer optional thumbnail access", async () => {
  const app = await previewSettings({ dockPreviewEnabled: true });
  await app.press("窗口操控");
  await app.waitFor("程序坞悬停预览");
  await app.waitFor("授权屏幕录制");
  await app.press("授权屏幕录制");
  expect(app.shows("默认显示图标和标题，授权后可查看窗口缩略图。")).toBe(true);
});

test("thumbnail permission is not requested again and switcher keys are reserved only when enabled", async () => {
  const app = await previewSettings({ switcherEnabled: true }, true);
  await app.press("窗口操控");
  expect(app.shows("授权屏幕录制")).toBe(false);
  await app.press("新增快捷键");
  await app.press("录入窗口快捷键");
  await app.keyboard.press("meta+`");
  await app.waitFor("⌘` 已用于「窗口切换」，请换一个组合键");
});

test("manages custom window layout shortcuts with compact list and inline grid editor", async () => {
  const app = await open("./App.tsx", {
    platform: "linux",
    locale: "zh-CN",
    modules: mockModules(true),
    width: 1060,
    height: 1600,
  });

  await app.press("窗口操控");
  await app.waitFor("窗口快捷键");
  await app.waitFor("左半屏");
  await app.waitFor("⌃⌥⌘←");
  expect(app.shows("点选或拖选网格区域")).toBe(false);

  await app.press("新增快捷键");
  await app.waitFor("添加窗口快捷键");
  await app.waitFor("点选或拖选网格区域");

  // Recording an already used shortcut shows a conflict warning
  await app.press("录入窗口快捷键");
  await app.keyboard.press("ctrl+alt+meta+f");
  await app.waitFor("⌃⌥⌘F 已用于「铺满屏幕」，请换一个组合键");

  // Recording a free shortcut clears conflict and lets us pick a preset and save
  await app.press("录入窗口快捷键");
  await app.keyboard.press("ctrl+alt+meta+/");
  await app.press("预设 左 2/3");
  await app.press("保存快捷键");

  await app.waitFor("左 2/3");
  await app.waitFor("⌃⌥⌘/");
  expect(app.shows("点选或拖选网格区域")).toBe(false);

  // Edit and delete flow
  await app.press("删除 左 2/3");
  expect(app.shows("⌃⌥⌘/")).toBe(false);
});

test("configures mouse side-button drag gestures and migrates legacy preferences", async () => {
  const app = await open("./App.tsx", {
    platform: "linux",
    locale: "zh-CN",
    modules: mockModules(true),
    width: 1060,
    height: 1800,
    storage: {
      "bettermac.config.v1": JSON.stringify({
        mouse: { controlRightGestures: true, button4Action: "back" },
      }),
    },
  });

  await app.press("鼠标增强");
  await app.waitFor("按键拖动与组合手势");
  await app.waitFor("侧键 4（后退）");
  await app.waitFor("⌃ + 右键");

  // Add a new side-button gesture (defaults to free Button 5 without modifiers)
  await app.press("新增手势");
  await app.waitFor("新增拖动手势");
  await app.press("仅左右切桌面");
  await app.press("保存手势");

  await app.waitFor("侧键 5（前进）");
  await app.waitFor("仅左右切桌面");
  const saved = JSON.parse(app.storage()["bettermac.config.v1"]).mouse;
  expect(saved.dragGestures).toHaveLength(3);
  expect(saved.dragGestures[2]).toMatchObject({
    button: "button5",
    axes: "horizontal",
    modifiers: { ctrl: false, opt: false, shift: false, cmd: false },
  });

  // Delete the added gesture
  await app.press("删除 侧键 5（前进）");
  const afterDelete = JSON.parse(app.storage()["bettermac.config.v1"]).mouse;
  expect(afterDelete.dragGestures).toHaveLength(2);
});

test("follows system language across all 5 locales and falls back to English", async () => {
  const cases = [
    {
      locale: "en-US",
      windowNav: "Window Control",
      launcherNav: "Quick Launcher",
      generalNav: "General",
      shortcutLabel: "Left Half",
      groupLabel: "Finder & Folders",
    },
    {
      locale: "zh-Hans-CN",
      windowNav: "窗口操控",
      launcherNav: "快捷启动",
      generalNav: "通用",
      shortcutLabel: "左半屏",
      groupLabel: "访达与目录",
    },
    {
      locale: "ja-JP",
      windowNav: "ウィンドウ操作",
      launcherNav: "クイック起動",
      generalNav: "一般",
      shortcutLabel: "左半分",
      groupLabel: "Finder とフォルダ",
    },
    {
      locale: "ko-KR",
      windowNav: "윈도우 제어",
      launcherNav: "빠른 실행",
      generalNav: "일반",
      shortcutLabel: "왼쪽 절반",
      groupLabel: "Finder 및 폴더",
    },
    {
      locale: "fr-FR",
      windowNav: "Fenêtres",
      launcherNav: "Lanceur rapide",
      generalNav: "Général",
      shortcutLabel: "Moitié gauche",
      groupLabel: "Finder et dossiers",
    },
    {
      locale: "de-DE",
      windowNav: "Window Control",
      launcherNav: "Quick Launcher",
      generalNav: "General",
      shortcutLabel: "Left Half",
      groupLabel: "Finder & Folders",
    },
  ] as const;

  for (const item of cases) {
    const app = await open("./App.tsx", {
      platform: "linux",
      locale: item.locale,
      modules: mockModules(true),
      width: 1060,
      height: 1500,
    });
    await app.waitFor(item.windowNav);
    await app.waitFor(item.generalNav);
    await app.press(item.windowNav);
    await app.waitFor(item.shortcutLabel);
    await app.press(item.launcherNav);
    await app.waitFor(item.groupLabel);
  }

  // Preferred language list selects the first supported locale
  const multiPref = await open("./App.tsx", {
    platform: "linux",
    locale: "de-DE",
    localeSettings: { languages: ["de-DE", "ja-JP", "en-US"] },
    modules: mockModules(true),
    width: 1060,
    height: 900,
  });
  await multiPref.waitFor("ウィンドウ操作");
  await multiPref.waitFor("一般");
});

test("switches language live in General settings, persists preference, preserves custom labels, and syncs native strings", async () => {
  const syncedPayloads: Array<Record<string, string>> = [];
  const modules = mockModules(true) as Record<string, Record<string, unknown>>;
  modules["bettermac-native"]["BetterMacEngine.setLocalizedStringsJson"] = (json: string) => {
    syncedPayloads.push(JSON.parse(json));
  };

  const app = await open("./App.tsx", {
    platform: "linux",
    locale: "en-US",
    modules: modules as ReturnType<typeof mockModules>,
    width: 1060,
    height: 1500,
    storage: {
      "bettermac.config.v1": JSON.stringify({
        launcher: {
          bindings: [
            {
              id: "bind-f",
              key: "F",
              label: "访达与目录",
              actionType: "group",
              target: "",
              enabled: true,
              children: [],
            },
            {
              id: "bind-custom",
              key: "K",
              label: "My Custom Workspace",
              actionType: "folder",
              target: "~/Work",
              enabled: true,
            },
          ],
        },
      }),
    },
  });

  await app.waitFor("General");
  await app.press("General");
  await app.waitFor("General & System");
  await app.waitFor("Follow System");

  // Switch live to Japanese
  await app.press("label:Interface language");
  await app.press("日本語");
  await app.waitFor("一般とシステム");
  await app.waitFor("ウィンドウ操作");
  expect(app.storage()["bettermac.locale.v1"]).toBe("ja");
  expect(syncedPayloads.at(-1)?.pickerTitle).toBe("アプリケーションを選択");
  expect(syncedPayloads.at(-1)?.previewMinimized).toBe("最小化済み");

  // Verify default binding translated to Japanese while custom label is preserved
  await app.press("クイック起動");
  await app.waitFor("Finder とフォルダ");
  await app.waitFor("My Custom Workspace");

  // Switch live to French
  await app.press("一般");
  await app.press("label:表示言語");
  await app.press("Français");
  await app.waitFor("Général et système");
  await app.waitFor("Fenêtres");
  expect(app.storage()["bettermac.locale.v1"]).toBe("fr");
  expect(syncedPayloads.at(-1)?.pickerTitle).toBe("Choisir une application");

  // Switch live to Korean
  await app.press("label:Langue de l'interface");
  await app.press("한국어");
  await app.waitFor("일반 및 시스템");
  await app.waitFor("윈도우 제어");
  expect(app.storage()["bettermac.locale.v1"]).toBe("ko");
  expect(syncedPayloads.at(-1)?.previewMinimized).toBe("최소화됨");

  // Switch back to Follow System (returns to en-US)
  await app.press("label:인터페이스 언어");
  await app.press("시스템 설정 따르기");
  await app.waitFor("General & System");
  await app.waitFor("Window Control");
  expect(app.storage()["bettermac.locale.v1"]).toBe("system");

  // Persisted language preference overrides system locale on next launch
  const reopened = await open("./App.tsx", {
    platform: "linux",
    locale: "en-US",
    modules: mockModules(true),
    width: 1060,
    height: 900,
    storage: { "bettermac.locale.v1": "fr" },
  });
  await reopened.waitFor("Fenêtres");
  await reopened.waitFor("Général");
});
