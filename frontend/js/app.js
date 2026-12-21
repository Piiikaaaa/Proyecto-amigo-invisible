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

  async function api(path, { method = 'GET', body, headers } = {}) {
    let res;
    try {
      res = await fetch(API_BASE + '/api' + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(headers || {}) },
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

  /* ================= ambiente: nieve, luces, confeti ================= */

  function startSnow() {
    if (reduceMotion) return;
    const canvas = $('#snow');
    const ctx = canvas.getContext('2d');
    let w = 0, ht = 0, flakes = [], running = true, last = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const make = (top) => ({
      x: Math.random() * w, y: top ? -10 : Math.random() * ht,
      r: 1 + Math.random() * 3, s: 0.4 + Math.random() * 1.1,
      d: Math.random() * Math.PI * 2, a: 0.4 + Math.random() * 0.55,
    });
    function resize() {
      w = window.innerWidth; ht = window.innerHeight;
      canvas.width = w * dpr; canvas.height = ht * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(130, (w * ht) / 9500));
      while (flakes.length < n) flakes.push(make(false));
      flakes.length = n;
    }
    function frame(t) {
      if (!running) return;
      const dt = Math.min(48, t - last || 16) / 16;
      last = t;
      ctx.clearRect(0, 0, w, ht);
      ctx.fillStyle = '#fff';
      for (const f of flakes) {
        f.d += 0.012 * dt;
        f.y += f.s * dt * (0.6 + f.r / 4);
        f.x += Math.sin(f.d) * 0.5 * dt;
        if (f.y > ht + 10) Object.assign(f, make(true));
        if (f.x > w + 10) f.x = -10;
        if (f.x < -10) f.x = w + 10;
        ctx.globalAlpha = f.a;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) running = false;
      else if (!running) { running = true; last = 0; requestAnimationFrame(frame); }
    });
    resize();
    requestAnimationFrame(frame);
  }

  function buildLights() {
    const ul = $('#lights');
    const n = Math.ceil(window.innerWidth / 46) + 1;
    ul.replaceChildren();
    for (let k = 0; k < n; k++) {
      const bulb = h('i');
      bulb.style.setProperty('--i', k);
      ul.append(h('li', {}, bulb));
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
    const colors = ['#d62839', '#f6c453', '#2a9d6f', '#ffffff', '#7cc7ff', '#ff8fa3'];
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
    if (p === '/') return viewHome();
    if ((m = p.match(/^\/crear\/(simple|tema)$/))) return viewCreate(m[1]);
    if ((m = p.match(/^\/g\/([\w-]+)$/))) return viewGame(m[1], rid);
    if ((m = p.match(/^\/a\/([\w-]+)\/([\w-]+)$/))) return viewAdmin(m[1], m[2], rid);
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

  /* ================= inicio ================= */

  function modeCard(icon, title, text, href, cta, btnClass) {
    return h('article', { class: 'card mode-card' },
      h('span', { class: 'icon', 'aria-hidden': 'true' }, icon),
      h('h2', {}, title),
      h('p', {}, text),
      link(href, cta, `btn ${btnClass}`));
  }

  function viewHome() {
    const mine = storage.get('ai:mine') || [];
    mount(h('div', {},
      h('header', { class: 'hero' },
        h('div', { class: 'hero-emoji', 'aria-hidden': 'true' }, '🎄'),
        h('h1', { class: 'display' }, 'Amigo Invisible'),
        h('p', { class: 'lead' }, 'Organiza el sorteo navideño en un minuto. Sin registros y sin papelitos.')),
      h('section', { class: 'modes' },
        modeCard('🎅', 'Sorteo clásico',
          'Añade los nombres y comparte un enlace. Cada persona descubre a quién regala, sin repeticiones y sin tocarse a sí misma.',
          '/crear/simple', 'Crear sorteo clásico', 'btn-primary'),
        modeCard('🎁', 'Con tema de regalo',
          'Igual que el clásico, pero además eliges un tema (y un presupuesto) para que los regalos tengan hilo conductor.',
          '/crear/tema', 'Crear sorteo con tema', 'btn-gold')),
      h('ol', { class: 'steps' },
        h('li', {}, 'Escribe los nombres de los participantes.'),
        h('li', {}, 'Comparte el enlace por WhatsApp o donde quieras.'),
        h('li', {}, 'Cada uno elige su nombre y abre su regalo. ¡Shhh!')),
      mine.length ? h('section', { class: 'mine' },
        h('h3', {}, 'Tus sorteos'),
        mine.map((g) => link(`/a/${g.id}/${g.token}`, [h('span', {}, `🎄 ${g.title}`), h('span', {}, 'Abrir panel →')]))) : null,
      h('p', { class: 'foot' }, 'Nadie, ni siquiera el organizador, puede ver quién le regala a quién. 🎅')));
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
      placeholder: themed ? 'Navidad 2026 · Oficina' : 'Navidad en familia',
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

    const label = '🎄 Crear sorteo y generar enlace';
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
  <circle class="glow" cx="100" cy="110" r="70" fill="#f6c453" opacity=".35"/>
  <g>
    <rect x="24" y="88" width="152" height="98" rx="10" fill="#d62839"/>
    <rect x="24" y="88" width="152" height="12" fill="rgba(0,0,0,.14)"/>
    <rect x="88" y="88" width="24" height="98" fill="#f6c453"/>
  </g>
  <g class="gift-lid">
    <rect x="14" y="62" width="172" height="36" rx="9" fill="#b81f30"/>
    <rect x="88" y="62" width="24" height="36" fill="#f6c453"/>
    <path d="M100 62 C68 14 30 38 58 62 C74 72 92 68 100 62 Z" fill="#f6c453" stroke="#d9a22b" stroke-width="3"/>
    <path d="M100 62 C132 14 170 38 142 62 C126 72 108 68 100 62 Z" fill="#f6c453" stroke="#d9a22b" stroke-width="3"/>
    <circle cx="100" cy="62" r="11" fill="#e6b13a" stroke="#d9a22b" stroke-width="3"/>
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
          h('span', { class: 'badge' }, game.mode === 'THEMED' ? '🎁 Con tema de regalo' : '🎅 Sorteo clásico'),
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
        h('p', { class: 'muted' }, `${done} de ${data.participants.length}. Tú no puedes ver quién regala a quién (¡tampoco nosotros!).`),
        h('div', { class: 'progress' }, bar),
        h('ul', { class: 'plist' }, data.participants.map((p) => h('li', {},
          h('span', { class: 'nm' }, p.name),
          h('span', { class: `status${p.drawn ? ' done' : ''}` }, p.drawn ? '✓ Abierto' : 'Pendiente'),
          p.drawn ? h('button', {
            class: 'btn btn-ghost btn-sm',
            title: 'Úsalo solo si esa persona ha perdido el acceso a su resultado',
            onclick: async () => {
              if (!window.confirm(`¿Dejar que ${p.name} vuelva a ver su resultado?\n\nÚsalo solo si ha cambiado de móvil o ha perdido el acceso. El reparto no cambia.`)) return;
              try {
                await api(`/games/${id}/admin/allow-review`, { method: 'POST', headers, body: { participantId: p.id } });
                toast(`${p.name} ya puede volver a abrir su regalo`, 'ok');
                data = await load();
                renderStatus();
              } catch (e) { toast(e.message, 'error'); }
            },
          }, 'Permitir ver de nuevo') : null))));
    }

    const shareText = `🎄 Amigo invisible «${data.title}»: entra, elige tu nombre y descubre a quién le regalas 🎁 ${joinUrl}`;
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
              onclick: () => navigator.share({ title: data.title, text: '🎄 Amigo invisible', url: joinUrl }).catch(() => {}),
            }, '📤 Compartir…') : null,
            link(`/g/${id}`, '👀 Abrir como participante', 'btn btn-ghost btn-sm')),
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

  /* ================= arranque ================= */

  window.addEventListener('hashchange', route);
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(buildLights, 200); });
  buildLights();
  startSnow();
  route();
})();
