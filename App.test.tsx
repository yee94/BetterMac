import { expect, open, test } from "nsh/test";

function makeStatus(authorized: boolean) {
  return JSON.stringify({
    accessibilityTrusted: authorized,
    inputMonitoringGranted: authorized,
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

function mockModules(authorized = true) {
  const statusJson = makeStatus(authorized);
  return {
    "bettermac-native": {
      "BetterMacEngine.defaultConfigJson": "{}",
      "BetterMacEngine.applyConfigJson": statusJson,
      "BetterMacEngine.getStatusJson": statusJson,
      "BetterMacEngine.getHudStateJson": MOCK_HUD,
      "BetterMacEngine.getHudVersion": 1,
      "BetterMacEngine.triggerLauncherBindingJson": true,
      "BetterMacEngine.requestAccessibility": authorized,
      "BetterMacEngine.openAccessibilitySettings": null,
      "BetterMacEngine.requestInputMonitoring": authorized,
      "BetterMacEngine.openInputMonitoringSettings": null,
      "BetterMacEngine.getSystemDragGesture": false,
      "BetterMacEngine.setSystemDragGesture": true,
      "BetterMacEngine.getRunningAppsJson": MOCK_APPS,
      "BetterMacEngine.getInstalledAppsJson": MOCK_APPS,
      "BetterMacEngine.getTargetIconsJson": "{}",
      "BetterMacEngine.setDockIconVisible": true,
      "BetterMacEngine.shutdown": null,
    },
  };
}

test("navigates across all sections including multi-level quick launcher groups", async () => {
  const app = await open("./App.tsx", {
    modules: mockModules(true),
    width: 1060,
    height: 760,
  });

  await app.waitFor("BetterMac");
  await app.waitFor("窗口操控");
  await app.waitFor("鼠标增强");
  await app.waitFor("快捷启动");

  await app.press("配置修饰键与象限");
  await app.waitFor("触发方式与任意位置拖移");
  await app.waitFor("智能象限缩放");
  await app.press("按键直接滑动（免点击）");
  await app.waitFor("智能象限（最近边/角）");
  await app.press("固定右下角");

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
  await app.press("浏览应用");
  await app.waitFor("Figma");
  await app.press("Figma");
  await app.press("保存映射");
  await app.waitFor("Figma");

  await app.press("通用");
  await app.waitFor("通用与系统");
  await app.waitFor("登录 macOS 时自动启动");
});

test("never displays active status before Accessibility permission is granted", async () => {
  const app = await open("./App.tsx", {
    modules: mockModules(false),
    width: 1060,
    height: 760,
  });

  await app.waitFor("BetterMac");
  await app.waitFor("待授权 · 未生效");
  expect(app.shows("运行中 · 3/3")).toBe(false);

  await app.press("窗口操控");
  await app.waitFor("智能象限缩放");
  expect(app.shows("已生效")).toBe(false);

  await app.press("快捷启动");
  await app.waitFor("访达与目录");
  expect(app.shows("已生效")).toBe(false);
});
