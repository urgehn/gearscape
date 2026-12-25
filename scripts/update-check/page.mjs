// The page of the running app, over the DevTools protocol of Chromium (--remote-debugging-port):
// asks it things, clicks in it with the mouse and takes pictures of it. Node has everything this
// needs, so no driver has to be installed.
import { writeFileSync } from 'node:fs';
import { until } from './wait.mjs';

const ANSWER_MS = 60000;

// port: the debugging port the app was started with. → its page, connected.
export async function openPage(port, ms = 90000) {
  const target = await until('the window of the app', ms, async () => {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    return targets.find(({ type, url }) => type === 'page' && url.endsWith('/renderer/index.html'));
  });
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error('the page refused the connection'));
  });

  let last = 0;
  const open = new Map(); // id -> { resolve, reject }
  const errors = []; // what the page's console shows as an error
  const network = []; // what the page asked for and did not get, such as a picture of the wiki
  socket.onmessage = ({ data }) => {
    const { id, method, params, error, result } = JSON.parse(data);
    if (id !== undefined) {
      const waiting = open.get(id);
      open.delete(id);
      if (error) waiting?.reject(new Error(error.message));
      else waiting?.resolve(result);
    } else if (method === 'Runtime.exceptionThrown') {
      errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    } else if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      errors.push(params.args.map((arg) => arg.value ?? arg.description ?? arg.type).join(' '));
    } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      (params.entry.source === 'network' ? network : errors).push(`${params.entry.text} ${params.entry.url ?? ''}`.trim());
    }
  };
  // An app that quits takes its page along: whoever still waits for an answer is told.
  socket.onclose = () => {
    for (const { reject } of open.values()) reject(new Error('the page is gone'));
    open.clear();
  };

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    if (socket.readyState !== WebSocket.OPEN) {
      reject(new Error('the page is gone'));
      return;
    }
    last += 1;
    const id = last;
    const timer = setTimeout(() => {
      open.delete(id);
      reject(new Error(`the page did not answer ${method}`));
    }, ANSWER_MS);
    const settle = (how) => (value) => {
      clearTimeout(timer);
      how(value);
    };
    open.set(id, { resolve: settle(resolve), reject: settle(reject) });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  for (const domain of ['Runtime', 'Log', 'Page']) await send(`${domain}.enable`);

  return {
    errors,
    network,
    evaluate,
    wait: (what, expression, ms_ = 30000) => until(what, ms_, () => evaluate(expression)),
    // Moves the mouse onto the control and presses it, as a user does. A control that something
    // else covers cannot be clicked, and that is a failure.
    async click(selector) {
      const at = await evaluate(`(() => {
        const control = document.querySelector(${JSON.stringify(selector)});
        if (control === null) return null;
        control.scrollIntoView({ block: 'center' });
        const box = control.getBoundingClientRect();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        const top = document.elementFromPoint(x, y);
        return { x, y, free: control === top || control.contains(top), disabled: control.disabled === true };
      })()`);
      if (at === null) throw new Error(`${selector} is not on the page`);
      if (at.disabled) throw new Error(`${selector} is disabled`);
      if (!at.free) throw new Error(`${selector} is covered by something else`);
      const mouse = (type, button, buttons, clickCount) => send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button, buttons, clickCount });
      await mouse('mouseMoved', 'none', 0, 0);
      await mouse('mousePressed', 'left', 1, 1);
      await mouse('mouseReleased', 'left', 0, 1);
    },
    async shot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(data, 'base64'));
    },
    close: () => socket.close(),
  };
}
