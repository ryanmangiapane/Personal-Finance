/* Chart helpers — Chart.js doughnut & grouped bar with dark theme defaults. */
const Charts = (() => {
  // Apply dark theme defaults
  if (window.Chart) {
    Chart.defaults.color = '#8a93a8';
    Chart.defaults.font.family = "'Inter', sans-serif";
    Chart.defaults.font.size = 12;
    Chart.defaults.borderColor = '#232a3b';
  }

  let pieChart = null;
  let barChart = null;

  function destroyAll() {
    if (pieChart) { pieChart.destroy(); pieChart = null; }
    if (barChart) { barChart.destroy(); barChart = null; }
  }

  function pie(canvasId, items, valueKey = 'projected') {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;
    if (pieChart) pieChart.destroy();
    const filtered = items.filter(i => Number(i[valueKey]) > 0);
    pieChart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: filtered.map(i => i.name),
        datasets: [{
          data: filtered.map(i => Number(i[valueKey]) || 0),
          backgroundColor: filtered.map((_, i) => Ledger.colorFor(i)),
          borderColor: '#0a0d14',
          borderWidth: 2,
          hoverOffset: 6,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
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
              label: (ctx) => `${ctx.label}: ${Ledger.fmtMoney(ctx.parsed)}`,
            },
          },
        },
      },
    });
    return pieChart;
  }

  function projectedActualBar(canvasId, data) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;
    if (barChart) barChart.destroy();
    barChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: ['Revenue', 'Costs', 'Profit'],
        datasets: [
          {
            label: 'Projected',
            data: [data.revenue.projected, data.costs.projected, data.profit.projected],
            backgroundColor: 'rgba(129, 140, 248, 0.45)',
            borderColor: '#818cf8',
            borderWidth: 1.5,
            borderRadius: 6,
          },
          {
            label: 'Actual',
            data: [data.revenue.actual, data.costs.actual, data.profit.actual],
            backgroundColor: 'rgba(52, 211, 153, 0.55)',
            borderColor: '#34d399',
            borderWidth: 1.5,
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8 } },
          tooltip: {
            backgroundColor: '#161b27',
            borderColor: '#2e374d',
            borderWidth: 1,
            padding: 12,
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${Ledger.fmtMoney(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#8a93a8' } },
          y: {
            grid: { color: '#1d2331' },
            ticks: {
              color: '#8a93a8',
              callback: (v) => Ledger.fmtMoney(v, { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
            },
          },
        },
      },
    });
    return barChart;
  }

  function legendList(hostId, items, valueKey = 'projected') {
    const host = document.getElementById(hostId);
    if (!host) return;
    const filtered = items.filter(i => Number(i[valueKey]) > 0);
    const total = filtered.reduce((s, i) => s + Number(i[valueKey] || 0), 0);
    host.innerHTML = filtered.map((it, i) => {
      const v = Number(it[valueKey]) || 0;
      const pct = total ? (v / total * 100) : 0;
      return `
        <div class="legend-item">
          <span class="swatch" style="background:${Ledger.colorFor(i)}"></span>
          <span class="name">${escapeHtml(it.name)}</span>
          <span class="val">${Ledger.fmtMoney(v)} · ${pct.toFixed(1)}%</span>
        </div>`;
    }).join('') || '<div class="muted small" style="padding:12px">No items in this period.</div>';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  return { pie, projectedActualBar, legendList, destroyAll, escapeHtml };
})();
