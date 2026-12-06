(function () {
  var card = document.getElementById('setupCard');
  if (!card || !card.dataset.enabled) return;
  var code = card.dataset.code, f1 = document.getElementById('sf1'), f2 = document.getElementById('sf2'), m = document.getElementById('sm'), start = document.getElementById('startSetup');
  var data = {};
  function say(t, k) { m.textContent = t || ''; m.className = 'o-msg' + (k ? ' ' + k : ''); }
  function post(path, body) {
    return fetch('/r/' + encodeURIComponent(code) + '/setup/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._ok = r.ok && !j.error; return j; }); });
  }
  start.addEventListener('click', function () { start.hidden = true; f1.hidden = false; f1.fullName.focus(); });
  f1.addEventListener('submit', function (e) {
    e.preventDefault(); var b = f1.querySelector('button'); b.disabled = true; say('');
    data = { fullName: f1.fullName.value.trim(), phone: f1.phone.value.trim(), vehicleNumber: f1.vehicleNumber.value.trim(), vehicleType: f1.vehicleType.value };
    if (f1.email.value.trim()) data.email = f1.email.value.trim();
    post('request-otp', { phone: data.phone }).then(function (j) {
      b.disabled = false;
      if (!j._ok) return say(j.message || 'Could not send the code', 'err');
      f1.hidden = true; f2.hidden = false; say('Code sent to +91 ' + data.phone, 'ok'); f2.otp.focus();
    });
  });
  document.getElementById('sfBack').addEventListener('click', function () { f2.hidden = true; f1.hidden = false; say(''); });
  f2.addEventListener('submit', function (e) {
    e.preventDefault(); var b = f2.querySelector('button.o-btn'); b.disabled = true;
    var body = Object.assign({}, data, { otp: f2.otp.value.trim() });
    post('confirm', body).then(function (j) {
      b.disabled = false;
      if (!j._ok) return say(j.message || 'Could not activate', 'err');
      card.innerHTML = '<h1>You\'re all set</h1><p class="sub">Your VEHICLETAG is active. Anyone who scans it can now reach you without seeing your number. To edit your details or add emergency contacts, use <b>Owner login</b>.</p><a class="o-btn" style="text-decoration:none" href="/owner?tag=' + encodeURIComponent(code) + '">Open owner login</a>';
    });
  });
})();
