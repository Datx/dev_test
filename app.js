var chat = document.getElementById('chat');
var form = document.getElementById('form');
var msg = document.getElementById('msg');
var cfg = document.getElementById('cfg');

function getCfg() {
  return { url: localStorage.getItem('backendUrl') || '',
           token: localStorage.getItem('token') || '' };
}

function bubble(text, cls) {
  var d = document.createElement('div');
  d.className = 'bubble ' + cls;
  d.textContent = text;
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
  return d;
}

// Ajustes
document.getElementById('cfgBtn').onclick = function () {
  var c = getCfg();
  document.getElementById('cfgUrl').value = c.url;
  document.getElementById('cfgToken').value = c.token;
  cfg.showModal();
};
cfg.querySelector('form').addEventListener('submit', function () {
  localStorage.setItem('backendUrl', document.getElementById('cfgUrl').value.trim());
  localStorage.setItem('token', document.getElementById('cfgToken').value.trim());
});

form.addEventListener('submit', function (e) {
  e.preventDefault();
  var text = msg.value.trim();
  if (!text) return;
  var c = getCfg();
  if (!c.url || !c.token) { bubble('Configura URL y token en ⚙️', 'sys'); cfg.showModal(); return; }
  bubble(text, 'user');
  msg.value = '';
  var pending = bubble('…', 'bot');

  fetch(c.url, {
    method: 'POST',
    redirect: 'follow', // Apps Script responde con un 302 a googleusercontent; hay que seguirlo
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // simple request: evita preflight CORS
    body: JSON.stringify({ token: c.token, message: text })
  })
  .then(function (r) {
    return r.text().then(function (body) {
      if (!r.ok) throw new Error('el servidor respondió ' + r.status);
      try { return JSON.parse(body); }
      catch (e) { throw new Error('respuesta no válida (¿deploy caído o sesión de Google expirada?)'); }
    });
  })
  .then(function (data) {
    pending.textContent = data.error ? ('Error: ' + data.error) : data.answer;
    if (data.saved) bubble('💾 ' + data.saved.status + ' ' + data.saved.file, 'sys');
  })
  .catch(function (err) { pending.textContent = 'No se pudo conectar: ' + err.message; });
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('service-worker.js');
}
