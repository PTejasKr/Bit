import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const args = ['assembleDebug', '--no-daemon'];
const windows = process.platform === 'win32';
const result = spawnSync(windows ? 'cmd.exe' : './gradlew', windows ? ['/d', '/c', 'gradlew.bat', ...args] : args, {
  cwd: fileURLToPath(new URL('../android/', import.meta.url)),
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
