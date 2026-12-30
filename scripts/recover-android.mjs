import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const { backup } = createRequire(import.meta.url)('../www/wallet.js');
const [destination, packageName = 'com.bit.app'] = process.argv.slice(2);
if (!destination || !['com.bit.app', 'com.bachat.bit'].includes(packageName)) {
  console.error('Usage: node scripts/recover-android.mjs bit-recovery.json [com.bit.app|com.bachat.bit]');
  process.exit(1);
}

const adb = (...args) => execFileSync(process.env.BIT_ADB || 'adb', args, { encoding: 'utf8', timeout: 12_000 }).trim();

async function readWallet(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error('Could not connect to the old Bit preview.');
  const targets = await response.json();
  const page = targets.find(target => target.type === 'page' && /^https?:\/\/localhost(?:\/|$)/.test(target.url)
    && /^bit$/i.test(target.title));
  if (!page?.webSocketDebuggerUrl) throw new Error('Open the old Bit preview on the phone, then run this command again.');
  const { pathname } = new URL(page.webSocketDebuggerUrl);
  const socket = new WebSocket(`ws://127.0.0.1:${port}${pathname}`);
  try {
    return await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('The old preview did not return a wallet.')), 6000);
      const fail = () => {
        clearTimeout(timeout);
        reject(new Error('Could not read the old preview.'));
      };
      socket.addEventListener('error', fail, { once: true });
      socket.addEventListener('open', () => socket.send(JSON.stringify({
        id: 1, method: 'Runtime.evaluate', params: {
          expression: `(() => {
            const stored = JSON.parse(localStorage.getItem('bit.wallet.v1'));
            if (!stored) return null;
            return { monthlyBudgetPaise: stored.monthlyBudgetPaise, entries: stored.entries };
          })()`,
          returnByValue: true,
        },
      })));
      socket.addEventListener('message', event => {
        const frame = JSON.parse(event.data);
        if (frame.id !== 1) return;
        clearTimeout(timeout);
        if (frame.error || frame.result?.exceptionDetails) fail();
        else resolve(frame.result?.result?.value);
      });
    });
  } finally {
    socket.close();
  }
}

let port;
try {
  const pid = adb('shell', 'pidof', packageName);
  if (!/^\d+$/.test(pid)) throw new Error('Open the old Bit preview on the connected phone first.');
  port = adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${pid}`);
  if (!/^\d+$/.test(port)) throw new Error('Could not forward to the old preview.');
  const data = await readWallet(port);
  if (!data) throw new Error('This preview has no saved Bit wallet.');
  writeFileSync(destination, backup(data), { mode: 0o600, flag: 'wx' });
  console.log('Bit recovery file saved. Import it from Settings → Backup & recovery in the new app.');
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'The destination file already exists. Choose a new file name.'
    : error.status !== undefined || error.code === 'ENOENT' ? 'ADB could not reach the old preview. Check USB debugging and open the old app first.'
      : error.message);
  process.exitCode = 1;
} finally {
  if (/^\d+$/.test(port || '')) {
    try { adb('forward', '--remove', `tcp:${port}`); } catch { /* The device may have disconnected. */ }
  }
}
