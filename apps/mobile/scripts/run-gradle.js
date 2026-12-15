import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const isWindows = process.platform === 'win32';
const command = isWindows ? 'gradlew.bat' : './gradlew';
const cwd = fileURLToPath(new URL('../android/', import.meta.url));

const result = spawnSync(command, process.argv.slice(2), {
  cwd,
  stdio: 'inherit',
  shell: isWindows,
});

if (result.error) {
  console.error(`Could not start Gradle wrapper: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
