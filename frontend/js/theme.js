/* Amigo Invisible · temas por época del año.
   Se carga en <head> (sin defer) para aplicar el tema antes de pintar y evitar parpadeos.
   - Por defecto el tema depende de la fecha («Automático»).
   - La persona puede elegir otro cuando quiera; se recuerda en este navegador. */
(() => {
  'use strict';

  const KEY = 'ai:theme';

  const THEMES = {
    navidad: {
      name: 'Navidad', emoji: '🎄', color: '#0b2e24', hint: 'Diciembre y invierno',
      hero: '🎄', modes: ['🎅', '🎁'], foot: '🎅',
      lead: 'Organiza el sorteo navideño en un minuto. Tus participantes solo necesitan un enlace.',
      occasion: 'Navidad', samples: (y) => [`Navidad ${y} · Oficina`, 'Navidad en familia'],
      garland: { type: 'bulbs' },
      particles: [{ shape: 'dot', color: '#ffffff', dir: 'down', n: 1, size: [1, 4], speed: [0.4, 1.5], alpha: [0.4, 0.95] }],
      confetti: ['#d62839', '#f6c453', '#2a9d6f', '#ffffff', '#7cc7ff', '#ff8fa3'],
    },
    halloween: {
      name: 'Halloween', emoji: '🎃', color: '#1c1030', hint: '15 oct – 2 nov',
      hero: '🎃', modes: ['👻', '🦇'], foot: '👻',
      lead: 'Organiza tu amigo invisible de Halloween en un minuto. Que nadie descubra quién te regala… hasta abrir el regalo.',
      occasion: 'Halloween', samples: (y) => [`Halloween ${y} · Oficina`, 'Halloween con amigos'],
      garland: { type: 'hang', items: ['🎃', '🦇', '🕸️', '👻', '🕷️', '🎃'] },
      particles: [
        { shape: 'dot', color: ['#ff9f2e', '#b57cff', '#a3e635'], dir: 'up', n: 0.8, size: [1, 3.2], speed: [0.25, 0.9], alpha: [0.35, 0.9] },
        { shape: 'emoji', chars: ['👻', '🦇', '🎃'], dir: 'up', n: 0.12, size: [16, 26], speed: [0.3, 0.7], alpha: [0.35, 0.6] },
      ],
      confetti: ['#ff9f2e', '#8b3fd9', '#a3e635', '#ffffff', '#ff7a18', '#1c1030'],
    },
    otono: {
      name: 'Otoño', emoji: '🍂', color: '#2c1a0e', hint: 'Septiembre a noviembre',
      hero: '🍂', modes: ['🍁', '🌰'], foot: '🍁',
      lead: 'Organiza tu amigo invisible de otoño en un minuto. Tus participantes solo necesitan un enlace.',
      occasion: 'Otoño', samples: (y) => [`Otoño ${y} · Oficina`, 'Otoño en familia'],
      garland: { type: 'hang', items: ['🍂', '🍁', '🌰', '🍃', '🍂', '🍄'] },
      particles: [{ shape: 'emoji', chars: ['🍂', '🍁', '🍂', '🍃'], dir: 'down', n: 0.28, size: [14, 28], speed: [0.5, 1.3], alpha: [0.6, 0.95], spin: true }],
      confetti: ['#c2410c', '#f5b942', '#7a9a2b', '#ffffff', '#e0642a', '#8f2f08'],
    },
    primavera: {
      name: 'Primavera', emoji: '🌸', color: '#153a1c', hint: '20 mar – 20 jun',
      hero: '🌸', modes: ['🌷', '🦋'], foot: '🌼',
      lead: 'Organiza tu amigo invisible de primavera en un minuto. Tus participantes solo necesitan un enlace.',
      occasion: 'Primavera', samples: (y) => [`Primavera ${y} · Oficina`, 'Primavera con amigos'],
      garland: { type: 'hang', items: ['🌸', '🌷', '🌼', '🦋', '🌺', '🌸'] },
      particles: [{ shape: 'emoji', chars: ['🌸', '🌸', '🌼', '🌸'], dir: 'down', n: 0.26, size: [11, 20], speed: [0.35, 0.9], alpha: [0.6, 0.95], spin: true }],
      confetti: ['#e8588d', '#ffd166', '#5fbf5a', '#ffffff', '#f27aa5', '#b8457a'],
    },
    verano: {
      name: 'Verano', emoji: '☀️', color: '#06304f', hint: '21 jun – 22 sep',
      hero: '☀️', modes: ['🏖️', '🍉'], foot: '🍦',
      lead: 'Organiza tu amigo invisible de verano en un minuto. Tus participantes solo necesitan un enlace.',
      occasion: 'Verano', samples: (y) => [`Verano ${y} · Oficina`, 'Verano con amigos'],
      garland: { type: 'bunting' },
      particles: [{ shape: 'bubble', color: '#ffffff', dir: 'up', n: 0.7, size: [3, 11], speed: [0.35, 1.1], alpha: [0.25, 0.55] }],
      confetti: ['#ff5a5f', '#ffd23f', '#00b8c4', '#ffffff', '#ff7e82', '#2fa8e0'],
    },
  };
  const ORDER = ['navidad', 'halloween', 'otono', 'primavera', 'verano'];

  /** Tema por defecto según la fecha (hemisferio norte). De enero a marzo se usa el de Navidad (invierno). */
  function autoId(date) {
    const d = date || new Date();
    const md = (d.getMonth() + 1) * 100 + d.getDate();
    if (md >= 1201 || md <= 106) return 'navidad';
    if (md >= 1015 && md <= 1102) return 'halloween';
    if (md >= 923 && md <= 1130) return 'otono';
    if (md >= 621 && md <= 922) return 'verano';
    if (md >= 320 && md <= 620) return 'primavera';
    return 'navidad';
  }

  function pref() {
    let v = null;
    try { v = localStorage.getItem(KEY); } catch { /* nada */ }
    return v && THEMES[v] ? v : 'auto';
  }
  const current = () => { const p = pref(); return p === 'auto' ? autoId() : p; };
  const cfg = () => THEMES[current()];
  const listeners = [];

  function favicon(emoji) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="82" font-size="82" text-anchor="middle">${emoji}</text></svg>`;
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }

  function apply() {
    const id = current();
    const t = THEMES[id];
    document.documentElement.dataset.theme = id;
    if (/^Amigo Invisible/.test(document.title)) document.title = `Amigo Invisible ${t.emoji}`;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t.color);
    const ic = document.querySelector('link[rel="icon"]');
    if (ic) { ic.setAttribute('href', favicon(t.emoji)); ic.setAttribute('type', 'image/svg+xml'); }
    listeners.forEach((fn) => { try { fn(id); } catch { /* nada */ } });
  }

  function set(value) {
    try {
      if (value === 'auto' || !THEMES[value]) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, value);
    } catch { /* modo privado */ }
    apply();
  }

  window.AmigoTheme = {
    THEMES, ORDER, autoId, pref, current, cfg, set,
    onChange(fn) { listeners.push(fn); },
    sample(themed) { return THEMES[current()].samples(new Date().getFullYear())[themed ? 0 : 1]; },
  };
  apply();
  // Si la web queda abierta al cambiar de época (p. ej. pasa de octubre a noviembre), se actualiza sola.
  setInterval(() => { if (pref() === 'auto' && document.documentElement.dataset.theme !== autoId()) apply(); }, 3600 * 1000);
})();
