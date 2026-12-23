import { execFileSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const nshVersion = '0.10.1';
const nshRevision = 'b799cb0';
const nshExecutableName = process.platform === 'win32' ? 'nsh.exe' : 'nsh';
const bundled = path.join(repoRoot, '.nsh', 'toolchain', `v${nshVersion}`, 'bin', nshExecutableName);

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

export function resolveNshBinSync(env = buildToolchainEnv()) {
  const explicit = env.NSH_BIN?.trim();
  const candidates = explicit ? [path.resolve(explicit)] : [
    bundled,
    ...(env.PATH ?? '').split(path.delimiter).filter(Boolean).map(dir => path.join(dir, nshExecutableName)),
  ];
  const bin = candidates.find(isExecutable);
  if (!bin) {
    if (explicit) throw new Error(`NSH_BIN 指向的文件不可执行: ${explicit}`);
    throw new Error(`请安装 NSH ${nshVersion}，或设置 NSH_BIN 指向对应版本的可执行文件。`);
  }
  const expected = `nsh ${nshVersion} (${nshRevision})`;
  const actual = execFileSync(bin, ['--version'], { env, encoding: 'utf8' }).trim();
  if (actual !== expected) throw new Error(`需要 ${expected}，${bin} 当前为 ${actual}。`);
  return bin;
}
