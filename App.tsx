import { cleanup, computed, effect, type JSX, mount, Scroll, signal, Text, untracked, View } from "nsh";
import { Button } from "nsh/base";
import { Application, currentWindow, isAvailable, Menu, Tray, Window } from "nsh/desktop";
import { BetterMacEngine } from "bettermac-native";
import trayIcon from "./assets/tray.svg";
import { GeneralPage } from "./src/pages/GeneralPage";
import { MouseEnhancePage } from "./src/pages/MouseEnhancePage";
import { OverviewPage } from "./src/pages/OverviewPage";
import { SpaceLauncherPage } from "./src/pages/SpaceLauncherPage";
import { WindowControlPage } from "./src/pages/WindowControlPage";
import {
  activeSection,
  config,
  getLastPolledHudVersion,
  getModuleRuntimeState,
  hudPreviewOpen,
  hudState,
  initializeStore,
  isEngineReady,
  type ModuleRuntimeState,
  type NavSection,
  pollHudState,
  refreshStatus,
  setDockIconVisible,
  setMasterEnabled,
  status,
  syncHudStateFromNative,
  updateLauncherConfig,
  updateMouseConfig,
  updateWindowConfig,
} from "./src/state/store";
import { springMotion, supportsLiquidGlass, usePalette } from "./src/theme/tokens";
import { GlassSwitch } from "./src/ui/GlassSwitch";
import { Icon, type IconName } from "./src/ui/Icon";
import {
  computeLauncherHudPosition,
  LauncherHud,
  launcherHudWindowSize,
} from "./src/ui/LauncherHud";
import { BrandLogo } from "./src/ui/PageHeader";
import { checkForUpdatesManually, checkForUpdatesQuietly } from "./src/state/updater";
import { initializeI18n, startNativeLocalizationSync, t } from "./src/i18n";

type NavLabelKey = "nav.overview" | "nav.window" | "nav.mouse" | "nav.launcher" | "nav.general";

interface NavItem {
  id: NavSection;
  labelKey: NavLabelKey;
  icon: IconName;
}

const WORKSPACE_NAV: readonly NavItem[] = [
  { id: "overview", labelKey: "nav.overview", icon: "overview" },
  { id: "window", labelKey: "nav.window", icon: "window" },
  { id: "mouse", labelKey: "nav.mouse", icon: "mouse" },
  { id: "launcher", labelKey: "nav.launcher", icon: "launcher" },
];

const SYSTEM_NAV: readonly NavItem[] = [
  { id: "general", labelKey: "nav.general", icon: "general" },
];

function PageScroll(props: { children: JSX.Element }) {
  return (
    <Scroll style={{ flex: 1 }}>
      <View
        style={{
          width: "100%",
          maxWidth: 770,
          alignSelf: "center",
          paddingHorizontal: 30,
          paddingTop: 6,
          paddingBottom: 44,
        }}
      >
        {props.children}
      </View>
    </Scroll>
  );
}

function SidebarNavItem(props: {
  item: NavItem;
  selected: boolean;
  runtimeState?: ModuleRuntimeState;
  onPress: () => void;
}) {
  const pal = () => usePalette();
  const dotColor = () => {
    const p = pal();
    if (props.runtimeState === "active") return p.success;
    if (props.runtimeState === "needsAuth") return p.warning;
    return p.textMuted;
  };

  return (
    <Button
      onPress={props.onPress}
      accessibilityLabel={t(props.item.labelKey)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 9.5,
        borderRadius: 12,
        borderCurve: "continuous",
        backgroundColor: props.selected ? pal().navActiveBg : "transparent",
        backgroundImage: props.selected ? pal().navActiveSheen : undefined,
        borderWidth: 0.5,
        borderColor: props.selected ? pal().controlBorder : "transparent",
        borderTopColor: props.selected ? pal().cardTopSheen : "transparent",
        boxShadow: props.selected ? pal().shadowPill : "none",
        ...springMotion(),
      }}
      hoverStyle={{
        backgroundColor: props.selected ? pal().navActiveBg : pal().navHoverBg,
      }}
      activeStyle={{ opacity: 0.84, transform: [{ scale: 0.98 }] }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
        <Icon
          name={props.item.icon}
          size={16}
          color={props.selected ? pal().accent : pal().textSecondary}
        />
        <Text
          style={{
            fontSize: 13.5,
            fontWeight: props.selected ? "600" : "500",
            letterSpacing: -0.1,
            color: props.selected ? pal().textPrimary : pal().textSecondary,
          }}
        >
          {t(props.item.labelKey)}
        </Text>
      </View>

      <If when={props.runtimeState !== undefined}>
        <View
          style={{
            width: 6,
            height: 6,
            borderRadius: 999,
            backgroundColor: dotColor(),
            opacity: props.runtimeState === "off" ? 0.3 : 0.95,
          }}
        />
      </If>
    </Button>
  );
}

function MainApp() {
  const pal = () => usePalette();
  const win = currentWindow();
  const launchAtLogin = signal(false);

  // Initialize saved preferences and start native macOS engine.
  initializeStore();
  void initializeI18n();
  startNativeLocalizationSync();

  const windowVisible = computed(() => win.state()?.visible ?? true);
  const windowFocused = computed(() => win.state()?.focused ?? true);

  // Keep status & accessibility state fresh only while the settings window is visible (0 background polling when hidden).
  const pollId = setInterval(() => {
    if (windowVisible() && (windowFocused() || !isEngineReady())) {
      refreshStatus();
    }
  }, 2000);
  // Zero-syscall atomic poll for instant floating HUD show/hide while holding Space/leader.
  const hudWatchActive = computed(
    () =>
      (config().masterEnabled && config().launcher.enabled && config().launcher.showHud) ||
      hudState().visible,
  );
  effect(() => {
    if (!hudWatchActive()) return;
    let cancelled = false;
    const waitHudChange = (BetterMacEngine as { waitHudChange?: (v: number) => Promise<number> })
      .waitHudChange;

    if (typeof waitHudChange === "function") {
      void (async () => {
        pollHudState();
        let ver =
          typeof BetterMacEngine.getHudVersion === "function"
            ? BetterMacEngine.getHudVersion()
            : getLastPolledHudVersion();
        while (!cancelled) {
          try {
            const nextVer = await waitHudChange(ver);
            if (cancelled) break;
            if (typeof nextVer !== "number" || nextVer === ver) {
              break;
            }
            ver = nextVer;
            syncHudStateFromNative(nextVer);
          } catch {
            break;
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    const fallbackId = setInterval(() => {
      pollHudState();
    }, 55);
    return () => clearInterval(fallbackId);
  });
  // Silent update check shortly after launch, then every 6 hours.
  const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
  const updateFirstId = setTimeout(() => void checkForUpdatesQuietly(), 15_000);
  const updatePollId = setInterval(() => void checkForUpdatesQuietly(), UPDATE_CHECK_INTERVAL_MS);
  cleanup(() => {
    clearInterval(pollId);
    clearTimeout(updateFirstId);
    clearInterval(updatePollId);
  });

  const hideSettingsWindow = () => {
    win.hide();
    setDockIconVisible(false);
  };

  const showSettingsWindow = () => {
    setDockIconVisible(true);
    win.show();
    win.focus();
  };

  // Close button hides the window so BetterMac stays alive in the menu bar.
  // Align traffic lights concentrically inside the floating Liquid Glass sidebar (margin 12, radius 20).
  if (isAvailable) {
    win.set({
      title: "BetterMac",
      titleBar: { style: "hidden", height: 52, controlsOffset: { x: 28, y: 26 } },
      transparent: true,
      backdrop: "window",
      closeOnPress: false,
    });
    const offClose = win.on("closePress", hideSettingsWindow);
    const offReopen = Application.on("reopen", showSettingsWindow);
    cleanup(() => {
      offClose();
      offReopen();
    });
  }

  // Keep the Dock icon visible while the settings window is shown or minimized to the Dock,
  // and switch back to menu-bar-only Accessory mode when the settings window is hidden/closed.
  const settingsWindowOpen = computed(() => {
    const st = win.state();
    if (!st) return true;
    return st.visible || st.minimized;
  });

  effect(() => {
    if (!isAvailable) return;
    setDockIconVisible(settingsWindowOpen());
  });

  const readLoginItem = () => {
    if (!isAvailable) return;
    Application.launchAtLogin()
      .then(launchAtLogin.set)
      .catch(() => {});
  };

  effect(() => {
    if (!windowVisible()) return;
    // Refresh on both focus transitions while settings are visible.
    windowFocused();
    untracked(() => {
      refreshStatus();
      readLoginItem();
    });
  });

  const handleToggleLogin = (enabled: boolean) => {
    if (!isAvailable) return;
    Application.setLaunchAtLogin(enabled)
      .catch((err: Error) => console.warn(err.message))
      .then(readLoginItem);
  };

  const trayMasterEnabled = computed(() => config().masterEnabled);
  const trayWindowEnabled = computed(() => config().window.enabled);
  const trayMouseEnabled = computed(() => config().mouse.enabled);
  const trayLauncherEnabled = computed(() => config().launcher.enabled);

  // Native macOS Menu Bar Tray with quick switches.
  effect(() => {
    if (!isAvailable) return;
    const masterEnabled = trayMasterEnabled();
    const windowEnabled = trayWindowEnabled();
    const mouseEnabled = trayMouseEnabled();
    const launcherEnabled = trayLauncherEnabled();
    const visible = windowVisible();
    const ready = isEngineReady();
    const loginEnabled = launchAtLogin();

    Tray.set({
      icon: trayIcon,
      tooltip: masterEnabled
        ? ready
          ? t("tray.tooltipRunning")
          : t("tray.tooltipNeedsAuth")
        : t("tray.tooltipPaused"),
      onClick: () => (visible ? hideSettingsWindow() : showSettingsWindow()),
      menu: [
        {
          label: visible ? t("tray.hidePanel") : t("tray.openApp"),
          onSelect: () => (visible ? hideSettingsWindow() : showSettingsWindow()),
        },
        { type: "separator" },
        {
          label: t("tray.enableApp"),
          checked: masterEnabled,
          onSelect: () => setMasterEnabled(!masterEnabled),
        },
        {
          label: t("tray.windowControl"),
          checked: windowEnabled,
          disabled: !masterEnabled,
          onSelect: () => updateWindowConfig({ enabled: !windowEnabled }),
        },
        {
          label: t("tray.mouseEnhance"),
          checked: mouseEnabled,
          disabled: !masterEnabled,
          onSelect: () => updateMouseConfig({ enabled: !mouseEnabled }),
        },
        {
          label: t("tray.quickLauncher"),
          checked: launcherEnabled,
          disabled: !masterEnabled,
          onSelect: () => updateLauncherConfig({ enabled: !launcherEnabled }),
        },
        { type: "separator" },
        {
          label: t("tray.launchAtLogin"),
          checked: loginEnabled,
          onSelect: () => handleToggleLogin(!loginEnabled),
        },
        {
          label: t("tray.checkUpdates"),
          onSelect: () => void checkForUpdatesManually(),
        },
        {
          label: t("tray.quit"),
          shortcut: "mod+q",
          onSelect: () => {
            BetterMacEngine.shutdown();
            Application.quit();
          },
        },
      ],
    });
  });

  effect(() => {
    if (!isAvailable) return;
    Menu.setApplicationMenu([
      {
        label: "BetterMac",
        submenu: [
          { role: "about" },
          { type: "separator" },
          { role: "hide" },
          { role: "hideOthers" },
          { type: "separator" },
          {
            label: t("tray.quit"),
            shortcut: "mod+q",
            onSelect: () => {
              BetterMacEngine.shutdown();
              Application.quit();
            },
          },
        ],
      },
      {
        label: t("menu.window"),
        submenu: [
          { label: t("menu.hideToMenuBar"), shortcut: "mod+w", onSelect: hideSettingsWindow },
          { role: "minimize" },
        ],
      },
    ]);
  });

  cleanup(() => {
    if (isAvailable) {
      Tray.set(null);
    }
  });

  const activeModuleCount = () => {
    return (["window", "mouse", "launcher"] as const).filter(
      (id) => getModuleRuntimeState(id) === "active",
    ).length;
  };

  const moduleRuntimeFor = (id: NavSection): ModuleRuntimeState | undefined => {
    if (id === "window" || id === "mouse" || id === "launcher") {
      return getModuleRuntimeState(id);
    }
    return undefined;
  };

  const masterSubtitle = () => {
    if (!config().masterEnabled) return t("nav.statusPaused");
    if (!status().accessibilityTrusted) return t("nav.statusNeedsAuth");
    if (!status().tapRunning) return t("nav.statusTapInactive");
    return t("nav.statusRunning", { active: activeModuleCount() });
  };

  return (
    <View
      style={{
        flex: 1,
        flexDirection: "row",
        backgroundColor: pal().canvasBg,
        backgroundImage: pal().canvasGradient,
      }}
    >
      {/* Floating macOS Tahoe Liquid Glass Sidebar Island */}
      <View
        style={{
          width: 232,
          marginLeft: 12,
          marginTop: 12,
          marginBottom: 12,
          borderRadius: 20,
          borderCurve: "continuous",
          backgroundColor: pal().sidebarBg,
          backgroundImage: pal().sidebarSheen,
          glassEffect: supportsLiquidGlass() ? "regular" : "none",
          glassTintColor: pal().sidebarTint,
          borderWidth: 0.5,
          borderColor: pal().sidebarBorder,
          borderTopColor: pal().sidebarTopSheen,
          boxShadow: pal().sidebarShadow,
          backdropFilter: "blur(30px)",
          justifyContent: "space-between",
          overflow: "hidden",
        }}
      >
        <View style={{ flex: 1 }}>
          {/* Concentric traffic-lights drag area (lights sit at window x:28, y:26 -> sidebar x:16, y:14) */}
          <View desktop={{ windowDrag: true }} style={{ height: 42 }} />

          {/* Clean brand lockup with 3D Liquid Glass App Logo */}
          <View
            desktop={{ windowDrag: true }}
            style={{
              paddingHorizontal: 16,
              paddingBottom: 18,
              flexDirection: "row",
              alignItems: "center",
              gap: 11,
            }}
          >
            <BrandLogo size={36} />
            <Text
              style={{
                flex: 1,
                fontSize: 15,
                fontWeight: "700",
                letterSpacing: -0.35,
                color: pal().textPrimary,
              }}
            >
              BetterMac
            </Text>
          </View>

          <View
            style={{
              height: 0.5,
              marginHorizontal: 16,
              marginBottom: 14,
              backgroundColor: pal().cardInnerDivider,
            }}
          />

          {/* Workspace navigation */}
          <View style={{ paddingHorizontal: 10, gap: 3 }}>
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "600",
                letterSpacing: 0.5,
                color: pal().textMuted,
                paddingHorizontal: 12,
                paddingBottom: 5,
              }}
            >
              {t("nav.workspace")}
            </Text>
            <Each of={WORKSPACE_NAV}>
              {(item) => (
                <SidebarNavItem
                  item={item()}
                  selected={activeSection() === item().id}
                  runtimeState={moduleRuntimeFor(item().id)}
                  onPress={() => activeSection.set(item().id)}
                />
              )}
            </Each>
          </View>

          {/* System navigation */}
          <View style={{ paddingHorizontal: 10, paddingTop: 18, gap: 3 }}>
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "600",
                letterSpacing: 0.5,
                color: pal().textMuted,
                paddingHorizontal: 12,
                paddingBottom: 5,
              }}
            >
              {t("nav.preferences")}
            </Text>
            <Each of={SYSTEM_NAV}>
              {(item) => (
                <SidebarNavItem
                  item={item()}
                  selected={activeSection() === item().id}
                  onPress={() => activeSection.set(item().id)}
                />
              )}
            </Each>
          </View>
        </View>

        {/* Bottom sleek Liquid Glass engine switch capsule */}
        <View style={{ padding: 12 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 13,
              paddingVertical: 11,
              borderRadius: 15,
              borderCurve: "continuous",
              backgroundColor: pal().controlBg,
              backgroundImage: pal().pillSheen,
              borderWidth: 0.5,
              borderColor: pal().controlBorder,
              borderTopColor: pal().cardTopSheen,
              boxShadow: pal().shadowPill,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  backgroundColor:
                    config().masterEnabled && isEngineReady()
                      ? pal().success
                      : config().masterEnabled
                        ? pal().warning
                        : pal().textMuted,
                  ...springMotion("background-color"),
                }}
              />
              <View style={{ gap: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: "600", color: pal().textPrimary }}>
                  {t("nav.masterSwitch")}
                </Text>
                <Text style={{ fontSize: 10.5, color: pal().textMuted }}>
                  {masterSubtitle()}
                </Text>
              </View>
            </View>
            <GlassSwitch
              checked={config().masterEnabled}
              accessibilityLabel={t("nav.masterEnableA11y")}
              onChange={setMasterEnabled}
            />
          </View>
        </View>
      </View>

      {/* Main Content Stage */}
      <View style={{ flex: 1 }}>
        {/* Top draggable strip */}
        <View desktop={{ windowDrag: true }} style={{ height: 22 }} />

        <If when={activeSection() === "overview"}>
          <PageScroll>
            <OverviewPage />
          </PageScroll>
        </If>
        <If when={activeSection() === "window"}>
          <PageScroll>
            <WindowControlPage />
          </PageScroll>
        </If>
        <If when={activeSection() === "mouse"}>
          <PageScroll>
            <MouseEnhancePage />
          </PageScroll>
        </If>
        <If when={activeSection() === "launcher"}>
          <PageScroll>
            <SpaceLauncherPage />
          </PageScroll>
        </If>
        <If when={activeSection() === "general"}>
          <PageScroll>
            <GeneralPage
              launchAtLogin={launchAtLogin()}
              onToggleLaunchAtLogin={handleToggleLogin}
            />
          </PageScroll>
        </If>
      </View>
    </View>
  );
}

function Root() {
  const showFloatingHud = () =>
    isAvailable &&
    ((config().masterEnabled &&
      config().launcher.enabled &&
      config().launcher.showHud &&
      hudState().visible) ||
      hudPreviewOpen());

  return (
    <>
      <Window id="main" title="BetterMac">
        {MainApp}
      </Window>
      <Window
        id="launcher-hud"
        kind="overlay"
        open={showFloatingHud()}
        transparent
        backdrop="none"
        shadow={false}
        frame="none"
        level="aboveDock"
        workspaces="all"
        pointerEvents="none"
        activate={false}
        focusable={false}
        resizable={false}
        defaultPosition={computeLauncherHudPosition()}
        defaultSize={launcherHudWindowSize}
      >
        <LauncherHud />
      </Window>
    </>
  );
}

mount(Root);
