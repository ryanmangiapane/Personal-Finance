/* Revenue tab — Net Pay derivation breakdown + composition + line items. */
document.addEventListener('DOMContentLoaded', () => {
  let summary = null;
  let breakdown = null;
  let categories = [];

  Ledger.initPeriodControls(refresh);
  document.getElementById('btn-new-tx').addEventListener('click', () => openTxModal());
  document.getElementById('btn-new-cat').addEventListener('click', () => openCatModal());
  document.getElementById('form-tx').addEventListener('submit', onSubmitTx);
  document.getElementById('form-cat').addEventListener('submit', onSubmitCat);
  const archBtn = document.getElementById('btn-archive');
  if (archBtn) archBtn.addEventListener('click', onArchive);

  refresh();

  async function refresh() {
    try {
      const qs = `period=${Ledger.state.period}&date=${Ledger.state.date}`;
      const [s, b, cats] = await Promise.all([
        Ledger.api(`/summary?${qs}`),
        Ledger.api(`/revenue-breakdown?${qs}`),
        Ledger.api('/categories?kind=revenue'),
      ]);
      summary = s; breakdown = b; categories = cats;
      render();
    } catch (e) {
      Ledger.toast(`Load failed: ${e.message}`, 'error');
    }
  }

  function render() {
    const block = summary.revenue;
    const proj = block.projected_total;
    const act = block.actual_total;
    const variance = act - proj;

    if (breakdown) {
      document.getElementById('kpi-gross').textContent = Ledger.fmtMoney(breakdown.gross);
      document.getElementById('kpi-deductions').textContent = `−${Ledger.fmtMoney(breakdown.deductions_total)}`;
      document.getElementById('kpi-deductions-sub').textContent =
        `${(breakdown.deductions_total / breakdown.gross * 100 || 0).toFixed(1)}% of gross`;
      document.getElementById('kpi-takehome').textContent =
        `${breakdown.effective_take_home_pct.toFixed(1)}% take-home`;
    } else {
      document.getElementById('kpi-gross').textContent = '—';
      document.getElementById('kpi-deductions').textContent = '—';
    }
    document.getElementById('kpi-proj').textContent = Ledger.fmtMoney(proj);
    document.getElementById('kpi-act').textContent = Ledger.fmtMoney(act);
    document.getElementById('kpi-var-sub').textContent =
      variance === 0 ? 'On plan' : `${Ledger.fmtSigned(variance)} vs. plan`;

    renderWaterfall();
    renderGrossPie();
    renderTable(block.items, proj);
  }

  function renderWaterfall() {
    const host = document.getElementById('waterfall');
    if (!breakdown) {
      host.innerHTML = '<div class="muted small" style="padding:20px">No payroll breakdown available.</div>';
      return;
    }
    const note = document.getElementById('breakdown-note');
    if (note) note.textContent = `Annual gross: ${Ledger.fmtMoney(breakdown.gross_annual)} · viewing ${Ledger.state.period}`;

    const gross = breakdown.gross;
    const deductions = breakdown.deductions.slice().sort((a, b) => b.amount - a.amount);
    const net = breakdown.net;

    const rowsHtml = deductions.map(d => {
      const pctOfGross = gross ? (d.amount / gross * 100) : 0;
      return `
        <div class="wf-row deduction">
          <div class="wf-label">
            <span class="wf-name">${Charts.escapeHtml(d.name)}</span>
            <span class="wf-sub">${pctOfGross.toFixed(1)}% of gross</span>
          </div>
          <div class="wf-bar-wrap">
            <div class="wf-bar deduction" style="width:${Math.min(pctOfGross, 100)}%"></div>
          </div>
          <div class="wf-amount neg">−${Ledger.fmtMoney(d.amount)}</div>
        </div>`;
    }).join('');

    const takehomePct = breakdown.effective_take_home_pct;
    host.innerHTML = `
      <div class="wf-row gross">
        <div class="wf-label">
          <span class="wf-name">Gross Pay</span>
          <span class="wf-sub">100% of gross</span>
        </div>
        <div class="wf-bar-wrap"><div class="wf-bar gross" style="width:100%"></div></div>
        <div class="wf-amount">${Ledger.fmtMoney(gross)}</div>
      </div>
      <div class="wf-section-label">Deductions</div>
      ${rowsHtml}
      <div class="wf-divider"></div>
      <div class="wf-row net">
        <div class="wf-label">
          <span class="wf-name">Net Pay (Take-home)</span>
          <span class="wf-sub">${takehomePct.toFixed(1)}% of gross</span>
        </div>
        <div class="wf-bar-wrap"><div class="wf-bar net" style="width:${Math.min(takehomePct, 100)}%"></div></div>
        <div class="wf-amount pos">${Ledger.fmtMoney(net)}</div>
      </div>
    `;
  }

  function renderGrossPie() {
    const ctx = document.getElementById('chart-pie');
    const legendHost = document.getElementById('chart-legend');
    if (!ctx) return;
    if (!breakdown || !breakdown.gross) {
      if (legendHost) legendHost.innerHTML = '<div class="muted small" style="padding:12px">No payroll breakdown available.</div>';
      return;
    }

    const deductionColors = ['#fb7185', '#fb923c', '#fbbf24', '#a78bfa', '#38bdf8', '#f472b6', '#facc15'];
    const segments = [
      { name: 'Net Pay (Take-home)', amount: breakdown.net, color: '#34d399', isNet: true },
      ...breakdown.deductions
        .slice()
        .sort((a, b) => b.amount - a.amount)
        .map((d, i) => ({
          name: d.name,
          amount: d.amount,
          color: deductionColors[i % deductionColors.length],
          isNet: false,
        })),
    ].filter(s => s.amount > 0);

    const gross = breakdown.gross;
    const takePct = breakdown.effective_take_home_pct;

    if (window._grossPieChart) window._grossPieChart.destroy();
    window._grossPieChart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: segments.map(s => s.name),
        datasets: [{
          data: segments.map(s => s.amount),
          backgroundColor: segments.map(s => s.color),
          borderColor: '#0a0d14',
          borderWidth: 2,
          hoverOffset: 10,
          offset: segments.map(s => s.isNet ? 6 : 0),
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#161b27',
            borderColor: '#2e374d',
            borderWidth: 1,
            padding: 12,
            titleColor: '#e6e9f2',
            bodyColor: '#e6e9f2',
            callbacks: {
              label: (c) => {
                const pct = (c.parsed / gross * 100).toFixed(1);
                return `${c.label}: ${Ledger.fmtMoney(c.parsed)} (${pct}%)`;
              },
            },
          },
        },
      },
      plugins: [{
        id: 'centerLabel',
        afterDraw(chart) {
          const { ctx: c, chartArea: { left, top, right, bottom } } = chart;
          const cx = (left + right) / 2;
          const cy = (top + bottom) / 2;
          c.save();
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = '#34d399';
          c.font = '600 24px JetBrains Mono, ui-monospace, monospace';
          c.fillText(`${takePct.toFixed(1)}%`, cx, cy - 10);
          c.fillStyle = '#8a93a8';
          c.font = '500 11px Inter, sans-serif';
          c.fillText('TAKE-HOME', cx, cy + 14);
          c.restore();
        },
      }],
    });

    if (legendHost) {
      legendHost.innerHTML = segments.map(s => {
        const pct = (s.amount / gross) * 100;
        return `
          <div class="legend-item${s.isNet ? ' net-row' : ''}">
            <span class="swatch" style="background:${s.color}"></span>
            <span class="name">${Charts.escapeHtml(s.name)}</span>
            <span class="val">${Ledger.fmtMoney(s.amount)} · ${pct.toFixed(1)}%</span>
          </div>`;
      }).join('');
    }
  }

  function renderTable(items, totalProj) {
    const tbody = document.querySelector('#items-table tbody');
    if (!items.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="muted" style="padding:24px;text-align:center">No revenue categories yet.</td></tr>';
      return;
    }
    tbody.innerHTML = items.map((it, i) => {
      const v = it.actual - it.projected;
      const pct = totalProj ? (it.projected / totalProj * 100) : 0;
      const cls = v === 0 ? '' : (v >= 0 ? 'pos' : 'neg');
      return `
        <tr class="row-clickable" data-id="${it.id}">
          <td><span class="swatch" style="background:${Ledger.colorFor(i)}"></span>${Charts.escapeHtml(it.name)}</td>
          <td><span class="cad-pill">${it.cadence}</span></td>
          <td class="num">${Ledger.fmtMoney(it.projected)}</td>
          <td class="num">${Ledger.fmtMoney(it.actual)}</td>
          <td class="num ${cls}">${Ledger.fmtSigned(v)}</td>
          <td class="num muted">${pct.toFixed(1)}%</td>
          <td class="num">
            <div class="row-actions">
              <button class="icon-btn" data-action="edit" title="Edit category">✎</button>
              <button class="icon-btn" data-action="log" title="Log income">＋</button>
            </div>
          </td>
        </tr>`;
    }).join('');

    tbody.querySelectorAll('tr').forEach(tr => {
      const id = Number(tr.dataset.id);
      tr.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (btn) {
          e.stopPropagation();
          if (btn.dataset.action === 'edit') openCatModal(id);
          if (btn.dataset.action === 'log') openTxModal(id);
        }
      });
    });
  }

  // ---- Modals ----
  function openTxModal(presetCatId) {
    const f = document.getElementById('form-tx');
    f.reset(); f.id.value = '';
    const sel = f.category_id;
    sel.innerHTML = categories.map(c => `<option value="${c.id}">${Charts.escapeHtml(c.name)}</option>`).join('');
    if (presetCatId) sel.value = String(presetCatId);
    f.occurred_on.value = Ledger.state.date;
    document.getElementById('modal-tx-title').textContent = 'Add Income';
    Ledger.openModal('modal-tx');
    setTimeout(() => f.amount.focus(), 50);
  }

  async function onSubmitTx(e) {
    e.preventDefault();
    const f = e.target;
    try {
      await Ledger.api('/transactions', { method: 'POST', body: {
        category_id: Number(f.category_id.value),
        amount: Number(f.amount.value),
        occurred_on: f.occurred_on.value,
        note: f.note.value || null,
      }});
      Ledger.closeModal();
      Ledger.toast('Saved');
      refresh();
    } catch (err) { Ledger.toast(err.message, 'error'); }
  }

  function openCatModal(catId) {
    const f = document.getElementById('form-cat');
    f.reset();
    const archBtn = document.getElementById('btn-archive');
    if (catId) {
      const c = categories.find(c => c.id === catId);
      if (!c) return;
      f.id.value = c.id; f.name.value = c.name; f.kind.value = c.kind;
      f.cadence.value = c.cadence; f.projected_amount.value = c.projected_amount;
      f.due_on.value = c.due_on || ''; f.group_tag.value = c.group_tag || '';
      document.getElementById('modal-cat-title').textContent = 'Edit Category';
      if (archBtn) archBtn.hidden = false;
    } else {
      f.id.value = ''; f.kind.value = 'revenue'; f.cadence.value = 'monthly';
      document.getElementById('modal-cat-title').textContent = 'New Category';
      if (archBtn) archBtn.hidden = true;
    }
    Ledger.openModal('modal-cat');
    setTimeout(() => f.name.focus(), 50);
  }

  async function onSubmitCat(e) {
    e.preventDefault();
    const f = e.target;
    const id = f.id.value;
    const data = {
      name: f.name.value.trim(), kind: f.kind.value, cadence: f.cadence.value,
      projected_amount: Number(f.projected_amount.value || 0),
      due_on: f.due_on.value || null, group_tag: f.group_tag.value || null,
    };
    try {
      if (id) await Ledger.api(`/categories/${id}`, { method: 'PATCH', body: data });
      else await Ledger.api('/categories', { method: 'POST', body: data });
      Ledger.closeModal(); Ledger.toast('Saved'); refresh();
    } catch (err) { Ledger.toast(err.message, 'error'); }
  }

  async function onArchive() {
    const f = document.getElementById('form-cat');
    if (!f.id.value) return;
    if (!confirm('Archive this category?')) return;
    try {
      await Ledger.api(`/categories/${f.id.value}`, { method: 'PATCH', body: { archived: true } });
      Ledger.closeModal(); Ledger.toast('Archived'); refresh();
    } catch (err) { Ledger.toast(err.message, 'error'); }
  }
});
