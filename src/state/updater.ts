import { promptForUpdate, shellInfo } from "nsh/updater";
import { updaterLocale } from "../i18n";

export function currentVersion(): string | null {
  return shellInfo().version ?? null;
}

/** 手动检查：无更新或失败时也会提示。 */
export function checkForUpdatesManually(): Promise<void> {
  return promptForUpdate({ locale: updaterLocale() });
}

/** 后台静默检查：仅在有新版本且用户未跳过时弹出。 */
export function checkForUpdatesQuietly(): Promise<void> {
  return promptForUpdate({ locale: updaterLocale(), quiet: true });
}
