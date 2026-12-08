'use strict';
(function () {
  const form = document.getElementById('loginForm');
  const err = document.getElementById('loginErr');
  const btn = document.getElementById('loginBtn');
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    err.hidden = true; btn.disabled = true;
    try {
      const r = await fetch('/api/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin', body: JSON.stringify({ senha: document.getElementById('senha').value })
      });
      if (r.ok) { location.replace('/'); return; }
      const j = await r.json().catch(() => ({}));
      err.textContent = j.error || 'Não foi possível entrar.';
    } catch { err.textContent = 'Sem conexão com o servidor.'; }
    err.hidden = false; btn.disabled = false;
  });
})();
