#!/usr/bin/env node
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { access, chmod, mkdir } from 'node:fs/promises';
import {
  CliError, bool, emit, log, num, parseArgs, requireOption, runCli, secureWriteJson, loadOptionalModule,
} from './lib/cli.mjs';
import { abs } from './lib/paths.mjs';

const HELP = `Usage: node scripts/auth.mjs --url <login-url> --target-origin <origin> [options]

Options:
  --url              URL of the SSO/login page to open in the real browser
  --target-origin    Origin that signals a successful login (e.g. https://app.example.com)
  --state            Output storage-state file (default: .auth/state.json)
  --profile-dir      Chrome user-data-dir for the login profile (default: .auth/chrome-profile)
  --success-path     Optional regex that the final URL must also match
  --timeout          Max wait in ms for the redirect back (default: 300000)
  --chrome-path      Explicit path to Chrome/Edge executable
  --no-sandbox       Disable Chrome sandbox (containers/restricted Linux only)
  --help             Show this message

Output: JSON on stdout, progress on stderr. Cookies are never printed.
`;

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function executable(candidate) {
  if (!candidate) return null;
  try {
    await access(candidate);
    return candidate;
  } catch {
    return null;
  }
}

async function findChrome(explicit) {
  if (explicit) {
    const found = await executable(explicit);
    if (!found) throw new CliError('CHROME_NOT_FOUND', `Chrome executable not found: ${explicit}`);
    return found;
  }
  if (process.env.CHROME_PATH) {
    const found = await executable(process.env.CHROME_PATH);
    if (found) return found;
  }
  const candidates = process.platform === 'darwin'
    ? [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ]
    : process.platform === 'win32'
      ? [
        `${process.env.PROGRAMFILES || 'C:\\Program Files'}\\Google\\Chrome\\Application\\chrome.exe`,
        `${process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)'}\\Google\\Chrome\\Application\\chrome.exe`,
        `${process.env.LOCALAPPDATA || 'C:\\Users'}\\Google\\Chrome\\Application\\chrome.exe`,
      ]
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

  for (const candidate of candidates) {
    const found = await executable(candidate);
    if (found) return found;
  }
  throw new CliError('CHROME_NOT_FOUND', 'No Chrome/Edge executable found. Set CHROME_PATH or pass --chrome-path.');
}

function patternLabel(pattern) {
  if (!pattern) return '';
  return `/${String(pattern).replace(/^\/+|\/+$/g, '')}/`;
}

function matchesSuccess(url, targetOrigin, successPath) {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== targetOrigin) return false;
    if (!successPath) return true;
    return new RegExp(successPath).test(parsed.href);
  } catch {
    return false;
  }
}

async function waitForLogin(browser, options) {
  const deadline = Date.now() + options.timeout;
  while (Date.now() < deadline) {
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        const url = page.url();
        if (matchesSuccess(url, options.targetOrigin, options.successPath)) return { page, context, url };
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const suffix = options.successPath ? ` with URL matching ${patternLabel(options.successPath)}` : '';
  throw new CliError('AUTH_TIMEOUT', `No page reached ${options.targetOrigin}${suffix} within ${options.timeout}ms.`);
}

async function shutdown(browser, child) {
  try {
    await browser.close();
  } catch {
    log('Browser connection was already closed.');
  }
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

async function main() {
  const args = parseArgs();
  if (args.help) {
    log(HELP);
    emit({ ok: true, help: HELP });
    return;
  }

  const loginUrl = requireOption(args, 'url');
  const targetOriginInput = requireOption(args, 'targetOrigin');
  let targetOrigin;
  try {
    targetOrigin = new URL(targetOriginInput).origin;
  } catch {
    throw new CliError('INVALID_ARGUMENT', `--target-origin must be a full URL, got: ${targetOriginInput}`);
  }

  const stateFile = abs(args.state || '.auth/state.json');
  const profileDir = abs(args.profileDir || '.auth/chrome-profile');
  const timeout = num(args.timeout, 300000);
  const successPath = typeof args.successPath === 'string' ? args.successPath : null;

  await mkdir(path.dirname(stateFile), { recursive: true });
  await mkdir(profileDir, { recursive: true });

  const { chromium } = await loadOptionalModule('playwright', 'npm install playwright && npx playwright install chromium');
  const chromePath = await findChrome(args.chromePath === true ? null : args.chromePath);
  const port = await freePort();

  log(`Opening real Chrome for SSO handoff: ${loginUrl}`);
  const chromeArgs = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
  ];
  if (bool(args.noSandbox, false)) chromeArgs.push('--no-sandbox');
  chromeArgs.push(loginUrl);
  const child = spawn(chromePath, chromeArgs, {
    detached: process.platform !== 'win32',
    stdio: 'ignore',
  });

  let browser;
  const started = Date.now();
  try {
    const cdp = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        browser = await chromium.connectOverCDP(cdp);
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
    if (!browser) throw new CliError('CDP_CONNECT_FAILED', `Chrome did not expose CDP at ${cdp}`);

    log(`Complete the login in the Chrome window that opened (Google, OTP, 2FA, or passkey).`);
    log(`Waiting for redirect back to ${targetOrigin}${successPath ? ` with URL matching ${patternLabel(successPath)}` : ''}.`);
    log('This CLI returns control automatically once login succeeds.');

    const { context, page, url } = await waitForLogin(browser, { targetOrigin, successPath, timeout });
    log(`Login detected: ${url}`);

    const storage = await context.storageState({ path: stateFile });
    await chmod(stateFile, 0o600).catch(() => {});
    await secureWriteJson(path.join(path.dirname(stateFile), 'session.json'), {
      targetOrigin,
      landedUrl: url,
      createdAt: new Date().toISOString(),
      cookieCount: storage.cookies.length,
      originCount: storage.origins.length,
    });

    emit({
      ok: true,
      stateFile,
      targetOrigin,
      landedUrl: url,
      cookies: storage.cookies.length,
      origins: storage.origins.length,
      elapsedMs: Date.now() - started,
    });
  } finally {
    await shutdown(browser, child);
  }
}

runCli(main);
