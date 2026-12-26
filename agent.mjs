import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, support } from './macos.mjs';

const defaults = { enabled: true, weight: true, smoothing: true, autoReopen: true };
const label = 'com.codex-theme-pure.agent';
const domain = 'gui/' + process.getuid();
const service = domain + '/' + label;
const plist = join(homedir(), 'Library', 'LaunchAgents', label + '.plist');
const directory = join(support, 'codex-theme-pure');
export const configPath = join(directory, 'config.json');

export async function readConfig() {
  let config;
  try {
    config = JSON.parse(await readFile(configPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return { ...defaults };
    throw error;
  }
  const options = { ...defaults, ...config };
  for (const [key, value] of Object.entries(options)) {
    if (!Object.hasOwn(defaults, key) || typeof value !== 'boolean') throw Error('配置无效：' + key);
  }
  return options;
}

export async function setOption(key, value) {
  if (!Object.hasOwn(defaults, key) || !['on', 'off'].includes(value)) {
    throw Error('用法：npm run set -- <enabled|weight|smoothing|autoReopen> <on|off>');
  }
  const config = await readConfig();
  config[key] = value === 'on';
  await mkdir(directory, { recursive: true });
  const temp = configPath + '.' + process.pid;
  await writeFile(temp, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  await rename(temp, configPath);
  return config;
}

export async function loaded() {
  return run('/bin/launchctl', ['print', service]).then(() => true, () => false);
}

export function renderAgent() {
  const script = fileURLToPath(new URL('./cli.mjs', import.meta.url));
  return execFileSync('/usr/bin/plutil', ['-convert', 'xml1', '-o', '-', '-'], {
    input: JSON.stringify({
      Label: label,
      ProgramArguments: [process.execPath, script, 'watch'],
      RunAtLoad: true,
      KeepAlive: true,
      ProcessType: 'Background',
      StandardErrorPath: join(directory, 'agent.log'),
    }),
  });
}

export async function install() {
  await mkdir(dirname(plist), { recursive: true });
  await mkdir(directory, { recursive: true });
  await writeFile(plist, renderAgent(), { mode: 0o600 });
  if (await loaded()) await run('/bin/launchctl', ['bootout', service]);
  await run('/bin/launchctl', ['bootstrap', domain, plist]);
}

export async function uninstall() {
  if (await loaded()) await run('/bin/launchctl', ['bootout', service]);
  await rm(plist, { force: true });
}
