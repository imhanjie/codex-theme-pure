import { execFile } from 'node:child_process';
import { open, readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

export const run = promisify(execFile);
export const support = join(homedir(), 'Library', 'Application Support');
const bundleId = 'com.openai.codex';
const coldStartMs = 12_000;

export async function findApp() {
  for (const name of ['Codex', 'ChatGPT']) {
    for (const directory of ['/Applications', join(homedir(), 'Applications')]) {
      const path = join(directory, name + '.app');
      const plist = join(path, 'Contents', 'Info.plist');
      const result = await run('/usr/bin/plutil', ['-extract', 'CFBundleIdentifier', 'raw', '-o', '-', plist]).catch(() => null);
      if (result?.stdout.trim() === bundleId) {
        return { name, path, binary: join(path, 'Contents', 'MacOS', name) };
      }
    }
  }
  throw Error('未在 /Applications 或 ~/Applications 找到 com.openai.codex。');
}

async function query(command, args) {
  try {
    return (await run(command, args)).stdout;
  } catch (error) {
    if (error.code === 1 && !error.stderr) return '';
    throw error;
  }
}

export async function runningHost(app) {
  const pids = await query('/usr/bin/pgrep', ['-x', '-u', String(process.getuid()), app.name]);
  if (!pids) return null;
  const rows = await query('/bin/ps', ['-ww', '-p', pids.trim().split(/\s+/).join(','), '-o', 'pid=,etime=,command=']);
  for (const row of rows.trim().split('\n')) {
    const match = /^\s*(\d+)\s+(\S+)\s+(.+)$/.exec(row);
    if (!match) continue;
    const [, pid, elapsed, command] = match;
    if (command !== app.binary && !command.startsWith(app.binary + ' ')) continue;
    const port = command.match(/\s--remote-debugging-port[= ](\d+)(?:\s|$)/)?.[1];
    const seconds = /^00:(\d\d)$/.exec(elapsed)?.[1];
    const age = Number(seconds) * 1000;
    const cold = command === app.binary && age < coldStartMs;
    return { pid, port, cold, startedAt: cold ? Date.now() - age : null };
  }
  return null;
}

export function stillRunning(host) {
  if (!host) return false;
  try {
    process.kill(Number(host.pid), 0);
    return true;
  } catch {
    return false;
  }
}

export async function debugPort(host) {
  if (!host?.port) return null;
  const listeners = await query('/usr/sbin/lsof', ['-nP', '-a', '-p', host.pid, '-iTCP@127.0.0.1', '-sTCP:LISTEN', '-Fn']);
  const ports = Array.from(listeners.matchAll(/^n127\.0\.0\.1:(\d+)$/gm), match => match[1]);
  if (host.port !== '0') return ports.includes(host.port) ? host.port : null;
  if (ports.length < 2) return ports[0] ?? null;
  for (const name of ['Codex', 'ChatGPT']) {
    const active = await readFile(join(support, name, 'DevToolsActivePort'), 'utf8').catch(() => '');
    const port = active.split('\n')[0];
    if (ports.includes(port)) return port;
  }
  return null;
}

export function launch(app) {
  return run('/usr/bin/open', ['-a', app.path, '--args', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0']);
}

export async function startupReady(host, now = Date.now()) {
  if (!host.cold || now >= host.startedAt + coldStartMs) return false;
  const day = time => new Date(time).toISOString().slice(0, 10).replaceAll('-', '/');
  const earliest = host.startedAt - 1000;
  for (const date of new Set([day(now), day(earliest)])) {
    const directory = join(homedir(), 'Library', 'Logs', bundleId, date);
    const names = await readdir(directory).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const name of names) {
      if (!name.startsWith('codex-desktop-') || !name.includes(`-${host.pid}-t0-i1-`) || !name.endsWith('-0.log')) continue;
      const file = await open(join(directory, name), 'r');
      try {
        const { buffer, bytesRead } = await file.read(Buffer.alloc(64 * 1024));
        const log = buffer.toString('utf8', 0, bytesRead);
        const ready = log.match(/^(\S+) info \[startup\] \[[\d.]+\] Host startup critical-path phases completed /m);
        const completedAt = ready && Date.parse(ready[1]);
        if (completedAt >= earliest && completedAt <= now) return true;
      } finally {
        await file.close();
      }
    }
  }
  return false;
}

export async function waitForStartup(host) {
  while (host.cold && Date.now() < host.startedAt + coldStartMs && stillRunning(host)) {
    if (await startupReady(host)) return true;
    await delay(300);
  }
  return false;
}

export async function reopen(app, host) {
  const current = await runningHost(app);
  if (!current?.cold || current.pid !== host.pid) return;
  const script = `ObjC.import('AppKit');
    function run([pid, path, identifier]) {
      const target = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(pid));
      return Boolean(target && target.finishedLaunching && ObjC.unwrap(target.bundleIdentifier) === identifier
        && ObjC.unwrap(target.bundleURL.path) === path && target.terminate);
    }`;
  const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, host.pid, app.path, bundleId]);
  if (stdout.trim() !== 'true') return;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    await delay(500);
    const remaining = await runningHost(app);
    if (!remaining) {
      await launch(app);
      return true;
    }
    if (remaining.pid !== host.pid) return;
  }
}
