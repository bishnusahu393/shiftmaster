/* ==========================================================================
   SHIFT MASTER — Application Controller & State Management
   ========================================================================== */

(function (global) {
  const DATA = global.SHIFT_MASTER_DATA;
  const PAGES = global.SHIFT_MASTER_PAGES;
  const CHARTS = global.SHIFT_CHARTS;
  const SB = global.SHIFT_SUPABASE;
  const PARSER = global.SHIFT_PARSER;
  const { esc, initials, shiftBadge, statusPill, formatDisplayDate, addDaysIso } = PAGES.helpers;

  const NAV_ITEMS = [
    { id: "dashboard", label: "Dashboard", icon: "layout-dashboard", adminOnly: false, section: "Workspace" },
    { id: "roster", label: "Monthly Roster", icon: "calendar-days", adminOnly: false, section: "Workspace" },
    { id: "employees", label: "Employees", icon: "users", adminOnly: false, section: "Workspace" },
    { id: "upload", label: "Upload Schedule", icon: "upload-cloud", adminOnly: true, section: "Administration" },
    { id: "shiftManagement", label: "Shift Management", icon: "sliders-horizontal", adminOnly: true, section: "Administration" },
    { id: "settings", label: "Settings", icon: "settings", adminOnly: false, section: "Settings" }
  ];

  const THEME_STORAGE_KEY = "shift_master_theme";
  const DEFAULT_EMP_STORAGE_KEY = "shift_master_default_emp";

  function readStoredValue(key) {
    try {
      return global.localStorage ? global.localStorage.getItem(key) : null;
    } catch (_) {
      return null;
    }
  }

  function writeStoredValue(key, value) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(key, value);
      }
    } catch (_) {}
  }

  // Deep-clone initial mutable state (anchored dynamically to IST / Asia/Kolkata plant time)
  const initialNow = new Date();
  const initialIst = DATA.getIstParts(initialNow);
  const initialTodayIso = initialIst.isoDate;
  const initialSettings = JSON.parse(JSON.stringify(DATA.INITIAL_SETTINGS));
  const savedTheme = readStoredValue(THEME_STORAGE_KEY);
  if (savedTheme === "dark" || savedTheme === "light") {
    initialSettings.theme = savedTheme;
  }
  const savedDefaultEmp = readStoredValue(DEFAULT_EMP_STORAGE_KEY);
  if (savedDefaultEmp && DATA.EMPLOYEES.some((e) => e.id === savedDefaultEmp)) {
    initialSettings.defaultEmployeeId = savedDefaultEmp;
  }
  document.documentElement.setAttribute("data-theme", initialSettings.theme);

  const state = {
    role: "employee", // "employee" | "admin"
    adminPasscode: "",
    activePage: "dashboard",
    dashboardDate: initialTodayIso,
    dashboardSearch: "",
    dashboardShiftFilter: "ALL",
    rosterMonth: initialIst.month,
    rosterYear: initialIst.year,
    rosterSearch: "",
    rosterShiftFilter: "ALL",
    empSearch: "",
    empDeptFilter: "ALL",
    empStatusFilter: "ALL",
    reportsMonth: initialIst.month,
    reportsYear: initialIst.year,
    notifFilter: "all",
    roster: JSON.parse(JSON.stringify(DATA.INITIAL_ROSTER)),
    publishedMonths: new Set(["2026-12"]),
    notifications: JSON.parse(JSON.stringify(DATA.INITIAL_NOTIFICATIONS)),
    shiftChanges: JSON.parse(JSON.stringify(DATA.INITIAL_SHIFT_CHANGES)),
    settings: initialSettings,
    uploadInputMode: "file",
    uploadTargetMonth: initialIst.month,
    uploadTargetYear: initialIst.year,
    uploadPasteText: "",
    uploadLeaveMeaning: "Approved Leave",
    uploadLeaveConfirmed: false,
    uploadPublishing: false,
    uploadHistory: [],
    uploadPreview: null,
    realtimeStatus: "connecting",
    shiftForm: {
      empId: "200042",
      date: initialTodayIso,
      newShift: "B",
      reason: ""
    }
  };

  function getShift(empId, isoDate) {
    if (state.roster[empId] && Object.prototype.hasOwnProperty.call(state.roster[empId], isoDate)) {
      return state.roster[empId][isoDate];
    }
    const ym = String(isoDate || "").slice(0, 7);
    if (state.publishedMonths.has(ym)) {
      return "";
    }
    return "";
  }

  function setShift(empId, isoDate, newShift) {
    if (!state.roster[empId]) state.roster[empId] = {};
    state.roster[empId][isoDate] = newShift;
  }

  function getShiftTiming(code) {
    if (!code) return "Schedule Not Available";
    if (String(code).includes("+")) {
      return DATA.formatCombinedTiming(code, state.settings.shiftTimings);
    }
    return state.settings.shiftTimings[code] || DATA.SHIFT_META[code]?.defaultTiming || "Schedule Not Available";
  }

  function getEmployeesForDateByShift(isoDate, shiftCode, referenceNow = null) {
    if (referenceNow && isoDate === DATA.getTodayIso(referenceNow)) {
      return DATA.EMPLOYEES.filter((e) => {
        const empState = DATA.resolveEmployeeShiftState(e.id, referenceNow, getShift, state.settings.shiftTimings);
        if (empState.isOvernightCarryover) {
          return empState.shiftCode === shiftCode;
        }
        return empState.assignedComponents.includes(shiftCode);
      });
    }
    return DATA.EMPLOYEES.filter((e) => DATA.shiftContainsComponent(getShift(e.id, isoDate), shiftCode));
  }

  const FALLBACK_ICONS = {
    "layout-dashboard": '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
    "calendar-days": '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    "calendar": '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    "users": '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    "upload-cloud": '<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M12 12v9"/><path d="m16 16-4-4-4 4"/>',
    "sliders-horizontal": '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
    "bar-chart-3": '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    "bell": '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    "bell-ring": '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    "settings": '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    "menu": '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
    "x": '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    "moon": '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    "sun": '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    "chevron-left": '<path d="m15 18-6-6 6-6"/>',
    "chevron-right": '<path d="m9 18 6-6-6-6"/>',
    "arrow-right": '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    "search": '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    "repeat": '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    "grid": '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
    "table": '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/>',
    "info": '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    "file-spreadsheet": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
    "file-text": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    "file-check-2": '<path d="M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m3 15 2 2 4-4"/>',
    "folder-open": '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
    "download": '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    "sparkles": '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
    "wand-2": '<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72Z"/><path d="m14 7 3 3"/>',
    "send": '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    "check-circle-2": '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    "history": '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    "check-check": '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
    "calendar-check": '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/>',
    "user-cog": '<circle cx="18" cy="15" r="3"/><circle cx="9" cy="7" r="4"/><path d="M10 15H6a4 4 0 0 0-4 4v2"/>',
    "building-2": '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/>',
    "shield-alert": '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    "lock": '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    "clipboard-paste": '<path d="M15 2H9a1 1 0 0 0-1 1v2c0 .6.4 1 1 1h6c.6 0 1-.4 1-1V3c0-.6-.4-1-1-1Z"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2M16 4h2a2 2 0 0 1 2 2v2M11 14h10"/><path d="m17 10 4 4-4 4"/>',
    "clock": '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    "phone": '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 2.17 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    "user-plus": '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
    "pencil": '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
    "save": '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>'
  };

  function refreshIcons() {
    if (global.lucide && typeof global.lucide.createIcons === "function") {
      global.lucide.createIcons();
      return;
    }
    document.querySelectorAll("i[data-lucide]").forEach((el) => {
      const name = el.getAttribute("data-lucide");
      const inner = FALLBACK_ICONS[name] || '<circle cx="12" cy="12" r="9"/>';
      const style = el.getAttribute("style") || "";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("width", "18");
      svg.setAttribute("height", "18");
      if (style) svg.setAttribute("style", style);
      svg.innerHTML = inner;
      el.replaceWith(svg);
    });
  }

  /* ------------------------------------------------------------------------
     Toasts
     ------------------------------------------------------------------------ */
  function showToast(title, message, type = "info") {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <div style="flex:1;">
        <div style="font-weight:700;margin-bottom:2px;">${esc(title)}</div>
        ${message ? `<div style="font-size:12.5px;color:#cbd5e1;">${esc(message)}</div>` : ""}
      </div>
      <button type="button" style="background:transparent;border:none;color:#94a3b8;padding:2px;" aria-label="Dismiss">✕</button>
    `;
    toast.querySelector("button").addEventListener("click", () => toast.remove());
    container.appendChild(toast);
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 4200);
  }

  /* ------------------------------------------------------------------------
     Modals & Drawers
     ------------------------------------------------------------------------ */
  function openModal({ title, bodyHtml, footerHtml = "", large = false, onMount = null }) {
    const backdrop = document.getElementById("modalBackdrop");
    const container = document.getElementById("modalContainer");
    document.getElementById("modalTitle").textContent = title;
    document.getElementById("modalBody").innerHTML = bodyHtml;
    document.getElementById("modalFooter").innerHTML = footerHtml || `<button type="button" class="btn btn-secondary" data-close-modal>Close</button>`;
    container.classList.toggle("lg", large);
    backdrop.classList.add("open");
    refreshIcons();
    if (onMount) onMount();
  }

  function closeModal() {
    document.getElementById("modalBackdrop").classList.remove("open");
  }

  function openEmployeeDrawer(empId) {
    const emp = DATA.EMPLOYEES.find((e) => e.id === empId);
    if (!emp) return;

    const now = new Date();
    const empState = DATA.resolveEmployeeShiftState(emp.id, now, getShift, state.settings.shiftTimings);
    const displayBadgeShift = empState.isOvernightCarryover
      ? empState.shiftCode
      : (empState.assignedCode || empState.shiftCode);
    const outlookBaseIso = empState.rosterDate;
    const next7 = Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysIso(outlookBaseIso, i);
      return { iso, day: iso.slice(8), sh: getShift(emp.id, iso) };
    });

    document.getElementById("drawerTitle").textContent = "Employee Profile";
    document.getElementById("drawerBody").innerHTML = `
      <div style="display:flex;align-items:center;gap:14px;padding-bottom:18px;border-bottom:1px solid var(--border-color);margin-bottom:18px;">
        <span class="avatar lg">${esc(initials(emp.name))}</span>
        <div>
          <h4 style="margin:0;font-size:18px;">${esc(emp.name)}</h4>
          <div style="font-size:13px;color:var(--text-muted);margin-top:2px;" class="tabular">Employee ID: ${esc(emp.id)}</div>
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
            ${statusPill(emp.status)}
            ${shiftBadge(displayBadgeShift)}
          </div>
        </div>
      </div>

      <div style="margin-bottom:16px;padding:12px 14px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-color);font-size:12.5px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <strong style="color:var(--text-primary);">${esc(empState.statusLabel)}</strong>
          <span class="tabular" style="color:var(--text-muted);">Roster Date: ${esc(formatDisplayDate(empState.rosterDate))}</span>
        </div>
        ${
          empState.isCombinedShift
            ? `<div class="tabular" style="color:var(--primary);font-weight:600;margin-bottom:4px;">${esc(empState.shiftTypeLabel)}: ${esc(empState.assignedComponents.join(" + "))} (Active: ${esc(empState.isOnDuty ? empState.shiftName : "None")})</div>`
            : ""
        }
        <div class="tabular" style="color:var(--text-secondary);">Timing: ${esc(empState.timing)}${empState.isWorkingShift ? ` (${esc(empState.startTime)} – ${esc(empState.endTime)})` : ""}</div>
        <div class="tabular" style="color:var(--text-muted);margin-top:4px;">Next Scheduled (${esc(formatDisplayDate(empState.nextShiftDate))}): ${esc(empState.nextShiftName)}</div>
      </div>

      <div class="drawer-info-grid">
        <div class="stat-card" style="padding:12px;">
          <div class="stat-label">Department</div>
          <div style="font-weight:600;">${esc(emp.department)}</div>
        </div>
        <div class="stat-card" style="padding:12px;">
          <div class="stat-label">Designation</div>
          <div style="font-weight:600;">${esc(emp.designation)}</div>
        </div>
      </div>

      <div style="margin-bottom:20px;font-size:13px;">
        <div style="font-weight:700;margin-bottom:8px;">Contact Details</div>
        <div style="padding:12px 14px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-color);display:flex;flex-direction:column;gap:6px;">
          <div><span style="color:var(--text-muted);">Phone:</span> <span class="tabular">${esc(emp.phone || "Not added")}</span></div>
        </div>
      </div>

      <div>
        <div style="font-weight:700;font-size:13px;margin-bottom:8px;">7-Day Shift Outlook (from ${esc(formatDisplayDate(outlookBaseIso))})</div>
        <div class="outlook-7day-grid">
          ${next7
            .map(
              (d) => `
                <div style="padding:8px 4px;border-radius:8px;border:1px solid var(--border-color);background:var(--bg-subtle);">
                  <div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;" class="tabular">${esc(d.day)}</div>
                  <span class="shift-badge ${d.sh ? `shift-${esc(d.sh)}` : "shift-BLANK"}" style="padding:2px 6px;font-size:10.5px;">${esc(d.sh || "—")}</span>
                </div>
              `
            )
            .join("")}
        </div>
      </div>
    `;

    document.getElementById("drawerFooter").innerHTML = `
      ${
        state.role === "admin"
          ? `<button type="button" class="btn btn-secondary" id="drawerEditEmpBtn">
               <i data-lucide="pencil"></i> Edit Details
             </button>
             <button type="button" class="btn btn-primary" id="drawerEditShiftBtn">
               <i data-lucide="sliders-horizontal"></i> Edit Shift
             </button>`
          : ""
      }
      <button type="button" class="btn btn-secondary" data-close-drawer>Close</button>
    `;

    document.getElementById("drawerBackdrop").classList.add("open");
    refreshIcons();

    const editEmpBtn = document.getElementById("drawerEditEmpBtn");
    if (editEmpBtn) {
      editEmpBtn.addEventListener("click", () => {
        closeDrawer();
        openEditEmployeeModal(emp.id);
      });
    }

    const editBtn = document.getElementById("drawerEditShiftBtn");
    if (editBtn) {
      editBtn.addEventListener("click", () => {
        closeDrawer();
        state.shiftForm.empId = emp.id;
        state.shiftForm.date = DATA.TODAY_ISO;
        navigate("shiftManagement");
      });
    }
  }

  function openEditEmployeeModal(empId) {
    if (state.role !== "admin") return;
    const emp = DATA.EMPLOYEES.find((e) => e.id === empId);
    if (!emp) return;

    openModal({
      title: `Edit Employee — ${emp.name} (${emp.id})`,
      bodyHtml: `
        <form id="editEmployeeForm" style="display:flex;flex-direction:column;gap:14px;">
          <div class="two-col-grid" style="gap:12px;">
            <div class="form-group">
              <label class="form-label" for="editEmpName">Employee Name</label>
              <input id="editEmpName" class="input" type="text" value="${esc(emp.name)}" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="editEmpId">Employee ID</label>
              <input id="editEmpId" class="input tabular" type="text" value="${esc(emp.id)}" readonly />
            </div>
          </div>
          <div class="two-col-grid" style="gap:12px;">
            <div class="form-group">
              <label class="form-label" for="editEmpDesignation">Designation</label>
              <input id="editEmpDesignation" class="input" type="text" value="${esc(emp.designation)}" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="editEmpPhone">Phone Number</label>
              <input id="editEmpPhone" class="input tabular" type="tel" value="${esc(emp.phone)}" placeholder="Enter phone number" />
            </div>
          </div>
          <div class="two-col-grid" style="gap:12px;">
            <div class="form-group">
              <label class="form-label" for="editEmpDept">Department</label>
              <input id="editEmpDept" class="input" type="text" value="${esc(emp.department)}" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="editEmpStatus">Active Status</label>
              <select id="editEmpStatus" class="select">
                <option value="Active" ${emp.status === "Active" ? "selected" : ""}>Active</option>
                <option value="On Leave" ${emp.status === "On Leave" ? "selected" : ""}>On Leave</option>
                <option value="Inactive" ${emp.status === "Inactive" ? "selected" : ""}>Inactive</option>
              </select>
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
        <button type="submit" form="editEmployeeForm" class="btn btn-primary">
          <i data-lucide="save"></i> Save Changes
        </button>
      `,
      onMount: () => {
        document.getElementById("editEmployeeForm")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const updated = {
            ...emp,
            name: document.getElementById("editEmpName").value.trim() || emp.name,
            designation: document.getElementById("editEmpDesignation").value.trim() || emp.designation,
            phone: document.getElementById("editEmpPhone").value.trim(),
            department: document.getElementById("editEmpDept").value.trim() || emp.department,
            status: document.getElementById("editEmpStatus").value
          };

          if (SB && SB.isAvailable() && state.adminPasscode) {
            try {
              await SB.upsertEmployee(updated, state.adminPasscode);
            } catch (err) {
              showToast("Supabase update failed", err.message || "Could not update employee.", "error");
              return;
            }
          }

          Object.assign(emp, updated);
          closeModal();
          showToast("Employee updated", `${emp.name} (${emp.id}) designation and phone number updated.`, "success");
          renderCurrentPage();
        });
      }
    });
  }

  function openAddEmployeeModal() {
    if (state.role !== "admin") return;
    const nextSl = DATA.EMPLOYEES.reduce((max, e) => Math.max(max, e.sl || 0), 0) + 1;

    openModal({
      title: "Add New Employee",
      bodyHtml: `
        <form id="addEmployeeForm" style="display:flex;flex-direction:column;gap:14px;">
          <div class="two-col-grid" style="gap:12px;">
            <div class="form-group">
              <label class="form-label" for="newEmpName">Employee Name *</label>
              <input id="newEmpName" class="input" type="text" placeholder="e.g., Suresh Panda" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="newEmpId">Employee ID *</label>
              <input id="newEmpId" class="input tabular" type="text" placeholder="e.g., 200350" required />
            </div>
          </div>
          <div class="two-col-grid" style="gap:12px;">
            <div class="form-group">
              <label class="form-label" for="newEmpDesignation">Designation *</label>
              <input id="newEmpDesignation" class="input" type="text" placeholder="e.g., FITTER, ENGINEER, GET" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="newEmpPhone">Phone Number *</label>
              <input id="newEmpPhone" class="input tabular" type="tel" placeholder="e.g., +91 98300 20350" required />
            </div>
          </div>
          <div class="two-col-grid" style="gap:12px;">
            <div class="form-group">
              <label class="form-label" for="newEmpDept">Department</label>
              <input id="newEmpDept" class="input" type="text" value="UFM Mechanical" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="newEmpStatus">Active Status</label>
              <select id="newEmpStatus" class="select">
                <option value="Active" selected>Active</option>
                <option value="On Leave">On Leave</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="newEmpShiftTrack">Default Shift Pattern</label>
            <select id="newEmpShiftTrack" class="select">
              <option value="general" selected>G Shift (Mon–Sat, Sun OFF)</option>
              <option value="rotational">Rotational (A / B / C / OFF)</option>
              <option value="A">Fixed A Shift</option>
              <option value="B">Fixed B Shift</option>
              <option value="C">Fixed C Shift</option>
            </select>
          </div>
          <div id="addEmpError" style="display:none;font-size:12.5px;color:var(--danger);font-weight:600;"></div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
        <button type="submit" form="addEmployeeForm" class="btn btn-primary">
          <i data-lucide="user-plus"></i> Add Employee
        </button>
      `,
      onMount: () => {
        document.getElementById("addEmployeeForm")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = document.getElementById("addEmpError");
          const name = document.getElementById("newEmpName").value.trim();
          const id = document.getElementById("newEmpId").value.trim();
          const designation = document.getElementById("newEmpDesignation").value.trim();
          const phone = document.getElementById("newEmpPhone").value.trim();
          const department = document.getElementById("newEmpDept").value.trim() || "UFM Mechanical";
          const status = document.getElementById("newEmpStatus").value;
          const shiftChoice = document.getElementById("newEmpShiftTrack").value;

          if (!name || !id || !designation || !phone) {
            errEl.textContent = "Please fill in Name, Employee ID, Designation, and Phone Number.";
            errEl.style.display = "block";
            return;
          }
          if (DATA.EMPLOYEES.some((x) => x.id.toLowerCase() === id.toLowerCase())) {
            errEl.textContent = `Employee ID "${id}" already exists.`;
            errEl.style.display = "block";
            return;
          }

          const newEmp = {
            sl: nextSl,
            id,
            name,
            department,
            designation,
            status,
            email: "",
            phone,
            unit: "UFM Plant",
            joined: DATA.TODAY_ISO,
            patternOffset: nextSl % 5,
            track: shiftChoice === "rotational" ? "rotational" : "general"
          };

          if (SB && SB.isAvailable() && state.adminPasscode) {
            try {
              await SB.upsertEmployee(newEmp, state.adminPasscode);
            } catch (err) {
              errEl.textContent = err.message || "Failed to save employee in Supabase.";
              errEl.style.display = "block";
              return;
            }
          }

          DATA.EMPLOYEES.push(newEmp);

          // Populate local roster state for adjacent preview months
          state.roster[newEmp.id] = {};
          [
            [2026, 11],
            [2026, 12],
            [2027, 1]
          ].forEach(([yr, mo]) => {
            const totalDays = DATA.daysInMonth(yr, mo);
            for (let d = 1; d <= totalDays; d++) {
              const iso = DATA.toIso(yr, mo, d);
              if (shiftChoice === "A" || shiftChoice === "B" || shiftChoice === "C") {
                const dow = new Date(Date.UTC(yr, mo - 1, d)).getUTCDay();
                state.roster[newEmp.id][iso] = dow === 0 ? "OFF" : shiftChoice;
              } else {
                state.roster[newEmp.id][iso] = DATA.computeShiftForDate(newEmp, iso);
              }
            }
          });

          state.notifications.unshift({
            id: `n-${Date.now()}`,
            title: "New employee added",
            message: `${newEmp.name} (${newEmp.id}) — ${newEmp.designation} added to ${newEmp.department}.`,
            timestamp: "Just now",
            category: "Update",
            unread: true,
            targetPage: "employees"
          });

          closeModal();
          showToast("Employee added", `${newEmp.name} (${newEmp.id}) saved to Supabase & directory.`, "success");
          renderCurrentPage();
        });
      }
    });
  }

  function closeDrawer() {
    document.getElementById("drawerBackdrop").classList.remove("open");
  }

  function openShiftEmployeesModal(shiftCode, dateOverride = null) {
    const now = new Date();
    const todayIso = DATA.getTodayIso(now);
    const dateIso = dateOverride || state.dashboardDate;
    const useLiveContinuity = !dateOverride && dateIso === todayIso;
    const list = useLiveContinuity
      ? getEmployeesForDateByShift(dateIso, shiftCode, now).map((e) => {
          const empState = DATA.resolveEmployeeShiftState(e.id, now, getShift, state.settings.shiftTimings);
          return {
            ...e,
            _rosterDate: empState.rosterDate,
            _carryover: empState.isOvernightCarryover,
            _assigned: empState.assignedCode
          };
        })
      : getEmployeesForDateByShift(dateIso, shiftCode).map((e) => ({
          ...e,
          _rosterDate: dateIso,
          _carryover: false,
          _assigned: getShift(e.id, dateIso)
        }));
    const meta = DATA.SHIFT_META[shiftCode];

    const bodyHtml = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:10px;">
          ${shiftBadge(shiftCode, true)}
          <span style="font-size:13px;color:var(--text-muted);">${esc(getShiftTiming(shiftCode))}</span>
        </div>
        <span class="tabular" style="font-size:13px;font-weight:600;color:var(--text-secondary);">${esc(formatDisplayDate(dateIso))} • ${list.length} Employees</span>
      </div>
      ${
        list.length
          ? `<div style="display:flex;flex-direction:column;gap:8px;">
               ${list
                 .map(
                   (e) => `
                     <div class="colleague-row" data-modal-emp="${esc(e.id)}">
                       <div class="colleague-left">
                         <span class="avatar sm">${esc(initials(e.name))}</span>
                         <div class="colleague-info">
                           <div class="colleague-name">${esc(e.name)}</div>
                           <div class="colleague-sub tabular">ID: ${esc(e.id)} • ${esc(e.department)}${e._assigned && e._assigned.includes("+") ? ` • Double: ${esc(e._assigned)}` : ""}${e._carryover ? ` • Roster: ${esc(formatDisplayDate(e._rosterDate))}` : ""}</div>
                         </div>
                       </div>
                       <div class="colleague-modal-meta">
                         <div style="font-size:12.5px;font-weight:600;">${esc(e.designation)}</div>
                         <div style="font-size:11.5px;color:var(--text-muted);">${esc(e.phone || "—")}</div>
                       </div>
                     </div>
                   `
                 )
                 .join("")}
             </div>`
          : `<p style="text-align:center;color:var(--text-muted);padding:20px;">No employees assigned to ${esc(meta.name)} on this date.</p>`
      }
    `;

    openModal({
      title: `${meta.name} — Assigned Employees`,
      bodyHtml,
      large: false,
      onMount: () => {
        document.querySelectorAll("[data-modal-emp]").forEach((el) => {
          el.addEventListener("click", () => {
            const id = el.getAttribute("data-modal-emp");
            closeModal();
            openEmployeeDrawer(id);
          });
        });
      }
    });
  }

  function openRosterEmployeePopup(empId, clickedIso = null) {
    const emp = DATA.EMPLOYEES.find((e) => e.id === empId);
    if (!emp) return;

    const year = state.rosterYear;
    const month = state.rosterMonth;
    const totalDays = DATA.daysInMonth(year, month);
    const counts = { A: 0, B: 0, C: 0, G: 0, OFF: 0, L: 0 };
    for (let d = 1; d <= totalDays; d++) {
      const sh = getShift(emp.id, DATA.toIso(year, month, d));
      DATA.splitShiftComponents(sh).forEach((comp) => {
        counts[comp] = (counts[comp] || 0) + 1;
      });
    }

    const clickedShift = clickedIso ? getShift(emp.id, clickedIso) : null;

    openModal({
      title: `${emp.name} (${emp.id}) — Monthly Roster Summary`,
      bodyHtml: `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:12px;">
            <span class="avatar lg">${esc(initials(emp.name))}</span>
            <div>
              <div style="font-weight:700;font-size:15.5px;">${esc(emp.name)}</div>
              <div style="font-size:12.5px;color:var(--text-muted);">${esc(emp.department)} • ${esc(emp.designation)}</div>
            </div>
          </div>
          ${statusPill(emp.status)}
        </div>

        ${
          clickedIso
            ? `<div style="padding:12px 14px;border-radius:10px;background:var(--primary-light);border:1px solid var(--primary-border);margin-bottom:16px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
                 <div>
                   <div style="font-size:12px;color:var(--text-muted);">Selected Date</div>
                   <div style="font-weight:700;" class="tabular">${esc(formatDisplayDate(clickedIso))}</div>
                 </div>
                 <div style="text-align:right;">
                   ${shiftBadge(clickedShift)}
                   <div style="font-size:11.5px;color:var(--text-muted);margin-top:4px;">${esc(getShiftTiming(clickedShift))}</div>
                 </div>
               </div>`
            : ""
        }

        <div style="font-weight:700;font-size:13px;margin-bottom:10px;">Shift Breakdown (${month}/${year})</div>
        <div class="roster-breakdown-grid">
          ${["A", "B", "C", "G", "OFF", "L"]
            .map(
              (code) => `
                <div class="stat-card" style="padding:10px;">
                  ${shiftBadge(code)}
                  <div class="stat-value tabular" style="font-size:20px;margin-top:6px;">${counts[code]}</div>
                  <div style="font-size:11px;color:var(--text-muted);">days</div>
                </div>
              `
            )
            .join("")}
        </div>
      `,
      footerHtml: `
        ${
          state.role === "admin"
            ? `<button type="button" class="btn btn-primary" id="rosterPopupEditBtn">
                 <i data-lucide="sliders-horizontal"></i> Change Shift
               </button>`
            : ""
        }
        <button type="button" class="btn btn-secondary" data-close-modal>Close</button>
      `,
      onMount: () => {
        const btn = document.getElementById("rosterPopupEditBtn");
        if (btn) {
          btn.addEventListener("click", () => {
            closeModal();
            state.shiftForm.empId = emp.id;
            state.shiftForm.date = clickedIso || DATA.TODAY_ISO;
            navigate("shiftManagement");
          });
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Shell Rendering (Sidebar, Topbar, Mobile Bottom Nav)
     ------------------------------------------------------------------------ */
  function renderShellChrome() {
    const me = DATA.EMPLOYEES.find((e) => e.id === state.settings.defaultEmployeeId) || DATA.EMPLOYEES[1];

    // Sidebar nav
    const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || state.role === "admin");
    const sections = ["Workspace", "Administration", "Settings"];
    const navHtml = sections
      .map((sec) => {
        const items = visibleItems.filter((i) => i.section === sec);
        if (!items.length) return "";
        const headerHtml = sec === "Settings"
          ? `<div style="border-top:1px solid var(--sidebar-border);margin:10px 10px 6px;"></div>`
          : `<div class="nav-section-label">${esc(sec)}</div>`;
        return `
          ${headerHtml}
          ${items
            .map(
              (item) => `
                <button type="button" class="nav-item ${state.activePage === item.id ? "active" : ""}" data-nav="${item.id}">
                  <i data-lucide="${item.icon}"></i>
                  <span>${esc(item.label)}</span>
                  ${item.adminOnly ? `<span class="nav-admin-tag">Admin</span>` : ""}
                </button>
              `
            )
            .join("")}
        `;
      })
      .join("");

    document.getElementById("sidebarNav").innerHTML = navHtml;

    // Mobile bottom nav (4 core tabs + More button for admin/all pages)
    const mobileTabs = [
      { id: "dashboard", label: "Home", icon: "layout-dashboard" },
      { id: "roster", label: "Roster", icon: "calendar-days" },
      { id: "employees", label: "Team", icon: "users" },
      { id: "settings", label: "Settings", icon: "settings" }
    ];
    document.getElementById("mobileBottomNav").innerHTML =
      mobileTabs
        .map(
          (t) => `
            <button type="button" class="mobile-nav-btn ${state.activePage === t.id ? "active" : ""}" data-nav="${t.id}">
              <i data-lucide="${t.icon}"></i>
              <span>${esc(t.label)}</span>
            </button>
          `
        )
        .join("") +
      `<button type="button" class="mobile-nav-btn" id="mobileBottomMoreBtn">
         <i data-lucide="grid"></i>
         <span>More</span>
       </button>`;

    // Role switcher buttons
    document.querySelectorAll("[data-role-switch]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-role-switch") === state.role);
    });

    // Topbar updates
    const currentItem = NAV_ITEMS.find((i) => i.id === state.activePage) || NAV_ITEMS[0];
    if (state.activePage === "dashboard") {
      document.getElementById("topbarTitle").textContent = state.settings.plant.name;
      document.getElementById("topbarSubtitle").innerHTML = "";
    } else {
      document.getElementById("topbarTitle").textContent = currentItem.label;
      document.getElementById("topbarSubtitle").innerHTML = `<span>${esc(state.settings.plant.name)}</span>`;
    }
    document.getElementById("topbarDateLabel").textContent = formatDisplayDate(DATA.getTodayIso());

    document.getElementById("topbarAvatar").textContent = initials(me.name);
    document.getElementById("topbarProfileName").textContent = me.name;
    document.getElementById("topbarProfileRole").textContent = `ID: ${me.id} • ${state.role === "admin" ? "Admin Preview" : "Employee"}`;
    document.getElementById("dropdownUserName").textContent = me.name;
    document.getElementById("dropdownUserSub").textContent = `ID: ${me.id} • ${me.department}`;
    document.getElementById("dropdownRoleToggleLabel").textContent =
      state.role === "admin" ? "Switch to Employee Preview" : "Switch to Admin Preview";

    // Theme icon
    const themeBtn = document.getElementById("themeToggleBtn");
    themeBtn.innerHTML = `<i data-lucide="${state.settings.theme === "dark" ? "sun" : "moon"}"></i>`;

    // Realtime status pill
    const rtPill = document.getElementById("realtimeStatusPill");
    const rtText = document.getElementById("realtimeStatusText");
    if (rtPill && rtText) {
      const isLive = state.realtimeStatus === "SUBSCRIBED";
      rtPill.classList.toggle("offline", !isLive);
      rtText.textContent = isLive
        ? "Realtime Live"
        : state.realtimeStatus === "offline"
        ? "Offline Mode"
        : "Connecting...";
    }

    refreshIcons();
  }

  /* ------------------------------------------------------------------------
     Page Rendering & Event Wiring
     ------------------------------------------------------------------------ */
  function renderCurrentPage(focusRestoreId = null, selectionPos = null) {
    const appCtx = {
      state,
      getShift,
      setShift,
      getShiftTiming,
      getEmployeesForDateByShift
    };

    const mainEl = document.getElementById("mainContent");
    const renderer = PAGES[state.activePage] || PAGES.dashboard;
    mainEl.innerHTML = renderer(appCtx);

    renderShellChrome();
    bindPageEvents();
    refreshIcons();

    if (state.activePage === "reports") {
      renderReportCharts();
    }

    if (focusRestoreId) {
      const el = document.getElementById(focusRestoreId);
      if (el) {
        el.focus();
        if (typeof selectionPos === "number" && typeof el.setSelectionRange === "function") {
          el.setSelectionRange(selectionPos, selectionPos);
        }
      }
    }
  }

  function renderReportCharts() {
    // 7-day window Dec 22 to Dec 28, 2026
    const series = [];
    for (let d = 22; d <= 28; d++) {
      const iso = DATA.toIso(2026, 12, d);
      const dayCounts = { label: `Dec ${d}`, A: 0, B: 0, C: 0, G: 0, OFF: 0, L: 0 };
      DATA.EMPLOYEES.forEach((emp) => {
        const sh = getShift(emp.id, iso);
        DATA.splitShiftComponents(sh).forEach((comp) => {
          dayCounts[comp] = (dayCounts[comp] || 0) + 1;
        });
      });
      series.push(dayCounts);
    }
    CHARTS.renderStackedBarChart(document.getElementById("reportDailyBarChart"), series);

    // Monthly shift distribution
    const totalDays = DATA.daysInMonth(state.reportsYear, state.reportsMonth);
    const monthTotals = { A: 0, B: 0, C: 0, G: 0, OFF: 0, L: 0 };
    const deptOff = {};

    DATA.EMPLOYEES.forEach((emp) => {
      deptOff[emp.department] = deptOff[emp.department] || 0;
      for (let d = 1; d <= totalDays; d++) {
        const sh = getShift(emp.id, DATA.toIso(state.reportsYear, state.reportsMonth, d));
        DATA.splitShiftComponents(sh).forEach((comp) => {
          monthTotals[comp] = (monthTotals[comp] || 0) + 1;
          if (comp === "OFF") deptOff[emp.department] += 1;
        });
      }
    });

    CHARTS.renderDonutChart(document.getElementById("reportDonutChart"), monthTotals);

    const offItems = Object.keys(deptOff)
      .map((dept) => ({ label: dept, value: deptOff[dept] }))
      .sort((a, b) => b.value - a.value);
    CHARTS.renderHorizontalBarList(document.getElementById("reportOffBars"), offItems);
  }

  function bindPageEvents() {
    // Shared nav links inside pages
    document.querySelectorAll("#mainContent [data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.getAttribute("data-nav")));
    });

    // Role switch buttons inside settings notice
    document.querySelectorAll("#mainContent [data-role-switch]").forEach((btn) => {
      btn.addEventListener("click", () => switchRole(btn.getAttribute("data-role-switch")));
    });

    // Dashboard events
    if (state.activePage === "dashboard") {
      document.getElementById("dashPrevDayBtn")?.addEventListener("click", () => {
        state.dashboardDate = addDaysIso(state.dashboardDate, -1);
        renderCurrentPage();
      });
      document.getElementById("dashTodayBtn")?.addEventListener("click", () => {
        state.dashboardDate = DATA.TODAY_ISO;
        renderCurrentPage();
      });
      document.getElementById("dashNextDayBtn")?.addEventListener("click", () => {
        state.dashboardDate = addDaysIso(state.dashboardDate, 1);
        renderCurrentPage();
      });
      document.getElementById("dashSearchInput")?.addEventListener("input", (e) => {
        state.dashboardSearch = e.target.value;
        renderCurrentPage("dashSearchInput", e.target.selectionStart);
      });
      document.getElementById("dashShiftSelect")?.addEventListener("change", (e) => {
        state.dashboardShiftFilter = e.target.value;
        renderCurrentPage();
      });
      document.querySelectorAll("[data-open-shift-modal]").forEach((btn) => {
        btn.addEventListener("click", () => {
          openShiftEmployeesModal(
            btn.getAttribute("data-open-shift-modal"),
            btn.getAttribute("data-open-shift-date") || null
          );
        });
      });
      document.querySelectorAll("[data-open-emp-drawer]").forEach((el) => {
        el.addEventListener("click", () => openEmployeeDrawer(el.getAttribute("data-open-emp-drawer")));
      });
      bindActiveMembersCallEvents();
    }

    // Monthly Roster events
    if (state.activePage === "roster") {
      document.getElementById("rosterMonthSelect")?.addEventListener("change", (e) => {
        state.rosterMonth = Number(e.target.value);
        renderCurrentPage();
      });
      document.getElementById("rosterYearSelect")?.addEventListener("change", (e) => {
        state.rosterYear = Number(e.target.value);
        renderCurrentPage();
      });
      document.getElementById("rosterSearchInput")?.addEventListener("input", (e) => {
        state.rosterSearch = e.target.value;
        renderCurrentPage("rosterSearchInput", e.target.selectionStart);
      });
      document.getElementById("rosterShiftSelect")?.addEventListener("change", (e) => {
        state.rosterShiftFilter = e.target.value;
        renderCurrentPage();
      });
      document.querySelectorAll("[data-roster-emp-summary]").forEach((btn) => {
        btn.addEventListener("click", () => openRosterEmployeePopup(btn.getAttribute("data-roster-emp-summary")));
      });
      document.querySelectorAll("[data-roster-emp]").forEach((cell) => {
        cell.addEventListener("click", () => {
          openRosterEmployeePopup(cell.getAttribute("data-roster-emp"), cell.getAttribute("data-roster-date"));
        });
      });
    }

    // Employees Directory events
    if (state.activePage === "employees") {
      document.getElementById("empSearchInput")?.addEventListener("input", (e) => {
        state.empSearch = e.target.value;
        renderCurrentPage("empSearchInput", e.target.selectionStart);
      });
      document.getElementById("empDeptSelect")?.addEventListener("change", (e) => {
        state.empDeptFilter = e.target.value;
        renderCurrentPage();
      });
      document.querySelectorAll("[data-open-emp-drawer]").forEach((btn) => {
        btn.addEventListener("click", () => openEmployeeDrawer(btn.getAttribute("data-open-emp-drawer")));
      });
      document.querySelectorAll("[data-edit-emp]").forEach((btn) => {
        btn.addEventListener("click", () => openEditEmployeeModal(btn.getAttribute("data-edit-emp")));
      });
      document.getElementById("addEmployeeBtn")?.addEventListener("click", openAddEmployeeModal);
      bindActiveMembersCallEvents();
    }

    // Upload Schedule events (Smart Monthly Shift Schedule Upload)
    if (state.activePage === "upload") {
      const dropzone = document.getElementById("uploadDropzone");
      const fileInput = document.getElementById("hiddenFileInput");

      const runParserAndSetPreview = (matrix, fileName, sourceType, forceYear = null, forceMonth = null) => {
        try {
          const parsed = PARSER.parseAndValidateMatrix({
            matrix,
            fileName,
            sourceType,
            targetYear: forceYear,
            targetMonth: forceMonth,
            employees: DATA.EMPLOYEES
          });
          state.uploadPreview = parsed;
          state.uploadTargetMonth = parsed.targetMonth;
          state.uploadTargetYear = parsed.targetYear;
          state.uploadLeaveConfirmed = Boolean(state.settings.shiftTimings.L);
          showToast(
            "Schedule parsed",
            `${parsed.rows.length} employees • ${parsed.normalizedRecords.length} valid records for ${parsed.monthLabel}.`,
            parsed.hasBlockingErrors ? "warning" : "success"
          );
          renderCurrentPage();
        } catch (err) {
          showToast("Could not parse schedule", err.message || "Check table format and day headers (1–31).", "error");
        }
      };

      document.querySelectorAll("[data-upload-mode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.uploadInputMode = btn.getAttribute("data-upload-mode");
          renderCurrentPage();
        });
      });

      const handleMonthYearChange = () => {
        const m = Number(document.getElementById("uploadMonthSelect")?.value || 12);
        const y = Number(document.getElementById("uploadYearSelect")?.value || 2026);
        state.uploadTargetMonth = m;
        state.uploadTargetYear = y;
        if (state.uploadPreview && state.uploadPreview.matrix) {
          runParserAndSetPreview(
            state.uploadPreview.matrix,
            state.uploadPreview.fileName,
            state.uploadPreview.sourceType,
            y,
            m
          );
        } else {
          renderCurrentPage();
        }
      };

      document.getElementById("uploadMonthSelect")?.addEventListener("change", handleMonthYearChange);
      document.getElementById("uploadYearSelect")?.addEventListener("change", handleMonthYearChange);

      document.getElementById("browseFileBtn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        fileInput?.click();
      });

      dropzone?.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        fileInput?.click();
      });
      dropzone?.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.classList.add("drag-over");
      });
      dropzone?.addEventListener("dragleave", () => dropzone.classList.remove("drag-over"));
      dropzone?.addEventListener("drop", async (e) => {
        e.preventDefault();
        dropzone.classList.remove("drag-over");
        const f = e.dataTransfer?.files?.[0];
        if (!f) return;
        try {
          const matrix = await PARSER.readFileToMatrix(f);
          const sourceType = f.name.toLowerCase().endsWith(".csv") ? "csv" : "excel";
          runParserAndSetPreview(matrix, f.name, sourceType);
        } catch (err) {
          showToast("File read error", err.message, "error");
        }
      });

      fileInput?.addEventListener("change", async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const matrix = await PARSER.readFileToMatrix(f);
          const sourceType = f.name.toLowerCase().endsWith(".csv") ? "csv" : "excel";
          runParserAndSetPreview(matrix, f.name, sourceType);
        } catch (err) {
          showToast("File read error", err.message, "error");
        }
      });

      document.getElementById("pasteScheduleInput")?.addEventListener("input", (e) => {
        state.uploadPasteText = e.target.value;
      });

      document.getElementById("parsePastedBtn")?.addEventListener("click", () => {
        const text = (document.getElementById("pasteScheduleInput")?.value || state.uploadPasteText || "").trim();
        if (!text) {
          showToast("Paste table empty", "Please paste your Excel or CSV schedule rows first.", "warning");
          return;
        }
        state.uploadPasteText = text;
        const matrix = PARSER.parseDelimitedText(text);
        runParserAndSetPreview(matrix, "Pasted_Schedule_Table.tsv", "paste");
      });

      document.getElementById("clearPasteTextBtn")?.addEventListener("click", () => {
        state.uploadPasteText = "";
        renderCurrentPage();
      });

      document.getElementById("loadSampleFileBtn")?.addEventListener("click", () => {
        const monthNamesUpper = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
        const m = state.uploadTargetMonth || 12;
        const y = state.uploadTargetYear || 2026;
        const totalDays = DATA.daysInMonth(y, m);
        const days = Array.from({ length: totalDays }, (_, i) => i + 1);
        const dows = days.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()]);
        const sampleRows = [
          [monthNamesUpper[m - 1], "", "", ...days.map(String)],
          ["SL NO", "Emp Name", "Emp ID", ...dows]
        ];
        const cycle = ["A", "A", "B", "B", "C", "C", "OFF", "OFF"];
        DATA.EMPLOYEES.slice(0, 6).forEach((emp, idx) => {
          const dayVals = days.map((d) => {
            if (emp.track === "general") return d % 7 === 3 ? "OFF" : "G";
            if (idx === 1 && d >= 25 && d <= 28) return "L";
            if (idx === 3 && d === 10) return ""; // Blank unassigned example
            return cycle[(d + idx) % cycle.length];
          });
          sampleRows.push([String(emp.sl || idx + 1), emp.name, emp.id, ...dayVals]);
        });
        if (state.uploadInputMode === "paste") {
          state.uploadPasteText = sampleRows.map((r) => r.join("\t")).join("\n");
        }
        runParserAndSetPreview(sampleRows, `${monthNamesUpper[m - 1]}_${y}_SHIFT_SCHEDULE.xlsx`, state.uploadInputMode === "paste" ? "paste" : "sample");
      });

      document.getElementById("clearUploadBtn")?.addEventListener("click", () => {
        state.uploadPreview = null;
        renderCurrentPage();
      });

      document.getElementById("downloadTemplateBtn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        const monthNamesUpper = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
        const m = state.uploadTargetMonth || 12;
        const y = state.uploadTargetYear || 2026;
        const totalDays = DATA.daysInMonth(y, m);
        const days = Array.from({ length: totalDays }, (_, i) => i + 1);
        const dows = days.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()]);
        const sample1 = days.map((_, i) => (i % 7 === 5 ? "OFF" : "G")).join(",");
        const sample2 = days.map((_, i) => ["A", "A", "B", "B", "C", "C", "OFF", "OFF"][i % 8]).join(",");
        const csv = [
          `${monthNamesUpper[m - 1]},,,${days.join(",")}`,
          `SL NO,Emp Name,Emp ID,${dows.join(",")}`,
          `1,Himadri Sarkar,200167,${sample1}`,
          `4,Bishnu Sahu,200042,${sample2}`
        ].join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "shift_master_monthly_template.csv";
        a.click();
        URL.revokeObjectURL(url);
        showToast("Template downloaded", "Monthly CSV template saved locally.", "success");
      });

      document.getElementById("uploadLeaveMeaningInput")?.addEventListener("input", (e) => {
        state.uploadLeaveMeaning = e.target.value;
      });

      document.getElementById("uploadLeaveConfirmChk")?.addEventListener("change", (e) => {
        state.uploadLeaveConfirmed = e.target.checked;
        renderCurrentPage();
      });

      // Inline click on invalid preview cells to fix code directly
      document.querySelectorAll("[data-upload-cell-row]").forEach((cellEl) => {
        cellEl.addEventListener("click", () => {
          if (!state.uploadPreview) return;
          const rIdx = Number(cellEl.getAttribute("data-upload-cell-row"));
          const day = Number(cellEl.getAttribute("data-upload-cell-day"));
          const row = state.uploadPreview.rows[rIdx];
          if (!row) return;
          const cell = row.days[day] || { code: "", status: "blank" };
          if (cell.status !== "invalid" && cell.status !== "out_of_month") return;

          openModal({
            title: `Fix Cell — ${row.empName} (Day ${day})`,
            bodyHtml: `
              <div style="display:flex;flex-direction:column;gap:12px;">
                <div class="warning-banner" style="margin-bottom:0;background:var(--danger-bg);border-color:var(--danger-border);">
                  <i data-lucide="shield-alert" style="width:18px;height:18px;color:var(--danger);flex-shrink:0;"></i>
                  <div>${esc(cell.error || `Invalid value "${cell.code}"`)}</div>
                </div>
                <div class="form-group">
                  <label class="form-label" for="fixCellSelect">Select Valid Shift Code (or Blank)</label>
                  <select id="fixCellSelect" class="select">
                    <option value="">Blank (Unassigned)</option>
                    <option value="A">A Shift</option>
                    <option value="B">B Shift</option>
                    <option value="C">C Shift</option>
                    <option value="G">G Shift</option>
                    <option value="OFF">OFF</option>
                    <option value="L">L (Leave)</option>
                    <option value="A+B">A+B (Double Shift)</option>
                    <option value="B+C">B+C (Double Shift)</option>
                    <option value="C+A">C+A (Double Shift)</option>
                    <option value="A+G">A+G (Double Shift)</option>
                    <option value="G+B">G+B (Double Shift)</option>
                    <option value="A+C">A+C (Double Shift)</option>
                    <option value="B+G">B+G (Double Shift)</option>
                    <option value="C+G">C+G (Double Shift)</option>
                  </select>
                </div>
              </div>
            `,
            footerHtml: `
              <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
              <button type="button" class="btn btn-primary" id="applyFixCellBtn">Apply Fix</button>
            `,
            onMount: () => {
              document.getElementById("applyFixCellBtn").addEventListener("click", () => {
                const chosen = document.getElementById("fixCellSelect").value;
                const targetMatrixRow = state.uploadPreview.matrix?.[row.rowNum - 1];
                const dayColIdx = state.uploadPreview.dayCols?.[day];
                if (targetMatrixRow && dayColIdx !== undefined) {
                  targetMatrixRow[dayColIdx] = chosen;
                }
                closeModal();
                runParserAndSetPreview(
                  state.uploadPreview.matrix,
                  state.uploadPreview.fileName,
                  state.uploadPreview.sourceType,
                  state.uploadPreview.targetYear,
                  state.uploadPreview.targetMonth
                );
              });
            }
          });
        });
      });

      document.getElementById("publishScheduleBtn")?.addEventListener("click", () => {
        const up = state.uploadPreview;
        if (!up || up.hasBlockingErrors) return;
        const leaveMeaning = (document.getElementById("uploadLeaveMeaningInput")?.value || state.uploadLeaveMeaning || "Approved Leave").trim();

        openModal({
          title: `Confirm Publish — ${up.monthLabel}`,
          bodyHtml: `
            <div style="display:flex;flex-direction:column;gap:10px;font-size:13.5px;">
              <div><strong>Target Month:</strong> ${esc(up.monthLabel)}</div>
              <div><strong>Matched Employees:</strong> <span class="tabular">${up.stats.matchedEmployees}</span></div>
              <div><strong>Normalized Records to Upsert:</strong> <span class="tabular">${up.normalizedRecords.length}</span> (blank cells: ${up.stats.blankCells} left unassigned)</div>
              ${up.stats.hasLeaveCodes ? `<div><strong>Leave (L) Meaning:</strong> ${esc(leaveMeaning)}</div>` : ""}
              <p style="margin:6px 0 0;font-size:12.5px;color:var(--text-muted);">
                Publishing runs in an atomic PostgreSQL transaction: previous ${esc(up.monthLabel)} records are backed up automatically, existing dates are updated without duplicates, historical months remain untouched, and all connected dashboards refresh live via Supabase Realtime.
              </p>
            </div>
          `,
          footerHtml: `
            <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
            <button type="button" class="btn btn-primary" id="confirmPublishBtn">
              <i data-lucide="send"></i> Confirm &amp; Publish to Supabase
            </button>
          `,
          onMount: () => {
            document.getElementById("confirmPublishBtn").addEventListener("click", async () => {
              if (!SB || !SB.isAvailable()) {
                showToast("Supabase unavailable", "Check internet connection for Supabase client.", "error");
                return;
              }
              closeModal();
              state.uploadPublishing = true;
              renderCurrentPage();
              try {
                const res = await SB.publishMonthlySchedule({
                  targetYear: up.targetYear,
                  targetMonth: up.targetMonth,
                  fileName: up.fileName,
                  sourceType: up.sourceType,
                  uploadedBy: "Admin",
                  leaveMeaning,
                  records: up.normalizedRecords,
                  adminPasscode: state.adminPasscode
                });
                state.uploadPublishing = false;
                state.uploadPreview = null;
                state.rosterMonth = up.targetMonth;
                state.rosterYear = up.targetYear;
                await syncFromSupabase();
                showToast(
                  `Published ${res.month_label}`,
                  `${res.employee_count} employees • ${res.records_inserted} inserted, ${res.records_updated} updated (backup #${res.backup_id} saved).`,
                  "success"
                );
                renderCurrentPage();
              } catch (err) {
                state.uploadPublishing = false;
                showToast("Publish failed (rolled back)", err.message || "Database rejected the upload.", "error");
                renderCurrentPage();
              }
            });
          }
        });
      });

      document.querySelectorAll("[data-view-backup]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const backupId = Number(btn.getAttribute("data-view-backup"));
          if (!SB || !SB.isAvailable()) return;
          try {
            const backup = await SB.fetchBackupById(backupId);
            if (!backup) {
              showToast("Backup not found", "No snapshot payload found for this backup ID.", "warning");
              return;
            }
            const monthName = PARSER.MONTH_NAMES[(backup.target_month || 1) - 1] || backup.target_month;
            const sampleSnap = Array.isArray(backup.snapshot) ? backup.snapshot.slice(0, 25) : [];
            openModal({
              title: `Schedule Backup #${backup.id} — ${monthName} ${backup.target_year}`,
              large: true,
              bodyHtml: `
                <p style="margin-top:0;font-size:13px;color:var(--text-secondary);">
                  Snapshot captured <strong>${backup.record_count}</strong> prior shift records before overwrite on ${esc(new Date(backup.created_at).toLocaleString())}.
                </p>
                ${
                  sampleSnap.length
                    ? `<div class="table-wrap" style="max-height:320px;overflow-y:auto;">
                         <table class="data-table">
                           <thead><tr><th>Employee ID</th><th>Shift Date</th><th>Previous Shift</th></tr></thead>
                           <tbody>
                             ${sampleSnap
                               .map(
                                 (s) => `<tr><td class="tabular">${esc(s.employee_id)}</td><td class="tabular">${esc(s.shift_date)}</td><td>${shiftBadge(s.shift_code)}</td></tr>`
                               )
                               .join("")}
                           </tbody>
                         </table>
                       </div>
                       ${backup.record_count > 25 ? `<p style="font-size:12px;color:var(--text-muted);margin-bottom:0;">Showing first 25 of ${backup.record_count} backed-up records.</p>` : ""}`
                    : `<p style="color:var(--text-muted);">Previous month had 0 records prior to this upload.</p>`
                }
              `
            });
          } catch (err) {
            showToast("Backup load error", err.message, "error");
          }
        });
      });
    }

    // Shift Management events
    if (state.activePage === "shiftManagement") {
      document.getElementById("smEmpSelect")?.addEventListener("change", (e) => {
        state.shiftForm.empId = e.target.value;
        renderCurrentPage();
      });
      document.getElementById("smDate")?.addEventListener("change", (e) => {
        state.shiftForm.date = e.target.value || DATA.TODAY_ISO;
        renderCurrentPage();
      });
      document.querySelectorAll("[data-sm-new-shift]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.shiftForm.newShift = btn.getAttribute("data-sm-new-shift");
          renderCurrentPage();
        });
      });
      document.getElementById("smCustomCombinedInput")?.addEventListener("input", (e) => {
        state.shiftForm.newShift = e.target.value;
        document.querySelectorAll("[data-sm-new-shift]").forEach((b) => {
          b.classList.toggle("selected", b.getAttribute("data-sm-new-shift") === String(e.target.value).trim().toUpperCase());
        });
      });
      document.getElementById("smReason")?.addEventListener("input", (e) => {
        state.shiftForm.reason = e.target.value;
      });
      document.getElementById("smResetBtn")?.addEventListener("click", () => {
        state.shiftForm = { empId: "200042", date: DATA.TODAY_ISO, newShift: "B", reason: "" };
        renderCurrentPage();
      });

      document.getElementById("shiftManagementForm")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const emp = DATA.EMPLOYEES.find((x) => x.id === state.shiftForm.empId);
        const oldShift = getShift(emp.id, state.shiftForm.date);
        const rawInput = document.getElementById("smCustomCombinedInput")?.value ?? state.shiftForm.newShift;
        const parsedNew = DATA.parseShiftAssignment(rawInput);
        if (parsedNew.isBlank || !parsedNew.isValid) {
          showToast("Invalid shift code", parsedNew.error || "Please enter a valid shift or combined code (e.g. A+B).", "warning");
          return;
        }
        const newShift = parsedNew.code;
        state.shiftForm.newShift = newShift;
        const reason = (document.getElementById("smReason")?.value || "").trim();

        if (state.settings.adminPrefs.requireChangeReason && !reason) {
          showToast("Reason required", "Please enter a brief reason for this shift change.", "warning");
          return;
        }

        openModal({
          title: "Confirm Shift Update",
          bodyHtml: `
            <div style="display:flex;flex-direction:column;gap:12px;">
              <div><strong>Employee:</strong> ${esc(emp.name)} (<span class="tabular">${esc(emp.id)}</span>)</div>
              <div><strong>Date:</strong> <span class="tabular">${esc(formatDisplayDate(state.shiftForm.date))}</span></div>
              <div style="display:flex;align-items:center;gap:10px;">
                <strong>Shift Change:</strong> ${shiftBadge(oldShift)} <span>→</span> ${shiftBadge(newShift)}
              </div>
              <div><strong>Reason:</strong> ${esc(reason || "Manual operational override")}</div>
            </div>
          `,
          footerHtml: `
            <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
            <button type="button" class="btn btn-primary" id="confirmShiftUpdateBtn">Confirm Update</button>
          `,
          onMount: () => {
            document.getElementById("confirmShiftUpdateBtn").addEventListener("click", async () => {
              if (SB && SB.isAvailable() && state.adminPasscode) {
                try {
                  await SB.updateSingleShift({
                    employeeId: emp.id,
                    shiftDate: state.shiftForm.date,
                    newShift,
                    reason: reason || "Manual operational override",
                    updatedBy: "Admin",
                    adminPasscode: state.adminPasscode
                  });
                } catch (err) {
                  showToast("Shift update failed", err.message || "Could not save shift update.", "error");
                  return;
                }
              }

              setShift(emp.id, state.shiftForm.date, newShift);
              state.shiftChanges.unshift({
                id: `chg-${Date.now()}`,
                empId: emp.id,
                empName: emp.name,
                date: state.shiftForm.date,
                oldShift,
                newShift,
                reason: reason || "Manual operational override",
                updatedBy: "Admin",
                updatedAt: "Just now"
              });
              state.notifications.unshift({
                id: `n-${Date.now()}`,
                title: "Employee shift updated",
                message: `${emp.name} (${emp.id}) shift for ${state.shiftForm.date} changed from ${oldShift || "Unassigned"} to ${newShift}.`,
                timestamp: "Just now",
                category: "Shift Change",
                unread: true,
                targetPage: "roster"
              });
              state.shiftForm.reason = "";
              closeModal();
              showToast("Shift updated", `${emp.name} assigned to ${newShift === "OFF" ? "OFF" : newShift === "L" ? "Leave (L)" : newShift + " Shift"} on ${state.shiftForm.date}.`, "success");
              renderCurrentPage();
            });
          }
        });
      });
    }

    // Reports events
    if (state.activePage === "reports") {
      document.getElementById("reportsMonthSelect")?.addEventListener("change", (e) => {
        state.reportsMonth = Number(e.target.value);
        renderCurrentPage();
      });
    }

    // Notifications events
    if (state.activePage === "notifications") {
      document.querySelectorAll("[data-notif-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.notifFilter = btn.getAttribute("data-notif-filter");
          renderCurrentPage();
        });
      });
      document.querySelectorAll("[data-mark-notif]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-mark-notif");
          const item = state.notifications.find((n) => String(n.id) === String(id));
          if (item) item.unread = false;
          if (SB && SB.isAvailable() && /^\d+$/.test(String(id))) {
            try { await SB.markNotificationRead(Number(id)); } catch (_) {}
          }
          renderCurrentPage();
        });
      });
      document.getElementById("markAllReadBtn")?.addEventListener("click", async () => {
        state.notifications.forEach((n) => (n.unread = false));
        if (SB && SB.isAvailable()) {
          try { await SB.markNotificationRead(null); } catch (_) {}
        }
        showToast("Notifications cleared", "All notifications marked as read.", "success");
        renderCurrentPage();
      });
    }

    // Settings events
    if (state.activePage === "settings") {
      document.getElementById("settingDefaultEmp")?.addEventListener("change", (e) => {
        state.settings.defaultEmployeeId = e.target.value;
        writeStoredValue(DEFAULT_EMP_STORAGE_KEY, e.target.value);
        const emp = DATA.EMPLOYEES.find((x) => x.id === e.target.value);
        showToast("Default employee updated", `Dashboard "My Shift" now previews ${emp?.name || "selected employee"}.`, "success");
        renderCurrentPage();
      });

      document.getElementById("settingDarkThemeToggle")?.addEventListener("change", (e) => {
        setTheme(e.target.checked ? "dark" : "light");
        renderCurrentPage();
      });

      document.getElementById("adminSettingsForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const plantName = document.getElementById("plantNameInput").value.trim() || state.settings.plant.name;
        const plantCode = document.getElementById("plantCodeInput").value.trim() || state.settings.plant.code;
        const plantLocation = document.getElementById("plantLocationInput").value.trim() || state.settings.plant.location;
        const nextTimings = {
          ...state.settings.shiftTimings,
          A: document.getElementById("timingA").value.trim() || state.settings.shiftTimings.A,
          B: document.getElementById("timingB").value.trim() || state.settings.shiftTimings.B,
          C: document.getElementById("timingC").value.trim() || state.settings.shiftTimings.C,
          G: document.getElementById("timingG").value.trim() || state.settings.shiftTimings.G
        };
        const nextPrefs = {
          ...state.settings.adminPrefs,
          allowSwapRequests: document.getElementById("prefAllowSwap").checked,
          requireChangeReason: document.getElementById("prefReqReason").checked
        };
        const newPass = document.getElementById("adminPasscodeInput")?.value.trim();

        if (SB && SB.isAvailable() && state.adminPasscode) {
          try {
            await SB.updatePlantSettings({
              plantName,
              plantCode,
              plantLocation,
              shiftTimings: nextTimings,
              leaveMeaning: nextTimings.L || "Approved Leave",
              adminPrefs: nextPrefs,
              adminPasscode: state.adminPasscode
            });
            if (newPass && newPass !== state.adminPasscode) {
              await SB.updateAdminPasscode(state.adminPasscode, newPass);
              state.adminPasscode = newPass;
            }
          } catch (err) {
            showToast("Settings save failed", err.message || "Could not update Supabase settings.", "error");
            return;
          }
        }

        state.settings.plant.name = plantName;
        state.settings.plant.code = plantCode;
        state.settings.plant.location = plantLocation;
        state.settings.shiftTimings = nextTimings;
        state.settings.adminPrefs = nextPrefs;
        if (newPass) state.settings.adminPrefs.previewPasscode = newPass;
        showToast("Admin settings saved", "Plant details, shift timings, and passcode synced with Supabase.", "success");
        renderShellChrome();
      });
    }
  }

  /* ------------------------------------------------------------------------
     Navigation, Role Switching & Theme
     ------------------------------------------------------------------------ */
  function navigate(pageId) {
    const target = NAV_ITEMS.find((i) => i.id === pageId);
    if (!target) return;
    if (target.adminOnly && state.role !== "admin") {
      showToast("Admin Preview Required", `${target.label} is an Admin-only view. Switch to Admin in the Dev Role Switcher.`, "warning");
      return;
    }
    state.activePage = pageId;
    closeMobileSidebar();
    closeProfileDropdown();
    renderCurrentPage();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyRoleSwitch(newRole) {
    state.role = newRole;
    if (newRole !== "admin") {
      state.adminPasscode = "";
    }
    const currentItem = NAV_ITEMS.find((i) => i.id === state.activePage);
    if (currentItem && currentItem.adminOnly && newRole !== "admin") {
      state.activePage = "dashboard";
    }
    showToast(
      `Switched to ${newRole === "admin" ? "Admin" : "Employee"} Mode`,
      newRole === "admin" ? "Admin tools unlocked (synced with Supabase)." : "Viewing published schedules only.",
      "info"
    );
    renderCurrentPage();
  }

  function switchRole(newRole) {
    if (newRole !== "admin" && newRole !== "employee") return;
    if (newRole === state.role) return;

    if (newRole === "admin") {
      const expected = state.settings.adminPrefs.previewPasscode || "1234";
      openModal({
        title: "Admin Access",
        bodyHtml: `
          <form id="adminPasscodeForm" style="display:flex;flex-direction:column;gap:14px;">
            <div class="info-banner" style="margin-bottom:0;">
              <i data-lucide="lock"></i>
              <div>
                Enter the Admin password to <strong>edit and add employee data</strong>, upload monthly schedules, update shifts, and manage settings.
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="adminPasscodeEntry">Admin Password</label>
              <input id="adminPasscodeEntry" class="input tabular" type="password" placeholder="Enter password" autocomplete="off" required />
              <div id="adminPasscodeError" style="display:none;font-size:12.5px;color:var(--danger);font-weight:600;margin-top:4px;"></div>
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
          <button type="submit" form="adminPasscodeForm" class="btn btn-primary">
            <i data-lucide="lock"></i> Unlock Admin
          </button>
        `,
        onMount: () => {
          const input = document.getElementById("adminPasscodeEntry");
          const errEl = document.getElementById("adminPasscodeError");
          setTimeout(() => input?.focus(), 40);

          document.getElementById("adminPasscodeForm")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const entered = (input?.value || "").trim();
            try {
              let ok = entered === expected;
              if (SB && SB.isAvailable()) {
                try {
                  ok = await SB.verifyAdminPasscode(entered);
                } catch (rpcErr) {
                  // Offline or transient network error: fall back cleanly to local preview passcode check
                  if (!navigator.onLine || /fetch|network|failed/i.test(String(rpcErr?.message || ""))) {
                    ok = entered === expected;
                  } else {
                    throw rpcErr;
                  }
                }
              }
              if (ok) {
                state.adminPasscode = entered;
                closeModal();
                applyRoleSwitch("admin");
              } else {
                errEl.textContent = "Incorrect admin password. Please try again.";
                errEl.style.display = "block";
                input?.select();
              }
            } catch (err) {
              errEl.textContent = err.message || "Verification failed.";
              errEl.style.display = "block";
            }
          });
        }
      });
      return;
    }

    applyRoleSwitch("employee");
  }

  function setTheme(theme) {
    state.settings.theme = theme === "dark" ? "dark" : "light";
    writeStoredValue(THEME_STORAGE_KEY, state.settings.theme);
    document.documentElement.setAttribute("data-theme", state.settings.theme);
    renderShellChrome();
  }

  function openMobileSidebar() {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebarOverlay").classList.add("open");
  }

  function closeMobileSidebar() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarOverlay").classList.remove("open");
  }

  function closeProfileDropdown() {
    document.getElementById("profileDropdown").classList.remove("open");
    document.getElementById("profileMenuBtn").setAttribute("aria-expanded", "false");
  }

  let realtimeRefreshTimer = null;

  async function syncFromSupabase(silent = true) {
    if (!SB || !SB.isAvailable()) {
      state.realtimeStatus = "offline";
      renderShellChrome();
      return;
    }

    try {
      const payload = await SB.fetchInitialData();

      if (payload.settings) {
        state.settings.plant.name = payload.settings.plant_name || state.settings.plant.name;
        state.settings.plant.code = payload.settings.plant_code || state.settings.plant.code;
        state.settings.plant.location = payload.settings.plant_location || state.settings.plant.location;
        state.settings.plant.cycleType = payload.settings.cycle_type || state.settings.plant.cycleType;
        if (payload.settings.shift_timings) {
          state.settings.shiftTimings = {
            ...state.settings.shiftTimings,
            ...payload.settings.shift_timings
          };
        }
        if (payload.settings.admin_prefs) {
          state.settings.adminPrefs = {
            ...state.settings.adminPrefs,
            ...payload.settings.admin_prefs
          };
        }
      }

      if (Array.isArray(payload.employees) && payload.employees.length > 0) {
        DATA.EMPLOYEES.length = 0;
        payload.employees.forEach((row) => {
          DATA.EMPLOYEES.push({
            sl: row.sl_no,
            id: row.employee_id,
            name: row.name,
            department: row.department,
            designation: row.designation,
            status: row.status,
            phone: row.phone || "",
            email: row.email || "",
            unit: row.unit || "UFM Plant",
            joined: row.joined_date || DATA.TODAY_ISO,
            track: row.track || "rotational",
            patternOffset: row.pattern_offset || 0
          });
        });
      }

      if (Array.isArray(payload.schedules) && payload.schedules.length > 0) {
        const nextRoster = {};
        const nextMonths = new Set();
        payload.schedules.forEach((rec) => {
          if (!nextRoster[rec.employee_id]) nextRoster[rec.employee_id] = {};
          nextRoster[rec.employee_id][rec.shift_date] = rec.shift_code;
          nextMonths.add(String(rec.shift_date).slice(0, 7));
        });
        state.roster = nextRoster;
        state.publishedMonths = nextMonths;
      }

      if (Array.isArray(payload.uploads)) {
        state.uploadHistory = payload.uploads;
      }

      if (Array.isArray(payload.shiftChangeLogs)) {
        state.shiftChanges = payload.shiftChangeLogs.map((l) => ({
          id: l.id,
          empId: l.employee_id,
          empName: l.emp_name,
          date: l.shift_date,
          oldShift: l.old_shift || "—",
          newShift: l.new_shift,
          reason: l.reason || "",
          updatedBy: l.updated_by || "Admin",
          updatedAt: l.created_at ? new Date(l.created_at).toLocaleString() : ""
        }));
      }

      if (Array.isArray(payload.notifications)) {
        state.notifications = payload.notifications.map((n) => ({
          id: n.id,
          title: n.title,
          message: n.message,
          timestamp: n.created_at ? new Date(n.created_at).toLocaleString() : "",
          category: n.category || "Roster",
          unread: Boolean(n.unread),
          targetPage: n.target_page || "roster"
        }));
      }

      renderCurrentPage();
      if (!silent) {
        showToast("Live update received", "Dashboard and roster refreshed from Supabase.", "info");
      }
    } catch (err) {
      console.error("Supabase sync error:", err);
      state.realtimeStatus = "offline";
      renderShellChrome();
    }
  }

  function startRealtimeBridge() {
    if (!SB || !SB.isAvailable()) {
      state.realtimeStatus = "offline";
      renderShellChrome();
      return;
    }

    SB.subscribeRealtime(
      (tableName) => {
        clearTimeout(realtimeRefreshTimer);
        realtimeRefreshTimer = setTimeout(() => {
          const notify = tableName === "schedule_uploads" || tableName === "notifications";
          syncFromSupabase(!notify);
        }, 350);
      },
      (status) => {
        state.realtimeStatus = status === "SUBSCRIBED" ? "SUBSCRIBED" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" ? "offline" : "connecting";
        renderShellChrome();
      }
    );
  }

  /* ------------------------------------------------------------------------
     Global Shell Event Listeners & Initialization
     ------------------------------------------------------------------------ */
  function init() {
    // Delegated clicks for sidebar & mobile nav
    document.getElementById("sidebarNav").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-nav]");
      if (btn) navigate(btn.getAttribute("data-nav"));
    });

    document.getElementById("mobileBottomNav").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-nav]");
      if (btn) {
        navigate(btn.getAttribute("data-nav"));
        return;
      }
      if (e.target.closest("#mobileBottomMoreBtn")) {
        openMobileSidebar();
      }
    });

    // Role switcher buttons in sidebar
    document.querySelectorAll(".sidebar-footer [data-role-switch]").forEach((btn) => {
      btn.addEventListener("click", () => switchRole(btn.getAttribute("data-role-switch")));
    });

    // Mobile drawer open/close
    document.getElementById("mobileMenuBtn").addEventListener("click", openMobileSidebar);
    document.getElementById("sidebarCloseBtn").addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebarOverlay").addEventListener("click", closeMobileSidebar);

    // Topbar actions
    document.getElementById("themeToggleBtn").addEventListener("click", () => {
      setTheme(state.settings.theme === "dark" ? "light" : "dark");
      if (state.activePage === "settings") renderCurrentPage();
    });

    // Profile dropdown
    document.getElementById("profileMenuBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      const panel = document.getElementById("profileDropdown");
      const open = panel.classList.toggle("open");
      e.currentTarget.setAttribute("aria-expanded", String(open));
    });

    document.querySelectorAll("[data-nav-shortcut]").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.getAttribute("data-nav-shortcut")));
    });

    document.getElementById("dropdownRoleToggleBtn").addEventListener("click", () => {
      closeProfileDropdown();
      switchRole(state.role === "admin" ? "employee" : "admin");
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".profile-menu-wrap")) closeProfileDropdown();
    });

    // Modal & Drawer close handlers
    document.getElementById("modalBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "modalBackdrop" || e.target.closest("[data-close-modal]") || e.target.closest("#modalCloseBtn")) {
        closeModal();
      }
    });

    document.getElementById("drawerBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "drawerBackdrop" || e.target.closest("[data-close-drawer]") || e.target.closest("#drawerCloseBtn")) {
        closeDrawer();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal();
        closeDrawer();
        closeProfileDropdown();
        closeMobileSidebar();
      }
    });

    // Initial render + live Supabase hydration & Realtime subscription
    renderCurrentPage();
    syncFromSupabase(true);
    startRealtimeBridge();

    // Auto-sync clock, greeting, active shift members, overnight shift transitions, and IST midnight rollovers
    const getTransitionSignature = (dt) => {
      const me = DATA.EMPLOYEES.find((e) => e.id === state.settings.defaultEmployeeId) || DATA.EMPLOYEES[1];
      const st = me ? DATA.resolveEmployeeShiftState(me.id, dt, getShift, state.settings.shiftTimings) : null;
      const slots = DATA.getActiveShiftsAtTime(dt, state.settings.shiftTimings)
        .map((s) => `${s.code}@${s.rosterDate}`)
        .join(",");
      return `${st ? `${st.rosterDate}|${st.shiftCode}|${st.isOnDuty}|${st.statusLabel}` : ""}|${slots}`;
    };

    let lastKnownTodayIso = DATA.getTodayIso(initialNow);
    let lastShiftTransitionSig = getTransitionSignature(initialNow);

    setInterval(() => {
      const now = new Date();
      const ist = DATA.getIstParts(now);
      const currentTodayIso = ist.isoDate;
      const currentShiftTransitionSig = getTransitionSignature(now);

      // Automatic daily rollover at IST midnight
      if (currentTodayIso !== lastKnownTodayIso) {
        if (state.dashboardDate === lastKnownTodayIso) {
          state.dashboardDate = currentTodayIso;
        }
        if (state.shiftForm.date === lastKnownTodayIso) {
          state.shiftForm.date = currentTodayIso;
        }
        state.rosterMonth = ist.month;
        state.rosterYear = ist.year;
        lastKnownTodayIso = currentTodayIso;
        lastShiftTransitionSig = currentShiftTransitionSig;
        renderCurrentPage();
        return;
      }

      // Automatic transition when any shift window starts or ends (e.g. 6:00 AM end of C Shift, 10:00 PM start)
      if (currentShiftTransitionSig !== lastShiftTransitionSig) {
        lastShiftTransitionSig = currentShiftTransitionSig;
        renderCurrentPage();
        return;
      }

      if (state.activePage !== "dashboard") return;

      const greetEl = document.getElementById("dashboardGreeting");
      if (greetEl) {
        const me = DATA.EMPLOYEES.find((e) => e.id === state.settings.defaultEmployeeId) || DATA.EMPLOYEES[1];
        const h = ist.hour;
        const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
        const expectedText = `${greet}, ${me.name}`;
        if (greetEl.textContent !== expectedText) greetEl.textContent = expectedText;
      }

      const cardEl = document.getElementById("activeMembersCard");
      if (!cardEl) return;
      const timeEl = document.getElementById("activeMembersLiveTime");
      if (timeEl) {
        timeEl.textContent = `${DATA.formatIstTime(now)} IST`;
      }
      const nextCard = PAGES.buildActiveMembersCardInner(
        { state, getShift, setShift, getShiftTiming, getEmployeesForDateByShift },
        now
      );
      if (cardEl.getAttribute("data-active-shift-key") !== nextCard.activeShiftKey) {
        cardEl.setAttribute("data-active-shift-key", nextCard.activeShiftKey);
        cardEl.innerHTML = nextCard.html;
        cardEl.querySelectorAll("[data-open-emp-drawer]").forEach((el) => {
          el.addEventListener("click", () => openEmployeeDrawer(el.getAttribute("data-open-emp-drawer")));
        });
        bindActiveMembersCallEvents();
        refreshIcons();
      }
    }, 1000);
  }

  function bindActiveMembersCallEvents() {
    document.querySelectorAll("[data-call-emp]").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.stopPropagation();
        const emp = DATA.EMPLOYEES.find((x) => x.id === link.getAttribute("data-call-emp"));
        if (emp) {
          showToast(`Calling ${emp.name}`, `Dialing ${emp.phone}`, "info");
        }
      });
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})(window);
