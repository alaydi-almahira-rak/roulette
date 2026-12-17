/* Boot the roulette game.
 * Language: ?lang=en for English (Arabic is the default).
 * API: default is the built-in demo; ?api=http calls your server (see INTEGRATION.md),
 *      ?api=bridge uses the native WebView bridge.
 * Preview states for screenshots: ?state=bet, ?state=result.
 */
(function () {
  var params = new URLSearchParams(location.search);
  var lang = params.get('lang') || 'ar';
  var dict = (window.LUCKY_STRINGS && window.LUCKY_STRINGS[lang]) || window.LUCKY_STRINGS.ar;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

  var mode = params.get('state') || '';
  var api;
  if (mode) {
    var bal = 1000;
    api = {
      session: function () { return Promise.resolve({ balance: bal }); },
      spin: function (req) {
        var number = 17;
        var out = window.LuckyRoulette.resolve(req.bets || [], number);
        bal = bal - req.total + out.totalWin;
        return Promise.resolve({ number: number, color: 'red', totalWin: out.totalWin, wins: out.wins, balance: bal });
      }
    };
  } else if (params.get('api') === 'http') {
    api = window.RouletteApi.createHttpApi({
      baseUrl: params.get('base') || '/api/roulette',
      getToken: function () { return window.ROULETTE_TOKEN || ''; }
    });
  } else if (params.get('api') === 'bridge') {
    api = window.RouletteApi.createBridgeApi();
  } else {
    api = window.LuckyRoulette.createDemoApi(1000);
  }

  window.game = window.LuckyRoulette.createRouletteGame({
    mount: document.getElementById('game'),
    api: api,
    sound: !mode,
    strings: dict,
    onEvent: function (event) {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(event));
      else if (window.SlotsAndroid && window.SlotsAndroid.postMessage) window.SlotsAndroid.postMessage(JSON.stringify(event));
    }
  });

  if (mode === 'bet' || mode === 'result') {
    setTimeout(function () {
      var chip = document.querySelector('[data-chip="25"]');
      if (chip) chip.click();
      ['straight-17', 'red', 'dozen-2', 'column-2'].forEach(function (id) {
        var node = document.querySelector('[data-bet="' + id + '"]');
        if (node) node.click();
      });
      if (mode === 'result') setTimeout(function () { window.game.spin(); }, 350);
    }, 300);
  }
})();
