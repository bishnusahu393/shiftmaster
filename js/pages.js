/* ==========================================================================
   SHIFT MASTER — Page Renderers & Interactive Handlers
   ========================================================================== */

(function (global) {
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function initials(name) {
    return String(name || "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join("");
  }

  function shiftBadge(code, large = false, emptyLabel = "Schedule Not Available") {
    if (!code) {
      return `<span class="shift-badge shift-BLANK ${large ? "lg" : ""}">${esc(emptyLabel)}</span>`;
    }
    const raw = String(code).trim();
    if (raw.includes("+")) {
      const dataMod = global.SHIFT_MASTER_DATA;
      const parts = dataMod && typeof dataMod.splitShiftComponents === "function"
        ? dataMod.splitShiftComponents(raw)
        : raw.split("+").map((p) => p.trim().toUpperCase()).filter(Boolean);
      if (parts.length > 1) {
        return `<span class="shift-badge-group">${parts
          .map((p) => shiftBadge(p, large, emptyLabel))
          .join("")}</span>`;
      }
    }
    const label = raw === "OFF" ? "OFF" : raw === "L" ? "L (Leave)" : `${raw} Shift`;
    return `<span class="shift-badge shift-${esc(raw)} ${large ? "lg" : ""}">${esc(label)}</span>`;
  }

  function statusPill(status) {
    const cls = status === "Active" ? "status-active" : status === "On Leave" ? "status-leave" : "status-inactive";
    return `<span class="status-pill ${cls}">${esc(status)}</span>`;
  }

  function formatDisplayDate(iso) {
    const [y, m, d] = String(iso || "").split("-").map(Number);
    if (!y || !m || !d) return "—";
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC"
    });
  }

  function addDaysIso(iso, delta) {
    return global.SHIFT_MASTER_DATA.addDaysIso(iso, delta);
  }

  function getActiveShiftsAtTime(dateObj, shiftTimings) {
    return global.SHIFT_MASTER_DATA.getActiveShiftsAtTime(dateObj, shiftTimings);
  }

  function getLiveRosterIso(now = new Date()) {
    return global.SHIFT_MASTER_DATA.getTodayIso(now);
  }

  function getTimeGreeting(now = new Date()) {
    const h = global.SHIFT_MASTER_DATA.getIstParts(now).hour;
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  }

  function buildActiveMembersCardInner(app, now = new Date()) {
    const { state, getShift, getShiftTiming } = app;
    const { EMPLOYEES, formatIstTime, resolveEmployeeShiftState } = global.SHIFT_MASTER_DATA;

    const liveIso = getLiveRosterIso(now);
    const viewTimeLabel = `${formatIstTime(now)} IST`;
    const activeSlots = getActiveShiftsAtTime(now, state.settings.shiftTimings);
    const activeSlotOrder = new Map();
    activeSlots.forEach((slot, idx) => {
      activeSlotOrder.set(`${slot.code}|${slot.rosterDate}`, idx);
    });

    const activeMembersNow = EMPLOYEES
      .map((emp) => {
        const empState = resolveEmployeeShiftState(emp.id, now, getShift, state.settings.shiftTimings);
        return { emp, empState };
      })
      .filter(({ empState }) => empState.isOnDuty)
      .sort((a, b) => {
        const orderA = activeSlotOrder.get(`${a.empState.shiftCode}|${a.empState.rosterDate}`) ?? 99;
        const orderB = activeSlotOrder.get(`${b.empState.shiftCode}|${b.empState.rosterDate}`) ?? 99;
        return orderA - orderB || (a.emp.sl || 0) - (b.emp.sl || 0);
      });

    const uniqueActiveCodes = [];
    activeSlots.forEach((s) => {
      if (!uniqueActiveCodes.includes(s.code)) uniqueActiveCodes.push(s.code);
    });

    const activeShiftKey = `${liveIso}|${activeSlots.map((s) => `${s.code}@${s.rosterDate}`).join(",")}`;

    return {
      activeShiftKey,
      html: `
        <div class="card-header">
          <div>
            <h3 class="card-title"><i data-lucide="clock" style="width:17px;height:17px;color:var(--success);"></i> Active Members Now</h3>
            <p class="card-subtitle tabular">${activeMembersNow.length} member${activeMembersNow.length === 1 ? "" : "s"} on duty at <strong id="activeMembersLiveTime" style="color:var(--text-primary);">${esc(viewTimeLabel)}</strong> (${uniqueActiveCodes.length ? uniqueActiveCodes.map((c) => c + " Shift").join(" & ") : "No active shift"})</p>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            ${uniqueActiveCodes.map((c) => shiftBadge(c)).join("")}
          </div>
        </div>
        <div class="card-body">
          <div class="colleagues-card-list" style="padding:2px;">
            ${
              activeMembersNow.length
                ? activeMembersNow
                    .map(({ emp: c, empState }) => {
                      const sh = empState.shiftCode;
                      const avatarColor =
                        sh === "A"
                          ? "var(--shift-a-solid)"
                          : sh === "B"
                          ? "var(--shift-b-solid)"
                          : sh === "C"
                          ? "var(--shift-c-solid)"
                          : "var(--shift-g-solid)";
                      const telHref = String(c.phone || "").replace(/[^\d+]/g, "");
                      return `
                        <div class="colleague-row" data-open-emp-drawer="${c.id}">
                          <div class="colleague-left">
                            <span class="avatar sm" style="background:${avatarColor};">${esc(initials(c.name))}</span>
                            <div class="colleague-info">
                              <div class="colleague-name">${esc(c.name)}</div>
                              <div class="colleague-sub tabular">ID: ${esc(c.id)} • ${esc(c.designation)}</div>
                            </div>
                          </div>
                          <div class="colleague-right">
                            <div class="colleague-shift-meta">
                              ${shiftBadge(sh)}
                              <div class="tabular colleague-shift-time">${esc(empState.timing)}${empState.isCombinedShift ? ` • Double (${esc(empState.assignedCode)})` : ""}${empState.isOvernightCarryover ? ` • Roster: ${esc(formatDisplayDate(empState.rosterDate))}` : ""}</div>
                            </div>
                            ${
                              telHref
                                ? `<a href="tel:${esc(telHref)}" class="call-icon-btn sm" data-call-emp="${esc(c.id)}" title="Call ${esc(c.name)} (${esc(c.phone)})" aria-label="Call ${esc(c.name)}">
                                     <i data-lucide="phone"></i>
                                   </a>`
                                : ""
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join("")
                : `<p style="color:var(--text-muted);margin:0;">No active shift members scheduled at this time.</p>`
            }
          </div>
        </div>
      `
    };
  }

  /* ------------------------------------------------------------------------
     1. DASHBOARD PAGE
     ------------------------------------------------------------------------ */
  function renderDashboard(app) {
    const { state, getShift, getShiftTiming, getEmployeesForDateByShift } = app;
    const {
      EMPLOYEES,
      getTodayIso,
      resolveEmployeeShiftState,
      shiftContainsComponent,
      splitShiftComponents,
      formatCombinedTiming
    } = global.SHIFT_MASTER_DATA;

    const now = new Date();
    const todayIso = getTodayIso(now);
    const selectedDate = state.dashboardDate || todayIso;
    const isToday = selectedDate === todayIso;

    const me = EMPLOYEES.find((e) => e.id === state.settings.defaultEmployeeId) || EMPLOYEES[1];
    const myState = resolveEmployeeShiftState(me.id, now, getShift, state.settings.shiftTimings);
    const myTodayShift = myState.shiftCode;
    const crewTargetShift = myState.activeComponent || myTodayShift;

    // Colleagues sharing the active (or scheduled) working component on the active roster date (excluding self)
    const sameShiftToday = myState.isWorkingShift && crewTargetShift
      ? EMPLOYEES.filter((e) => e.id !== me.id && shiftContainsComponent(getShift(e.id, myState.rosterDate), crewTargetShift))
      : [];
    const activeCard = buildActiveMembersCardInner(app, now);

    const restNotice =
      myTodayShift === "L"
        ? {
            icon: "calendar-off",
            title: "Approved Leave",
            text: `You are on approved leave for ${formatDisplayDate(myState.rosterDate)}. No working shift crew is assigned.`
          }
        : myTodayShift === "OFF"
          ? {
              icon: "coffee",
              title: "Weekly Off",
              text: `Rest day (${formatDisplayDate(myState.rosterDate)}) — you are off duty with no active shift crew scheduled.`
            }
          : {
              icon: "calendar-clock",
              title: "Schedule Not Available",
              text: `No shift schedule has been published for ${formatDisplayDate(myState.rosterDate)}.`
            };

    const statusBadgeClass = myState.isOnDuty
      ? "status-on-duty"
      : myState.isMissing
        ? "status-missing"
        : myState.isWorkingShift
          ? "status-upcoming"
          : "status-rest";

    // Manpower counts for selectedDate (uses live night-shift continuity when viewing Today)
    const shiftOrder = [
      { code: "A", title: "A Shift", sub: getShiftTiming("A") },
      { code: "B", title: "B Shift", sub: getShiftTiming("B") },
      { code: "C", title: "C Shift", sub: getShiftTiming("C") },
      { code: "G", title: "General Shift", sub: getShiftTiming("G") },
      { code: "OFF", title: "OFF", sub: "Rest / Weekly Off" },
      { code: "L", title: "Leave", sub: getShiftTiming("L") }
    ];

    const scheduledHeadcount = EMPLOYEES.filter((emp) => {
      const sh = isToday
        ? resolveEmployeeShiftState(emp.id, now, getShift, state.settings.shiftTimings).shiftCode
        : getShift(emp.id, selectedDate);
      return Boolean(sh);
    }).length;

    const manpowerCardsHtml = shiftOrder
      .map((s) => {
        const emps = getEmployeesForDateByShift(selectedDate, s.code, isToday ? now : null);
        return `
          <button type="button" class="manpower-card card-${s.code}" data-open-shift-modal="${s.code}">
            <div class="manpower-top">
              <span class="manpower-title">${esc(s.title)}</span>
              <span class="shift-badge shift-${s.code}">${esc(s.code)}</span>
            </div>
            <div class="manpower-count tabular">${emps.length}</div>
            <div class="manpower-timing">${esc(s.sub)}</div>
            <div class="manpower-action">
              <span>View employees</span>
              <i data-lucide="arrow-right" style="width:14px;height:14px;"></i>
            </div>
          </button>
        `;
      })
      .join("");

    // Daily Schedule Table rows (filtered by search & shift component membership)
    const q = state.dashboardSearch.trim().toLowerCase();
    const sf = state.dashboardShiftFilter;
    const dailyRows = EMPLOYEES.map((emp) => {
      const empState = isToday
        ? resolveEmployeeShiftState(emp.id, now, getShift, state.settings.shiftTimings)
        : null;
      const sh = empState
        ? (empState.isOvernightCarryover ? empState.shiftCode : empState.assignedCode)
        : getShift(emp.id, selectedDate);
      const effectiveComps = splitShiftComponents(sh);
      return { emp, empState, sh, effectiveComps };
    }).filter(({ emp, effectiveComps }) => {
      if (sf !== "ALL" && !effectiveComps.includes(sf)) return false;
      if (q && !emp.name.toLowerCase().includes(q) && !emp.id.includes(q) && !emp.department.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const dailyTableHtml = dailyRows.length
      ? dailyRows
          .map(({ emp, empState, sh }) => {
            const rosterTag = empState && empState.isOvernightCarryover
              ? `<span class="tabular" style="display:block;font-size:11px;color:var(--text-muted);margin-top:3px;">Roster: ${esc(formatDisplayDate(empState.rosterDate))}</span>`
              : empState && empState.isCombinedShift && empState.isOnDuty
                ? `<span class="tabular" style="display:block;font-size:11px;color:var(--primary);margin-top:3px;">Active Now: ${esc(empState.shiftName)}</span>`
                : "";
            const timingText = sh
              ? (sh.includes("+") ? formatCombinedTiming(sh, state.settings.shiftTimings) : getShiftTiming(sh))
              : "Schedule Not Available";
            return `
              <tr data-open-emp-drawer="${emp.id}" style="cursor:pointer;">
                <td data-label="Employee ID" class="tabular" style="font-weight:600;color:var(--text-secondary);">${esc(emp.id)}</td>
                <td data-label="Employee Name" class="cell-primary">
                  <div style="display:flex;align-items:center;gap:10px;">
                    <span class="avatar sm">${esc(initials(emp.name))}</span>
                    <span style="font-weight:600;">${esc(emp.name)}</span>
                  </div>
                </td>
                <td data-label="Department">${esc(emp.department)}</td>
                <td data-label="Designation" style="color:var(--text-secondary);">${esc(emp.designation)}</td>
                <td data-label="Shift">${shiftBadge(sh)}${rosterTag}</td>
                <td data-label="Timing" class="tabular" style="color:var(--text-secondary);font-size:12.5px;">${esc(timingText)}</td>
                <td data-label="Status">${statusPill(emp.status)}</td>
              </tr>
            `;
          })
          .join("")
      : `<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--text-muted);">No employees match the current filter.</td></tr>`;

    return `
      <div class="page-view">
        <!-- Greeting Banner -->
        <div class="hero-greeting">
          <div>
            <h2 id="dashboardGreeting">${esc(getTimeGreeting(now))}, ${esc(me.name)}</h2>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-nav="roster">
              <i data-lucide="calendar-days"></i> Open Monthly Roster
            </button>
            ${
              state.role === "admin"
                ? `<button type="button" class="btn btn-primary btn-sm" data-nav="shiftManagement">
                     <i data-lucide="sliders-horizontal"></i> Update Shift
                   </button>`
                : ""
            }
          </div>
        </div>

        <!-- My Shift Today + Active Members Now -->
        <div class="dashboard-top-grid">
          <section class="my-shift-card" aria-label="My Shift Today">
            <div class="my-shift-header">
              <div class="my-shift-header-info">
                <div class="my-shift-eyebrow-row">
                  <span class="my-shift-eyebrow">${myState.isOnDuty ? "Currently Working" : "My Shift Today"}</span>
                  ${myState.isCombinedShift ? `<span class="my-shift-type-pill">${esc(myState.shiftTypeLabel)}</span>` : ""}
                  <span class="my-shift-status-pill ${statusBadgeClass}">${esc(myState.statusLabel)}</span>
                </div>
                <h3 class="my-shift-emp-name">${esc(me.name)} <span class="my-shift-emp-code tabular">(${esc(me.id)})</span></h3>
                <p class="my-shift-emp-meta">${esc(me.designation)} • ${esc(me.department)}</p>
              </div>
              <div class="my-shift-big-badge">
                ${shiftBadge(myState.isOvernightCarryover ? myTodayShift : (myState.assignedCode || myTodayShift), true)}
                <div class="my-shift-badge-details">
                  <span class="my-shift-timing-text tabular">${esc(myState.timing)}</span>
                  ${
                    myState.isWorkingShift
                      ? `<span class="my-shift-start-end tabular">Start: ${esc(myState.startTime)} • End: ${esc(myState.endTime)}</span>`
                      : ""
                  }
                  <span class="my-shift-date-text tabular">Roster Date: ${esc(formatDisplayDate(myState.rosterDate))}</span>
                </div>
              </div>
            </div>

            ${
              myState.isCombinedShift
                ? `
                  <div class="my-shift-double-bar">
                    <div class="my-shift-double-item">
                      <span class="shift-metric-label">Assigned Shifts</span>
                      <strong class="tabular">${esc(myState.assignedComponents.join(" + "))}</strong>
                    </div>
                    <div class="my-shift-double-item">
                      <span class="shift-metric-label">Shift Type</span>
                      <strong>${esc(myState.shiftTypeLabel)}</strong>
                    </div>
                    <div class="my-shift-double-item">
                      <span class="shift-metric-label">Total Assigned Shifts</span>
                      <strong class="tabular">${myState.totalAssignedShifts}</strong>
                    </div>
                    <div class="my-shift-double-item">
                      <span class="shift-metric-label">${myState.isOnDuty ? "Active Component" : "Next Component"}</span>
                      <strong>${esc(myState.isOnDuty ? myState.shiftName : (myState.nextTodayComponent ? `${myState.nextTodayComponent.name} (${myState.nextTodayComponent.startTime})` : "All Completed"))}</strong>
                    </div>
                  </div>
                `
                : ""
            }

            ${
              myState.isWorkingShift
                ? `
                  <div class="my-shift-colleagues-box">
                    <div class="my-shift-colleagues-head">
                      <span class="shift-metric-label" style="margin:0;">Working With You${crewTargetShift ? ` — ${esc(crewTargetShift)} Shift` : ""} (${sameShiftToday.length})</span>
                      <button type="button" class="btn btn-sm my-shift-view-all-btn" data-open-shift-modal="${esc(crewTargetShift)}" data-open-shift-date="${esc(myState.rosterDate)}">
                        View All
                      </button>
                    </div>
                    <div class="my-shift-colleagues-chips">
                      ${
                        sameShiftToday.length
                          ? sameShiftToday
                              .map(
                                (c) => `
                                  <button type="button" class="my-shift-colleague-chip" data-open-emp-drawer="${esc(c.id)}" title="${esc(c.name)} (${esc(c.id)}) — ${esc(c.designation)}">
                                    <span class="avatar sm" style="width:24px;height:24px;font-size:10px;border-radius:6px;">${esc(initials(c.name))}</span>
                                    <span class="my-shift-chip-name">${esc(c.name)}</span>
                                    <span class="tabular" style="color:#93c5fd;font-size:11px;flex-shrink:0;">(${esc(c.id)})</span>
                                  </button>
                                `
                              )
                              .join("")
                          : `<span style="font-size:12.5px;color:#cbd5e1;">No other colleagues scheduled in ${esc(crewTargetShift)} Shift on ${esc(formatDisplayDate(myState.rosterDate))}.</span>`
                      }
                    </div>
                  </div>
                `
                : `
                  <div class="my-shift-rest-box ${myState.isMissing ? "is-missing" : ""}">
                    <div class="my-shift-rest-icon">
                      <i data-lucide="${esc(restNotice.icon)}"></i>
                    </div>
                    <div class="my-shift-rest-copy">
                      <div class="my-shift-rest-title">${esc(restNotice.title)}</div>
                      <div class="my-shift-rest-text">${esc(restNotice.text)}</div>
                    </div>
                  </div>
                `
            }

            <div class="my-shift-footer">
              <div class="my-shift-tomorrow-meta">
                <div class="shift-metric-label" style="margin-bottom:2px;">Next Scheduled Shift</div>
                <div class="tabular" style="font-size:12.5px;color:#cbd5e1;">${esc(formatDisplayDate(myState.nextShiftDate))}</div>
              </div>
              <div class="my-shift-tomorrow-value">
                ${shiftBadge(myState.nextShiftCode)}
                <span class="tabular" style="font-size:13px;font-weight:600;color:#ffffff;">${esc(myState.nextShiftTiming)}</span>
              </div>
            </div>
          </section>

          <!-- Active Members at This View Time Card -->
          <section id="activeMembersCard" class="card" data-active-shift-key="${esc(activeCard.activeShiftKey)}" aria-label="Active Members at Current View Time">
            ${activeCard.html}
          </section>
        </div>

        <!-- Today's Manpower + Date Navigation -->
        <div class="section-bar">
          <div>
            <h3>${isToday ? "Today's Manpower" : "Daily Manpower"} <span style="font-weight:500;color:var(--text-muted);font-size:13.5px;">— ${esc(formatDisplayDate(selectedDate))} (${scheduledHeadcount}/${EMPLOYEES.length} employees)</span></h3>
          </div>
          <div class="date-nav-group" role="group" aria-label="Date navigation">
            <button type="button" class="btn btn-ghost btn-sm" id="dashPrevDayBtn">
              <i data-lucide="chevron-left"></i> Previous Day
            </button>
            <button type="button" class="btn ${isToday ? "btn-primary" : "btn-secondary"} btn-sm" id="dashTodayBtn">
              Today
            </button>
            <button type="button" class="btn btn-ghost btn-sm" id="dashNextDayBtn">
              Next Day <i data-lucide="chevron-right"></i>
            </button>
          </div>
        </div>

        <div class="manpower-grid">
          ${manpowerCardsHtml}
        </div>

        <!-- Daily Schedule Table -->
        <section class="card">
          <div class="filter-toolbar">
            <div>
              <h3 class="card-title">Daily Schedule — <span class="tabular">${esc(formatDisplayDate(selectedDate))}</span></h3>
              <p class="card-subtitle">Showing ${dailyRows.length} of ${EMPLOYEES.length} sample employees • Click any row for profile details</p>
            </div>
            <div class="filter-controls">
              <div class="input-icon-wrap" style="width:230px;">
                <i data-lucide="search"></i>
                <input id="dashSearchInput" class="input" type="search" placeholder="Search name, ID, dept..." value="${esc(state.dashboardSearch)}" />
              </div>
              <select id="dashShiftSelect" class="select" style="width:155px;" aria-label="Filter daily schedule by shift">
                <option value="ALL" ${sf === "ALL" ? "selected" : ""}>All Shifts</option>
                <option value="A" ${sf === "A" ? "selected" : ""}>A Shift (Blue)</option>
                <option value="B" ${sf === "B" ? "selected" : ""}>B Shift (Amber)</option>
                <option value="C" ${sf === "C" ? "selected" : ""}>C Shift (Green)</option>
                <option value="G" ${sf === "G" ? "selected" : ""}>G Shift (Grey)</option>
                <option value="OFF" ${sf === "OFF" ? "selected" : ""}>OFF (Orange)</option>
                <option value="L" ${sf === "L" ? "selected" : ""}>Leave (L)</option>
              </select>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table responsive-cards-table">
              <thead>
                <tr>
                  <th>Employee ID</th>
                  <th>Employee Name</th>
                  <th>Department</th>
                  <th>Designation</th>
                  <th>Shift</th>
                  <th>Timing</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${dailyTableHtml}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     2. MONTHLY ROSTER PAGE (Excel-like Grid)
     ------------------------------------------------------------------------ */
  function renderRoster(app) {
    const { state, getShift } = app;
    const { EMPLOYEES, daysInMonth, toIso, getTodayIso, shiftContainsComponent } = global.SHIFT_MASTER_DATA;
    const todayIso = getTodayIso();

    const year = state.rosterYear;
    const month = state.rosterMonth; // 1-12
    const totalDays = daysInMonth(year, month);
    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];
    const dowLabels = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

    const q = state.rosterSearch.trim().toLowerCase();
    const sf = state.rosterShiftFilter;

    const filteredEmployees = EMPLOYEES.filter((emp) => {
      if (q && !emp.name.toLowerCase().includes(q) && !emp.id.includes(q) && !emp.department.toLowerCase().includes(q) && !emp.designation.toLowerCase().includes(q)) {
        return false;
      }
      if (sf !== "ALL") {
        // Keep employees who have at least one occurrence of this shift component in the selected month
        let hasShift = false;
        for (let d = 1; d <= totalDays; d++) {
          if (shiftContainsComponent(getShift(emp.id, toIso(year, month, d)), sf)) {
            hasShift = true;
            break;
          }
        }
        return hasShift;
      }
      return true;
    });

    const dayHeadersHtml = Array.from({ length: totalDays }, (_, i) => {
      const d = i + 1;
      const iso = toIso(year, month, d);
      const dt = new Date(Date.UTC(year, month - 1, d));
      const dow = dt.getUTCDay();
      const isWeekend = dow === 0 || dow === 6;
      const isToday = iso === todayIso;
      return `
        <th class="roster-day-th ${isWeekend ? "is-weekend" : ""} ${isToday ? "is-today" : ""}" title="${esc(iso)}">
          <span class="roster-day-num tabular">${d}</span>
          <span class="roster-day-dow">${dowLabels[dow]}</span>
        </th>
      `;
    }).join("");

    const bodyRowsHtml = filteredEmployees.length
      ? filteredEmployees
          .map((emp) => {
            const cells = Array.from({ length: totalDays }, (_, i) => {
              const d = i + 1;
              const iso = toIso(year, month, d);
              const sh = getShift(emp.id, iso);
              const isCombined = Boolean(sh && sh.includes("+"));
              const cellCls = !sh ? "cell-BLANK" : isCombined ? "cell-COMBINED" : `cell-${sh}`;
              const cellText = sh || "—";
              const dimmed = sf !== "ALL" && !shiftContainsComponent(sh, sf) ? "dimmed" : "";
              const isTodayCol = iso === todayIso ? "is-today-col" : "";
              return `
                <td class="roster-cell ${cellCls} ${dimmed} ${isTodayCol}" data-roster-emp="${emp.id}" data-roster-date="${iso}" title="${esc(emp.name)} • ${iso}: ${sh || "Unassigned"}">
                  <div class="roster-cell-inner">${esc(cellText)}</div>
                </td>
              `;
            }).join("");

            return `
              <tr>
                <td class="col-id tabular">${esc(emp.id)}</td>
                <td class="col-name">
                  <button type="button" class="roster-emp-btn" data-roster-emp-summary="${emp.id}">
                    <span class="roster-emp-name">${esc(emp.sl)}. ${esc(emp.name)}</span>
                    <span class="roster-emp-dept">${esc(emp.designation)}</span>
                  </button>
                </td>
                ${cells}
              </tr>
            `;
          })
          .join("")
      : `<tr><td colspan="${totalDays + 2}" style="padding:32px;text-align:center;color:var(--text-muted);">No employees found for the selected search/filter.</td></tr>`;

    return `
      <div class="page-view">
        <section class="card">
          <div class="filter-toolbar">
            <div>
              <h3 class="card-title">
                <i data-lucide="table" style="width:18px;height:18px;color:var(--primary);"></i>
                Monthly Shift Roster — ${monthNames[month - 1]} ${year}
              </h3>
              <p class="card-subtitle">Sticky employee columns • Scroll horizontally for Dates 1–${totalDays} • Click any employee or cell for details</p>
            </div>
            <div class="roster-legend">
              ${shiftBadge("A")}
              ${shiftBadge("B")}
              ${shiftBadge("C")}
              ${shiftBadge("G")}
              ${shiftBadge("OFF")}
              ${shiftBadge("L")}
            </div>
          </div>

          <div class="filter-toolbar" style="background:var(--bg-subtle);">
            <div class="filter-controls">
              <select id="rosterMonthSelect" class="select" style="width:145px;" aria-label="Select month">
                ${monthNames
                  .map((mName, idx) => `<option value="${idx + 1}" ${month === idx + 1 ? "selected" : ""}>${mName}</option>`)
                  .join("")}
              </select>
              <select id="rosterYearSelect" class="select" style="width:105px;" aria-label="Select year">
                ${[2025, 2026, 2027]
                  .map((yr) => `<option value="${yr}" ${year === yr ? "selected" : ""}>${yr}</option>`)
                  .join("")}
              </select>
              <div class="input-icon-wrap" style="width:220px;">
                <i data-lucide="search"></i>
                <input id="rosterSearchInput" class="input" type="search" placeholder="Search employee or ID..." value="${esc(state.rosterSearch)}" />
              </div>
              <select id="rosterShiftSelect" class="select" style="width:165px;" aria-label="Filter by shift">
                <option value="ALL" ${sf === "ALL" ? "selected" : ""}>Highlight: All Shifts</option>
                <option value="A" ${sf === "A" ? "selected" : ""}>Filter: A Shift</option>
                <option value="B" ${sf === "B" ? "selected" : ""}>Filter: B Shift</option>
                <option value="C" ${sf === "C" ? "selected" : ""}>Filter: C Shift</option>
                <option value="G" ${sf === "G" ? "selected" : ""}>Filter: G Shift</option>
                <option value="OFF" ${sf === "OFF" ? "selected" : ""}>Filter: OFF</option>
                <option value="L" ${sf === "L" ? "selected" : ""}>Filter: Leave (L)</option>
              </select>
            </div>
            <div style="font-size:12.5px;color:var(--text-muted);">
              Showing <strong>${filteredEmployees.length}</strong> of ${EMPLOYEES.length} employees
            </div>
          </div>

          <div class="roster-scroll">
            <table class="roster-table">
              <thead>
                <tr>
                  <th class="col-id">ID</th>
                  <th class="col-name">Employee</th>
                  ${dayHeadersHtml}
                </tr>
              </thead>
              <tbody>
                ${bodyRowsHtml}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     3. EMPLOYEE DIRECTORY PAGE
     ------------------------------------------------------------------------ */
  function renderEmployees(app) {
    const { state, getShift } = app;
    const { EMPLOYEES, resolveEmployeeShiftState } = global.SHIFT_MASTER_DATA;
    const now = new Date();

    const q = state.empSearch.trim().toLowerCase();

    const filtered = EMPLOYEES.filter((e) => {
      if (q && !e.name.toLowerCase().includes(q) && !e.id.includes(q) && !e.designation.toLowerCase().includes(q) && !String(e.phone || "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const rowsHtml = filtered.length
      ? filtered
          .map((e) => {
            const empState = resolveEmployeeShiftState(e.id, now, getShift, state.settings.shiftTimings);
            const displayShift = empState.isOvernightCarryover ? empState.shiftCode : empState.assignedCode;
            const telHref = String(e.phone || "").replace(/[^\d+]/g, "");
            const statusNotes = [];
            if (empState.isCombinedShift && !empState.isOvernightCarryover) {
              statusNotes.push(empState.isOnDuty ? `Active: ${empState.shiftName}` : empState.statusLabel);
            }
            if (empState.isOvernightCarryover) {
              statusNotes.push(`On Duty (Roster: ${formatDisplayDate(empState.rosterDate)})`);
            }
            const overnightNote = statusNotes.length
              ? `<span class="tabular" style="display:block;font-size:11px;color:var(--text-muted);margin-top:3px;">${esc(statusNotes.join(" • "))}</span>`
              : "";
            return `
              <tr>
                <td data-label="Employee ID" class="tabular" style="font-weight:600;color:var(--text-secondary);">${esc(e.id)}</td>
                <td data-label="Employee Name" class="cell-primary">
                  <div style="display:flex;align-items:center;gap:10px;">
                    <span class="avatar sm">${esc(initials(e.name))}</span>
                    <span style="font-weight:600;">${esc(e.name)}</span>
                  </div>
                </td>
                <td data-label="Department">${esc(e.department)}</td>
                <td data-label="Designation" style="color:var(--text-secondary);font-weight:500;">${esc(e.designation)}</td>
                <td data-label="Phone">
                  ${
                    telHref
                      ? `<div class="phone-cell-wrap">
                           <span class="phone-num-text tabular">${esc(e.phone)}</span>
                           <a href="tel:${esc(telHref)}" class="call-icon-btn sm" data-call-emp="${esc(e.id)}" title="Call ${esc(e.name)} (${esc(e.phone)})" aria-label="Call ${esc(e.name)}">
                             <i data-lucide="phone"></i>
                           </a>
                         </div>`
                      : `<span style="color:var(--text-muted);">—</span>`
                  }
                </td>
                <td data-label="Current Shift">${shiftBadge(displayShift)}${overnightNote}</td>
                <td data-label="Actions" class="cell-actions" style="text-align:right;white-space:nowrap;">
                  ${
                    state.role === "admin"
                      ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-emp="${e.id}" style="margin-right:6px;">
                           <i data-lucide="pencil"></i> Edit
                         </button>`
                      : ""
                  }
                  <button type="button" class="btn btn-secondary btn-sm" data-open-emp-drawer="${e.id}">
                    View Profile
                  </button>
                </td>
              </tr>
            `;
          })
          .join("")
      : `<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">No employees match your search criteria.</td></tr>`;

    return `
      <div class="page-view">
        <section class="card">
          <div class="filter-toolbar">
            <div>
              <h3 class="card-title"><i data-lucide="users" style="width:18px;height:18px;color:var(--primary);"></i> Employee Directory</h3>
              <p class="card-subtitle">${EMPLOYEES.length} personnel in UFM Mechanical</p>
            </div>
            <div class="filter-controls">
              <div class="input-icon-wrap" style="width:240px;">
                <i data-lucide="search"></i>
                <input id="empSearchInput" class="input" type="search" placeholder="Search name, ID, designation, phone..." value="${esc(state.empSearch)}" />
              </div>
              ${
                state.role === "admin"
                  ? `<button type="button" class="btn btn-primary" id="addEmployeeBtn">
                       <i data-lucide="user-plus"></i> Add Employee
                     </button>`
                  : ""
              }
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table responsive-cards-table">
              <thead>
                <tr>
                  <th>Employee ID</th>
                  <th>Employee Name</th>
                  <th>Department</th>
                  <th>Designation</th>
                  <th>Phone</th>
                  <th>Current Shift</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     4. UPLOAD SCHEDULE PAGE (Smart Monthly Shift Schedule Upload — Admin Only)
     ------------------------------------------------------------------------ */
  function renderUpload(app) {
    const { state } = app;
    const upload = state.uploadPreview;
    const mode = state.uploadInputMode || "file";
    const monthNames = global.SHIFT_PARSER ? global.SHIFT_PARSER.MONTH_NAMES : [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];

    const selMonth = upload ? upload.targetMonth : (state.uploadTargetMonth || 12);
    const selYear = upload ? upload.targetYear : (state.uploadTargetYear || 2026);
    const validDaysInTarget = global.SHIFT_PARSER
      ? global.SHIFT_PARSER.daysInMonth(selYear, selMonth)
      : 31;

    const leaveRequired = Boolean(upload && upload.stats.hasLeaveCodes);
    const leaveConfirmed = !leaveRequired || Boolean(state.uploadLeaveConfirmed);
    const canPublish = Boolean(
      upload &&
      !upload.hasBlockingErrors &&
      leaveConfirmed &&
      upload.normalizedRecords.length > 0 &&
      !state.uploadPublishing
    );

    const dayHeadersHtml = upload
      ? Array.from({ length: upload.validDayCount }, (_, i) => {
          const d = i + 1;
          const dt = new Date(Date.UTC(upload.targetYear, upload.targetMonth - 1, d));
          const dow = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"][dt.getUTCDay()];
          const isWeekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
          return `
            <th class="roster-day-th ${isWeekend ? "is-weekend" : ""}">
              <span class="roster-day-num tabular">${d}</span>
              <span class="roster-day-dow">${dow}</span>
            </th>
          `;
        }).join("")
      : "";

    const previewRowsHtml = upload
      ? upload.rows
          .map((r, rIdx) => {
            const cells = Array.from({ length: upload.validDayCount }, (_, i) => {
              const d = i + 1;
              const cell = r.days[d] || { code: "", status: "blank" };
              let cls = "cell-BLANK";
              let text = "—";
              let title = `${r.empName} • Day ${d}: Unassigned (blank)`;

              if (cell.status === "valid") {
                cls = cell.isCombined ? "cell-COMBINED" : `cell-${cell.code}`;
                text = cell.code;
                title = `${r.empName} • Day ${d}: ${cell.code}${cell.isCombined ? " (Double Shift)" : ""}`;
              } else if (cell.status === "invalid" || cell.status === "out_of_month") {
                cls = "cell-invalid";
                text = cell.code;
                title = cell.error || `Invalid entry: ${cell.code}`;
              }

              return `
                <td class="roster-cell ${cls}" data-upload-cell-row="${rIdx}" data-upload-cell-day="${d}" title="${esc(title)}">
                  <div class="roster-cell-inner">${esc(text)}</div>
                </td>
              `;
            }).join("");

            return `
              <tr class="${r.status === "error" ? "roster-row-error" : ""}">
                <td class="col-id tabular">
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span>${esc(r.empId || "—")}</span>
                    ${!r.isMatched ? `<span title="Unmatched Employee ID" style="color:var(--danger);font-weight:800;">!</span>` : ""}
                  </div>
                </td>
                <td class="col-name">
                  <div class="roster-emp-name" style="color:${r.isMatched ? "var(--text-primary)" : "var(--danger)"};">${esc(r.empName)}</div>
                  <div class="roster-emp-dept">${esc(r.errors.length ? r.errors[0] : r.designation)}</div>
                </td>
                ${cells}
              </tr>
            `;
          })
          .join("")
      : "";

    const historyRowsHtml = (state.uploadHistory || []).length
      ? state.uploadHistory
          .map((h) => {
            const mLabel = `${monthNames[(h.target_month || 1) - 1]} ${h.target_year}`;
            const dtStr = h.uploaded_at
              ? new Date(h.uploaded_at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })
              : "—";
            const statusCls = h.status === "Published" ? "status-active" : h.status === "Rolled Back" ? "status-leave" : "status-inactive";
            const prevCount = h.summary?.previous_backup_records ?? 0;

            return `
              <tr>
                <td data-label="Month & Source" class="cell-primary">
                  <div style="min-width:0;">
                    <div style="font-weight:700;">${esc(mLabel)}</div>
                    <div style="font-size:11.5px;color:var(--text-muted);overflow-wrap:anywhere;">${esc(h.file_name)} (${esc(h.source_type)})</div>
                  </div>
                </td>
                <td data-label="Uploaded By">${esc(h.uploaded_by)}</td>
                <td data-label="Date & Time" class="tabular" style="font-size:12.5px;color:var(--text-secondary);">${esc(dtStr)}</td>
                <td data-label="Employees" class="tabular" style="font-weight:600;">${h.employee_count}</td>
                <td data-label="Inserted / Updated" class="tabular">
                  <span style="color:var(--success);font-weight:700;">+${h.records_inserted}</span> /
                  <span style="color:var(--primary);font-weight:700;">↻${h.records_updated}</span>
                </td>
                <td data-label="Previous Backup">
                  ${
                    h.backup_id
                      ? `<button type="button" class="btn btn-secondary btn-sm" data-view-backup="${h.backup_id}">
                           <i data-lucide="history"></i> Backup (${prevCount} rows)
                         </button>`
                      : `<span style="color:var(--text-muted);font-size:12px;">No backup</span>`
                  }
                </td>
                <td data-label="Status"><span class="status-pill ${statusCls}">${esc(h.status)}</span></td>
              </tr>
            `;
          })
          .join("")
      : `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--text-muted);">No upload history recorded yet.</td></tr>`;

    return `
      <div class="page-view">
        <div class="upload-grid">
          <!-- Left: File Dropzone or Paste Table -->
          <section class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title"><i data-lucide="upload-cloud" style="width:18px;height:18px;color:var(--primary);"></i> Smart Monthly Schedule Upload</h3>
                <p class="card-subtitle">Upload Excel (.xlsx, .xls), CSV (.csv), or paste your plant roster table directly</p>
              </div>
              <div class="upload-mode-tabs" role="tablist">
                <button type="button" class="upload-mode-tab ${mode === "file" ? "active" : ""}" data-upload-mode="file">
                  <i data-lucide="file-spreadsheet" style="width:15px;height:15px;"></i> Excel / CSV
                </button>
                <button type="button" class="upload-mode-tab ${mode === "paste" ? "active" : ""}" data-upload-mode="paste">
                  <i data-lucide="clipboard-paste" style="width:15px;height:15px;"></i> Paste Table
                </button>
              </div>
            </div>
            <div class="card-body">
              <!-- Target Month & Year Controls -->
              <div class="upload-controls-bar">
                <div class="upload-month-year-group">
                  <div class="form-group">
                    <label class="form-label" for="uploadMonthSelect">Schedule Month</label>
                    <select id="uploadMonthSelect" class="select">
                      ${monthNames.map((m, i) => `<option value="${i + 1}" ${selMonth === i + 1 ? "selected" : ""}>${m}</option>`).join("")}
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="uploadYearSelect">Year</label>
                    <select id="uploadYearSelect" class="select tabular">
                      ${[2025, 2026, 2027, 2028].map((y) => `<option value="${y}" ${selYear === y ? "selected" : ""}>${y}</option>`).join("")}
                    </select>
                  </div>
                  <div class="upload-days-pill-wrap">
                    <span class="shift-badge shift-A tabular">${validDaysInTarget} days in ${monthNames[selMonth - 1]} ${selYear}</span>
                  </div>
                </div>
                <div class="upload-sample-actions">
                  <button type="button" class="btn btn-secondary btn-sm" id="loadSampleFileBtn">
                    <i data-lucide="sparkles"></i> Load Sample Sheet
                  </button>
                  <button type="button" class="btn btn-secondary btn-sm" id="downloadTemplateBtn">
                    <i data-lucide="download"></i> CSV Template
                  </button>
                </div>
              </div>

              ${
                mode === "file"
                  ? `
                    <div id="uploadDropzone" class="dropzone" tabindex="0" role="button" aria-label="Drag and drop Excel or CSV file here">
                      <div class="dropzone-icon">
                        <i data-lucide="file-spreadsheet" style="width:26px;height:26px;"></i>
                      </div>
                      <h4 style="margin:0 0 6px;font-size:15.5px;">Drag &amp; drop Excel or CSV schedule here</h4>
                      <p style="margin:0 0 16px;color:var(--text-muted);font-size:13px;">Automatically skips title, weekday, and total rows • Matches Emp ID against Supabase</p>
                      <button type="button" class="btn btn-primary" id="browseFileBtn">
                        <i data-lucide="folder-open"></i> Select Excel / CSV File
                      </button>
                      <input id="hiddenFileInput" type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" style="display:none;" />
                    </div>
                  `
                  : `
                    <div class="form-group">
                      <label class="form-label" for="pasteScheduleInput">Paste Tabular Data (Copy &amp; Paste Directly from Excel / Sheets / CSV)</label>
                      <textarea id="pasteScheduleInput" class="paste-textarea" wrap="off" spellcheck="false" placeholder="Example (paste straight from Excel):&#10;DECEMBER&#9;&#9;&#9;1&#9;2&#9;3&#9;...&#9;31&#10;SL NO&#9;Emp Name&#9;Emp ID&#9;Tue&#9;Wed&#9;Thu&#9;...&#9;Thu&#10;1&#9;Bishnu Sahu&#9;200042&#9;A&#9;A&#9;C&#9;...&#9;C">${esc(state.uploadPasteText || "")}</textarea>
                    </div>
                    <div class="paste-actions-bar">
                      <span class="paste-helper-note">Paste directly from Excel (Month + 1–31, SL NO / Emp Name / Emp ID + Weekdays). Blank cells stay unassigned.</span>
                      <div class="paste-action-buttons">
                        ${
                          state.uploadPasteText
                            ? `<button type="button" class="btn btn-ghost btn-sm" id="clearPasteTextBtn">Clear Text</button>`
                            : ""
                        }
                        <button type="button" class="btn btn-primary" id="parsePastedBtn">
                          <i data-lucide="table"></i> Parse &amp; Preview Table
                        </button>
                      </div>
                    </div>
                  `
              }

              ${
                upload
                  ? `
                    <div class="upload-file-banner">
                      <div class="upload-file-meta">
                        <div class="upload-file-icon" style="background:${upload.hasBlockingErrors ? "var(--danger-bg)" : "var(--success-bg)"};color:${upload.hasBlockingErrors ? "var(--danger)" : "var(--success)"};">
                          <i data-lucide="${upload.hasBlockingErrors ? "shield-alert" : "file-check-2"}"></i>
                        </div>
                        <div style="min-width:0;">
                          <div style="font-weight:700;font-size:13.5px;overflow-wrap:anywhere;">${esc(upload.fileName)}</div>
                          <div style="font-size:12px;color:var(--text-muted);">
                            ${upload.detectedFrom ? `Detected <strong>${esc(upload.monthLabel)}</strong> from ${esc(upload.detectedFrom)}` : `Target: <strong>${esc(upload.monthLabel)}</strong> (select manually if needed)`}
                            ${upload.ignoredRows.length ? ` • Ignored ${upload.ignoredRows.length} non-employee row(s)` : ""}
                            ${upload.trailingOverflowCount ? ` • Ignored ${upload.trailingOverflowCount} trailing next-month column(s)` : ""}
                          </div>
                        </div>
                      </div>
                      <button type="button" class="btn btn-ghost btn-sm" id="clearUploadBtn">Clear Preview</button>
                    </div>
                  `
                  : ""
              }
            </div>
          </section>

          <!-- Right: Smart Recognition Rules -->
          <section class="card">
            <div class="card-header">
              <h3 class="card-title"><i data-lucide="file-text" style="width:18px;height:18px;color:var(--primary);"></i> Smart Parser &amp; Rules</h3>
            </div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:12px;font-size:13px;">
              <div>
                <strong>Shift Codes &amp; Combined Shifts Recognized (Case-Insensitive):</strong>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
                  ${shiftBadge("A")} ${shiftBadge("B")} ${shiftBadge("C")} ${shiftBadge("G")} ${shiftBadge("OFF")} ${shiftBadge("L")}
                  <span class="shift-badge cell-COMBINED" style="border-style:dashed;">A+B • B+C • C+A • A+G • G+B</span>
                </div>
              </div>
              <div style="padding:12px;border-radius:9px;background:var(--bg-subtle);border:1px solid var(--border-color);">
                <ul style="margin:0;padding-left:18px;color:var(--text-secondary);line-height:1.65;">
                  <li><strong>Plant Excel Layout:</strong> Supports merged month headers (e.g. <code>DECEMBER</code>) and split 2-row <code>SL NO / Emp Name / Emp ID</code> + weekday headers (Days 1–31).</li>
                  <li><strong>Combined / Double Shifts:</strong> Splits codes like <code>A+B</code>, <code>A + B</code>, <code>a+b</code> into configured shifts. Rejects duplicates (<code>A+A</code>) and invalid mixes (<code>A+OFF</code>, <code>OFF+L</code>).</li>
                  <li><strong>Emp ID Matching:</strong> Matches against Supabase <code>employees</code> and fetches names automatically. Unmatched IDs block publishing.</li>
                  <li><strong>Blank Cells:</strong> Remain unassigned (<code>—</code>) and are never converted to <code>OFF</code>.</li>
                  <li><strong>Calendar Validation:</strong> Checks days 1–28/29/30/31 including February &amp; leap years.</li>
                  <li><strong>Atomic Publish:</strong> Backs up existing month data before upserting normalized records and broadcasts live via Supabase Realtime.</li>
                </ul>
              </div>
            </div>
          </section>
        </div>

        ${
          upload
            ? `
              ${
                upload.needsManualMonthYear
                  ? `<div class="warning-banner">
                       <i data-lucide="info" style="width:18px;height:18px;color:var(--warning);flex-shrink:0;"></i>
                       <div><strong>Month/Year Not Detected Automatically:</strong> Please verify the selected <strong>Schedule Month</strong> and <strong>Year</strong> above before publishing.</div>
                     </div>`
                  : ""
              }

              <!-- Complete Validation Summary -->
              <div class="validation-grid">
                <div class="stat-card">
                  <div class="stat-label">Total Employees</div>
                  <div class="stat-value tabular">${upload.stats.totalEmployees}</div>
                  <div style="font-size:11.5px;color:var(--text-muted);">${upload.stats.matchedEmployees} matched • ${upload.stats.combinedShiftCells || 0} double-shift cells</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">A / B / C Shifts</div>
                  <div class="stat-value tabular" style="font-size:19px;">
                    <span style="color:var(--shift-a-text);">${upload.stats.shiftCounts.A}</span> /
                    <span style="color:var(--shift-b-text);">${upload.stats.shiftCounts.B}</span> /
                    <span style="color:var(--shift-c-text);">${upload.stats.shiftCounts.C}</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--text-muted);">Rotational shifts</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">G / OFF / Leave (L)</div>
                  <div class="stat-value tabular" style="font-size:19px;">
                    <span style="color:var(--shift-g-text);">${upload.stats.shiftCounts.G}</span> /
                    <span style="color:var(--shift-off-text);">${upload.stats.shiftCounts.OFF}</span> /
                    <span style="color:var(--shift-l-text);">${upload.stats.shiftCounts.L}</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--text-muted);">General, OFF &amp; Leave</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Blank / Unassigned</div>
                  <div class="stat-value tabular" style="color:var(--text-secondary);">${upload.stats.blankCells}</div>
                  <div style="font-size:11.5px;color:var(--text-muted);">Kept unassigned (not OFF)</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Errors &amp; Unmatched</div>
                  <div class="stat-value tabular" style="color:${upload.hasBlockingErrors ? "var(--danger)" : "var(--success)"};">
                    ${upload.stats.invalidEntries + upload.stats.unmatchedEmpIds.length + upload.stats.duplicateEmpIds.length}
                  </div>
                  <div style="font-size:11.5px;color:var(--text-muted);">
                    ${upload.stats.invalidEntries} invalid • ${upload.stats.unmatchedEmpIds.length} unmatched IDs
                  </div>
                </div>
              </div>

              ${
                leaveRequired
                  ? `
                    <div class="leave-confirm-box">
                      <div style="display:flex;align-items:flex-start;gap:12px;">
                        ${shiftBadge("L")}
                        <div>
                          <div style="font-weight:700;font-size:13.5px;">Code "L" Detected (${upload.stats.shiftCounts.L} cells) — Confirm Leave Meaning</div>
                          <div style="font-size:12.5px;color:var(--text-secondary);">Confirm what <code>L</code> represents in this schedule before publishing to Supabase.</div>
                        </div>
                      </div>
                      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                        <input id="uploadLeaveMeaningInput" class="input leave-meaning-input" type="text" value="${esc(state.uploadLeaveMeaning || state.settings.shiftTimings.L || "Approved Leave")}" placeholder="e.g., Approved Leave" />
                        <label style="display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:600;cursor:pointer;">
                          <input id="uploadLeaveConfirmChk" type="checkbox" ${state.uploadLeaveConfirmed ? "checked" : ""} />
                          Confirm "L" meaning
                        </label>
                      </div>
                    </div>
                  `
                  : ""
              }

              ${
                upload.hasBlockingErrors
                  ? `
                    <div class="warning-banner" style="background:var(--danger-bg);border-color:var(--danger-border);">
                      <i data-lucide="shield-alert" style="width:18px;height:18px;color:var(--danger);flex-shrink:0;"></i>
                      <div style="flex:1;">
                        <strong>Publish Blocked — Resolve Errors Below:</strong>
                        <ul style="margin:6px 0 0;padding-left:18px;font-size:12.5px;">
                          ${upload.stats.unmatchedEmpIds.length ? `<li><strong>Unmatched Employee IDs (${upload.stats.unmatchedEmpIds.length}):</strong> ${esc(upload.stats.unmatchedEmpIds.join(", "))}</li>` : ""}
                          ${upload.stats.duplicateEmpIds.length ? `<li><strong>Duplicate Employee IDs:</strong> ${esc(upload.stats.duplicateEmpIds.join(", "))}</li>` : ""}
                          ${upload.stats.invalidEntries ? `<li><strong>Invalid / Out-of-Month Cells (${upload.stats.invalidEntries}):</strong> Click any red cell in the Excel preview below to fix it, or re-upload a corrected file.</li>` : ""}
                        </ul>
                      </div>
                    </div>
                  `
                  : ""
              }

              <!-- Excel-Style Upload Preview Grid -->
              <section class="card" style="margin-bottom:24px;">
                <div class="card-header">
                  <div>
                    <h3 class="card-title">Excel-Style Import Preview — ${esc(upload.monthLabel)}</h3>
                    <p class="card-subtitle">
                      ${upload.normalizedRecords.length} valid normalized records ready • Click any red cell to correct an invalid code inline
                    </p>
                  </div>
                  <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
                    <button type="button" class="btn btn-primary" id="publishScheduleBtn" ${canPublish ? "" : "disabled"}>
                      <i data-lucide="send"></i> ${state.uploadPublishing ? "Publishing..." : "Publish Schedule to Supabase"}
                    </button>
                  </div>
                </div>
                <div class="roster-scroll">
                  <table class="roster-table">
                    <thead>
                      <tr>
                        <th class="col-id">Emp ID</th>
                        <th class="col-name">Employee Name</th>
                        ${dayHeadersHtml}
                      </tr>
                    </thead>
                    <tbody>
                      ${previewRowsHtml}
                    </tbody>
                  </table>
                </div>
              </section>
            `
            : ""
        }

        <!-- Admin Upload History -->
        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title"><i data-lucide="history" style="width:18px;height:18px;color:var(--primary);"></i> Upload History</h3>
              <p class="card-subtitle">Audit trail of monthly roster publications and automatic schedule backups in Supabase</p>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table responsive-cards-table">
              <thead>
                <tr>
                  <th>Month &amp; Source</th>
                  <th>Uploaded By</th>
                  <th>Upload Date &amp; Time</th>
                  <th>Employees</th>
                  <th>Inserted / Updated</th>
                  <th>Previous Backup</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${historyRowsHtml}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     5. SHIFT MANAGEMENT PAGE (Admin Only)
     ------------------------------------------------------------------------ */
  function renderShiftManagement(app) {
    const { state, getShift, getShiftTiming } = app;
    const { EMPLOYEES } = global.SHIFT_MASTER_DATA;

    const form = state.shiftForm;
    const selectedEmp = EMPLOYEES.find((e) => e.id === form.empId) || EMPLOYEES[0];
    const existingShift = getShift(selectedEmp.id, form.date);
    const shiftOptions = ["A", "B", "C", "G", "OFF", "L"];
    const doubleShiftPresets = ["A+B", "B+C", "C+A", "A+G", "G+B", "A+C", "B+G", "C+G"];

    return `
      <div class="page-view">
        <div class="two-col-grid">
          <!-- Manual Shift Update Form -->
          <section class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title"><i data-lucide="sliders-horizontal" style="width:18px;height:18px;color:var(--primary);"></i> Manual Shift Assignment</h3>
                <p class="card-subtitle">Override an employee's shift for a specific date (local preview state)</p>
              </div>
            </div>
            <div class="card-body">
              <form id="shiftManagementForm" style="display:flex;flex-direction:column;gap:16px;">
                <div class="two-col-grid" style="gap:12px;">
                  <div class="form-group">
                    <label class="form-label" for="smEmpSelect">Employee Selection</label>
                    <select id="smEmpSelect" class="select">
                      ${EMPLOYEES.map(
                        (e) => `<option value="${esc(e.id)}" ${e.id === selectedEmp.id ? "selected" : ""}>${esc(e.name)} (${esc(e.id)})</option>`
                      ).join("")}
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="smEmpId">Employee ID</label>
                    <input id="smEmpId" class="input tabular" type="text" value="${esc(selectedEmp.id)}" readonly />
                  </div>
                </div>

                <div class="two-col-grid" style="gap:12px;">
                  <div class="form-group">
                    <label class="form-label" for="smDate">Effective Date</label>
                    <input id="smDate" class="input tabular" type="date" value="${esc(form.date)}" />
                  </div>
                  <div class="form-group">
                    <label class="form-label">Existing Shift</label>
                    <div style="min-height:40px;display:flex;align-items:center;gap:10px;padding:0 12px;border-radius:9px;background:var(--bg-subtle);border:1px solid var(--border-color);">
                      ${shiftBadge(existingShift)}
                      <span style="font-size:12.5px;color:var(--text-muted);">${esc(getShiftTiming(existingShift))}</span>
                    </div>
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label">New Shift</label>
                  <div class="shift-radio-grid">
                    ${shiftOptions
                      .map(
                        (opt) => `
                          <button type="button" class="shift-radio-btn opt-${opt} ${form.newShift === opt ? "selected" : ""}" data-sm-new-shift="${opt}">
                            ${opt === "OFF" ? "OFF" : opt === "L" ? "L (Leave)" : opt + " Shift"}
                          </button>
                        `
                      )
                      .join("")}
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label">Double / Combined Shift (Optional)</label>
                  <div class="double-shift-presets">
                    ${doubleShiftPresets
                      .map(
                        (opt) => `
                          <button type="button" class="shift-radio-btn opt-COMBINED ${form.newShift === opt ? "selected" : ""}" data-sm-new-shift="${opt}">
                            ${esc(opt)}
                          </button>
                        `
                      )
                      .join("")}
                  </div>
                  <input id="smCustomCombinedInput" class="input" type="text" value="${esc(form.newShift)}" placeholder="Or type shift / combined code (e.g. A+B, C+G)" style="margin-top:8px;text-transform:uppercase;" />
                </div>

                <div class="form-group">
                  <label class="form-label" for="smReason">Reason for Change</label>
                  <textarea id="smReason" class="textarea" placeholder="e.g., Shift swap request, planned medical leave, maintenance coverage...">${esc(form.reason)}</textarea>
                </div>

                <div style="display:flex;justify-content:flex-end;gap:10px;">
                  <button type="button" class="btn btn-secondary" id="smResetBtn">Reset</button>
                  <button type="submit" class="btn btn-primary">
                    <i data-lucide="check-circle-2"></i> Review &amp; Apply Shift Change
                  </button>
                </div>
              </form>
            </div>
          </section>

          <!-- Recent Shift Changes Log -->
          <section class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title"><i data-lucide="history" style="width:18px;height:18px;color:var(--primary);"></i> Recent Shift Modifications</h3>
                <p class="card-subtitle">Live audit log synced with Supabase</p>
              </div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Date</th>
                    <th>Change</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  ${state.shiftChanges
                    .map(
                      (c) => `
                        <tr>
                          <td>
                            <div style="font-weight:600;">${esc(c.empName)}</div>
                            <div style="font-size:11.5px;color:var(--text-muted);" class="tabular">ID: ${esc(c.empId)}</div>
                          </td>
                          <td class="tabular" style="white-space:nowrap;">${esc(c.date)}</td>
                          <td style="white-space:nowrap;">
                            ${shiftBadge(c.oldShift)}
                            <span style="margin:0 4px;color:var(--text-muted);">→</span>
                            ${shiftBadge(c.newShift)}
                          </td>
                          <td style="font-size:12.5px;color:var(--text-secondary);">${esc(c.reason)}</td>
                        </tr>
                      `
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     6. REPORTS PAGE (Admin Only)
     ------------------------------------------------------------------------ */
  function renderReports(app) {
    const { state, getShift } = app;
    const { EMPLOYEES, daysInMonth, toIso, splitShiftComponents } = global.SHIFT_MASTER_DATA;

    const year = state.reportsYear;
    const month = state.reportsMonth;
    const totalDays = daysInMonth(year, month);
    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];

    const totalCounts = { A: 0, B: 0, C: 0, G: 0, OFF: 0, L: 0 };
    const empStats = EMPLOYEES.map((emp) => {
      const c = { A: 0, B: 0, C: 0, G: 0, OFF: 0, L: 0 };
      for (let d = 1; d <= totalDays; d++) {
        const sh = getShift(emp.id, toIso(year, month, d));
        splitShiftComponents(sh).forEach((comp) => {
          if (c[comp] !== undefined) {
            c[comp] += 1;
            totalCounts[comp] += 1;
          }
        });
      }
      return { emp, counts: c, workingDays: c.A + c.B + c.C + c.G };
    });

    const activeCount = EMPLOYEES.filter((e) => e.status === "Active").length;
    const totalScheduledShifts = totalCounts.A + totalCounts.B + totalCounts.C + totalCounts.G;

    return `
      <div class="page-view">
        <div class="section-bar">
          <div>
            <h3>Workforce Shift Analytics — ${monthNames[month - 1]} ${year}</h3>
            <p style="margin:2px 0 0;font-size:12.5px;color:var(--text-muted);">Derived from current sample roster state (for UI demonstration only)</p>
          </div>
          <div style="display:flex;gap:8px;">
            <select id="reportsMonthSelect" class="select" style="width:140px;" aria-label="Reports month">
              ${monthNames.map((m, i) => `<option value="${i + 1}" ${month === i + 1 ? "selected" : ""}>${m}</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="reports-kpi-grid">
          <div class="stat-card">
            <div class="stat-label">Total Employee Count</div>
            <div class="stat-value tabular">${EMPLOYEES.length}</div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">${activeCount} Active in directory</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Working Mandays (${monthNames[month - 1].slice(0, 3)})</div>
            <div class="stat-value tabular" style="color:var(--primary);">${totalScheduledShifts}</div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">A + B + C + General shifts</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">OFF Mandays</div>
            <div class="stat-value tabular" style="color:var(--shift-off-text);">${totalCounts.OFF}</div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">Avg ${(totalCounts.OFF / EMPLOYEES.length).toFixed(1)} OFF / employee</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Rotational vs General</div>
            <div class="stat-value tabular">${totalCounts.A + totalCounts.B + totalCounts.C} / ${totalCounts.G}</div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">3-shift vs General mandays</div>
          </div>
        </div>

        <div class="charts-grid">
          <section class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Daily Manpower Distribution (Dec 22 – Dec 28)</h3>
                <p class="card-subtitle">Stacked shift headcount across 7 sample days</p>
              </div>
            </div>
            <div class="card-body">
              <div id="reportDailyBarChart" class="chart-container"></div>
              <div class="chart-legend">
                <span class="legend-item"><span class="legend-swatch" style="background:#2563eb;"></span> A Shift</span>
                <span class="legend-item"><span class="legend-swatch" style="background:#f59e0b;"></span> B Shift</span>
                <span class="legend-item"><span class="legend-swatch" style="background:#16a34a;"></span> C Shift</span>
                <span class="legend-item"><span class="legend-swatch" style="background:#64748b;"></span> General</span>
                <span class="legend-item"><span class="legend-swatch" style="background:#ea580c;"></span> OFF</span>
                <span class="legend-item"><span class="legend-swatch" style="background:#7c3aed;"></span> Leave (L)</span>
              </div>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Monthly Shift Distribution</h3>
                <p class="card-subtitle">${monthNames[month - 1]} ${year} total manday share</p>
              </div>
            </div>
            <div class="card-body">
              <div id="reportDonutChart"></div>
            </div>
          </section>
        </div>

        <div class="reports-bottom-grid">
          <section class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">OFF Distribution by Department</h3>
                <p class="card-subtitle">Total rest days across teams</p>
              </div>
            </div>
            <div class="card-body">
              <div id="reportOffBars"></div>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Employee-wise Shift Statistics</h3>
                <p class="card-subtitle">Breakdown for ${monthNames[month - 1]} ${year}</p>
              </div>
            </div>
            <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Employee</th>
                    <th>A</th>
                    <th>B</th>
                    <th>C</th>
                    <th>G</th>
                    <th>OFF</th>
                    <th>L</th>
                    <th>Working</th>
                  </tr>
                </thead>
                <tbody>
                  ${empStats
                    .map(
                      ({ emp, counts, workingDays }) => `
                        <tr>
                          <td class="tabular">${esc(emp.id)}</td>
                          <td style="font-weight:600;">${esc(emp.name)}</td>
                          <td class="tabular">${counts.A}</td>
                          <td class="tabular">${counts.B}</td>
                          <td class="tabular">${counts.C}</td>
                          <td class="tabular">${counts.G}</td>
                          <td class="tabular" style="color:var(--shift-off-text);font-weight:600;">${counts.OFF}</td>
                          <td class="tabular" style="color:var(--shift-l-text);font-weight:600;">${counts.L}</td>
                          <td class="tabular" style="font-weight:700;">${workingDays}</td>
                        </tr>
                      `
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     7. NOTIFICATIONS PAGE
     ------------------------------------------------------------------------ */
  function renderNotifications(app) {
    const { state, getShift } = app;
    const { EMPLOYEES, resolveEmployeeShiftState } = global.SHIFT_MASTER_DATA;
    const now = new Date();
    const me = EMPLOYEES.find((e) => e.id === state.settings.defaultEmployeeId) || EMPLOYEES[1];
    const myState = resolveEmployeeShiftState(me.id, now, getShift, state.settings.shiftTimings);
    const filter = state.notifFilter;
    const list = state.notifications.filter((n) => (filter === "unread" ? n.unread : true));
    const unreadCount = state.notifications.filter((n) => n.unread).length;

    return `
      <div class="page-view">
        <section class="card" style="margin-bottom:16px;">
          <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
            <div>
              <div style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:var(--primary);margin-bottom:4px;">Current Active Shift Notice</div>
              <div style="font-weight:700;font-size:14.5px;">${esc(me.name)} (${esc(me.id)}) — ${esc(myState.statusLabel)}</div>
              <div style="font-size:12.5px;color:var(--text-muted);" class="tabular">
                Roster Date: ${esc(formatDisplayDate(myState.rosterDate))} • Timing: ${esc(myState.timing)} • Next Scheduled: ${esc(formatDisplayDate(myState.nextShiftDate))} (${esc(myState.nextShiftName)})
              </div>
            </div>
            <div>${shiftBadge(myState.shiftCode)}</div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">
                <i data-lucide="bell" style="width:18px;height:18px;color:var(--primary);"></i>
                Notifications
                ${unreadCount > 0 ? `<span class="shift-badge shift-A">${unreadCount} Unread</span>` : ""}
              </h3>
              <p class="card-subtitle">Schedule announcements, shift overrides, and roster updates</p>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm ${filter === "all" ? "btn-primary" : "btn-secondary"}" data-notif-filter="all">All</button>
              <button type="button" class="btn btn-sm ${filter === "unread" ? "btn-primary" : "btn-secondary"}" data-notif-filter="unread">Unread (${unreadCount})</button>
              <button type="button" class="btn btn-ghost btn-sm" id="markAllReadBtn" ${unreadCount === 0 ? "disabled" : ""}>
                <i data-lucide="check-check"></i> Mark all as read
              </button>
            </div>
          </div>

          <div class="notif-list">
            ${
              list.length
                ? list
                    .map(
                      (n) => `
                        <div class="notif-item ${n.unread ? "unread" : ""}">
                          <div style="display:flex;align-items:flex-start;gap:14px;">
                            <div class="notif-icon">
                              <i data-lucide="${n.category === "Shift Change" ? "repeat" : n.category === "Roster" ? "calendar-check" : "bell-ring"}"></i>
                            </div>
                            <div>
                              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                                <span style="font-weight:${n.unread ? "700" : "600"};font-size:14px;">${esc(n.title)}</span>
                                <span class="shift-badge shift-G" style="font-size:10.5px;">${esc(n.category)}</span>
                                ${n.unread ? `<span style="width:7px;height:7px;border-radius:50%;background:var(--primary);display:inline-block;"></span>` : ""}
                              </div>
                              <p style="margin:4px 0 6px;color:var(--text-secondary);font-size:13px;">${esc(n.message)}</p>
                              <div style="font-size:11.5px;color:var(--text-muted);" class="tabular">${esc(n.timestamp)}</div>
                            </div>
                          </div>
                          <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                            ${
                              n.unread
                                ? `<button type="button" class="btn btn-secondary btn-sm" data-mark-notif="${esc(n.id)}">Mark read</button>`
                                : `<span style="font-size:12px;color:var(--text-muted);">Read</span>`
                            }
                          </div>
                        </div>
                      `
                    )
                    .join("")
                : `<div style="padding:36px;text-align:center;color:var(--text-muted);">No notifications in this view.</div>`
            }
          </div>
        </section>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     8. SETTINGS PAGE
     ------------------------------------------------------------------------ */
  function renderSettings(app) {
    const { state } = app;
    const { EMPLOYEES } = global.SHIFT_MASTER_DATA;
    const s = state.settings;
    const me = EMPLOYEES.find((e) => e.id === s.defaultEmployeeId) || EMPLOYEES[1];

    return `
      <div class="page-view">
        <div class="two-col-grid">
          <!-- Employee Settings -->
          <section class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title"><i data-lucide="user-cog" style="width:18px;height:18px;color:var(--primary);"></i> Employee Settings</h3>
                <p class="card-subtitle">Personal view defaults and appearance</p>
              </div>
            </div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:18px;">
              <div class="form-group">
                <label class="form-label" for="settingDefaultEmp">Default Employee Selection (Dashboard "My Shift")</label>
                <select id="settingDefaultEmp" class="select">
                  ${EMPLOYEES.map(
                    (e) => `<option value="${esc(e.id)}" ${e.id === s.defaultEmployeeId ? "selected" : ""}>${esc(e.name)} — ID: ${esc(e.id)}</option>`
                  ).join("")}
                </select>
              </div>

              <!-- Profile Information Card -->
              <div style="padding:14px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-color);display:flex;align-items:center;gap:14px;">
                <span class="avatar lg">${esc(initials(me.name))}</span>
                <div>
                  <div style="font-weight:700;font-size:15px;">${esc(me.name)}</div>
                  <div style="font-size:12.5px;color:var(--text-secondary);" class="tabular">ID: ${esc(me.id)} • ${esc(me.designation)}</div>
                  <div style="font-size:12px;color:var(--text-muted);">${esc(me.department)} • <span class="tabular">${esc(me.phone)}</span></div>
                </div>
              </div>

              <div>
                <div class="setting-row">
                  <div>
                    <div style="font-weight:600;">Dark Theme Preference</div>
                    <div style="font-size:12px;color:var(--text-muted);">Switch between crisp light industrial mode and dark mode</div>
                  </div>
                  <label class="switch">
                    <input type="checkbox" id="settingDarkThemeToggle" ${s.theme === "dark" ? "checked" : ""} />
                    <span class="slider"></span>
                  </label>
                </div>
              </div>
            </div>
          </section>

          <!-- Admin Settings -->
          <section class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title"><i data-lucide="building-2" style="width:18px;height:18px;color:var(--primary);"></i> Admin Settings</h3>
                <p class="card-subtitle">Plant configuration, shift timings, and roster policies</p>
              </div>
              <span class="shift-badge ${state.role === "admin" ? "shift-A" : "shift-G"}">${state.role === "admin" ? "Admin Active" : "Admin Only"}</span>
            </div>
            <div class="card-body">
              ${
                state.role !== "admin"
                  ? `
                    <div class="warning-banner" style="margin-bottom:16px;">
                      <i data-lucide="shield-alert" style="width:18px;height:18px;color:var(--warning);flex-shrink:0;"></i>
                      <div>
                        You are currently in <strong>Employee Preview</strong> mode. Switch to <strong>Admin</strong> in the sidebar Role Switcher to edit plant and shift timing settings.
                        <div style="margin-top:8px;">
                          <button type="button" class="btn btn-secondary btn-sm" data-role-switch="admin">Switch to Admin Preview</button>
                        </div>
                      </div>
                    </div>
                  `
                  : ""
              }

              <form id="adminSettingsForm" style="display:flex;flex-direction:column;gap:14px;">
                <div class="form-group">
                  <label class="form-label" for="plantNameInput">Plant Name</label>
                  <input id="plantNameInput" class="input" type="text" value="${esc(s.plant.name)}" ${state.role !== "admin" ? "disabled" : ""} />
                </div>

                <div class="two-col-grid" style="gap:12px;">
                  <div class="form-group">
                    <label class="form-label" for="plantCodeInput">Plant Code</label>
                    <input id="plantCodeInput" class="input" type="text" value="${esc(s.plant.code)}" ${state.role !== "admin" ? "disabled" : ""} />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="plantLocationInput">Location</label>
                    <input id="plantLocationInput" class="input" type="text" value="${esc(s.plant.location)}" ${state.role !== "admin" ? "disabled" : ""} />
                  </div>
                </div>

                <div style="font-weight:700;font-size:13px;margin-top:4px;">Shift Timings</div>
                <div class="two-col-grid" style="gap:12px;">
                  <div class="form-group">
                    <label class="form-label" for="timingA">A Shift Timing</label>
                    <input id="timingA" class="input" type="text" value="${esc(s.shiftTimings.A)}" ${state.role !== "admin" ? "disabled" : ""} />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="timingB">B Shift Timing</label>
                    <input id="timingB" class="input" type="text" value="${esc(s.shiftTimings.B)}" ${state.role !== "admin" ? "disabled" : ""} />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="timingC">C Shift Timing</label>
                    <input id="timingC" class="input" type="text" value="${esc(s.shiftTimings.C)}" ${state.role !== "admin" ? "disabled" : ""} />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="timingG">General Shift Timing</label>
                    <input id="timingG" class="input" type="text" value="${esc(s.shiftTimings.G)}" ${state.role !== "admin" ? "disabled" : ""} />
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label" for="adminPasscodeInput">Admin Password</label>
                  <input id="adminPasscodeInput" class="input tabular" type="password" placeholder="Enter new admin password" value="${esc(s.adminPrefs.previewPasscode || "")}" ${state.role !== "admin" ? "disabled" : ""} />
                  <span style="font-size:11.5px;color:var(--text-muted);">Used to unlock Admin mode to edit and add employee data or update schedules.</span>
                </div>

                <div style="border-top:1px solid var(--border-color);padding-top:8px;">
                  <div class="setting-row">
                    <div>
                      <div style="font-weight:600;">Allow Shift Swap Requests</div>
                      <div style="font-size:12px;color:var(--text-muted);">Enable employees to submit swap requests for approval</div>
                    </div>
                    <label class="switch">
                      <input type="checkbox" id="prefAllowSwap" ${s.adminPrefs.allowSwapRequests ? "checked" : ""} ${state.role !== "admin" ? "disabled" : ""} />
                      <span class="slider"></span>
                    </label>
                  </div>
                  <div class="setting-row">
                    <div>
                      <div style="font-weight:600;">Require Reason for Shift Override</div>
                      <div style="font-size:12px;color:var(--text-muted);">Enforce audit reason during manual shift edits</div>
                    </div>
                    <label class="switch">
                      <input type="checkbox" id="prefReqReason" ${s.adminPrefs.requireChangeReason ? "checked" : ""} ${state.role !== "admin" ? "disabled" : ""} />
                      <span class="slider"></span>
                    </label>
                  </div>
                </div>

                ${
                  state.role === "admin"
                    ? `<div style="display:flex;justify-content:flex-end;">
                         <button type="submit" class="btn btn-primary"><i data-lucide="save"></i> Save Admin Settings</button>
                       </div>`
                    : ""
                }
              </form>
            </div>
          </section>
        </div>
      </div>
    `;
  }

  global.SHIFT_MASTER_PAGES = {
    dashboard: renderDashboard,
    roster: renderRoster,
    employees: renderEmployees,
    upload: renderUpload,
    shiftManagement: renderShiftManagement,
    reports: renderReports,
    notifications: renderNotifications,
    settings: renderSettings,
    buildActiveMembersCardInner,
    helpers: { esc, initials, shiftBadge, statusPill, formatDisplayDate, addDaysIso }
  };
})(window);
