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

// Historial de mensajes enviados: flecha arriba/abajo en el campo de texto
var HIST_MAX = 50;
var sent = JSON.parse(localStorage.getItem('history') || '[]');
var histIdx = sent.length; // == sent.length: no se está navegando el historial
var draft = '';               // lo que se estaba escribiendo antes de subir

function remember(text) {
  if (sent[sent.length - 1] !== text) {
    sent.push(text);
    if (sent.length > HIST_MAX) sent.shift();
    localStorage.setItem('history', JSON.stringify(sent));
  }
  histIdx = sent.length;
  draft = '';
}

function showInInput(value) {
  msg.value = value;
  msg.setSelectionRange(value.length, value.length);
}

msg.addEventListener('keydown', function (e) {
  if (e.key === 'ArrowUp' && histIdx > 0) {
    e.preventDefault();
    if (histIdx === sent.length) draft = msg.value;
    histIdx--;
    showInInput(sent[histIdx]);
  } else if (e.key === 'ArrowDown' && histIdx < sent.length) {
    e.preventDefault();
    histIdx++;
    showInInput(histIdx === sent.length ? draft : sent[histIdx]);
  }
});

// Burbuja de respuesta en curso: spinner + texto de estado
function setPending(el, text) {
  el.classList.add('pending');
  el.textContent = '';
  var s = document.createElement('span');
  s.className = 'spinner';
  el.appendChild(s);
  el.appendChild(document.createTextNode(text));
  chat.scrollTop = chat.scrollHeight;
}

function setDone(el, text) {
  el.classList.remove('pending');
  el.textContent = text;
  chat.scrollTop = chat.scrollHeight;
}

// El modelo saturado llega como data.error = 'Gemini 503: {... "status": "UNAVAILABLE" ...}'
// (Apps Script siempre responde HTTP 200, así que hay que mirar el texto del error).
var RETRY_SECONDS = 10;
function isOverloaded(error) {
  return /\b503\b|UNAVAILABLE|high demand/i.test(String(error || ''));
}

function waitAndRetry(c, text, pending, attempt) {
  var left = RETRY_SECONDS;
  (function tick() {
    if (left === 0) { send(c, text, pending, attempt + 1); return; }
    setPending(pending, 'Modelo saturado (503). Reintento ' + attempt + ' en ' + left + ' s…');
    left--;
    setTimeout(tick, 1000);
  })();
}

function send(c, text, pending, attempt) {
  setPending(pending, attempt > 1 ? 'Reintentando (intento ' + attempt + ')…' : 'Pensando…');

  fetch(c.url, {
    method: 'POST',
    redirect: 'follow', // Apps Script responde con un 302 a googleusercontent; hay que seguirlo
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // simple request: evita preflight CORS
    body: JSON.stringify({ token: c.token, message: text })
  })
  .then(function (r) {
    return r.text().then(function (body) {
      if (r.status === 503) return { error: '503 UNAVAILABLE' };
      if (!r.ok) throw new Error('el servidor respondió ' + r.status);
      try { return JSON.parse(body); }
      catch (e) { throw new Error('respuesta no válida (¿deploy caído o sesión de Google expirada?)'); }
    });
  })
  .then(function (data) {
    if (data.error && isOverloaded(data.error)) { waitAndRetry(c, text, pending, attempt); return; }
    setDone(pending, data.error ? ('Error: ' + data.error) : data.answer);
    if (data.saved) bubble('💾 ' + data.saved.status + ' ' + data.saved.file, 'sys');
  })
  .catch(function (err) { setDone(pending, 'No se pudo conectar: ' + err.message); });
}

form.addEventListener('submit', function (e) {
  e.preventDefault();
  var text = msg.value.trim();
  if (!text) return;
  var c = getCfg();
  if (!c.url || !c.token) { bubble('Configura URL y token en ⚙️', 'sys'); cfg.showModal(); return; }
  bubble(text, 'user');
  remember(text);
  msg.value = '';
  send(c, text, bubble('', 'bot'), 1);
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('service-worker.js');
}
