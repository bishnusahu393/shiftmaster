/* ==========================================================================
   SHIFT MASTER — Clean SVG Chart Renderers (Reports Analytics)
   ========================================================================== */

(function (global) {
  function renderStackedBarChart(containerEl, seriesDays) {
    if (!containerEl) return;
    const width = 680;
    const height = 250;
    const pad = { top: 20, right: 16, bottom: 38, left: 38 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxTotal = Math.max(
      1,
      ...seriesDays.map((d) => d.A + d.B + d.C + d.G + d.OFF + (d.L || 0))
    );
    const barGap = 12;
    const barW = Math.max(18, (plotW - barGap * (seriesDays.length - 1)) / seriesDays.length);

    const colors = {
      A: "#2563eb",
      B: "#f59e0b",
      C: "#16a34a",
      G: "#64748b",
      OFF: "#ea580c",
      L: "#7c3aed"
    };
    const keys = ["A", "B", "C", "G", "OFF", "L"];

    let gridLines = "";
    for (let i = 0; i <= 4; i++) {
      const val = Math.round((maxTotal * i) / 4);
      const y = pad.top + plotH - (plotH * i) / 4;
      gridLines += `
        <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="var(--border-color)" stroke-dasharray="3 3" />
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="var(--text-muted)">${val}</text>
      `;
    }

    let bars = "";
    seriesDays.forEach((day, idx) => {
      const x = pad.left + idx * (barW + barGap);
      let curY = pad.top + plotH;
      keys.forEach((k) => {
        const count = day[k] || 0;
        if (count <= 0) return;
        const h = (count / maxTotal) * plotH;
        curY -= h;
        bars += `
          <rect x="${x}" y="${curY}" width="${barW}" height="${h}" rx="2" fill="${colors[k]}">
            <title>${day.label} • ${k === "OFF" ? "OFF" : k === "L" ? "Leave (L)" : k + " Shift"}: ${count} employees</title>
          </rect>
        `;
      });
      bars += `
        <text x="${x + barW / 2}" y="${height - 14}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-secondary)">${day.label}</text>
      `;
    });

    containerEl.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block;" role="img" aria-label="Daily manpower distribution bar chart">
        ${gridLines}
        ${bars}
      </svg>
    `;
  }

  function renderDonutChart(containerEl, counts) {
    if (!containerEl) return;
    const total = Math.max(1, counts.A + counts.B + counts.C + counts.G + counts.OFF + (counts.L || 0));
    const items = [
      { key: "A", label: "A Shift", value: counts.A, color: "#2563eb" },
      { key: "B", label: "B Shift", value: counts.B, color: "#f59e0b" },
      { key: "C", label: "C Shift", value: counts.C, color: "#16a34a" },
      { key: "G", label: "General Shift", value: counts.G, color: "#64748b" },
      { key: "OFF", label: "OFF", value: counts.OFF, color: "#ea580c" },
      { key: "L", label: "Leave (L)", value: counts.L || 0, color: "#7c3aed" }
    ];

    const size = 210;
    const cx = size / 2;
    const cy = size / 2;
    const r = 74;
    const circumference = 2 * Math.PI * r;

    let offset = 0;
    const arcs = items
      .map((item) => {
        const pct = item.value / total;
        const dash = pct * circumference;
        const seg = `
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent"
            stroke="${item.color}" stroke-width="26"
            stroke-dasharray="${dash} ${circumference - dash}"
            stroke-dashoffset="${-offset}"
            transform="rotate(-90 ${cx} ${cy})">
            <title>${item.label}: ${item.value} (${Math.round(pct * 100)}%)</title>
          </circle>
        `;
        offset += dash;
        return seg;
      })
      .join("");

    const breakdownRows = items
      .map((item) => {
        const pct = ((item.value / total) * 100).toFixed(1);
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid var(--border-color);">
            <span class="legend-item">
              <span class="legend-swatch" style="background:${item.color};"></span>
              <strong style="color:var(--text-primary);">${item.label}</strong>
            </span>
            <span class="tabular" style="font-size:13px;font-weight:600;color:var(--text-secondary);">${item.value} <span style="color:var(--text-muted);font-weight:500;">(${pct}%)</span></span>
          </div>
        `;
      })
      .join("");

    containerEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:24px;flex-wrap:wrap;justify-content:center;">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Monthly shift distribution donut chart">
          ${arcs}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="22" font-weight="800" fill="var(--text-primary)">${total}</text>
          <text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="11" fill="var(--text-muted)">Total Mandays</text>
        </svg>
        <div style="flex:1;min-width:190px;">${breakdownRows}</div>
      </div>
    `;
  }

  function renderHorizontalBarList(containerEl, items, barColor) {
    if (!containerEl) return;
    const maxVal = Math.max(1, ...items.map((i) => i.value));
    containerEl.innerHTML = items
      .map((item) => {
        const pct = Math.round((item.value / maxVal) * 100);
        return `
          <div style="margin-bottom:12px;">
            <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:5px;">
              <span style="font-weight:600;color:var(--text-primary);">${item.label}</span>
              <span class="tabular" style="color:var(--text-muted);font-weight:600;">${item.value} OFF days</span>
            </div>
            <div style="height:9px;border-radius:999px;background:var(--bg-muted);overflow:hidden;">
              <div style="height:100%;width:${pct}%;background:${barColor || "var(--shift-off-solid)"};border-radius:999px;"></div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  global.SHIFT_CHARTS = {
    renderStackedBarChart,
    renderDonutChart,
    renderHorizontalBarList
  };
})(window);
