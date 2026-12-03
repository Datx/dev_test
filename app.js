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

// Burbuja de respuesta en curso: spinner + texto de estado (+ botón Cancelar si se pasa onCancel).
// Si la burbuja ya está en curso solo se cambia el texto, para no recrear el botón cada segundo
// (un toque que cae justo cuando se recrea se perdería).
function setPending(el, text, onCancel) {
  if (!el.classList.contains('pending')) {
    el.classList.add('pending');
    el.textContent = '';
    var s = document.createElement('span');
    s.className = 'spinner';
    var t = document.createElement('span');
    t.className = 'status';
    el.appendChild(s);
    el.appendChild(t);
  }
  el.querySelector('.status').textContent = text;
  var b = el.querySelector('.cancel');
  if (onCancel && !b) {
    b = document.createElement('button');
    b.type = 'button';
    b.className = 'cancel';
    b.textContent = 'Cancelar';
    b.onclick = onCancel;
    el.appendChild(b);
  } else if (!onCancel && b) {
    b.remove();
  }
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

// Memoria de la conversación: los últimos turnos viajan al backend en `history`
// ([{ role: 'user' | 'model', text }], el formato de roles de Gemini). Vive solo en memoria:
// se pierde al recargar y se vacía con "Nueva conversación". Solo entran respuestas exitosas.
var TURNS_MAX = 10; // 5 idas y vueltas: suficiente contexto sin gastar mucha cuota
var turns = [];
var active = []; // peticiones en curso, para cortarlas al empezar una conversación nueva

// Una petición = { el: burbuja, history, timer: cuenta regresiva, ctrl: AbortController, cancelled }
function stopReq(req) {
  req.cancelled = true;
  clearTimeout(req.timer);
  if (req.ctrl) req.ctrl.abort();
  finish(req);
}

function finish(req) {
  var i = active.indexOf(req);
  if (i >= 0) active.splice(i, 1);
}

function cancelRetry(req) {
  stopReq(req);
  setDone(req.el, 'Reintento cancelado.');
}

document.getElementById('newBtn').onclick = function () {
  active.slice().forEach(stopReq);
  turns = [];
  chat.textContent = '';
  bubble('Nueva conversación', 'sys');
  msg.focus();
};

function waitAndRetry(c, text, req, attempt) {
  var left = RETRY_SECONDS;
  (function tick() {
    if (req.cancelled) return;
    if (left === 0) { send(c, text, req, attempt + 1); return; }
    setPending(req.el, 'Modelo saturado (503). Reintento ' + attempt + ' en ' + left + ' s…',
               function () { cancelRetry(req); });
    left--;
    req.timer = setTimeout(tick, 1000);
  })();
}

function send(c, text, req, attempt) {
  // El botón Cancelar aparece desde el primer reintento (en el primer intento no hay nada que cortar).
  setPending(req.el, attempt > 1 ? 'Reintentando (intento ' + attempt + ')…' : 'Pensando…',
             attempt > 1 ? function () { cancelRetry(req); } : null);
  req.ctrl = window.AbortController ? new AbortController() : null;

  fetch(c.url, {
    method: 'POST',
    redirect: 'follow', // Apps Script responde con un 302 a googleusercontent; hay que seguirlo
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // simple request: evita preflight CORS
    body: JSON.stringify({ token: c.token, message: text, history: req.history }),
    signal: req.ctrl ? req.ctrl.signal : undefined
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
    if (req.cancelled) return;
    if (data.error && isOverloaded(data.error)) { waitAndRetry(c, text, req, attempt); return; }
    finish(req);
    setDone(req.el, data.error ? ('Error: ' + data.error) : data.answer);
    if (!data.error && typeof data.answer === 'string') {
      turns.push({ role: 'user', text: text }, { role: 'model', text: data.answer });
      if (turns.length > TURNS_MAX) turns.splice(0, turns.length - TURNS_MAX);
    }
    if (data.saved) bubble('💾 ' + data.saved.status + ' ' + data.saved.file, 'sys');
  })
  .catch(function (err) {
    if (req.cancelled) return; // el abort() de Cancelar también cae aquí
    finish(req);
    setDone(req.el, 'No se pudo conectar: ' + err.message);
  });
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
  var req = { el: bubble('', 'bot'), history: turns.slice(), timer: null, ctrl: null, cancelled: false };
  active.push(req);
  send(c, text, req, 1);
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('service-worker.js');
}
