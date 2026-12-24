/* Amigo Invisible · frontend (JavaScript puro, sin build) */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // URL del backend: se define en config.js (en producción la escribe build.sh).
  const API_BASE = String(window.AMIGO_API_URL || '').replace(/\/+$/, '');

  /** Crea elementos. Los textos siempre se insertan como nodos de texto (nunca como HTML). */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  const storage = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* modo privado */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* nada */ } },
  };

  function toast(msg, kind = 'info') {
    const t = h('div', { class: `toast ${kind}` }, msg);
    $('#toasts').append(t);
    setTimeout(() => { t.classList.add('leaving'); setTimeout(() => t.remove(), 320); }, 3400);
  }

  /** Cuadro de confirmación navideño (sustituye a window.confirm). Devuelve una promesa true/false. */
  function confirmBox({ icon = TH.cfg().emoji, title, text, ok = 'Aceptar', cancel = 'Cancelar', danger = false }) {
    return new Promise((resolve) => {
      const prev = document.activeElement;
      let done = false;
      const close = (v) => {
        if (done) return;
        done = true;
        document.removeEventListener('keydown', onKey, true);
        back.classList.add('leaving');
        setTimeout(() => back.remove(), 180);
        if (prev && prev.focus) { try { prev.focus(); } catch { /* nada */ } }
        resolve(v);
      };
      const bCancel = h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => close(false) }, cancel);
      const bOk = h('button', { type: 'button', class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, onclick: () => close(true) }, ok);
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); }
        else if (e.key === 'Tab') {   // el foco se queda dentro del cuadro
          e.preventDefault();
          (document.activeElement === bCancel ? bOk : bCancel).focus();
        }
      };
      const back = h('div', { class: 'modal-back', onclick: (e) => { if (e.target === back) close(false); } },
        h('div', { class: `modal${danger ? ' danger' : ''}`, role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-t', 'aria-describedby': 'modal-d' },
          h('div', { class: 'modal-icon', 'aria-hidden': 'true' }, icon),
          h('h2', { id: 'modal-t', class: 'modal-title' }, title),
          h('p', { id: 'modal-d', class: 'modal-text' }, text),
          h('div', { class: 'modal-actions' }, bCancel, bOk)));
      document.addEventListener('keydown', onKey, true);
      document.body.append(back);
      bCancel.focus();   // por defecto «Cancelar»: así un Intro sin querer no borra nada
    });
  }

  async function api(path, { method = 'GET', body, headers, auth } = {}) {
    let res;
    const hdrs = { 'Content-Type': 'application/json', ...(headers || {}) };
    if (auth) {
      const t = await accessToken();
      if (t) hdrs.Authorization = 'Bearer ' + t;
    }
    try {
      res = await fetch(API_BASE + '/api' + path, {
        method,
        headers: hdrs,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      const err = new Error('No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.');
      err.status = 0;
      throw err;
    }
    let data = null;
    try { data = await res.json(); } catch { /* sin cuerpo */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'Algo ha salido mal. Inténtalo de nuevo.');
      err.status = res.status;
      if (auth && res.status === 401 && sb) sb.auth.signOut({ scope: 'local' }).catch(() => {});
      throw err;
    }
    return data;
  }

  async function copyText(text, msg = 'Enlace copiado') {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${msg} ✓`, 'ok');
    } catch {
      const ta = h('textarea', { readonly: true });
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      try { document.execCommand('copy'); toast(`${msg} ✓`, 'ok'); } catch { toast('No se pudo copiar. Selecciónalo y cópialo a mano.', 'error'); }
      ta.remove();
    }
  }

  function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

  /* ================= ambiente: partículas, guirnaldas y confeti (según el tema) ================= */

  const TH = window.AmigoTheme;

  function startParticles() {
    const canvas = $('#snow');
    const ctx = canvas.getContext('2d');
    let w = 0, ht = 0, parts = [], running = !reduceMotion, last = 0, raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rnd = (a, b) => a + Math.random() * (b - a);

    function make(layer, anywhere) {
      const down = layer.dir === 'down';
      const col = Array.isArray(layer.color) ? layer.color[(Math.random() * layer.color.length) | 0] : layer.color;
      return {
        layer, col,
        ch: layer.chars ? layer.chars[(Math.random() * layer.chars.length) | 0] : '',
        x: Math.random() * w,
        y: anywhere ? Math.random() * ht : (down ? -30 : ht + 30),
        r: rnd(layer.size[0], layer.size[1]),
        s: rnd(layer.speed[0], layer.speed[1]),
        d: Math.random() * Math.PI * 2,
        a: rnd(layer.alpha[0], layer.alpha[1]),
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.03,
      };
    }
    function build() {
      parts = [];
      if (reduceMotion) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
      const base = Math.min(130, (w * ht) / 9500);
      for (const layer of TH.cfg().particles) {
        const n = Math.round(base * layer.n);
        for (let i = 0; i < n; i++) parts.push(make(layer, true));
      }
    }
    function resize() {
      w = window.innerWidth; ht = window.innerHeight;
      canvas.width = w * dpr; canvas.height = ht * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
    }
    function frame(t) {
      if (!running) return;
      const dt = Math.min(48, t - last || 16) / 16;
      last = t;
      ctx.clearRect(0, 0, w, ht);
      for (const f of parts) {
        const L = f.layer, sign = L.dir === 'down' ? 1 : -1;
        f.d += 0.012 * dt;
        f.y += sign * f.s * dt * (L.shape === 'emoji' ? 1 : (0.6 + f.r / 4));
        f.x += Math.sin(f.d) * (L.shape === 'emoji' ? 0.7 : 0.5) * dt;
        f.rot += f.vr * dt;
        if ((sign > 0 && f.y > ht + 30) || (sign < 0 && f.y < -30)) Object.assign(f, make(L, false));
        if (f.x > w + 30) f.x = -30;
        if (f.x < -30) f.x = w + 30;
        ctx.globalAlpha = f.a;
        if (L.shape === 'emoji') {
          ctx.save();
          ctx.translate(f.x, f.y);
          if (L.spin) ctx.rotate(f.rot + Math.sin(f.d) * 0.6);
          ctx.font = `${f.r}px serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(f.ch, 0, 0);
          ctx.restore();
        } else if (L.shape === 'bubble') {
          ctx.strokeStyle = f.col; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = f.col; ctx.globalAlpha = f.a * 0.25;
          ctx.beginPath(); ctx.arc(f.x - f.r * 0.3, f.y - f.r * 0.3, f.r * 0.25, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = f.col;
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) running = false;
      else if (!running && !reduceMotion) { running = true; last = 0; raf = requestAnimationFrame(frame); }
    });
    TH.onChange(() => { build(); });
    resize();
    if (running) raf = requestAnimationFrame(frame);
  }

  function buildLights() {
    const ul = $('#lights');
    const g = TH.cfg().garland;
    const step = g.type === 'hang' ? 54 : 46;
    const n = Math.ceil(window.innerWidth / step) + 1;
    ul.dataset.type = g.type;
    ul.replaceChildren();
    for (let k = 0; k < n; k++) {
      let el;
      if (g.type === 'hang') el = h('div', { class: 'hang-item' }, h('span', {}, g.items[k % g.items.length]));
      else if (g.type === 'bunting') el = h('b', { class: 'flag' });
      else el = h('i');
      el.style.setProperty('--i', k);
      ul.append(h('li', {}, el));
    }
  }

  function confetti() {
    if (reduceMotion) return;
    let c = $('#confetti');
    if (c) c.remove();
    c = h('canvas', { id: 'confetti', 'aria-hidden': 'true' });
    document.body.append(c);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    c.width = W * dpr; c.height = H * dpr;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = TH.cfg().confetti;
    const parts = Array.from({ length: 170 }, () => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const v = 8 + Math.random() * 11;
      return {
        x: W / 2, y: H * 0.42, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        w: 6 + Math.random() * 6, h: 4 + Math.random() * 7,
        r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
        c: colors[(Math.random() * colors.length) | 0],
      };
    });
    const start = performance.now();
    (function tick(t) {
      const el = t - start;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += 0.28; p.vx *= 0.992;
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.globalAlpha = Math.max(0, 1 - el / 3600);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (el < 3600) requestAnimationFrame(tick); else c.remove();
    })(start);
  }

  /* ================= router ================= */

  const app = $('#app');
  let cleanups = [];
  let routeId = 0;
  const flash = { created: false };
  const onLeave = (fn) => cleanups.push(fn);

  function mount(node) {
    cleanups.forEach((fn) => { try { fn(); } catch { /* nada */ } });
    cleanups = [];
    node.classList.add('view');
    app.replaceChildren(node);
    window.scrollTo(0, 0);
  }

  // Rutas con hash (#/g/abc): funcionan en cualquier hosting estático sin reglas de reescritura,
  // y el token del organizador nunca viaja al servidor del sitio ni en el Referer.
  const navigate = (path) => { location.hash = '#' + path; };
  const currentPath = () => (location.hash.replace(/^#/, '').replace(/\/+$/, '') || '/');
  const baseUrl = () => location.href.split('#')[0];

  function link(href, children, cls) {
    return h('a', { href: '#' + href, class: cls }, children);
  }

  function route() {
    const rid = ++routeId;
    const p = currentPath();
    let m;
    if (recovering && p !== '/nueva-clave') endRecovery();   // se ha ido sin cambiar la contraseña
    if (p === '/') return viewHome();
    if ((m = p.match(/^\/crear\/(simple|tema)$/))) return viewCreate(m[1]);
    if ((m = p.match(/^\/g\/([\w-]+)$/))) return viewGame(m[1], rid);
    if ((m = p.match(/^\/a\/([\w-]+)\/([\w-]+)$/))) return viewAdmin(m[1], m[2], rid);
    if (p === '/entrar') return viewLogin();
    if (p === '/recuperar') return viewForgot();
    if (p === '/perfil') return viewProfile();
    if (p === '/nueva-clave') return viewNewPassword();
    if (p === '/mis-sorteos') return viewMyGames(rid);
    if (p === '/admin') return viewAdminList(rid);
    if ((m = p.match(/^\/admin\/([\w-]+)$/))) return viewAdminDetail(m[1], rid);
    if ((m = p.match(/^\/editar\/([\w-]+)$/))) return viewEdit(m[1], rid);
    return viewError('No encontramos esta página. A lo mejor el enlace está incompleto.', '🌨️');
  }

  const loader = () => h('div', {},
    h('div', { class: 'loader', role: 'progressbar', 'aria-label': 'Cargando' }),
    h('p', { class: 'wake' }, 'Despertando al servidor… la primera vez puede tardar hasta un minuto 🛷'));

  function viewError(msg, emoji = '😕') {
    mount(h('div', { class: 'card center-msg' },
      h('span', { class: 'big' }, emoji),
      h('h2', { class: 'display' }, 'Vaya…'),
      h('p', { class: 'muted' }, msg),
      link('/', '← Ir al inicio', 'btn btn-primary')));
  }

  /* ================= datos locales ================= */

  function rememberAdmin(id, token, title) {
    const list = (storage.get('ai:mine') || []).filter((g) => g.id !== id);
    list.unshift({ id, token, title, at: Date.now() });
    storage.set('ai:mine', list.slice(0, 8));
  }

  function forgetAdmin(id) {
    storage.set('ai:mine', (storage.get('ai:mine') || []).filter((g) => g.id !== id));
  }

  /** Quita de «Tus sorteos» los que ya no existen (borrados o caducados) o cuyo enlace ya no vale. */
  async function pruneMine(rid, section) {
    const mine = storage.get('ai:mine') || [];
    await Promise.all(mine.map(async (g) => {
      try {
        await api(`/games/${g.id}/admin`, { headers: { 'X-Admin-Token': g.token } });
      } catch (e) {
        if (e && (e.status === 404 || e.status === 403)) {
          forgetAdmin(g.id);
          const row = section && section.querySelector(`[data-gid="${g.id}"]`);
          if (row) row.remove();
        }
      }
    }));
    if (section && rid === routeId && !section.querySelector('a')) section.remove();
  }

  /* ================= inicio ================= */

  function modeCard(icon, title, text, href, cta, btnClass) {
    return h('article', { class: 'card mode-card' },
      h('span', { class: 'icon', 'aria-hidden': 'true' }, icon),
      h('h2', {}, title),
      h('p', {}, text),
      link(href, cta, `btn ${btnClass}`));
  }

  function viewHome() {
    const rid = routeId;
    const T = TH.cfg();
    const mine = storage.get('ai:mine') || [];
    const mineSection = mine.length ? h('section', { class: 'mine' },
      h('h3', {}, 'Tus sorteos'),
      mine.map((g) => {
        const a = link(`/a/${g.id}/${g.token}`, [h('span', {}, `${T.emoji} ${g.title}`), h('span', {}, 'Abrir panel →')]);
        a.dataset.gid = g.id;
        return a;
      })) : null;
    mount(h('div', {},
      h('header', { class: 'hero' },
        h('div', { class: 'hero-emoji', 'aria-hidden': 'true' }, T.hero),
        h('h1', { class: 'display' }, 'Amigo Invisible'),
        h('p', { class: 'lead' }, T.lead)),
      sb && !user ? h('p', { class: 'login-note' }, 'Para organizar un sorteo necesitas una cuenta gratuita. Los participantes no.') : null,
      h('section', { class: 'modes' },
        modeCard(T.modes[0], 'Sorteo clásico',
          'Añade los nombres y comparte un enlace. Cada persona descubre a quién regala, sin repeticiones y sin tocarse a sí misma.',
          '/crear/simple', 'Crear sorteo clásico', 'btn-primary'),
        modeCard(T.modes[1], 'Con tema de regalo',
          'Igual que el clásico, pero además eliges un tema (y un presupuesto) para que los regalos tengan hilo conductor.',
          '/crear/tema', 'Crear sorteo con tema', 'btn-gold')),
      h('ol', { class: 'steps' },
        h('li', {}, 'Escribe los nombres de los participantes.'),
        h('li', {}, 'Comparte el enlace por WhatsApp o donde quieras.'),
        h('li', {}, 'Cada uno elige su nombre y abre su regalo. ¡Shhh!')),
      mineSection,
      h('p', { class: 'foot' }, `Cada participante descubre a quién le regala abriendo su propio regalo. ${T.foot}`),
      h('p', { class: 'foot legal-links' },
        h('a', { href: 'privacidad.html' }, 'Privacidad'), ' · ', h('a', { href: 'condiciones.html' }, 'Condiciones'))));
    if (mineSection) pruneMine(rid, mineSection).catch(() => {});
  }

  /* ================= crear ================= */

  function chipInput({ label, placeholder, max, maxLen, tone, items, onChange }) {
    const list = h('ul', { class: 'chips' });
    const input = h('input', {
      type: 'text', placeholder, maxlength: 400, autocomplete: 'off',
      autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': label,
    });
    function makeChip(text) {
      const li = h('li', { class: `chip ${tone || ''}` },
        h('span', {}, text),
        h('button', {
          type: 'button', 'aria-label': `Quitar ${text}`,
          onclick: () => {
            const i = items.indexOf(text);
            if (i >= 0) items.splice(i, 1);
            li.classList.add('leaving');
            setTimeout(() => li.remove(), 200);
            if (onChange) onChange();
          },
        }, '×'));
      return li;
    }
    function add(raw) {
      const parts = String(raw).split(/[\n,;]+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
      let msg = null;
      for (let p of parts) {
        if (p.length > maxLen) p = p.slice(0, maxLen);
        if (items.length >= max) { msg = `Máximo ${max}.`; break; }
        if (items.some((x) => x.toLowerCase() === p.toLowerCase())) { msg = `«${p}» ya está en la lista.`; continue; }
        items.push(p);
        list.append(makeChip(p));
      }
      if (msg) toast(msg, 'error');
      if (parts.length && onChange) onChange();
    }
    const flush = () => { if (input.value.trim()) { add(input.value); input.value = ''; } };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); flush(); } });
    input.addEventListener('input', () => { if (/[,;]/.test(input.value)) flush(); });
    input.addEventListener('paste', (e) => {
      const t = (e.clipboardData && e.clipboardData.getData('text')) || '';
      if (/[\n,;]/.test(t)) { e.preventDefault(); add(input.value + t); input.value = ''; }
    });
    input.addEventListener('blur', flush);
    const el = h('div', { class: 'chip-field' },
      list,
      h('div', { class: 'chip-row' }, input,
        h('button', { type: 'button', class: 'add-btn', 'aria-label': 'Añadir', onclick: () => { flush(); input.focus(); } }, '+')));
    return { el, input, add, flush };
  }

  function viewCreate(kind) {
    if (needLogin(`/crear/${kind === 'tema' ? 'tema' : 'simple'}`)) return;
    const themed = kind === 'tema';
    const names = [];
    const themes = [];
    const MIN = 3;

    const countEl = h('b', {}, '0');
    const needEl = h('span', {}, `Faltan ${MIN} (mínimo ${MIN})`);
    const updateCount = () => {
      countEl.textContent = names.length;
      const miss = MIN - names.length;
      needEl.textContent = miss > 0 ? `Faltan ${miss} (mínimo ${MIN})` : '¡Listo para sortear!';
    };

    const title = h('input', {
      type: 'text', id: 'f-title', maxlength: 60, autocomplete: 'off',
      placeholder: TH.sample(themed),
    });
    const namesField = chipInput({
      label: 'Nombre del participante', placeholder: 'Escribe un nombre y pulsa Enter…',
      max: 60, maxLen: 40, items: names, onChange: updateCount,
    });

    let themesField = null;
    const themeBlock = [];
    if (themed) {
      themesField = chipInput({
        label: 'Tema de regalo', placeholder: 'Ej.: Algo hecho a mano…',
        max: 12, maxLen: 80, tone: 'gold', items: themes,
      });
      const suggestions = ['Hecho a mano', 'Algo para la cocina', 'Un libro', 'Algo comestible', 'Para el escritorio', 'Calentito y calcetinero', 'Regalo gracioso'];
      themeBlock.push(
        h('div', { class: 'field' },
          h('span', { class: 'label' }, '🎁 Tema del regalo'),
          themesField.el,
          h('div', { class: 'suggest-row' },
            suggestions.map((s) => h('button', { type: 'button', class: 'suggest', onclick: () => themesField.add(s) }, `+ ${s}`))),
          h('p', { class: 'hint' }, 'Si añades varios temas, a cada persona le tocará uno al azar (repartidos de forma equilibrada).')));
    }

    // Gasto mínimo y máximo (opcionales, en los dos modos)
    const moneyInput = (label) => {
      const input = h('input', {
        type: 'text', inputmode: 'decimal', maxlength: 8, autocomplete: 'off',
        placeholder: '0', 'aria-label': `Gasto ${label.toLowerCase()} en euros`,
      });
      input.addEventListener('input', () => { input.value = input.value.replace(/[^\d.,]/g, ''); });
      return input;
    };
    const moneyField = (label, input) => h('label', { class: 'money' },
      h('span', { class: 'money-label' }, label),
      h('span', { class: 'money-box' }, input, h('span', { class: 'cur', 'aria-hidden': 'true' }, '€')));
    const minIn = moneyInput('Mínimo');
    const maxIn = moneyInput('Máximo');
    const moneyRow = h('div', { class: 'money-row' }, moneyField('Mínimo', minIn), h('span', { class: 'money-sep', 'aria-hidden': 'true' }, '→'), moneyField('Máximo', maxIn));
    const budgetBlock = h('div', { class: 'field' },
      h('span', { class: 'label' }, '💶 Gasto por regalo (opcional)'),
      moneyRow,
      h('p', { class: 'hint' }, 'Puedes rellenar solo uno de los dos o dejarlos vacíos. Ej.: mínimo 10 € y máximo 20 €.'));

    const parseMoney = (raw) => {
      const t = String(raw).replace(/[\s€]/g, '').replace(',', '.');
      if (!t) return null;
      if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
      return Number(t);
    };

    const label = `${TH.cfg().emoji} Crear sorteo y generar enlace`;
    const submitBtn = h('button', { type: 'submit', class: 'btn btn-primary btn-lg' }, label);

    const form = h('form', {
      class: 'card', novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        namesField.flush();
        if (themesField) themesField.flush();
        if (names.length < MIN) {
          toast(`Añade al menos ${MIN} participantes`, 'error');
          shake(namesField.el); namesField.input.focus();
          return;
        }
        if (themed && !themes.length) {
          toast('Añade al menos un tema de regalo', 'error');
          shake(themesField.el); themesField.input.focus();
          return;
        }
        const minVal = parseMoney(minIn.value);
        const maxVal = parseMoney(maxIn.value);
        if (Number.isNaN(minVal) || Number.isNaN(maxVal)) {
          const bad = Number.isNaN(minVal) ? minIn : maxIn;
          toast('El gasto debe ser un número, por ejemplo 15 o 12,50', 'error');
          shake(bad); bad.focus();
          return;
        }
        if (minVal != null && maxVal != null && minVal > maxVal) {
          toast('El gasto mínimo no puede ser mayor que el máximo', 'error');
          shake(moneyRow); minIn.focus();
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = 'Creando…';
        const wakeTimer = setTimeout(() => { submitBtn.textContent = 'Despertando al servidor…'; }, 4000);
        try {
          const res = await api('/games', {
            method: 'POST',
            auth: true,
            body: {
              title: title.value.trim(),
              mode: themed ? 'themed' : 'simple',
              participants: names,
              themes: themed ? themes : [],
              budgetMin: minVal,
              budgetMax: maxVal,
            },
          });
          flash.created = true;
          navigate(`/a/${res.id}/${res.adminToken}`);
        } catch (err) {
          toast(err.message, 'error');
          if (err.status === 401) setTimeout(() => needLogin(`/crear/${kind === 'tema' ? 'tema' : 'simple'}`), 500);
          submitBtn.disabled = false;
          submitBtn.textContent = label;
        } finally {
          clearTimeout(wakeTimer);
        }
      },
    },
      h('div', { class: 'field' },
        h('label', { for: 'f-title' }, 'Nombre del sorteo (opcional)'),
        title),
      h('div', { class: 'field' },
        h('span', { class: 'label' }, '👥 ¿Quién participa?'),
        namesField.el,
        h('div', { class: 'count-line' }, h('span', {}, h('b', {}, countEl), ' participantes'), needEl),
        h('p', { class: 'hint' }, 'Pulsa Enter después de cada nombre, o pega una lista separada por comas o saltos de línea. Acuérdate de añadirte tú también.')),
      themeBlock,
      budgetBlock,
      submitBtn);

    mount(h('div', {},
      link('/', '← Volver', 'back'),
      h('h1', { class: 'page-title display' }, themed ? 'Sorteo con tema de regalo' : 'Sorteo clásico'),
      h('p', { class: 'sub' }, themed
        ? 'Apunta a los participantes y define el tema del regalo.'
        : 'Apunta a los participantes y te damos el enlace para compartir.'),
      form));
    updateCount();
  }

  /* ================= participante ================= */

  const GIFT_SVG = `
<svg viewBox="0 0 200 200" role="img" aria-label="Regalo">
  <ellipse cx="100" cy="190" rx="72" ry="8" fill="rgba(0,0,0,.28)"/>
  <circle class="glow g-gold" cx="100" cy="110" r="70" opacity=".35"/>
  <g>
    <rect class="g-red" x="24" y="88" width="152" height="98" rx="10"/>
    <rect x="24" y="88" width="152" height="12" fill="rgba(0,0,0,.14)"/>
    <rect class="g-gold" x="88" y="88" width="24" height="98"/>
  </g>
  <g class="gift-lid">
    <rect class="g-red-d" x="14" y="62" width="172" height="36" rx="9"/>
    <rect class="g-gold" x="88" y="62" width="24" height="36"/>
    <path class="g-bow" d="M100 62 C68 14 30 38 58 62 C74 72 92 68 100 62 Z"/>
    <path class="g-bow" d="M100 62 C132 14 170 38 142 62 C126 72 108 68 100 62 Z"/>
    <circle class="g-gold-d" cx="100" cy="62" r="11" stroke="var(--gold-d)" stroke-width="3"/>
  </g>
</svg>`;

  async function viewGame(id, rid) {
    mount(loader());
    let game;
    try {
      game = await api(`/games/${id}`);
    } catch (e) {
      if (rid !== routeId) return;
      return viewError(e.message, e.status === 404 ? '🌨️' : '😕');
    }
    if (rid !== routeId) return;

    const key = `ai:g:${id}`;
    const root = h('div');
    mount(root);
    let stage = 'list';
    let sig = '';

    const signature = () => game.participants.map((p) => (p.drawn ? 1 : 0)).join('');

    async function reload() {
      game = await api(`/games/${id}`);
    }

    function renderList(animate = true) {
      stage = 'list';
      sig = signature();
      const saved = storage.get(key);
      const me = saved && game.participants.find((p) => p.id === saved.participantId);
      const done = game.participants.filter((p) => p.drawn).length;
      const pct = Math.round((done / game.participants.length) * 100);
      const bar = h('div');
      if (animate) requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = pct + '%'; }));
      else bar.style.width = pct + '%';

      root.replaceChildren(...[
        link('/', '← Inicio', 'back'),
        h('h1', { class: 'page-title display' }, game.title),
        h('div', { class: 'badges' },
          h('span', { class: 'badge' }, game.mode === 'THEMED' ? `${TH.cfg().modes[1]} Con tema de regalo` : `${TH.cfg().modes[0]} Sorteo clásico`),
          game.budget ? h('span', { class: 'badge gold' }, `💶 Presupuesto: ${game.budget}`) : null),
        me ? h('div', { class: 'banner ok' },
          h('span', {}, `Hola, ${me.name} 👋 Ya abriste tu regalo en este dispositivo.`),
          h('button', { class: 'btn btn-gold btn-sm', onclick: () => reviewMine(saved) }, '🎁 Ver mi amigo invisible')) : null,
        h('p', { class: 'sub' }, me ? 'Los demás pueden elegir su nombre:' : 'Elige tu nombre para abrir tu regalo:'),
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct }, bar),
        h('p', { class: 'sub' }, `${done} de ${game.participants.length} ya han abierto su regalo`),
        h('ul', { class: 'names' }, game.participants.map((p, i) => {
          const btn = h('button', {
            class: `name-btn${animate ? '' : ' still'}`, disabled: p.drawn,
            onclick: () => giftStage(p),
          },
          h('span', { class: 'avatar', 'aria-hidden': 'true' }, [...p.name][0].toUpperCase()),
          h('span', { class: 'nm' }, p.name, h('span', { class: 'st' }, p.drawn ? '✓ Ya abierto' : 'Toca para abrir')));
          btn.style.setProperty('--n', i);
          return h('li', {}, btn);
        })),
      ].filter(Boolean));
    }

    function giftStage(p) {
      stage = 'gift';
      const saved = storage.get(key);
      const token = saved && saved.participantId === p.id ? saved.token : null;
      let busy = false;
      const gift = h('button', { class: 'gift', 'aria-label': `Abrir el regalo de ${p.name}` });
      gift.insertAdjacentHTML('afterbegin', GIFT_SVG);
      gift.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        gift.classList.add('shaking');
        try {
          const [res] = await Promise.all([
            api(`/games/${id}/draw`, { method: 'POST', body: { participantId: p.id, token } }),
            sleep(reduceMotion ? 0 : 800),
          ]);
          storage.set(key, { participantId: p.id, name: p.name, token: res.token });
          gift.classList.remove('shaking');
          gift.classList.add('opened');
          confetti();
          await sleep(reduceMotion ? 0 : 1150);
          showResult(res);
        } catch (e) {
          gift.classList.remove('shaking');
          busy = false;
          toast(e.message, 'error');
          if (e.status === 409 || e.status === 404) {
            try { await reload(); } catch { /* nada */ }
            renderList();
          }
        }
      });
      root.replaceChildren(h('div', { class: 'gift-stage' },
        h('h2', {}, `¿Eres ${p.name}?`),
        h('p', {}, 'Si es así, abre tu regalo para descubrir a quién le haces el regalo.'),
        gift,
        h('span', { class: 'tap-hint' }, '👆 Toca el regalo'),
        h('div', { class: 'back-row' },
          h('button', { class: 'btn btn-light btn-back', onclick: () => renderList() },
            h('span', { class: 'arrow', 'aria-hidden': 'true' }, '←'),
            `No soy ${p.name}, volver`))));
      window.scrollTo(0, 0);
    }

    async function reviewMine(saved) {
      try {
        const res = await api(`/games/${id}/draw`, { method: 'POST', body: { participantId: saved.participantId, token: saved.token } });
        storage.set(key, { ...saved, token: res.token });
        showResult(res);
      } catch (e) {
        toast(e.message, 'error');
        storage.del(key);
        try { await reload(); } catch { /* nada */ }
        renderList();
      }
    }

    function showResult(res) {
      stage = 'result';
      const who = h('div', { class: 'who' }, res.targetName);
      const toggle = h('button', {
        class: 'btn btn-ghost',
        onclick: () => {
          const hidden = who.classList.toggle('hidden');
          toggle.textContent = hidden ? '👀 Mostrar nombre' : '🙈 Ocultar nombre';
        },
      }, '🙈 Ocultar nombre');
      root.replaceChildren(h('div', { class: 'card result' },
        h('p', { class: 'eyebrow' }, `${res.participantName}, te toca regalar a`),
        who,
        res.theme ? h('div', { class: 'theme-box' },
          h('div', { class: 'label' }, '🎁 Tema del regalo'),
          h('div', { class: 'val' }, res.theme)) : null,
        res.budget ? h('div', { class: 'budget-line' }, `💶 Presupuesto: ${res.budget}`) : null,
        h('p', { class: 'secret' }, '🤫 Es un secreto. Puedes volver a verlo cuando quieras desde este mismo dispositivo.'),
        h('div', { class: 'actions' },
          toggle,
          h('button', {
            class: 'btn btn-primary',
            onclick: async () => { try { await reload(); } catch { /* nada */ } renderList(); },
          }, 'Listo'))));
      window.scrollTo(0, 0);
    }

    renderList();

    const timer = setInterval(async () => {
      if (stage !== 'list' || document.hidden) return;
      try {
        await reload();
        if (signature() !== sig) renderList(false);
      } catch { /* siguiente intento */ }
    }, 15000);
    onLeave(() => clearInterval(timer));
  }

  /* ================= organizador ================= */

  async function viewAdmin(id, token, rid) {
    mount(loader());
    const headers = { 'X-Admin-Token': token };
    const load = () => api(`/games/${id}/admin`, { headers });
    let data;
    try {
      data = await load();
    } catch (e) {
      if (rid !== routeId) return;
      if (e.status === 404 || e.status === 403) forgetAdmin(id);   // ya no existe: que no siga en «Tus sorteos»
      return viewError(e.message, e.status === 403 ? '🔒' : '🌨️');
    }
    if (rid !== routeId) return;

    rememberAdmin(id, token, data.title);
    const joinUrl = `${baseUrl()}#/g/${id}`;
    const adminUrl = `${baseUrl()}#/a/${id}/${token}`;
    const created = flash.created;
    flash.created = false;

    const statusBox = h('div');
    function renderStatus() {
      const done = data.participants.filter((p) => p.drawn).length;
      const pct = Math.round((done / data.participants.length) * 100);
      const bar = h('div');
      bar.style.width = pct + '%';
      statusBox.replaceChildren(
        h('h2', {}, 'Quién ha abierto su regalo'),
        h('p', { class: 'muted' }, `${done} de ${data.participants.length} han abierto su regalo.`),
        h('div', { class: 'progress' }, bar),
        h('ul', { class: 'plist' }, data.participants.map((p) => h('li', {},
          h('span', { class: 'nm' }, p.name),
          h('span', { class: `status${p.drawn ? ' done' : ''}` }, p.drawn ? '✓ Abierto' : 'Pendiente'),
          p.drawn ? h('button', {
            class: 'btn btn-ghost btn-sm',
            title: 'Úsalo solo si esa persona ha perdido el acceso a su resultado',
            onclick: async () => {
              if (!await confirmBox({ icon: '🔑', title: `¿Dejar que ${p.name} vuelva a ver su resultado?`, text: 'Úsalo solo si ha cambiado de móvil o ha perdido el acceso. El reparto no cambia.', ok: 'Sí, permitir' })) return;
              try {
                await api(`/games/${id}/admin/allow-review`, { method: 'POST', headers, body: { participantId: p.id } });
                toast(`${p.name} ya puede volver a abrir su regalo`, 'ok');
                data = await load();
                renderStatus();
              } catch (e) { toast(e.message, 'error'); }
            },
          }, 'Permitir ver de nuevo') : null))));
    }

    const shareText = `${TH.cfg().emoji} Amigo invisible «${data.title}»: entra, elige tu nombre y descubre a quién le regalas 🎁 ${joinUrl}`;
    const joinInput = h('input', { type: 'text', readonly: true, value: joinUrl, 'aria-label': 'Enlace para participantes' });
    joinInput.addEventListener('focus', () => joinInput.select());
    const adminInput = h('input', { type: 'text', readonly: true, value: adminUrl, 'aria-label': 'Enlace de organizador' });
    adminInput.addEventListener('focus', () => adminInput.select());

    const root = h('div', {},
      link('/', '← Inicio', 'back'),
      h('h1', { class: 'page-title display' }, created ? '¡Sorteo creado! 🎉' : data.title),
      h('p', { class: 'sub' }, created
        ? 'Comparte el enlace con los participantes. Cada persona elegirá su nombre y descubrirá a quién regala.'
        : 'Panel del organizador'),
      h('div', { class: 'stack' },
        h('section', { class: 'card' },
          h('h2', {}, '🔗 Enlace para los participantes'),
          h('p', { class: 'muted' }, 'Mándalo por el grupo de WhatsApp, correo… Es el mismo para todos.'),
          h('div', { class: 'copybox' },
            joinInput,
            h('button', { class: 'btn btn-primary', onclick: () => copyText(joinUrl) }, '📋 Copiar')),
          h('div', { class: 'share-row' },
            h('a', { class: 'btn btn-gold btn-sm', target: '_blank', rel: 'noopener', href: `https://wa.me/?text=${encodeURIComponent(shareText)}` }, '💬 WhatsApp'),
            navigator.share ? h('button', {
              class: 'btn btn-ghost btn-sm',
              onclick: () => navigator.share({ title: data.title, text: `${TH.cfg().emoji} Amigo invisible`, url: joinUrl }).catch(() => {}),
            }, '📤 Compartir…') : null,
            link(`/g/${id}`, '👀 Abrir como participante', 'btn btn-ghost btn-sm'),
            user ? link(`/editar/${id}`, '✏️ Editar sorteo', 'btn btn-ghost btn-sm') : null),
          (data.mode === 'THEMED' || data.budget) ? h('p', { class: 'muted' },
            data.mode === 'THEMED' ? [h('b', {}, '🎁 Temas: '), data.themes.join(' · ')] : null,
            data.mode === 'THEMED' && data.budget ? '  ·  ' : null,
            data.budget ? [h('b', {}, '💶 '), data.budget] : null) : null,
          h('p', { class: 'hint' }, 'Tú también puedes participar: abre el enlace y elige tu nombre.')),
        h('section', { class: 'card' }, statusBox),
        h('section', { class: 'card' },
          h('h2', {}, '🔒 Tu enlace de organizador'),
          h('p', { class: 'muted' }, 'Con él vuelves a este panel. No lo compartas con los participantes.'),
          h('div', { class: 'copybox' },
            adminInput,
            h('button', { class: 'btn btn-ghost', onclick: () => copyText(adminUrl, 'Enlace de organizador copiado') }, '📋 Copiar')),
          h('div', { class: 'warn' },'Guárdalo en un sitio seguro. Este navegador también lo recuerda en «Tus sorteos» de la página de inicio.'))));

    mount(root);
    renderStatus();
    if (created) setTimeout(confetti, 350);

    const timer = setInterval(async () => {
      if (document.hidden) return;
      try { data = await load(); renderStatus(); } catch { /* siguiente intento */ }
    }, 10000);
    onLeave(() => clearInterval(timer));
  }

  /* ================= cuentas (Supabase Auth) ================= */

  const SB_URL = String(window.AMIGO_SUPABASE_URL || '');
  const SB_KEY = String(window.AMIGO_SUPABASE_KEY || '');
  const sb = (SB_URL && SB_KEY && window.supabase)
    ? window.supabase.createClient(SB_URL, SB_KEY, {
      // PKCE: la sesión vuelve en ?code=… (no en el hash), así no choca con las rutas #/…
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
    : null;

  let user = null;        // { id, email } de la sesión actual
  let isAdmin = false;    // lo confirma el backend en /api/me
  let meP = Promise.resolve();
  const NEXT_KEY = 'ai:next';
  const RECOVERY_KEY = 'ai:recovering';
  let recovering = false;   // llegó por el enlace «olvidé mi contraseña» y aún no ha puesto la nueva

  function startRecovery() {
    recovering = true;
    try { localStorage.setItem(RECOVERY_KEY, '1'); } catch { /* nada */ }
    renderTopbar();
  }

  /** Termina la recuperación y cierra la sesión que abrió el enlace. */
  function endRecovery() {
    recovering = false;
    try { localStorage.removeItem(RECOVERY_KEY); } catch { /* nada */ }
    setUser(null);
    renderTopbar();
    if (sb) sb.auth.signOut().catch(() => {});
  }

  async function accessToken() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return (data && data.session && data.session.access_token) || null;
  }

  /** Pregunta al backend quién soy (y si soy administrador). */
  function refreshMe() {
    meP = (async () => {
      if (!user) { isAdmin = false; return; }
      try {
        const me = await api('/me', { auth: true });
        isAdmin = !!me.isAdmin;
      } catch { isAdmin = false; }
      renderTopbar();
    })();
    return meP;
  }

  function setUser(session) {
    if (session && session.user) {
      const md = session.user.user_metadata || {};
      const name = String(md.full_name || md.name || '').trim().slice(0, 60);
      const av = String(md.avatar_url || md.picture || '');
      user = { id: session.user.id, email: session.user.email, name, avatar: /^(https:\/\/|http:\/\/localhost[:/])/.test(av) ? av : '', custom: !!md.avatar_url,
        hasPassword: ((session.user.app_metadata || {}).providers || [(session.user.app_metadata || {}).provider]).includes('email'),
        newEmail: session.user.new_email || '' };
    } else user = null;
    if (!user) isAdmin = false;
  }

  function takeNext() {
    let n = null;
    try { n = localStorage.getItem(NEXT_KEY); localStorage.removeItem(NEXT_KEY); } catch { /* nada */ }
    return n && /^\/[\w\-/]*$/.test(n) ? n : null;
  }

  /** Si no hay sesión, manda a iniciar sesión y vuelve después a la página pedida. */
  function needLogin(next) {
    if (user) return false;
    try { localStorage.setItem(NEXT_KEY, next); } catch { /* nada */ }
    navigate('/entrar');
    return true;
  }

  /* ---------- barra superior: tema + menú de usuario ---------- */

  let openMenu = null;   // 'theme' | 'user' | null

  /** Foto de la persona o, si no hay, una bolita con su inicial. */
  function avatarEl(u, size = 34) {
    const label = (u.name || u.email || '?').trim();
    const initial = (Array.from(label)[0] || '?').toUpperCase();
    let hash = 0;
    for (const ch of String(u.id || label)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const el = h('span', { class: `ava c${(hash % 4) + 1}`, 'aria-hidden': 'true' }, initial);
    el.style.setProperty('--s', size + 'px');
    if (u.avatar) {
      const img = h('img', { src: u.avatar, alt: '', referrerpolicy: 'no-referrer', decoding: 'async' });
      img.addEventListener('error', () => img.remove());
      el.append(img);
    }
    return el;
  }

  function setMenu(m) { openMenu = openMenu === m ? null : m; renderTopbar(); }
  function closeMenu() { if (openMenu) { openMenu = null; renderTopbar(); } }

  function themeMenu() {
    const pref = TH.pref();
    const item = (id, swatch, title, small) => h('button', {
      type: 'button', role: 'menuitemradio', 'aria-checked': String(pref === id), class: 'pop-item',
      onclick: () => { openMenu = null; TH.set(id); toast(id === 'auto' ? `Tema automático: ${TH.cfg().name} ${TH.cfg().emoji}` : `Tema ${TH.THEMES[id].name} ${TH.THEMES[id].emoji}`, 'ok'); },
    }, h('span', { class: `swatch sw-${swatch}` }),
    h('span', { class: 'grow-txt' }, title, h('small', {}, small)),
    pref === id ? h('span', { class: 'check' }, '✓') : null);
    return h('div', { class: 'pop', role: 'menu', 'aria-label': 'Elegir tema' },
      h('p', { class: 'pop-title' }, 'Tema de la web'),
      item('auto', 'auto', 'Automático', `Según la fecha: ahora ${TH.THEMES[TH.autoId()].name} ${TH.THEMES[TH.autoId()].emoji}`),
      TH.ORDER.map((id) => item(id, id, `${TH.THEMES[id].emoji} ${TH.THEMES[id].name}`, TH.THEMES[id].hint)));
  }

  function userMenu() {
    const go = (path) => () => { openMenu = null; navigate(path); renderTopbar(); };
    const row = (ico, text, onclick, cls = '') => h('button', { type: 'button', role: 'menuitem', class: `pop-item ${cls}`, onclick },
      h('span', { class: 'ico', 'aria-hidden': 'true' }, ico), h('span', { class: 'grow-txt' }, text));
    return h('div', { class: 'pop', role: 'menu', 'aria-label': 'Mi cuenta' },
      h('div', { class: 'pop-head' }, avatarEl(user, 46),
        h('div', { class: 'who' }, h('b', {}, user.name || 'Mi cuenta'), h('small', {}, user.email))),
      row('👤', 'Mi perfil', go('/perfil')),
      row('🎁', 'Mis sorteos', go('/mis-sorteos')),
      isAdmin ? row('🛡️', 'Administración', go('/admin')) : null,
      row('🚪', 'Cerrar sesión', async () => {
        openMenu = null;
        await sb.auth.signOut();
        navigate('/');
        toast('Has cerrado sesión', 'ok');
      }, 'danger'));
  }

  function renderTopbar() {
    const bar = $('#topbar');
    if (!bar) return;
    if (recovering) { bar.replaceChildren(); return; }
    const themeBtn = h('button', {
      type: 'button', class: 'tb-btn icon', title: 'Cambiar el tema', 'aria-label': 'Cambiar el tema',
      'aria-haspopup': 'menu', 'aria-expanded': String(openMenu === 'theme'), onclick: () => setMenu('theme'),
    }, '🎨');
    const kids = [themeBtn];
    if (sb && !user) {
      kids.push(link('/entrar', '👤 Iniciar sesión', 'tb-btn text'));
    } else if (sb && user) {
      kids.push(h('button', {
        type: 'button', class: 'tb-btn tb-user', 'aria-haspopup': 'menu', 'aria-expanded': String(openMenu === 'user'),
        title: user.email, onclick: () => setMenu('user'),
      }, avatarEl(user, 34), h('span', { class: 'tb-name who-am-i' }, user.name || user.email), h('span', { class: 'tb-caret', 'aria-hidden': 'true' }, '▼')));
    }
    if (openMenu === 'theme') kids.push(themeMenu());
    else if (openMenu === 'user' && user) kids.push(userMenu());
    bar.replaceChildren(...kids);
  }

  document.addEventListener('pointerdown', (e) => { if (openMenu && !e.target.closest('#topbar')) closeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openMenu) closeMenu(); });
  window.addEventListener('hashchange', closeMenu);

  async function initAuth() {
    if (!sb) return;
    sb.auth.onAuthStateChange((event, session) => {
      // No se llama a Supabase dentro del callback (puede bloquearse): se aplaza.
      setTimeout(() => {
        const before = user && user.id;
        setUser(session);
        renderTopbar();
        if (event === 'PASSWORD_RECOVERY') { startRecovery(); navigate('/nueva-clave'); }
        else if (user && user.id !== before) refreshMe();
      });
    });
    // getSession espera a que supabase-js termine de procesar ?code=… (Google, confirmación, recuperación)
    const { data } = await sb.auth.getSession();
    setUser(data && data.session);
    let wasRecovering = false;
    try { wasRecovering = localStorage.getItem(RECOVERY_KEY) === '1'; } catch { /* nada */ }
    if (wasRecovering && user) {
      if (location.hash === '#/nueva-clave') recovering = true;   // recargó esa misma pantalla
      else endRecovery();                                          // cerró la pestaña sin terminar
    } else if (wasRecovering) {
      try { localStorage.removeItem(RECOVERY_KEY); } catch { /* nada */ }
    }
    const qs = new URLSearchParams(location.search);
    if (qs.has('code') || qs.has('error') || qs.has('error_description')) {
      const err = qs.get('error_description');
      history.replaceState(null, '', location.pathname + location.hash);
      if (err) setTimeout(() => toast('No se pudo completar el acceso: ' + err, 'error'), 300);
    }
    if (/^#error/.test(location.hash)) {   // enlace de correo caducado o ya usado
      history.replaceState(null, '', location.pathname);
      setTimeout(() => toast('El enlace del correo ha caducado o ya se usó. Pide uno nuevo.', 'error'), 300);
      location.hash = '#/entrar';
    }
    renderTopbar();
    if (user) {
      refreshMe();
      const nx = takeNext();
      if (nx && (location.hash === '' || location.hash === '#/' || location.hash === '#')) location.hash = '#' + nx;
    }
  }

  const GOOGLE_SVG = `<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>`;

  function authMessage(err) {
    const m = String((err && err.message) || '');
    if (/invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/email not confirmed/i.test(m)) return 'Aún no has confirmado tu correo. Revisa tu bandeja de entrada (y el spam).';
    if (/rate limit|too many|over_email/i.test(m) || (err && err.status === 429)) return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
    if (/password.*(short|least|characters)|weak/i.test(m)) return 'La contraseña es demasiado débil. Usa al menos 8 caracteres.';
    if (/invalid.*email|unable to validate email/i.test(m)) return 'Ese correo no parece válido.';
    if (/already.*registered|email_exists|already been registered|already exists/i.test(m)) return 'Ese correo ya está en uso en otra cuenta.';
    if (/different from the old password|same_password/i.test(m)) return 'La contraseña nueva debe ser distinta de la actual.';
    if (/failed to fetch|network/i.test(m)) return 'No hay conexión. Revisa tu internet e inténtalo de nuevo.';
    return m || 'No se pudo completar. Inténtalo de nuevo.';
  }

  function viewLogin() {
    if (!sb) return viewError('Las cuentas todavía no están configuradas en esta web.', '🔧');
    if (user) { navigate(takeNext() || '/mis-sorteos'); return; }
    let mode = 'login';
    const root = h('div', {});

    function render() {
      const msg = h('p', { class: 'form-msg', role: 'alert' });
      const setMsg = (t, kind = 'error') => { msg.textContent = t; msg.className = `form-msg ${kind}`; };
      const nameIn = h('input', {
        type: 'text', id: 'f-name', autocomplete: 'name', maxlength: 60, required: true, placeholder: 'Tu nombre',
      });
      const email = h('input', { type: 'email', id: 'f-email', autocomplete: 'email', inputmode: 'email', required: true, placeholder: 'tu@correo.com' });
      const pass = h('input', {
        type: 'password', id: 'f-pass', required: true, minlength: 8,
        autocomplete: mode === 'login' ? 'current-password' : 'new-password',
        placeholder: mode === 'login' ? 'Tu contraseña' : 'Mínimo 8 caracteres',
      });
      const submit = h('button', { type: 'submit', class: 'btn btn-primary btn-lg' }, mode === 'login' ? 'Entrar' : 'Crear cuenta');

      const finish = () => { navigate(takeNext() || '/mis-sorteos'); toast(`¡Hola! Has iniciado sesión ${TH.cfg().emoji}`, 'ok'); };

      const form = h('form', {
        novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          const em = email.value.trim();
          const nm = nameIn.value.trim().replace(/\s+/g, ' ');
          if (mode === 'register' && nm.length < 2) { setMsg('Escribe tu nombre (mínimo 2 letras).'); shake(nameIn); nameIn.focus(); return; }
          if (!/^\S+@\S+\.\S+$/.test(em)) { setMsg('Escribe un correo válido.'); shake(email); return; }
          if (pass.value.length < 8) { setMsg('La contraseña debe tener al menos 8 caracteres.'); shake(pass); return; }
          submit.disabled = true;
          const old = submit.textContent;
          submit.textContent = 'Un momento…';
          try {
            if (mode === 'login') {
              const { error } = await sb.auth.signInWithPassword({ email: em, password: pass.value });
              if (error) throw error;
              setUser((await sb.auth.getSession()).data.session);
              renderTopbar();
              refreshMe();
              finish();
            } else {
              const { data, error } = await sb.auth.signUp({
                email: em, password: pass.value,
                options: { emailRedirectTo: location.origin + location.pathname, data: { full_name: nm } },
              });
              if (error) throw error;
              if (data.session) {
                setUser(data.session); renderTopbar(); refreshMe(); finish();
              } else {
                setMsg(`¡Casi listo! Te hemos enviado un correo a ${em}. Pulsa el enlace para confirmar tu cuenta y después inicia sesión.`, 'ok');
                form.reset();
              }
            }
          } catch (err) {
            setMsg(authMessage(err));
            shake(form);
          } finally {
            submit.disabled = false;
            submit.textContent = old;
          }
        },
      },
        msg,
        mode === 'register' ? h('div', { class: 'field' }, h('label', { for: 'f-name' }, 'Nombre'), nameIn) : null,
        h('div', { class: 'field' }, h('label', { for: 'f-email' }, 'Correo electrónico'), email),
        h('div', { class: 'field' }, h('label', { for: 'f-pass' }, 'Contraseña'), pass),
        submit,
        mode === 'login' ? h('div', { class: 'center-row' }, link('/recuperar', '¿Has olvidado tu contraseña?', 'btn-link')) : null);

      const tab = (m, text) => h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(mode === m), class: `tab${mode === m ? ' on' : ''}`,
        onclick: () => { mode = m; render(); },
      }, text);

      root.replaceChildren(
        link('/', '← Volver', 'back'),
        h('h1', { class: 'page-title display' }, mode === 'login' ? 'Inicia sesión' : 'Crea tu cuenta'),
        h('p', { class: 'sub' }, 'Solo hace falta cuenta para organizar sorteos. Los participantes entran con el enlace, sin registrarse.'),
        h('section', { class: 'card' },
          h('div', { class: 'tabs', role: 'tablist' }, tab('login', 'Ya tengo cuenta'), tab('register', 'Soy nuevo')),
          h('button', {
            type: 'button', class: 'btn btn-google btn-lg',
            onclick: async () => {
              // Google nos devuelve a la portada: guardamos adónde ir después.
              try { if (!localStorage.getItem(NEXT_KEY)) localStorage.setItem(NEXT_KEY, '/mis-sorteos'); } catch { /* nada */ }
              const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
              if (error) toast(authMessage(error), 'error');
            },
          }, h('span', { html: null }), 'Continuar con Google'),
          h('div', { class: 'or' }, h('span', {}, 'o con tu correo')),
          form));
      const g = root.querySelector('.btn-google span');
      if (g) g.innerHTML = GOOGLE_SVG;   // constante propia, nunca datos de usuario
    }
    render();
    mount(root);
  }

  /** Página propia para pedir el enlace de cambio de contraseña. */
  function viewForgot() {
    if (!sb) return viewError('Las cuentas todavía no están configuradas en esta web.', '🔧');
    if (user) { navigate('/mis-sorteos'); return; }
    const msg = h('p', { class: 'form-msg', role: 'alert' });
    const setMsg = (t, kind = 'error') => { msg.textContent = t; msg.className = `form-msg ${kind}`; };
    const email = h('input', { type: 'email', id: 'f-email', autocomplete: 'email', inputmode: 'email', required: true, placeholder: 'tu@correo.com' });
    const submit = h('button', { type: 'submit', class: 'btn btn-primary btn-lg' }, 'Enviarme el enlace');
    const form = h('form', {
      class: 'card', novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        const em = email.value.trim();
        if (!/^\S+@\S+\.\S+$/.test(em)) { setMsg('Escribe un correo válido.'); shake(email); email.focus(); return; }
        submit.disabled = true;
        const old = submit.textContent;
        submit.textContent = 'Enviando…';
        try {
          const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname });
          if (error) throw error;
          setMsg(`Si ${em} tiene cuenta, recibirá un correo con el enlace para crear una contraseña nueva. Revisa también el spam.`, 'ok');
          submit.textContent = 'Enviado ✓';
          setTimeout(() => { submit.disabled = false; submit.textContent = old; }, 30000);   // evita reenvíos seguidos
          return;
        } catch (err) {
          setMsg(authMessage(err));
          shake(form);
        }
        submit.disabled = false;
        submit.textContent = old;
      },
    },
      msg,
      h('div', { class: 'field' }, h('label', { for: 'f-email' }, 'Correo electrónico'), email),
      submit,
      h('div', { class: 'center-row' }, link('/entrar', '← Volver a iniciar sesión', 'btn-link')));
    mount(h('div', {},
      link('/entrar', '← Volver', 'back'),
      h('h1', { class: 'page-title display' }, 'Recupera tu contraseña'),
      h('p', { class: 'sub' }, 'Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.'),
      form));
    email.focus();
  }

  /* ---------- perfil: nombre y foto ---------- */

  const AVATAR_BUCKET = 'avatars';

  /** Recorta la imagen en cuadrado, la reduce a 256 px y la convierte en JPEG (unos 20-40 KB). */
  async function squareJpeg(file, size = 256) {
    if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) {
      throw new Error('Elige una imagen (JPG, PNG o WebP).');
    }
    if (file.size > 15 * 1024 * 1024) throw new Error('La imagen es demasiado grande (máximo 15 MB).');
    let bmp;
    try {
      bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      bmp = await new Promise((ok, ko) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); ok(img); };
        img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('No se pudo leer esa imagen. Prueba con otra.')); };
        img.src = url;
      });
    }
    const w = bmp.width || bmp.naturalWidth, ht = bmp.height || bmp.naturalHeight;
    const side = Math.min(w, ht);
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const c = cv.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, size, size);
    c.imageSmoothingQuality = 'high';
    c.drawImage(bmp, (w - side) / 2, (ht - side) / 2, side, side, 0, 0, size, size);
    if (bmp.close) bmp.close();
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.86));
    if (!blob) throw new Error('No se pudo preparar la imagen.');
    return blob;
  }

  function storageMessage(err) {
    const m = String((err && (err.message || err.error)) || '');
    if (/bucket not found/i.test(m)) return 'La subida de fotos aún no está activada en esta web (falta ejecutar supabase/schema.sql).';
    if (/row-level security|not authorized|unauthorized|policy/i.test(m)) return 'No se pudo guardar la foto: faltan permisos de almacenamiento en Supabase (hay que ejecutar de nuevo supabase/schema.sql).';
    if (/too large|payload|size/i.test(m)) return 'La foto es demasiado grande.';
    return authMessage(err);
  }

  /** Comprueba la contraseña actual (y deja la sesión «recién iniciada», que Supabase puede exigir). */
  async function confirmCurrentPassword(pw) {
    if (!pw) throw new Error('Escribe tu contraseña actual.');
    const { error } = await sb.auth.signInWithPassword({ email: user.email, password: pw });
    if (error) throw new Error(/invalid login/i.test(error.message || '') ? 'La contraseña actual no es correcta.' : authMessage(error));
  }

  function formMsg() {
    const msg = h('p', { class: 'form-msg', role: 'alert' });
    return { msg, set: (t, kind = 'error') => { msg.textContent = t; msg.className = `form-msg ${kind}`; } };
  }

  /** Cambiar de correo. No se puede para la cuenta de administrador ni para cuentas que entran con Google. */
  function emailCard() {
    const box = h('section', { class: 'card' });
    const { msg, set } = formMsg();
    const cur = h('input', { type: 'email', id: 'f-email', value: user.email || '', readonly: true, 'aria-readonly': 'true' });

    let ready = false;   // hasta saber si es administrador no se ofrece el cambio
    function draw() {
      const kids = [h('h2', {}, 'Correo electrónico'), msg,
        h('div', { class: 'field' }, h('label', { for: 'f-email' }, 'Correo actual'), cur)];
      if (user.newEmail) {
        kids.push(h('p', { class: 'form-msg ok' }, `Cambio pendiente: te hemos enviado un enlace de confirmación a ${user.newEmail}. Hasta que lo confirmes, tu correo sigue siendo ${user.email}. Puede que también te llegue uno al correo actual: confirma los dos y abre los enlaces en este mismo navegador.`));
      }
      if (!ready) {
        kids.push(h('p', { class: 'hint' }, 'Un momento…'));
      } else if (isAdmin) {
        kids.push(h('p', { class: 'hint' }, '🛡️ El correo de la cuenta de administrador no se puede cambiar.'));
      } else if (!user.hasPassword) {
        kids.push(h('p', { class: 'hint' }, 'Tu cuenta entra con Google, así que el correo es el de tu cuenta de Google y no se cambia aquí.'));
      } else {
        const nw = h('input', { type: 'email', id: 'f-email-new', autocomplete: 'email', inputmode: 'email', placeholder: 'nuevo@correo.com' });
        const pw = h('input', { type: 'password', id: 'f-email-pass', autocomplete: 'current-password', placeholder: 'Tu contraseña actual' });
        const btn = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Cambiar correo');
        kids.push(h('form', {
          novalidate: true,
          onsubmit: async (e) => {
            e.preventDefault();
            const em = nw.value.trim();
            if (!/^\S+@\S+\.\S+$/.test(em)) { set('Escribe un correo válido.'); shake(nw); nw.focus(); return; }
            if (em.toLowerCase() === (user.email || '').toLowerCase()) { set('Ese ya es tu correo actual.'); shake(nw); return; }
            btn.disabled = true;
            const old = btn.textContent; btn.textContent = 'Enviando…';
            try {
              await confirmCurrentPassword(pw.value);
              const { data, error } = await sb.auth.updateUser({ email: em }, { emailRedirectTo: location.origin + location.pathname });
              if (error) throw error;
              setUser({ user: data.user });
              toast('Revisa tu correo para confirmar el cambio 📧', 'ok');
              set('', 'ok');
              draw();
            } catch (err) { set(err.message ? authMessage(err) : 'No se pudo cambiar el correo.'); shake(box); }
            finally { btn.disabled = false; btn.textContent = old; }
          },
        },
        h('div', { class: 'field' }, h('label', { for: 'f-email-new' }, 'Correo nuevo'), nw),
        h('div', { class: 'field' }, h('label', { for: 'f-email-pass' }, 'Contraseña actual'), pw,
          h('p', { class: 'hint' }, 'Te enviaremos un enlace de confirmación. El correo no cambia hasta que lo abras.')),
        btn));
      }
      box.replaceChildren(...kids);
    }
    draw();
    // ¿es administrador? Lo dice el servidor.
    meP.then(() => { ready = true; draw(); });
    return box;
  }

  /** Cambiar o crear la contraseña. */
  function passwordCard() {
    const box = h('section', { class: 'card' });
    const { msg, set } = formMsg();
    const hasPw = user.hasPassword;
    const old = hasPw ? h('input', { type: 'password', id: 'f-pass-old', autocomplete: 'current-password', placeholder: 'Tu contraseña actual' }) : null;
    const n1 = h('input', { type: 'password', id: 'f-pass-new', autocomplete: 'new-password', placeholder: 'Mínimo 8 caracteres' });
    const n2 = h('input', { type: 'password', id: 'f-pass-new2', autocomplete: 'new-password', placeholder: 'Repítela' });
    const btn = h('button', { type: 'submit', class: 'btn btn-primary' }, hasPw ? 'Cambiar contraseña' : 'Crear contraseña');
    box.replaceChildren(...[
      h('h2', {}, 'Contraseña'),
      !hasPw ? h('p', { class: 'hint' }, 'Ahora entras con Google. Si creas una contraseña, también podrás entrar con tu correo y ella.') : null,
      msg,
      h('form', {
        novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          if (n1.value.length < 8) { set('La contraseña nueva debe tener al menos 8 caracteres.'); shake(n1); n1.focus(); return; }
          if (n1.value !== n2.value) { set('Las contraseñas nuevas no coinciden.'); shake(n2); n2.focus(); return; }
          if (hasPw && n1.value === old.value) { set('La contraseña nueva debe ser distinta de la actual.'); shake(n1); return; }
          btn.disabled = true;
          const label = btn.textContent; btn.textContent = 'Guardando…';
          try {
            if (hasPw) await confirmCurrentPassword(old.value);
            const { data, error } = await sb.auth.updateUser({ password: n1.value });
            if (error) throw error;
            setUser({ user: data.user });
            [old, n1, n2].forEach((i) => { if (i) i.value = ''; });
            set('', 'ok');
            if (hasPw) {
              // Por seguridad, al cambiarla se cierra la sesión en TODOS los dispositivos, también en este.
              try { await sb.auth.signOut({ scope: 'global' }); } catch { /* si falla, abajo se cierra en local */ }
              try { await sb.auth.signOut(); } catch { /* nada */ }
              setUser(null); renderTopbar();
              navigate('/entrar');
              toast('Contraseña cambiada ✓ Inicia sesión con la nueva', 'ok');
              return;
            }
            // Cuenta de Google que crea su primera contraseña: sigue dentro, pero se cierran las demás sesiones.
            try { await sb.auth.signOut({ scope: 'others' }); } catch { /* nada */ }
            toast('Contraseña creada ✓', 'ok');
          } catch (err) { set(err.message ? authMessage(err) : 'No se pudo cambiar la contraseña.'); shake(box); }
          finally { btn.disabled = false; btn.textContent = label; }
        },
      },
      hasPw ? h('div', { class: 'field' }, h('label', { for: 'f-pass-old' }, 'Contraseña actual'), old) : null,
      h('div', { class: 'field' }, h('label', { for: 'f-pass-new' }, 'Contraseña nueva'), n1),
      h('div', { class: 'field' }, h('label', { for: 'f-pass-new2' }, 'Repite la contraseña nueva'), n2,
        h('p', { class: 'hint' }, hasPw ? 'Al cambiarla se cerrará tu sesión en todos los dispositivos y tendrás que entrar con la nueva.' : 'Se cerrará tu sesión en los demás dispositivos.')),
      btn)].filter(Boolean));
    return box;
  }

  function viewProfile() {
    if (!sb) return viewError('Las cuentas todavía no están configuradas en esta web.', '🔧');
    if (needLogin('/perfil')) return;
    let pending = null;         // Blob de la foto nueva, aún sin subir
    let previewUrl = '';
    let removeIt = false;

    const msg = h('p', { class: 'form-msg', role: 'alert' });
    const setMsg = (t, kind = 'error') => { msg.textContent = t; msg.className = `form-msg ${kind}`; };
    const nameIn = h('input', { type: 'text', id: 'f-name', maxlength: 60, autocomplete: 'name', value: user.name || '', placeholder: 'Tu nombre' });
    const avaBox = h('div', {});
    const fileIn = h('input', { type: 'file', id: 'f-photo', accept: 'image/*', 'aria-label': 'Elegir foto de perfil' });
    const saveBtn = h('button', { type: 'submit', class: 'btn btn-primary btn-lg' }, 'Guardar cambios');
    const removeBtn = h('button', {
      type: 'button', class: 'btn btn-ghost btn-sm',
      onclick: () => { pending = null; removeIt = true; if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; } fileIn.value = ''; drawAvatar(); setMsg('Foto quitada. Pulsa «Guardar cambios» para confirmar.', 'ok'); },
    }, 'Quitar foto');

    function drawAvatar() {
      const shown = { ...user, name: nameIn.value || user.name };
      shown.avatar = removeIt ? '' : (previewUrl || user.avatar);
      avaBox.replaceChildren(avatarEl(shown, 112));
      removeBtn.hidden = !shown.avatar;
    }

    fileIn.addEventListener('change', async () => {
      const f = fileIn.files && fileIn.files[0];
      if (!f) return;
      try {
        const blob = await squareJpeg(f);
        pending = blob; removeIt = false;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(blob);
        drawAvatar();
        setMsg('Foto lista. Pulsa «Guardar cambios» para usarla.', 'ok');
      } catch (e) {
        fileIn.value = '';
        setMsg(e.message || 'No se pudo usar esa imagen.');
      }
    });
    nameIn.addEventListener('input', drawAvatar);

    const form = h('form', {
      class: 'card', novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        const nm = nameIn.value.trim().replace(/\s+/g, ' ');
        if (nm.length < 2) { setMsg('Escribe tu nombre (mínimo 2 letras).'); shake(nameIn); nameIn.focus(); return; }
        saveBtn.disabled = true;
        const old = saveBtn.textContent;
        saveBtn.textContent = 'Guardando…';
        try {
          const data = { full_name: nm };
          const path = `${user.id}/avatar.jpg`;
          if (pending) {
            const up = await sb.storage.from(AVATAR_BUCKET).upload(path, pending, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' });
            if (up.error) throw up.error;
            data.avatar_url = sb.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
          } else if (removeIt) {
            await sb.storage.from(AVATAR_BUCKET).remove([path]).catch(() => {});
            data.avatar_url = null;
            data.picture = null;
          }
          const { data: upd, error } = await sb.auth.updateUser({ data });
          if (error) throw error;
          setUser({ user: upd.user });
          pending = null; removeIt = false;
          if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
          renderTopbar();
          drawAvatar();
          setMsg('', 'ok');
          toast('Perfil guardado ✓', 'ok');
        } catch (err) {
          setMsg(storageMessage(err));
          shake(form);
        } finally {
          saveBtn.disabled = false;
          saveBtn.textContent = old;
        }
      },
    },
      msg,
      h('div', { class: 'profile-ava' }, avaBox,
        h('div', { class: 'profile-actions' },
          h('label', { class: 'btn btn-gold btn-sm file-btn', for: 'f-photo' }, '📷 Cambiar foto', fileIn),
          removeBtn),
        h('p', { class: 'hint' }, 'JPG, PNG o WebP. Se recorta en cuadrado y se reduce sola.')),
      h('div', { class: 'field' }, h('label', { for: 'f-name' }, 'Nombre'), nameIn),
      saveBtn);

    drawAvatar();
    mount(h('div', {},
      link('/mis-sorteos', '← Volver', 'back'),
      h('h1', { class: 'page-title display' }, 'Mi perfil'),
      h('p', { class: 'sub' }, 'Así te verán en la web.'),
      h('div', { class: 'stack' }, form, emailCard(), passwordCard())));
  }

  function viewNewPassword() {
    if (!sb) return viewError('Las cuentas no están configuradas.', '🔧');
    if (!user) return viewError('El enlace ha caducado. Vuelve a pedir el cambio de contraseña.', '⌛');
    const msg = h('p', { class: 'form-msg', role: 'alert' });
    const p1 = h('input', { type: 'password', id: 'f-p1', autocomplete: 'new-password', placeholder: 'Mínimo 8 caracteres' });
    const p2 = h('input', { type: 'password', id: 'f-p2', autocomplete: 'new-password', placeholder: 'Repítela' });
    const btn = h('button', { type: 'submit', class: 'btn btn-primary btn-lg' }, 'Guardar contraseña');
    mount(h('div', {},
      h('h1', { class: 'page-title display' }, 'Nueva contraseña'),
      h('form', {
        class: 'card', novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          if (p1.value.length < 8) { msg.textContent = 'Mínimo 8 caracteres.'; msg.className = 'form-msg error'; return; }
          if (p1.value !== p2.value) { msg.textContent = 'Las contraseñas no coinciden.'; msg.className = 'form-msg error'; return; }
          btn.disabled = true;
          const { error } = await sb.auth.updateUser({ password: p1.value });
          btn.disabled = false;
          if (error) { msg.textContent = authMessage(error); msg.className = 'form-msg error'; return; }
          // Por seguridad se cierra la sesión (también en otros dispositivos) y se entra con la contraseña nueva.
          recovering = false;
          try { localStorage.removeItem(RECOVERY_KEY); } catch { /* nada */ }
          try { await sb.auth.signOut({ scope: 'global' }); } catch { /* si falla, abajo se cierra en local */ }
          try { await sb.auth.signOut(); } catch { /* nada */ }
          setUser(null); renderTopbar();
          navigate('/entrar');
          toast('Contraseña cambiada ✓ Inicia sesión con la nueva', 'ok');
        },
      },
        h('div', { class: 'field' }, h('label', { for: 'f-p1' }, 'Nueva contraseña'), p1),
        h('div', { class: 'field' }, h('label', { for: 'f-p2' }, 'Repite la contraseña'), p2),
        msg, btn)));
  }

  /* ================= listados: Mis sorteos y administración ================= */

  const fmtDate = (ms) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  const modeLabel = (m) => (m === 'THEMED' ? `${TH.cfg().modes[1]} Con tema` : `${TH.cfg().modes[0]} Clásico`);

  function parseMoney(raw) {
    const t = String(raw).replace(/[\s€]/g, '').replace(',', '.');
    if (!t) return null;
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
    return Number(t);
  }

  async function confirmDelete(g) {
    if (!await confirmBox({ icon: '🗑️', title: `¿Eliminar «${g.title}»?`, text: 'Se borra para todos los participantes y no se puede deshacer.', ok: 'Sí, eliminar', danger: true })) return false;
    try {
      await api(`/games/${g.id}`, { method: 'DELETE', auth: true });
      toast('Sorteo eliminado', 'ok');
      return true;
    } catch (e) { toast(e.message, 'error'); return false; }
  }

  function failView(e, next) {
    if (e.status === 401) { needLogin(next); return; }
    viewError(e.message, e.status === 403 ? '🔒' : '🌨️');
  }

  async function viewMyGames(rid) {
    if (needLogin('/mis-sorteos')) return;
    mount(loader());
    let games;
    try { games = (await api('/my/games', { auth: true })).games; } catch (e) { if (rid === routeId) failView(e, '/mis-sorteos'); return; }
    if (rid !== routeId) return;

    const list = h('div', { class: 'stack' });
    function draw() {
      if (!games.length) {
        list.replaceChildren(h('section', { class: 'card center-msg' },
          h('span', { class: 'big' }, '🎁'),
          h('h2', { class: 'display' }, 'Aún no tienes sorteos'),
          h('p', { class: 'muted' }, 'Crea el primero y comparte el enlace con los participantes.'),
          h('div', { class: 'share-row center' }, link('/crear/simple', 'Sorteo clásico', 'btn btn-primary'), link('/crear/tema', 'Con tema de regalo', 'btn btn-gold'))));
        return;
      }
      list.replaceChildren(...games.map((g) => h('section', { class: 'card game-row' },
        h('div', { class: 'grow' },
          h('h2', {}, g.title),
          h('p', { class: 'muted' }, `${modeLabel(g.mode)} · ${fmtDate(g.createdAt)}${g.budget ? ' · ' + g.budget : ''}`),
          h('p', { class: 'muted' }, `${g.drawnCount} de ${g.participantCount} han abierto su regalo`)),
        h('div', { class: 'row-actions' },
          link(`/a/${g.id}/${g.adminToken}`, '📋 Panel', 'btn btn-primary btn-sm'),
          link(`/editar/${g.id}`, '✏️ Editar', 'btn btn-ghost btn-sm'),
          h('button', {
            class: 'btn btn-ghost btn-sm danger',
            onclick: async () => { if (await confirmDelete(g)) { games = games.filter((x) => x.id !== g.id); draw(); } },
          }, '🗑️ Eliminar')))));
    }
    draw();
    mount(h('div', {},
      link('/', '← Inicio', 'back'),
      h('h1', { class: 'page-title display' }, 'Mis sorteos'),
      h('p', { class: 'sub' }, user.email),
      list,
      games.length ? h('div', { class: 'share-row center' }, link('/crear/simple', '+ Sorteo clásico', 'btn btn-light btn-sm'), link('/crear/tema', '+ Con tema', 'btn btn-light btn-sm')) : null));
  }

  async function requireAdmin(next) {
    if (needLogin(next)) return false;
    await meP;
    if (!isAdmin) { viewError('Esta zona es solo para el administrador.', '🔒'); return false; }
    return true;
  }

  async function viewAdminList(rid) {
    mount(loader());
    if (user) await meP;
    if (rid !== routeId) return;
    if (!(await requireAdmin('/admin'))) return;
    let games;
    try { games = (await api('/admin/games', { auth: true })).games; } catch (e) { if (rid === routeId) failView(e, '/admin'); return; }
    if (rid !== routeId) return;

    const q = h('input', { type: 'text', placeholder: 'Buscar por título o correo…', 'aria-label': 'Buscar sorteos', autocomplete: 'off' });
    const count = h('p', { class: 'muted' });
    const list = h('div', { class: 'stack' });
    function draw() {
      const t = q.value.trim().toLowerCase();
      const shown = games.filter((g) => !t || g.title.toLowerCase().includes(t) || String(g.ownerEmail || '').toLowerCase().includes(t));
      count.textContent = `${shown.length} de ${games.length} sorteos`;
      list.replaceChildren(...[shown.length ? shown.map((g) => h('section', { class: 'card game-row' },
        h('div', { class: 'grow' },
          h('h2', {}, g.title),
          h('p', { class: 'muted' }, `${modeLabel(g.mode)} · ${fmtDate(g.createdAt)} · ${g.drawnCount}/${g.participantCount} abiertos`),
          h('p', { class: 'muted' }, g.ownerEmail ? `👤 ${g.ownerEmail}` : '👤 Sin cuenta (creado antes de existir las cuentas)')),
        h('div', { class: 'row-actions' },
          link(`/admin/${g.id}`, '👁️ Ver reparto', 'btn btn-primary btn-sm'),
          link(`/editar/${g.id}`, '✏️ Editar', 'btn btn-ghost btn-sm'),
          h('button', {
            class: 'btn btn-ghost btn-sm danger',
            onclick: async () => { if (await confirmDelete(g)) { games = games.filter((x) => x.id !== g.id); draw(); } },
          }, '🗑️ Eliminar')))) : h('p', { class: 'center-note' }, 'No hay sorteos que coincidan.')].flat());
    }
    q.addEventListener('input', draw);
    draw();
    mount(h('div', {},
      link('/', '← Inicio', 'back'),
      h('h1', { class: 'page-title display' }, 'Administración'),
      h('p', { class: 'sub' }, 'Todos los sorteos activos.'),
      h('div', { class: 'card search-card' }, q, count),
      list));
  }

  async function viewAdminDetail(id, rid) {
    mount(loader());
    if (user) await meP;
    if (rid !== routeId) return;
    if (!(await requireAdmin(`/admin/${id}`))) return;
    let data;
    const load = () => api(`/admin/games/${id}`, { auth: true });
    try { data = await load(); } catch (e) { if (rid === routeId) failView(e, `/admin/${id}`); return; }
    if (rid !== routeId) return;

    const joinUrl = `${location.origin}${location.pathname}#/g/${id}`;
    const body = h('section', { class: 'card' });
    let revealed = false;
    function draw() {
      const done = data.participants.filter((p) => p.drawn).length;
      const toggle = h('button', {
        class: 'btn btn-gold btn-sm',
        onclick: () => { revealed = !revealed; draw(); },
      }, revealed ? '🙈 Ocultar reparto' : '👁️ Mostrar a quién le toca');
      body.replaceChildren(
        h('div', { class: 'row-between' }, h('h2', {}, 'Quién regala a quién'), toggle),
        h('p', { class: 'muted' }, `${done} de ${data.participants.length} han abierto su regalo. El reparto no cambia aunque edites nombres.`),
        h('ul', { class: 'plist assign' }, data.participants.map((p) => h('li', {},
          h('span', { class: 'nm' }, p.name),
          h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
          h('span', { class: `nm tgt${revealed ? '' : ' blurred'}` }, p.targetName || '—'),
          p.theme ? h('span', { class: `tag${revealed ? '' : ' blurred'}` }, `🎁 ${p.theme}`) : null,
          h('span', { class: `status${p.drawn ? ' done' : ''}` }, p.drawn ? '✓ Abierto' : 'Pendiente'),
          p.drawn ? h('button', {
            class: 'btn btn-ghost btn-sm',
            title: 'Deja que esta persona vuelva a ver su resultado',
            onclick: async () => {
              if (!await confirmBox({ icon: '🔑', title: `¿Dejar que ${p.name} vuelva a ver su resultado?`, text: 'El reparto no cambia.', ok: 'Sí, permitir' })) return;
              try {
                await api(`/games/${id}/admin/allow-review`, { method: 'POST', auth: true, body: { participantId: p.id } });
                toast(`${p.name} ya puede volver a abrir su regalo`, 'ok');
                data = await load();
                draw();
              } catch (e) { toast(e.message, 'error'); }
            },
          }, '↺') : null))));
    }
    draw();

    mount(h('div', {},
      link('/admin', '← Todos los sorteos', 'back'),
      h('h1', { class: 'page-title display' }, data.title),
      h('p', { class: 'sub' }, `${modeLabel(data.mode)} · creado el ${fmtDate(data.createdAt)} por ${data.ownerEmail || 'una persona sin cuenta'}`),
      h('div', { class: 'stack' },
        h('section', { class: 'card' },
          h('div', { class: 'row-actions wide' },
            link(`/editar/${id}`, '✏️ Editar sorteo', 'btn btn-primary btn-sm'),
            link(`/g/${id}`, '👀 Ver como participante', 'btn btn-ghost btn-sm'),
            h('button', { class: 'btn btn-ghost btn-sm', onclick: () => copyText(joinUrl) }, '📋 Copiar enlace'),
            h('button', {
              class: 'btn btn-ghost btn-sm danger',
              onclick: async () => { if (await confirmDelete({ id, title: data.title })) navigate('/admin'); },
            }, '🗑️ Eliminar')),
          (data.mode === 'THEMED' || data.budget) ? h('p', { class: 'muted' },
            data.mode === 'THEMED' ? [h('b', {}, '🎁 Temas: '), data.themes.join(' · ')] : null,
            data.mode === 'THEMED' && data.budget ? '  ·  ' : null,
            data.budget ? [h('b', {}, '💶 '), data.budget] : null) : null),
        body)));
  }

  /* ================= editar un sorteo (propietario o administrador) ================= */

  async function viewEdit(id, rid) {
    if (needLogin(`/editar/${id}`)) return;
    mount(loader());
    let data;
    try { data = await api(`/games/${id}/admin`, { auth: true }); } catch (e) { if (rid === routeId) failView(e, `/editar/${id}`); return; }
    if (rid !== routeId) return;
    await meP;
    const back = isAdmin ? `/admin/${id}` : '/mis-sorteos';

    const title = h('input', { type: 'text', id: 'f-title', maxlength: 60, value: data.title, autocomplete: 'off' });
    const moneyIn = (label, v) => h('input', {
      type: 'text', inputmode: 'decimal', maxlength: 8, autocomplete: 'off', placeholder: '0',
      value: v == null ? '' : String(v).replace('.', ','), 'aria-label': `Gasto ${label.toLowerCase()} en euros`,
    });
    const minIn = moneyIn('Mínimo', data.budgetMin);
    const maxIn = moneyIn('Máximo', data.budgetMax);
    for (const i of [minIn, maxIn]) i.addEventListener('input', () => { i.value = i.value.replace(/[^\d.,]/g, ''); });
    const mf = (label, input) => h('label', { class: 'money' }, h('span', { class: 'money-label' }, label),
      h('span', { class: 'money-box' }, input, h('span', { class: 'cur', 'aria-hidden': 'true' }, '€')));
    const moneyRow = h('div', { class: 'money-row' }, mf('Mínimo', minIn), h('span', { class: 'money-sep', 'aria-hidden': 'true' }, '→'), mf('Máximo', maxIn));

    const themeIns = data.themes.map((t) => h('input', { type: 'text', maxlength: 80, value: t, 'aria-label': 'Tema', autocomplete: 'off' }));
    const nameIns = data.participants.map((p) => ({
      p, input: h('input', { type: 'text', maxlength: 40, value: p.name, 'aria-label': `Nombre de ${p.name}`, autocomplete: 'off' }),
    }));

    const btn = h('button', { type: 'submit', class: 'btn btn-primary btn-lg' }, '💾 Guardar cambios');
    const form = h('form', {
      class: 'card', novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        const minVal = parseMoney(minIn.value);
        const maxVal = parseMoney(maxIn.value);
        if (Number.isNaN(minVal) || Number.isNaN(maxVal)) { toast('El gasto debe ser un número, por ejemplo 15 o 12,50', 'error'); shake(moneyRow); return; }
        if (minVal != null && maxVal != null && minVal > maxVal) { toast('El gasto mínimo no puede ser mayor que el máximo', 'error'); shake(moneyRow); return; }
        const names = {};
        for (const { p, input } of nameIns) if (input.value.trim() !== p.name) names[p.id] = input.value.trim();
        const payload = { title: title.value.trim(), budgetMin: minVal, budgetMax: maxVal, names };
        if (themeIns.length) payload.themes = themeIns.map((i) => i.value.trim());
        btn.disabled = true;
        try {
          await api(`/games/${id}`, { method: 'PATCH', auth: true, body: payload });
          toast('Cambios guardados ✓', 'ok');
          navigate(back);
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
        }
      },
    },
      h('div', { class: 'field' }, h('label', { for: 'f-title' }, 'Nombre del sorteo'), title),
      h('div', { class: 'field' }, h('span', { class: 'label' }, '💶 Gasto por regalo'), moneyRow,
        h('p', { class: 'hint' }, 'Déjalos vacíos para quitar el presupuesto.')),
      themeIns.length ? h('div', { class: 'field' },
        h('span', { class: 'label' }, '🎁 Temas de regalo'),
        h('div', { class: 'edit-list' }, themeIns),
        h('p', { class: 'hint' }, 'Aquí solo se corrigen los textos; no se pueden añadir ni quitar temas.')) : null,
      h('div', { class: 'field' },
        h('span', { class: 'label' }, '👥 Participantes'),
        h('div', { class: 'edit-list' }, nameIns.map(({ p, input }) => h('div', { class: 'edit-item' }, input,
          p.drawn ? h('span', { class: 'status done', title: 'Ya ha abierto su regalo' }, '✓') : null))),
        h('p', { class: 'hint' }, 'Corrige erratas en los nombres. No se pueden añadir ni quitar personas, así nadie pierde su resultado.')),
      btn);

    mount(h('div', {},
      link(back, '← Volver', 'back'),
      h('h1', { class: 'page-title display' }, 'Editar sorteo'),
      h('p', { class: 'sub' }, 'El reparto de quién regala a quién no cambia.'),
      form,
      h('section', { class: 'card danger-zone' },
        h('h2', {}, 'Zona de peligro'),
        h('p', { class: 'muted' }, 'Eliminar el sorteo lo borra para todos los participantes y no se puede deshacer.'),
        h('button', {
          class: 'btn btn-danger btn-sm',
          onclick: async () => { if (await confirmDelete({ id, title: data.title })) navigate(isAdmin ? '/admin' : '/mis-sorteos'); },
        }, '🗑️ Eliminar sorteo'))));
  }

  /* ================= arranque ================= */

  window.addEventListener('hashchange', route);
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(buildLights, 200); });
  buildLights();
  startParticles();
  TH.onChange(() => {
    buildLights();
    renderTopbar();
    if (currentPath() === '/') viewHome();   // textos y emojis de la portada
  });
  mount(loader());
  initAuth().catch(() => {}).finally(route);
})();
