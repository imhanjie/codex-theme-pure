import { setTimeout as delay } from 'node:timers/promises';
import { configPath, install, loaded, readConfig, setOption, uninstall } from './agent.mjs';
import { debugPort, findApp, launch, reopen, runningHost, stillRunning, waitForStartup } from './macos.mjs';
import { syncTheme } from './cdp.mjs';

const quitHint = '当前窗口未开启 CDP。请先按 ⌘Q 完全退出应用，再运行 npm run launch。';

async function report(app, options) {
  const host = await runningHost(app);
  if (!host) return console.log('应用未运行。');
  if (!host.port) return console.log(quitHint);
  const port = await debugPort(host);
  if (!port) return console.log('尚未检测到应用的本机调试端口。');
  const states = await syncTheme(port, options);
  if (!states.length) return console.log('没有就绪的 Codex 窗口。');
  console.table(states);
}

async function shouldReopen(host, options) {
  if (!host?.cold || !options.enabled || !options.autoReopen) return false;
  if (!await waitForStartup(host)) return false;
  const latest = await readConfig();
  return latest.enabled && latest.autoReopen;
}

async function watch(app) {
  let host = await runningHost(app);
  let port;
  let blockedUntil = 0;
  let lastMessage;
  while (true) {
    try {
      const options = await readConfig();
      if (!stillRunning(host)) {
        host = await runningHost(app);
        port = undefined;
        lastMessage = undefined;
        if (Date.now() >= blockedUntil && await shouldReopen(host, options)) {
          if (await reopen(app, host)) blockedUntil = Date.now() + 45_000;
        }
      }
      if (host?.port) {
        port ??= await debugPort(host);
        if (port) {
          blockedUntil = 0;
          const states = await syncTheme(port, options);
          const message = JSON.stringify(states);
          if (states.length && message !== lastMessage) console.log('窗口样式：', states);
          lastMessage = message;
        }
      }
    } catch (error) {
      port = undefined;
      if (error.message !== lastMessage) console.error(error.message);
      lastMessage = error.message;
    }
    await delay(2000);
  }
}

async function main([command, key, value]) {
  if (command === 'uninstall') {
    await uninstall();
    console.log('已卸载后台服务，保留开关配置。完全退出应用后调试端口关闭。');
    const app = await findApp().catch(() => null);
    if (app && (await runningHost(app))?.port) await report(app, { enabled: false });
    return;
  }
  const app = await findApp();
  switch (command) {
    case 'install':
      await readConfig();
      await install();
      console.log('已安装后台服务，监听应用启动和页面刷新。');
      return report(app);
    case 'status':
      console.log('应用：', app.path);
      console.log('后台服务：', await loaded() ? '已加载' : '未加载');
      console.log('配置：', configPath, await readConfig());
      return report(app);
    case 'set': {
      const options = await setOption(key, value);
      console.log('已保存：', options);
      return report(app, options);
    }
    case 'launch':
    case 'start': {
      const host = await runningHost(app);
      if (host && !host.port) return console.log(quitHint);
      if (!(await readConfig()).enabled) return console.log('主题已关闭，请先运行 npm run set -- enabled on。');
      if (!host) await launch(app);
      if (await loaded()) return console.log('后台服务将自动应用主题。');
      console.log('正在前台监听，按 Ctrl+C 停止。');
      return watch(app);
    }
    case 'watch':
      return watch(app);
    default:
      throw Error('未知命令：' + command);
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
