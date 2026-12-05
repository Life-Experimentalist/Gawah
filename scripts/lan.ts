// Serves the built app over HTTPS on this computer's Wi-Fi address, so that phones on the same
// network can use the microphone. For testing only: the certificate is self-signed and the store
// is memory, so deals are gone when it stops.
//
//   npm run build
//   npm run lan                        (labelled fake AI)
//   npm run lan -- /path/to/keys.txt   (real Gemini)

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SERVER = resolve('.output/server/index.mjs');
if (!existsSync(SERVER)) throw new Error('Run "npm run build" first');

const interfaces = networkInterfaces();
const wifi = Object.keys(interfaces).find((name) => /^(wi-?fi|wlan|wl)/i.test(name));
const address = process.env.LAN_IP ?? interfaces[wifi ?? '']?.find((entry) => entry.family === 'IPv4' && !entry.internal)?.address;
if (!address) throw new Error('No Wi-Fi address found. Set LAN_IP to the address from ipconfig');
const port = process.env.PORT ?? '3443';

// .secrets/ is ignored by git.
const dir = resolve('.secrets/lan');
mkdirSync(dir, { recursive: true });
const cert = resolve(dir, `${address}.cert.pem`);
const key = resolve(dir, `${address}.key.pem`);
if (!existsSync(cert) || !existsSync(key)) {
  const candidates = ['openssl', 'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe'];
  const openssl = candidates.find((command) => {
    try {
      execFileSync(command, ['version'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  });
  if (!openssl) throw new Error('openssl was not found. It comes with Git for Windows');
  execFileSync(openssl, [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-keyout', key, '-out', cert,
    '-subj', '/CN=Gawah on this Wi-Fi', '-addext', `subjectAltName=IP:${address}`,
  ], { stdio: 'ignore' });
}

const codeFile = resolve(dir, 'access-code.txt');
if (!existsSync(codeFile)) writeFileSync(codeFile, randomBytes(5).toString('hex'), { mode: 0o600 });

const keys = process.argv[2];
if (keys) process.env.GEMINI_KEYS_FILE = resolve(keys);
// Production settings would ask for Google Cloud storage, which a laptop does not have.
delete process.env.NODE_ENV;
Object.assign(process.env, {
  AI_PROVIDER: keys ? 'gemini' : 'fake',
  STORE: 'memory',
  // Anyone on the network can reach this, so sign-up always asks for a code.
  ACCESS_CODE: process.env.ACCESS_CODE || readFileSync(codeFile, 'utf8').trim(),
  NITRO_HOST: address,
  PORT: port,
  NITRO_PORT: port,
  NITRO_SSL_CERT: cert,
  NITRO_SSL_KEY: key,
});

await import(pathToFileURL(SERVER).href);
console.log(`\nOpen on a phone on the same Wi-Fi: https://${address}:${port}`);
console.log(`AI: ${keys ? 'real Gemini' : 'labelled fake'}. The access code is in ${codeFile}`);
