import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const windows = process.platform === "win32";
const env = { ...process.env };
// The desktop toolchain is private to this project. Other machines can use
// their existing SDK, JDK and Gradle configuration without editing this file.
const local =
  windows && env.LOCALAPPDATA && join(env.LOCALAPPDATA, "LoanStudio");
if (
  local &&
  existsSync(join(local, "sdk", "platforms", "android-36", "android.jar"))
) {
  env.ANDROID_HOME ??= env.ANDROID_SDK_ROOT || join(local, "sdk");
  env.JAVA_HOME ??= join(local, "jdk");
  env.ANDROID_USER_HOME ??= join(local, "android-user");
  env.GRADLE_USER_HOME ??= join(local, "gradle-cache");
}

const tasks = ["assemblePreview", "assembleDebug"];
const run = spawnSync(
  windows ? "cmd.exe" : "./gradlew",
  windows ? ["/d", "/c", "gradlew.bat", ...tasks] : tasks,
  { env, stdio: "inherit", cwd: fileURLToPath(new URL(".", import.meta.url)) },
);
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
