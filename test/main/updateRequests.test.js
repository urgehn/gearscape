// The requests of electron-updater (main/updateRequests.js): what comes in is a sign of life, and what is
// open can be ended. The same with the real electron-updater is in updateFlow.test.js.
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { watchRequests } from '../../src/main/updateRequests.js';

let executor;
let onData;
let requests;
beforeEach(() => {
  executor = {
    made: [],
    createRequest(options, callback) {
      const request = Object.assign(new EventEmitter(), { options, answer: callback, abort: vi.fn() });
      this.made.push(request);
      return request;
    },
  };
  onData = vi.fn();
  requests = watchRequests(executor, onData);
});

// A request as electron-updater makes it: it is told of an error, and reads the answer through a pipe.
function ask() {
  const failed = vi.fn();
  const read = [];
  const request = executor.createRequest({ path: '/a' }, (response) => {
    response.on('error', failed);
    response.pipe(new PassThrough()).on('data', (chunk) => read.push(String(chunk)));
  });
  request.on('error', failed);
  return { request, failed, read: () => read.join('') };
}
const turn = () => new Promise((resolve) => { setImmediate(resolve); });

describe('a request that is watched', () => {
  it('is the one of electron-updater, and its answer arrives whole', async () => {
    const one = ask();
    expect(executor.made).toEqual([one.request]);
    expect(one.request.options).toEqual({ path: '/a' });
    const response = new PassThrough();
    response.write('a');
    one.request.answer(response);
    await turn();
    response.end('b');
    await turn();
    expect(one.read()).toBe('ab');
    expect(onData).toHaveBeenCalledTimes(2);
  });

  it('ends with an error for whoever waits for its answer', () => {
    const one = ask();
    const error = new Error('silent');
    requests.end(error);
    expect(one.failed).toHaveBeenCalledWith(error);
    expect(one.request.abort).toHaveBeenCalledOnce();
  });

  it('ends with an error for whoever reads its answer', async () => {
    const one = ask();
    const response = new PassThrough();
    one.request.answer(response);
    response.write('a');
    await turn();
    const error = new Error('silent');
    requests.end(error);
    await turn();
    expect(response.destroyed).toBe(true);
    expect(one.failed).toHaveBeenCalledWith(error);
    expect(one.request.abort).toHaveBeenCalledOnce();
  });

  it('is left alone once it is over: read to its end, failed, or given up for the target of a redirect', async () => {
    const [whole, failed, redirected] = [ask(), ask(), ask()];
    const response = new PassThrough();
    whole.request.answer(response);
    response.end('a');
    failed.request.emit('error', new Error('offline'));
    redirected.request.emit('abort');
    await turn();
    await turn();
    requests.end(new Error('silent'));
    for (const { request } of [whole, failed, redirected]) expect(request.abort).not.toHaveBeenCalled();
    expect(redirected.failed).not.toHaveBeenCalled();
  });

  // electron-updater turns away from an answer with a status of 400 or more, and leaves it open.
  it('harms nobody when it ends or breaks off with an answer nobody reads', async () => {
    const [ended, broken] = [new PassThrough(), new PassThrough()];
    for (const response of [ended, broken]) executor.createRequest({}, () => {}).answer(response);
    expect(() => broken.emit('error', new Error('broken off'))).not.toThrow();
    const listeners = ended.listenerCount('error');
    requests.end(new Error('silent'));
    expect([ended.destroyed, listeners > 0]).toEqual([true, true]);
    await turn();
  });

  it('is ended once', () => {
    const one = ask();
    requests.end(new Error('silent'));
    requests.end(new Error('silent'));
    expect(one.request.abort).toHaveBeenCalledOnce();
  });
});
