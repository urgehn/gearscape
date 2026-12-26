// The requests electron-updater makes. It takes up no new download before the one it began has ended, and it
// has no way to end one on which nothing arrives any more: a cancelled download is only looked at when the
// next bytes come in. So updater.js hears from here that bytes do come in, and ends the requests itself.

// executor: autoUpdater.httpExecutor. onData: called whenever a part of an answer arrives.
// → { end(error) }: ends every request that is open. Whoever waits for one is given `error`.
export function watchRequests(executor, onData) {
  const open = new Map(); // each request, and its answer once there is one
  const createRequest = executor.createRequest;

  executor.createRequest = function watched(options, callback) {
    const request = createRequest.call(this, options, (response) => {
      open.set(request, response);
      response.once('close', () => open.delete(request));
      // electron-updater turns away from an answer with a status of 400 or more without listening to it. An
      // error nobody listens for would stop the whole app.
      response.on('error', () => {});
      callback(response);
      // Only now, because an answer starts to flow with its first listener.
      response.on('data', onData);
    });
    open.set(request, null);
    // A request that is redirected is aborted, and another one is made.
    for (const over of ['error', 'abort']) request.once(over, () => open.delete(request));
    return request;
  };

  return {
    end(error) {
      for (const [request, response] of [...open]) {
        open.delete(request);
        // Where there is no answer yet, an abort alone tells nobody.
        if (response === null) request.emit('error', error);
        else response.destroy(error);
        request.abort();
      }
    },
  };
}
