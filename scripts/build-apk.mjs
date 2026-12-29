import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const args = ['assembleDebug', '--no-daemon'];
const windows = process.platform === 'win32';
const command = windows ? 'cmd.exe' : 'sh';
const commandArgs = windows ? ['/d', '/c', 'gradlew.bat', ...args] : ['./gradlew', ...args];
const result = spawnSync(command, commandArgs, {
  cwd: fileURLToPath(new URL('../android/', import.meta.url)),
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
