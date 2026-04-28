/* Shared logic for Revenue & Costs tabs (composition pie + line items table). */
const TabView = (() => {

  function init({ kind, accent, totalKey }) {
    let summary = null;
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
        const [s, cats] = await Promise.all([
          Ledger.api(`/summary?period=${Ledger.state.period}&date=${Ledger.state.date}`),
          Ledger.api(`/categories?kind=${kind}`),
        ]);
        summary = s;
        categories = cats;
        render();
      } catch (e) {
        Ledger.toast(`Load failed: ${e.message}`, 'error');
      }
    }

    function render() {
      const block = summary[totalKey];
      const items = block.items;
      const proj = block.projected_total;
      const act = block.actual_total;
      const variance = act - proj;

      document.getElementById('kpi-proj').textContent = Ledger.fmtMoney(proj);
      document.getElementById('kpi-act').textContent = Ledger.fmtMoney(act);

      const varEl = document.getElementById('kpi-var');
      varEl.textContent = Ledger.fmtSigned(variance);
      // Costs: positive variance = over budget = bad. Revenue: positive = good.
      const isGood = kind === 'revenue' ? variance >= 0 : variance <= 0;
      varEl.classList.toggle('pos', isGood && variance !== 0);
      varEl.classList.toggle('neg', !isGood && variance !== 0);

      const pctEl = document.getElementById('kpi-pct');
      if (pctEl) {
        pctEl.textContent = proj ? `${(act / proj * 100).toFixed(0)}%` : '—';
      }

      Charts.pie('chart-pie', items, 'projected');
      Charts.legendList('chart-legend', items, 'projected');

      renderTable(items, proj);
    }

    function renderTable(items, totalProj) {
      const tbody = document.querySelector('#items-table tbody');
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="muted" style="padding:24px;text-align:center">No categories yet. Add one to get started.</td></tr>';
        return;
      }
      tbody.innerHTML = items.map((it, i) => {
        const v = it.actual - it.projected;
        const pct = totalProj ? (it.projected / totalProj * 100) : 0;
        const goodVar = kind === 'revenue' ? v >= 0 : v <= 0;
        const varClass = v === 0 ? '' : (goodVar ? 'pos' : 'neg');
        return `
          <tr class="row-clickable" data-id="${it.id}">
            <td><span class="swatch" style="background:${Ledger.colorFor(i)}"></span>${Charts.escapeHtml(it.name)}</td>
            <td><span class="cad-pill">${it.cadence}</span></td>
            <td class="num">${Ledger.fmtMoney(it.projected)}</td>
            <td class="num">${Ledger.fmtMoney(it.actual)}</td>
            <td class="num ${varClass}">${Ledger.fmtSigned(v)}</td>
            <td class="num muted">${pct.toFixed(1)}%</td>
            <td class="num">
              <div class="row-actions">
                <button class="icon-btn" data-action="edit" title="Edit category">✎</button>
                <button class="icon-btn" data-action="log" title="Log transaction">＋</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('tr').forEach(tr => {
        const id = Number(tr.dataset.id);
        tr.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-action]');
          if (btn) {
            e.stopPropagation();
            if (btn.dataset.action === 'edit') openCatModal(id);
            if (btn.dataset.action === 'log') openTxModal(id);
            return;
          }
          openDetail(id);
        });
      });
    }

    // ---- Transaction modal ----
    function openTxModal(presetCatId) {
      const f = document.getElementById('form-tx');
      f.reset();
      f.id.value = '';
      const sel = f.category_id;
      sel.innerHTML = categories.map(c => `<option value="${c.id}">${Charts.escapeHtml(c.name)}</option>`).join('');
      if (presetCatId) sel.value = String(presetCatId);
      f.occurred_on.value = Ledger.state.date;
      document.getElementById('modal-tx-title').textContent = kind === 'revenue' ? 'Add Income' : 'Log Expense';
      Ledger.openModal('modal-tx');
      setTimeout(() => f.amount.focus(), 50);
    }

    async function onSubmitTx(e) {
      e.preventDefault();
      const f = e.target;
      const data = {
        category_id: Number(f.category_id.value),
        amount: Number(f.amount.value),
        occurred_on: f.occurred_on.value,
        note: f.note.value || null,
      };
      try {
        await Ledger.api('/transactions', { method: 'POST', body: data });
        Ledger.closeModal();
        Ledger.toast('Saved');
        refresh();
      } catch (err) {
        Ledger.toast(err.message, 'error');
      }
    }

    // ---- Category modal ----
    function openCatModal(catId) {
      const f = document.getElementById('form-cat');
      f.reset();
      const archBtn = document.getElementById('btn-archive');
      if (catId) {
        const c = categories.find(c => c.id === catId);
        if (!c) return;
        f.id.value = c.id;
        f.name.value = c.name;
        f.kind.value = c.kind;
        f.cadence.value = c.cadence;
        f.projected_amount.value = c.projected_amount;
        f.due_on.value = c.due_on || '';
        f.group_tag.value = c.group_tag || '';
        document.getElementById('modal-cat-title').textContent = 'Edit Category';
        if (archBtn) archBtn.hidden = false;
      } else {
        f.id.value = '';
        f.kind.value = kind;
        f.cadence.value = 'monthly';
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
        name: f.name.value.trim(),
        kind: f.kind.value,
        cadence: f.cadence.value,
        projected_amount: Number(f.projected_amount.value || 0),
        due_on: f.due_on.value || null,
        group_tag: f.group_tag.value || null,
      };
      try {
        if (id) {
          await Ledger.api(`/categories/${id}`, { method: 'PATCH', body: data });
        } else {
          await Ledger.api('/categories', { method: 'POST', body: data });
        }
        Ledger.closeModal();
        Ledger.toast('Saved');
        refresh();
      } catch (err) {
        Ledger.toast(err.message, 'error');
      }
    }

    async function onArchive() {
      const f = document.getElementById('form-cat');
      const id = f.id.value;
      if (!id) return;
      if (!confirm('Archive this category? Past transactions are kept but it won\u2019t appear in new periods.')) return;
      try {
        await Ledger.api(`/categories/${id}`, { method: 'PATCH', body: { archived: true } });
        Ledger.closeModal();
        Ledger.toast('Archived');
        refresh();
      } catch (err) {
        Ledger.toast(err.message, 'error');
      }
    }

    // ---- Detail drawer ----
    async function openDetail(catId) {
      const cat = categories.find(c => c.id === catId);
      if (!cat) return;
      document.getElementById('modal-detail-title').textContent = cat.name;
      const body = document.getElementById('modal-detail-body');
      body.innerHTML = '<div class="muted">Loading…</div>';
      Ledger.openModal('modal-detail');
      try {
        const start = summary.start;
        const end = summary.end;
        const txs = await Ledger.api(`/transactions?category_id=${cat.id}&from=${start}&to=${end}`);
        const item = summary[totalKey].items.find(i => i.id === cat.id) || { projected: 0, actual: 0 };
        body.innerHTML = `
          <div class="kpi-grid kpi-3" style="margin-bottom:16px">
            <div class="kpi"><span class="kpi-label">Projected</span><span class="kpi-value">${Ledger.fmtMoney(item.projected)}</span></div>
            <div class="kpi"><span class="kpi-label">Actual</span><span class="kpi-value">${Ledger.fmtMoney(item.actual)}</span></div>
            <div class="kpi"><span class="kpi-label">Cadence</span><span class="kpi-value" style="font-size:18px">${cat.cadence}</span></div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <h4 style="margin:0;font-size:13px">Transactions in this period</h4>
            <button class="btn primary ${accent}" id="detail-add">+ Log</button>
          </div>
          <div id="detail-tx-list">
            ${txs.length ? txs.map(t => `
              <div class="detail-row" data-tx="${t.id}">
                <div>
                  <div>${Ledger.fmtMoney(t.amount)} ${t.note ? `<span class="muted small">· ${Charts.escapeHtml(t.note)}</span>` : ''}</div>
                  <div class="when">${t.occurred_on}</div>
                </div>
                <button class="icon-btn" data-del="${t.id}" title="Delete">✕</button>
              </div>
            `).join('') : '<div class="muted small" style="padding:12px">No transactions logged.</div>'}
          </div>
        `;
        document.getElementById('detail-add').addEventListener('click', () => {
          Ledger.closeModal();
          openTxModal(cat.id);
        });
        body.querySelectorAll('[data-del]').forEach(btn => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            if (!confirm('Delete this transaction?')) return;
            try {
              await Ledger.api(`/transactions/${btn.dataset.del}`, { method: 'DELETE' });
              openDetail(cat.id);
              refresh();
              Ledger.toast('Deleted');
            } catch (err) {
              Ledger.toast(err.message, 'error');
            }
          });
        });
      } catch (e) {
        body.innerHTML = `<div class="muted">Error: ${e.message}</div>`;
      }
    }
  }

  return { init };
})();
