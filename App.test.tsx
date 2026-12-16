import { open, test } from "nsh/test";

const MOCK_STATUS = JSON.stringify({
  accessibilityTrusted: true,
  tapRunning: true,
  masterEnabled: true,
  windowActive: true,
  mouseActive: true,
  launcherActive: true,
  systemDragGestureEnabled: false,
  pointerAccelOverridden: false,
  windowActionsCount: 12,
  smoothScrollFrames: 340,
  debouncedClicks: 2,
  buttonRemapsCount: 5,
  launcherTriggersCount: 9,
  lastError: null,
});

const MOCK_HUD = JSON.stringify({
  visible: false,
  leaderHeld: false,
  lastTriggeredKey: null,
  lastTriggeredLabel: null,
  triggerSeq: 0,
});

const MOCK_APPS = JSON.stringify([
  { name: "Safari", bundleId: "com.apple.Safari" },
  { name: "Figma", bundleId: "com.figma.Desktop" },
  { name: "Xcode", bundleId: "com.apple.dt.Xcode" },
]);

function mockModules() {
  return {
    "bettermac-native": {
      "BetterMacEngine.defaultConfigJson": "{}",
      "BetterMacEngine.applyConfigJson": MOCK_STATUS,
      "BetterMacEngine.getStatusJson": MOCK_STATUS,
      "BetterMacEngine.getHudStateJson": MOCK_HUD,
      "BetterMacEngine.triggerLauncherBindingJson": true,
      "BetterMacEngine.requestAccessibility": true,
      "BetterMacEngine.openAccessibilitySettings": null,
      "BetterMacEngine.getSystemDragGesture": false,
      "BetterMacEngine.setSystemDragGesture": true,
      "BetterMacEngine.getRunningAppsJson": MOCK_APPS,
      "BetterMacEngine.getInstalledAppsJson": MOCK_APPS,
      "BetterMacEngine.shutdown": null,
    },
  };
}

test("navigates across all sections including SpaceLauncher Tap-Hold settings", async () => {
  const app = await open("./App.tsx", {
    modules: mockModules(),
    width: 1020,
    height: 740,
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

  await app.press("鼠标增强");
  await app.waitFor("滚轮方向与平滑滚动");
  await app.waitFor("120Hz 物理惯性平滑滚动");
  await app.press("自定义");
  await app.waitFor("滚动速度倍率");

  await app.press("快捷启动");
  await app.waitFor("先导键与触发方式");
  await app.waitFor("Tap-Hold 防高速打字误触引擎");
  await app.waitFor("按键直达映射");
  await app.press("新增快捷键");
  await app.waitFor("添加新的快捷直达");
  await app.press("选择 Mac 应用");
  await app.waitFor("Figma");
  await app.press("Figma");
  await app.press("保存映射");
  await app.waitFor("Figma");

  await app.press("通用");
  await app.waitFor("通用与系统");
  await app.waitFor("登录 macOS 时自动启动");
});
