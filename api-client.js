/* Lucky Roulette — API adapters.
 * The engine asks two questions: "what is the balance" and "spin these bets".
 * Money and the winning number live on your server; the client only animates what it is told.
 */
(function (global) {
  'use strict';

  /* 1) HTTP adapter — the normal case. The page runs on your server and calls your API. */
  function createHttpApi(config) {
    var cfg = config || {};
    var base = (cfg.baseUrl || '').replace(/\/$/, '');
    var getToken = cfg.getToken || function () { return global.ROULETTE_TOKEN || ''; };
    var doFetch = cfg.fetch || global.fetch;

    function call(path, body) {
      var headers = { 'Content-Type': 'application/json' };
      var token = getToken();
      if (token) headers.Authorization = 'Bearer ' + token;
      if (body && body.idempotencyKey) headers['Idempotency-Key'] = body.idempotencyKey;
      return doFetch(base + path, {
        method: 'POST',
        headers: headers,
        credentials: cfg.credentials || 'omit',
        body: JSON.stringify(body || {})
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            var err = new Error(data.message || ('Request failed (' + res.status + ')'));
            err.code = data.code || 'HTTP_' + res.status;
            err.status = res.status;
            throw err;
          }
          return data;
        });
      });
    }

    return {
      session: function () { return call('/session', { game: cfg.gameId || 'roulette' }); },
      spin: function (req) {
        return call('/spin', {
          game: cfg.gameId || 'roulette',
          bets: req.bets,
          total: req.total,
          idempotencyKey: req.idempotencyKey
        });
      }
    };
  }

  /* 2) Native bridge adapter — the app makes the HTTP call in native code.
   *    The page posts a request; the shell answers on the same id. */
  function createBridgeApi(config) {
    var cfg = config || {};
    var pending = {};
    var seq = 0;

    global.__rouletteBridgeResolve = function (id, ok, data) {
      var entry = pending[id];
      if (!entry) return;
      delete pending[id];
      if (ok) entry.resolve(data);
      else {
        var err = new Error((data && data.message) || 'Bridge error');
        err.code = (data && data.code) || 'BRIDGE_ERROR';
        entry.reject(err);
      }
    };

    function send(kind, payload) {
      return new Promise(function (resolve, reject) {
        var id = 'req-' + (++seq);
        pending[id] = { resolve: resolve, reject: reject };
        var message = { type: 'roulette:' + kind, id: id, payload: payload };
        if (cfg.send) cfg.send(message);
        else if (global.ReactNativeWebView) global.ReactNativeWebView.postMessage(JSON.stringify(message));
        else if (global.SlotsAndroid && global.SlotsAndroid.postMessage) global.SlotsAndroid.postMessage(JSON.stringify(message));
        else if (global.webkit && global.webkit.messageHandlers && global.webkit.messageHandlers.roulette) {
          global.webkit.messageHandlers.roulette.postMessage(message);
        } else { reject(new Error('No native bridge available')); }
      });
    }

    return {
      session: function () { return send('session', { game: cfg.gameId || 'roulette' }); },
      spin: function (req) { return send('spin', { bets: req.bets, total: req.total, idempotencyKey: req.idempotencyKey }); }
    };
  }

  global.RouletteApi = {
    createHttpApi: createHttpApi,
    createBridgeApi: createBridgeApi
  };
})(typeof window !== 'undefined' ? window : this);
