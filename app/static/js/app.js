/* Ledger — global app shell: period state, fetch, modals, toasts. */
const Ledger = (() => {
  const STATE_KEY = 'ledger.state.v1';

  const state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (raw) return Object.assign({ period: 'monthly', date: todayISO() }, JSON.parse(raw));
    } catch (_) {}
    return { period: 'monthly', date: todayISO() };
  }
  function saveState() { localStorage.setItem(STATE_KEY, JSON.stringify(state)); }
  function todayISO() { return new Date().toISOString().slice(0, 10); }

  // ---- API helpers ----
  async function api(path, opts = {}) {
    const url = path.startsWith('/api') ? path : '/api' + path;
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...opts,
      body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body,
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { const err = await res.json(); msg = err.message || JSON.stringify(err); } catch (_) {}
      throw new Error(msg);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  // ---- Toast ----
  function toast(msg, kind = 'success') {
    const host = document.getElementById('toast-host');
    if (!host) return;
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = msg;
    host.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .2s'; }, 2400);
    setTimeout(() => t.remove(), 2700);
  }

  // ---- Money ----
  function fmtMoney(n, opts = {}) {
    const v = Number(n) || 0;
    return v.toLocaleString('en-US', {
      style: 'currency', currency: 'USD',
      minimumFractionDigits: 2, maximumFractionDigits: 2, ...opts,
    });
  }
  function fmtPct(n) {
    return `${(Number(n) || 0).toFixed(1)}%`;
  }
  function fmtSigned(n) {
    const v = Number(n) || 0;
    return (v >= 0 ? '+' : '') + fmtMoney(v);
  }

  // ---- Period UI ----
  function initPeriodControls(onChange) {
    const seg = document.getElementById('period-seg');
    if (!seg) return;
    seg.querySelectorAll('button').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.period === state.period);
      btn.addEventListener('click', () => {
        state.period = btn.dataset.period;
        seg.querySelectorAll('button').forEach(b => b.classList.toggle('is-active', b === btn));
        saveState();
        renderDateLabel();
        onChange();
      });
    });

    document.getElementById('date-prev').addEventListener('click', () => stepDate(-1, onChange));
    document.getElementById('date-next').addEventListener('click', () => stepDate(1, onChange));
    document.getElementById('date-today').addEventListener('click', () => {
      state.date = todayISO();
      saveState();
      renderDateLabel();
      onChange();
    });
    renderDateLabel();
  }
  function stepDate(dir, onChange) {
    const d = new Date(state.date + 'T00:00:00');
    if (state.period === 'daily') d.setDate(d.getDate() + dir);
    else if (state.period === 'weekly') d.setDate(d.getDate() + 7 * dir);
    else if (state.period === 'monthly') d.setMonth(d.getMonth() + dir);
    else if (state.period === 'annual') d.setFullYear(d.getFullYear() + dir);
    state.date = d.toISOString().slice(0, 10);
    saveState();
    renderDateLabel();
    onChange();
  }
  function renderDateLabel() {
    const lbl = document.getElementById('date-label');
    const sum = document.getElementById('period-summary');
    if (!lbl) return;
    const d = new Date(state.date + 'T00:00:00');
    let txt;
    if (state.period === 'daily') {
      txt = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    } else if (state.period === 'weekly') {
      const start = new Date(d); start.setDate(d.getDate() - d.getDay() + (d.getDay() === 0 ? -6 : 1));
      const end = new Date(start); end.setDate(start.getDate() + 6);
      const fmt = x => x.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      txt = `${fmt(start)} – ${fmt(end)}, ${end.getFullYear()}`;
    } else if (state.period === 'monthly') {
      txt = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    } else {
      txt = String(d.getFullYear());
    }
    lbl.textContent = txt;
    if (sum) sum.textContent = `${capitalize(state.period)} view · ${txt}`;
  }
  function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---- Modal ----
  function openModal(id) {
    const backdrop = document.getElementById('modal-backdrop');
    backdrop.hidden = false;
    backdrop.querySelectorAll('.modal').forEach(m => m.hidden = (m.id !== id));
  }
  function closeModal() {
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) backdrop.hidden = true;
  }
  function initModalDismiss() {
    const backdrop = document.getElementById('modal-backdrop');
    if (!backdrop) return;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.matches('[data-close]')) closeModal();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  }

  // ---- Color palette for charts ----
  const PALETTE = [
    '#34d399', '#fb7185', '#818cf8', '#fbbf24', '#38bdf8',
    '#a78bfa', '#2dd4bf', '#f472b6', '#fb923c', '#facc15',
    '#60a5fa', '#4ade80', '#f87171', '#c084fc', '#22d3ee',
    '#fcd34d', '#a3e635', '#e879f9', '#fdba74', '#5eead4',
  ];
  function colorFor(i) { return PALETTE[i % PALETTE.length]; }

  return {
    state, saveState, api, toast,
    fmtMoney, fmtPct, fmtSigned,
    initPeriodControls, initModalDismiss,
    openModal, closeModal,
    colorFor, PALETTE,
  };
})();

document.addEventListener('DOMContentLoaded', () => {
  Ledger.initModalDismiss();
});
