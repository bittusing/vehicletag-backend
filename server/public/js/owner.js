(function () {
  var app = document.getElementById('app');
  var KEY = 'vt_owner_token';
  var focus = app.dataset.focus || '';
  var state = { vehicles: [], owner: null };

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  function api(method, path, body) {
    var h = { 'Content-Type': 'application/json' };
    var t = localStorage.getItem(KEY); if (t) h.Authorization = 'Bearer ' + t;
    return fetch('/api/v1/owner' + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); });
  }
  var msgOf = function (j) { return (j && (j.message || (j.error && j.error.message))) || 'Something went wrong'; };
  function say(el, text, kind) { el.textContent = text || ''; el.className = 'o-msg' + (kind ? ' ' + kind : ''); }
  function busy(btn, on) { if (btn) btn.disabled = !!on; }
  function logout() { localStorage.removeItem(KEY); login(); }

  // ---------- sign in ----------
  function login() {
    app.innerHTML = '<section class="owner-card"><h1>Owner login</h1><p class="sub">Sign in with the mobile number your VEHICLETAG is registered on. All your vehicles appear after you sign in.</p>' +
      '<form id="f1"><label class="o-field"><span>Mobile number</span><input id="ph" inputmode="numeric" maxlength="10" autocomplete="tel-national" placeholder="10-digit number" required></label>' +
      '<button class="o-btn" type="submit">Send code</button></form>' +
      '<form id="f2" hidden><label class="o-field"><span>6-digit code</span><input id="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required></label>' +
      '<button class="o-btn" type="submit">Verify and sign in</button><button class="o-link" type="button" id="chg">Change number</button></form>' +
      '<p class="o-msg" id="m"></p></section>';
    var f1 = document.getElementById('f1'), f2 = document.getElementById('f2'), m = document.getElementById('m'), ph = document.getElementById('ph');
    f1.addEventListener('submit', function (e) {
      e.preventDefault(); var b = f1.querySelector('button'); busy(b, true); say(m, '');
      api('POST', '/auth/request-otp', { phone: ph.value.trim() }).then(function (j) {
        busy(b, false);
        if (j._status >= 400) return say(m, msgOf(j), 'err');
        f1.hidden = true; f2.hidden = false; say(m, 'If this number has a VEHICLETAG, a code was sent by SMS.', 'ok'); document.getElementById('otp').focus();
      });
    });
    document.getElementById('chg').addEventListener('click', function () { f2.hidden = true; f1.hidden = false; say(m, ''); });
    f2.addEventListener('submit', function (e) {
      e.preventDefault(); var b = f2.querySelector('button'); busy(b, true);
      api('POST', '/auth/verify-otp', { phone: ph.value.trim(), otp: document.getElementById('otp').value.trim() }).then(function (j) {
        busy(b, false);
        if (j._status >= 400) return say(m, msgOf(j), 'err');
        localStorage.setItem(KEY, (j.data || j).token); home();
      });
    });
  }

  // ---------- my vehicles ----------
  function home() {
    api('GET', '/me').then(function (j) {
      if (j._status === 401) return login();
      var d = j.data || j; state.vehicles = d.vehicles || []; state.owner = d.owner;
      if (focus) { var hit = state.vehicles.filter(function (v) { return v.shortCode === focus; })[0]; focus = ''; if (hit) return detail(hit.shortCode); }
      var list = state.vehicles.map(function (v) {
        return '<button class="veh" data-c="' + esc(v.shortCode) + '"><b>' + esc((v.vehicle && v.vehicle.number) || v.shortCode) + '</b>' + (v.paused ? '<span class="pill">Paused</span>' : '') +
          '<small>' + esc([(v.vehicle && v.vehicle.brand), (v.vehicle && v.vehicle.model), (v.vehicle && v.vehicle.type)].filter(Boolean).join(' · ')) + ' — ' + (v.scanCount || 0) + ' scans</small></button>';
      }).join('') || '<p class="sub">No vehicles on this number yet.</p>';
      app.innerHTML = '<div class="o-top"><div><strong>' + esc(state.owner.fullName) + '</strong><div class="sub" style="margin:0">+91 ' + esc(state.owner.phone) + '</div></div><button class="o-link" id="out">Sign out</button></div>' +
        '<section class="owner-card"><h2>My vehicles</h2><p class="sub">Tap a vehicle to edit it, see its history, pause it or transfer it.</p>' + list + '</section>' +
        '<section class="owner-card"><h2>My details</h2><form id="pf"><label class="o-field"><span>Name</span><input name="fullName" value="' + esc(state.owner.fullName) + '" required></label>' +
        '<div class="o-row"><label class="o-field"><span>Email</span><input name="email" type="email" value="' + esc(state.owner.email) + '"></label><label class="o-field"><span>City</span><input name="city" value="' + esc(state.owner.city) + '"></label></div>' +
        '<div class="o-row"><label class="o-field"><span>Emergency contact name</span><input name="ecName" value="' + esc((state.owner.emergencyContact || {}).name) + '"></label><label class="o-field"><span>Emergency contact number</span><input name="ecPhone" inputmode="numeric" maxlength="10" value="' + esc((state.owner.emergencyContact || {}).phone) + '"></label></div>' +
        '<button class="o-btn" type="submit">Save details</button><p class="o-msg" id="pm"></p></form></section>';
      document.getElementById('out').addEventListener('click', logout);
      app.querySelectorAll('.veh').forEach(function (b) { b.addEventListener('click', function () { detail(b.dataset.c); }); });
      document.getElementById('pf').addEventListener('submit', function (e) {
        e.preventDefault(); var f = e.target, pm = document.getElementById('pm'), btn = f.querySelector('button'); busy(btn, true);
        api('PATCH', '/me', { fullName: f.fullName.value.trim(), email: f.email.value.trim(), city: f.city.value.trim(), emergencyContact: { name: f.ecName.value.trim(), phone: f.ecPhone.value.trim() } })
          .then(function (r) { busy(btn, false); say(pm, r._status >= 400 ? msgOf(r) : 'Saved', r._status >= 400 ? 'err' : 'ok'); });
      });
    });
  }

  // ---------- one vehicle ----------
  function detail(code) {
    var v = state.vehicles.filter(function (x) { return x.shortCode === code; })[0]; if (!v) return home();
    var veh = v.vehicle || {};
    var types = ['car', 'bike', 'scooter', 'auto', 'truck', 'bus', 'other'].map(function (t) { return '<option value="' + t + '"' + (veh.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('');
    app.innerHTML = '<div class="o-top"><button class="o-link" id="back">← All vehicles</button><button class="o-link" id="out">Sign out</button></div>' +
      '<section class="owner-card"><h1>' + esc(veh.number || code) + (v.paused ? '<span class="pill">Paused</span>' : '') + '</h1><p class="sub">Tag ' + esc(v.tagId) + '</p>' +
      '<form id="vf"><label class="o-field"><span>Vehicle number</span><input name="number" value="' + esc(veh.number) + '" required></label>' +
      '<div class="o-row"><label class="o-field"><span>Type</span><select name="type">' + types + '</select></label><label class="o-field"><span>Colour</span><input name="color" value="' + esc(veh.color) + '"></label></div>' +
      '<div class="o-row"><label class="o-field"><span>Brand</span><input name="brand" value="' + esc(veh.brand) + '"></label><label class="o-field"><span>Model</span><input name="model" value="' + esc(veh.model) + '"></label></div>' +
      '<button class="o-btn" type="submit">Save vehicle</button><p class="o-msg" id="vm"></p></form></section>' +
      '<section class="owner-card"><h2>Pause contact</h2><p class="sub">While paused, people who scan this tag cannot message or call you.</p><button class="o-btn ghost" id="pz">' + (v.paused ? 'Resume this tag' : 'Pause this tag') + '</button><p class="o-msg" id="pm"></p></section>' +
      '<section class="owner-card"><h2>Scan history</h2><p class="sub">' + (v.scanCount || 0) + ' scans' + (v.lastScanAt ? ', last on ' + new Date(v.lastScanAt).toLocaleString() : '') + '</p><ul class="o-hist" id="hist"><li>Loading…</li></ul></section>' +
      '<section class="owner-card"><h2>Transfer this vehicle</h2><p class="sub">Sold the vehicle? Move this tag to the new owner\'s number. They get a code to confirm.</p>' +
      '<form id="tf1"><label class="o-field"><span>New owner\'s mobile number</span><input name="np" inputmode="numeric" maxlength="10" required></label><button class="o-btn ghost" type="submit">Send code to new number</button></form>' +
      '<form id="tf2" hidden><label class="o-field"><span>New owner\'s name</span><input name="nm"></label><label class="o-field"><span>Code received by the new owner</span><input name="otp" inputmode="numeric" maxlength="6" required></label><button class="o-btn" type="submit">Confirm transfer</button></form><p class="o-msg" id="tm"></p></section>';
    document.getElementById('back').addEventListener('click', home);
    document.getElementById('out').addEventListener('click', logout);
    document.getElementById('vf').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target, m = document.getElementById('vm'), b = f.querySelector('button'); busy(b, true);
      api('PATCH', '/vehicles/' + code, { vehicle: { number: f.number.value.trim(), type: f.type.value, color: f.color.value.trim(), brand: f.brand.value.trim(), model: f.model.value.trim() } })
        .then(function (r) { busy(b, false); if (r._status >= 400) return say(m, msgOf(r), 'err'); say(m, 'Saved', 'ok'); });
    });
    document.getElementById('pz').addEventListener('click', function () {
      api('PATCH', '/vehicles/' + code, { paused: !v.paused }).then(function (r) { if (r._status >= 400) return say(document.getElementById('pm'), msgOf(r), 'err'); api('GET', '/me').then(function (j) { state.vehicles = (j.data || j).vehicles; detail(code); }); });
    });
    api('GET', '/vehicles/' + code + '/history').then(function (j) {
      var d = j.data || j, h = document.getElementById('hist'); if (!h) return;
      h.innerHTML = (d.messages || []).map(function (x) { return '<li>' + esc(x.message || x.reason || (x.channel === 'call-request' ? 'Call-back requested' : 'Visitor alert')) + '<time>' + new Date(x.at).toLocaleString() + '</time></li>'; }).join('') || '<li>No messages yet.</li>';
    });
    var tf1 = document.getElementById('tf1'), tf2 = document.getElementById('tf2'), tm = document.getElementById('tm'), np = '';
    tf1.addEventListener('submit', function (e) {
      e.preventDefault(); np = tf1.np.value.trim();
      api('POST', '/vehicles/' + code + '/transfer/request', { newPhone: np }).then(function (r) { if (r._status >= 400) return say(tm, msgOf(r), 'err'); tf2.hidden = false; say(tm, 'Code sent to the new number.', 'ok'); });
    });
    tf2.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!confirm('Transfer this vehicle? You will no longer be able to manage it.')) return;
      api('POST', '/vehicles/' + code + '/transfer/confirm', { newPhone: np, otp: tf2.otp.value.trim(), fullName: tf2.nm.value.trim() || undefined }).then(function (r) { if (r._status >= 400) return say(tm, msgOf(r), 'err'); home(); });
    });
  }

  if (localStorage.getItem(KEY)) home(); else login();
})();
