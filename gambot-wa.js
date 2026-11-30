(function () {
  if (window.__gambotWaLoaded) return;
  window.__gambotWaLoaded = true;
  var C = {"h":["gambot","azurewebsites","net"],"org":"570067264","tel":"972529555057","label":"מספר פנייה:","win":10};
  function digits(s) { return String(s || '').replace(/\D/g, ''); }
  var telDigits = digits(C.tel);
  function store(kind) { try { return window[kind]; } catch (e) { return null; } }
  function visitorId() {
    var ls = store('localStorage'), id = '';
    try { id = ls ? ls.getItem('gambot_vid') : ''; } catch (e) {}
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      try { if (ls) ls.setItem('gambot_vid', id); } catch (e) {}
    }
    return id;
  }
  var KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
  function attribution() {
    var out = {}, found = false, ss = store('sessionStorage');
    try {
      var q = new URLSearchParams(location.search);
      for (var i = 0; i < KEYS.length; i++) {
        var v = q.get(KEYS[i]);
        if (v) { out[KEYS[i]] = v; found = true; }
      }
    } catch (e) {}
    try {
      if (found) { if (ss) ss.setItem('gambot_utm', JSON.stringify(out)); }
      else if (ss && ss.getItem('gambot_utm')) out = JSON.parse(ss.getItem('gambot_utm')) || {};
    } catch (e) {}
    return out;
  }
  var WA = 'whatsapp' + '.com', WAME = 'wa' + '.me';
  var HOSTS = {};
  HOSTS[WAME] = 1; HOSTS['api.' + WA] = 1; HOSTS['web.' + WA] = 1; HOSTS[WA] = 1; HOSTS['www.' + WA] = 1;
  var TAGGED = /GB-[a-z0-9]{10}/i;
  function parse(href) { try { return new URL(href, location.href); } catch (e) { return null; } }
  function isWa(u) { return !!u && (u.protocol === 'whatsapp:' || HOSTS[String(u.hostname).toLowerCase()] === 1); }
  function target(u) {
    var d = (String(u.hostname).toLowerCase() === WAME) ? u.pathname.split('/').join('') : (u.searchParams.get('phone') || '');
    return digits(d);
  }
  function newCode() {
    var abc = 'abcdefghjkmnpqrstuvwxyz23456789', s = '', r = null, i;
    try { r = new Uint8Array(10); crypto.getRandomValues(r); } catch (e) { r = null; }
    for (i = 0; i < 10; i++) s += abc.charAt((r ? r[i] : Math.floor(Math.random() * 256)) % abc.length);
    return 'GB-' + s;
  }
  function tag(url) {
    var u = parse(url);
    if (!isWa(u)) return null;
    var to = target(u);
    if (telDigits && to && to.slice(-9) !== telDigits.slice(-9)) return null;
    var code = newCode();
    if (!C.label) return { href: url, code: code, to: to };
    var text = u.searchParams.get('text') || '';
    u.searchParams.set('text', (text ? text + '\n' : '') + C.label + ' ' + code);
    var href = u.toString(), qi = href.indexOf('?');
    if (qi > -1) href = href.slice(0, qi) + href.slice(qi).replace(/\+/g, '%20');
    return { href: href, code: code, to: to };
  }
  function report(t, label) {
    try {
      var body = JSON.stringify({
        org: C.org, code: t.code, to: t.to, label: label || '', codeInMessage: !!C.label, windowMin: C.win,
        page: location.href, title: document.title, referrer: document.referrer,
        visitorId: visitorId(), utm: attribution()
      });
      var SL = '/';
      var url = 'https:' + SL + SL + C.h.join('.') + SL + 'api' + SL + 'webhooks' + SL + 'website-whatsapp' + SL + 'click';
      if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }))) return;
      fetch(url, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain' }, keepalive: true });
    } catch (e) {}
  }
  function onClick(e) {
    try {
      var el = e.target;
      while (el && el.nodeType === 1 && el.tagName !== 'A') el = el.parentNode;
      if (!el || el.nodeType !== 1) return;
      var orig = el.getAttribute('data-gb-href') || el.getAttribute('href');
      if (!orig) return;
      var t = tag(orig);
      if (!t) return;
      el.setAttribute('data-gb-href', orig);
      el.setAttribute('href', t.href);
      report(t, (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100));
    } catch (err) {}
  }
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);
  var nativeOpen = window.open;
  window.open = function (url) {
    try {
      if (typeof url === 'string' && !TAGGED.test(url)) {
        var t = tag(url);
        if (t) { arguments[0] = t.href; report(t, 'window.open'); }
      }
    } catch (err) {}
    return nativeOpen.apply(this, arguments);
  };
})();
