import WebSocket from 'ws';
import { applyTheme } from './theme.mjs';

function evaluate(url, options) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { handshakeTimeout: 2500, maxPayload: 1024 * 1024 });
    const timeout = setTimeout(() => finish(Error('CDP 响应超时')), 3500);

    function finish(error, value) {
      clearTimeout(timeout);
      socket.terminate();
      if (error) reject(error);
      else resolve(value);
    }

    socket.once('error', finish);
    socket.once('close', () => {
      clearTimeout(timeout);
      reject(Error('CDP 连接已关闭'));
    });
    socket.once('open', () => {
      socket.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression: `(${applyTheme})(${JSON.stringify(options)})`, returnByValue: true },
      }));
    });
    socket.on('message', data => {
      try {
        const response = JSON.parse(data);
        if (response.id !== 1) return;
        if (response.error || response.result.exceptionDetails) return finish(Error('CDP 无法执行主题脚本'));
        finish(null, response.result.result.value);
      } catch (error) {
        finish(error);
      }
    });
  });
}

export async function syncTheme(port, options = null) {
  const address = '127.0.0.1:' + port;
  const response = await fetch(`http://${address}/json/list`, {
    redirect: 'error', signal: AbortSignal.timeout(2500),
  });
  if (!response.ok) throw Error('无法获取 CDP 窗口列表');
  const pages = (await response.json()).filter(page =>
    page.type === 'page' && page.url?.startsWith('app://-/') &&
    /^[\da-f-]+$/i.test(page.id) && page.webSocketDebuggerUrl === `ws://${address}/devtools/page/${page.id}`
  );
  const results = await Promise.allSettled(pages.map(page => evaluate(page.webSocketDebuggerUrl, options)));
  const states = results.filter(result => result.status === 'fulfilled' && result.value).map(result => result.value);
  const failure = results.find(result => result.status === 'rejected');
  if (!states.length && failure) throw failure.reason;
  return states;
}
