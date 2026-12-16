import { execFileSync, spawn } from 'node:child_process';
import { buildToolchainEnv, repoRoot, resolveNshBinSync } from './nsh-toolchain.mjs';

const usage = `BetterMac NSH 热更新开发入口（参考 Yuri packages/nsh/scripts/dev-desktop.mjs）

用法:
  node scripts/dev.mjs [选项]
  bun run dev [-- 选项]

常用选项:
  --port <PORT>          开发服务器端口（默认: 8792，与 Yuri 的 8791 错开）
  --host <IPv4>          监听地址（--server-only 时默认 0.0.0.0，否则 127.0.0.1）
  --server-only          仅启动热更新开发服务器，不自动拉起桌面宿主
  --release              使用压缩 release bundle（禁用局部 HMR，每次保存整包重载）
  --fps                  显示帧率/内存性能监视浮层（macOS）
  --trace                输出每次 commit 耗时日志
  --background           后台启动窗口，不抢占编辑器焦点
  --sign <IDENTITY>      使用指定签名身份签名开发宿主（保留辅助功能/钥匙串授权）
  --window-size <WxH>    初始窗口尺寸（如 1060x760）
  --display <N>          在指定编号显示器上打开窗口
  --keep-app             不自动关闭已运行的打包版 BetterMac.app
  -v, --verbose          输出详细编译与宿主日志
  -h, --help             显示帮助信息

热更新说明:
  - 修改 App.tsx / src/**/*.tsx 后约 120ms 推送 HMR 补丁；点击窗口顶部 "Update ready · Reload" 或按 Cmd+R 应用。
  - 修改 ext/bettermac-native/src/**/*.rs 后自动在后台重编 Rust 宿主，完成后提示重载。
`;

const rawArgs = process.argv.slice(2);
if (rawArgs.includes('-h') || rawArgs.includes('--help')) {
  console.log(usage);
  process.exit(0);
}

const takeValue = (flag) => {
  const idx = rawArgs.indexOf(flag);
  if (idx >= 0 && idx + 1 < rawArgs.length) {
    return rawArgs[idx + 1];
  }
  const prefixed = rawArgs.find((arg) => arg.startsWith(`${flag}=`));
  return prefixed ? prefixed.slice(flag.length + 1) : null;
};

const serverOnly = rawArgs.includes('--server-only');
const release = rawArgs.includes('--release');
const trace = rawArgs.includes('--trace');
const fps = rawArgs.includes('--fps');
const background = rawArgs.includes('--background');
const verbose = rawArgs.includes('-v') || rawArgs.includes('--verbose');
const keepApp = rawArgs.includes('--keep-app');

const port = takeValue('--port') || process.env.BETTERMAC_DEV_PORT || '8792';
const host = takeValue('--host');
const sign = takeValue('--sign') || process.env.BETTERMAC_DEV_SIGN || null;
const windowSize = takeValue('--window-size');
const display = takeValue('--display');

// Stop a running packaged BetterMac.app so two CGEventTap engines do not conflict
// (e.g., double-reversing mouse wheel or fighting over SpaceLauncher).
if (!serverOnly && !keepApp && process.platform === 'darwin') {
  try {
    execFileSync('pkill', ['-f', 'BetterMac.app/Contents/MacOS/BetterMac'], { stdio: 'ignore' });
    console.log('[bettermac:dev] 已停止正在运行的打包版 BetterMac.app，避免双事件钩子冲突');
  } catch {
    // No packaged BetterMac.app running.
  }
}

const env = buildToolchainEnv();
const nshBin = resolveNshBinSync(env);

// `nsh dev` and `nsh run` share the same macOS hot-reload dev server & host;
// `nsh run` additionally supports --trace, --fps, --background, --sign, --window-size, --display.
const needsRunSubcommand = !serverOnly && Boolean(trace || fps || background || sign || windowSize || display);
const subcommand = needsRunSubcommand ? 'run' : 'dev';

const nshArgs = [subcommand, 'App.tsx', '--port', String(port)];
if (serverOnly) {
  nshArgs.push('--server-only');
  if (host) nshArgs.push('--host', host);
} else {
  nshArgs.push('--target', 'macos');
  if (!needsRunSubcommand && host) nshArgs.push('--host', host);
  if (trace) nshArgs.push('--trace');
  if (fps) nshArgs.push('--fps');
  if (background) nshArgs.push('--background');
  if (sign) nshArgs.push('--sign', sign);
  if (windowSize) nshArgs.push('--window-size', windowSize);
  if (display) nshArgs.push('--display', display);
}
if (release) nshArgs.push('--release');
if (verbose) nshArgs.push('--verbose');

console.log(`[bettermac:dev] nsh: ${nshBin}`);
console.log(
  `[bettermac:dev] mode: ${serverOnly ? 'server-only' : 'macos hot-reload host'} (port ${port}${release ? ', release' : ', HMR'})`,
);

const child = spawn(nshBin, nshArgs, {
  cwd: repoRoot,
  env,
  stdio: 'inherit',
});

let shuttingDown = false;
const shutdown = (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGHUP', () => shutdown('SIGHUP'));

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
