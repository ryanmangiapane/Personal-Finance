/* Profit tab — KPIs, projected vs actual bar, top variance drivers. */
document.addEventListener('DOMContentLoaded', () => {
  Ledger.initPeriodControls(refresh);
  refresh();

  async function refresh() {
    try {
      const s = await Ledger.api(`/summary?period=${Ledger.state.period}&date=${Ledger.state.date}`);
      render(s);
    } catch (e) {
      Ledger.toast(`Load failed: ${e.message}`, 'error');
    }
  }

  function render(s) {
    document.getElementById('kpi-proj').textContent = Ledger.fmtMoney(s.profit.projected);
    document.getElementById('kpi-proj-margin').textContent = `${s.profit.projected_margin.toFixed(1)}% margin`;
    document.getElementById('kpi-act').textContent = Ledger.fmtMoney(s.profit.actual);
    document.getElementById('kpi-act-margin').textContent = `${s.profit.actual_margin.toFixed(1)}% margin`;

    const varEl = document.getElementById('kpi-var');
    varEl.textContent = Ledger.fmtSigned(s.profit.variance);
    varEl.classList.toggle('pos', s.profit.variance > 0);
    varEl.classList.toggle('neg', s.profit.variance < 0);
    document.getElementById('kpi-var-sub').textContent =
      s.profit.variance >= 0 ? 'Better than plan' : 'Below plan';

    renderFlow(s);
    renderRCPChart(s);

    // Top variance drivers — combine revenue + costs, rank by absolute "badness"
    const drivers = [];
    s.revenue.items.forEach(i => {
      // negative variance on revenue (actual < projected) = bad
      drivers.push({ ...i, kind: 'revenue', signed_var: i.actual - i.projected });
    });
    s.costs.items.forEach(i => {
      // positive variance on costs (actual > projected) = bad
      drivers.push({ ...i, kind: 'cost', signed_var: i.actual - i.projected });
    });
    // Filter to ones with any actual or projected activity
    const active = drivers.filter(d => d.actual !== 0 || d.projected !== 0);
    active.sort((a, b) => Math.abs(b.signed_var) - Math.abs(a.signed_var));
    const top = active.slice(0, 8);

    const tbody = document.querySelector('#variance-table tbody');
    if (!top.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="muted" style="padding:24px;text-align:center">No activity yet.</td></tr>';
      return;
    }
    tbody.innerHTML = top.map(d => {
      const v = d.signed_var;
      const isGood = d.kind === 'revenue' ? v >= 0 : v <= 0;
      const cls = v === 0 ? '' : (isGood ? 'pos' : 'neg');
      const kindBadge = d.kind === 'revenue' ? 'emerald' : 'rose';
      return `
        <tr>
          <td>${Charts.escapeHtml(d.name)}</td>
          <td><span class="cad-pill" style="color:var(--${kindBadge})">${d.kind}</span></td>
          <td class="num">${Ledger.fmtMoney(d.projected)}</td>
          <td class="num">${Ledger.fmtMoney(d.actual)}</td>
          <td class="num ${cls}">${Ledger.fmtSigned(v)}</td>
        </tr>`;
    }).join('');
  }

  function renderFlow(s) {
    // Use ACTUAL values when any actuals exist, otherwise fall back to projected
    const useActual = (s.revenue.actual_total > 0 || s.costs.actual_total > 0);
    const rev = useActual ? s.revenue.actual_total : s.revenue.projected_total;
    const cost = useActual ? s.costs.actual_total : s.costs.projected_total;
    const prof = rev - cost;
    const label = useActual ? 'actual' : 'projected';

    document.getElementById('flow-rev').textContent = Ledger.fmtMoney(rev);
    document.getElementById('flow-cost').textContent = Ledger.fmtMoney(cost);
    document.getElementById('flow-prof').textContent = Ledger.fmtSigned(prof);

    const profEl = document.getElementById('flow-prof').parentElement.parentElement;
    profEl.classList.toggle('neg', prof < 0);
    profEl.classList.toggle('pos', prof >= 0);

    if (rev <= 0) {
      document.getElementById('flow-cost-fill').style.width = '0%';
      document.getElementById('flow-prof-fill').style.width = '0%';
      document.getElementById('split-cost').style.width = '0%';
      document.getElementById('split-prof').style.width = '0%';
      document.getElementById('flow-meta').textContent = 'No revenue in this period.';
      return;
    }

    const costPct = Math.min(100, (cost / rev) * 100);
    const profPct = Math.max(0, 100 - costPct);

    document.getElementById('flow-cost-fill').style.width = `${costPct}%`;
    document.getElementById('flow-prof-fill').style.width = `${Math.max(0, (prof / rev) * 100)}%`;

    const splitCost = document.getElementById('split-cost');
    const splitProf = document.getElementById('split-prof');
    splitCost.style.width = `${costPct}%`;
    splitProf.style.width = `${profPct}%`;
    splitCost.firstElementChild.textContent = costPct >= 12 ? `Costs ${costPct.toFixed(0)}%` : '';
    splitProf.firstElementChild.textContent = profPct >= 12 ? `Profit ${profPct.toFixed(0)}%` : '';
    splitProf.classList.toggle('neg', prof < 0);

    document.getElementById('flow-meta').textContent =
      `Of every $1 in ${label} revenue, ${(costPct / 100).toFixed(2)} goes to costs and ${(profPct / 100).toFixed(2)} stays as profit.`;
  }

  function renderRCPChart(s) {
    const ctx = document.getElementById('chart-rcp');
    if (!ctx) return;
    if (window._rcpChart) window._rcpChart.destroy();
    window._rcpChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: ['Revenue', 'Costs', 'Profit'],
        datasets: [
          {
            label: 'Projected',
            data: [s.revenue.projected_total, s.costs.projected_total, s.profit.projected],
            backgroundColor: ['rgba(52,211,153,0.45)', 'rgba(251,113,133,0.45)', 'rgba(129,140,248,0.45)'],
            borderColor: ['#34d399', '#fb7185', '#818cf8'],
            borderWidth: 1.5,
            borderRadius: 6,
          },
          {
            label: 'Actual',
            data: [s.revenue.actual_total, s.costs.actual_total, s.profit.actual],
            backgroundColor: ['#34d399', '#fb7185', '#818cf8'],
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#e6e9f2', font: { size: 12 } } },
          tooltip: {
            backgroundColor: '#161b27',
            borderColor: '#2e374d',
            borderWidth: 1,
            padding: 10,
            callbacks: { label: (c) => `${c.dataset.label}: ${Ledger.fmtMoney(c.parsed.y)}` },
          },
        },
        scales: {
          x: { ticks: { color: '#e6e9f2', font: { size: 12 } }, grid: { display: false } },
          y: {
            ticks: { color: '#8a93a8', callback: (v) => Ledger.fmtMoney(v) },
            grid: { color: 'rgba(255,255,255,0.05)' },
          },
        },
      },
    });
  }
});
