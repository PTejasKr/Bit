import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const release = process.argv.includes('--release');
if (release && (!process.env.BIT_SIGNING_KEYSTORE || !process.env.BIT_SIGNING_PASSWORD)) {
  throw new Error('Set BIT_SIGNING_KEYSTORE and BIT_SIGNING_PASSWORD to build a signed release.');
}
const args = [release ? 'assembleRelease' : 'assembleDebug', '--no-daemon'];
const windows = process.platform === 'win32';
const command = windows ? 'cmd.exe' : 'sh';
const commandArgs = windows ? ['/d', '/c', 'gradlew.bat', ...args] : ['./gradlew', ...args];
const result = spawnSync(command, commandArgs, {
  cwd: fileURLToPath(new URL('../android/', import.meta.url)),
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
