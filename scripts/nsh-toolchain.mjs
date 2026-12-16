import { accessSync, constants, existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nshExecutableName = process.platform === 'win32' ? 'nsh.exe' : 'nsh';

function isExecutable(filePath) {
  try {
    accessSync(filePath, process.platform === 'win32' ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function buildToolchainEnv(baseEnv = process.env) {
  const home = homedir();
  const extraPaths = [
    path.join(home, '.rustup', 'toolchains', 'stable-aarch64-apple-darwin', 'bin'),
    path.join(home, '.cargo', 'bin'),
    '/opt/homebrew/bin',
  ].filter(Boolean);

  const existing = (baseEnv.PATH ?? '').split(path.delimiter).filter(Boolean);
  const merged = [...extraPaths, ...existing].filter((item, idx, arr) => arr.indexOf(item) === idx);

  return {
    ...baseEnv,
    PATH: merged.join(path.delimiter),
  };
}

function findLocalToolchainNsh() {
  const toolchainDir = path.join(repoRoot, '.nsh', 'toolchain');
  if (!existsSync(toolchainDir)) return null;
  try {
    const entries = readdirSync(toolchainDir).sort().reverse();
    for (const entry of entries) {
      const candidate = path.join(toolchainDir, entry, 'bin', nshExecutableName);
      if (isExecutable(candidate)) return candidate;
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveNshBinSync(env = buildToolchainEnv()) {
  const explicit = env.NSH_BIN?.trim();
  if (explicit) {
    const resolved = path.resolve(explicit);
    if (isExecutable(resolved)) return resolved;
    throw new Error(`NSH_BIN 指向的文件不可执行: ${resolved}`);
  }

  const localBundled = findLocalToolchainNsh();
  if (localBundled) return localBundled;

  for (const dir of (env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, nshExecutableName);
    if (isExecutable(candidate)) return candidate;
  }

  const sharedFallback = path.join(
    homedir(),
    'Code',
    'apps',
    'ceshiwa-app',
    '.deps',
    'nsh-0.9.0',
    'bin',
    nshExecutableName,
  );
  if (isExecutable(sharedFallback)) return sharedFallback;

  throw new Error('未找到 nsh 可执行文件，请安装 nsh 或设置 NSH_BIN 环境变量。');
}
