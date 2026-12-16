import { spawnSync } from 'node:child_process';
import { buildToolchainEnv, repoRoot, resolveNshBinSync } from './nsh-toolchain.mjs';

const env = buildToolchainEnv();
const nshBin = resolveNshBinSync(env);
const result = spawnSync(nshBin, process.argv.slice(2), {
  cwd: repoRoot,
  env,
  stdio: 'inherit',
});

if (result.error) {
  console.error(result.error.message);
}
process.exitCode = result.status ?? 1;
