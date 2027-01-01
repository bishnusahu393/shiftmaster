/* ==========================================================================
   SHIFT MASTER — Local Sample Data (UI Preview Only)
   Exact 19-employee Shyam Metalics, UFM December 2026 roster + consistent data.
   ========================================================================== */

(function (global) {
  const PLANT_TIMEZONE = "Asia/Kolkata";

  function getIstParts(dateObj = new Date()) {
    const dt = dateObj instanceof Date ? dateObj : new Date(dateObj);
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: PLANT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    });
    const parts = {};
    fmt.formatToParts(dt).forEach((p) => {
      if (p.type !== "literal") parts[p.type] = p.value;
    });
    const year = Number(parts.year);
    const month = Number(parts.month);
    const day = Number(parts.day);
    const hour = Number(parts.hour) % 24;
    const minute = Number(parts.minute);
    const second = Number(parts.second);
    return {
      year,
      month,
      day,
      hour,
      minute,
      second,
      minutesOfDay: hour * 60 + minute,
      isoDate: `${parts.year}-${parts.month}-${parts.day}`
    };
  }

  function getTodayIso(dateObj = new Date()) {
    return getIstParts(dateObj).isoDate;
  }

  function formatIstTime(dateObj = new Date()) {
    const dt = dateObj instanceof Date ? dateObj : new Date(dateObj);
    return dt.toLocaleTimeString("en-US", {
      timeZone: PLANT_TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true
    });
  }

  function addDaysIso(iso, delta) {
    const [y, m, d] = String(iso || "").split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + delta));
    return dt.toISOString().slice(0, 10);
  }

  function parseTimeToMins(str) {
    const m = String(str || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const mer = m[3].toUpperCase();
    if (mer === "AM" && h === 12) h = 0;
    if (mer === "PM" && h !== 12) h += 12;
    return h * 60 + min;
  }

  const WORKING_SHIFT_CODES = ["A", "B", "C", "G"];
  const NON_WORKING_CODES = ["OFF", "L"];

  function parseShiftAssignment(rawVal) {
    const rawTrimmed = String(rawVal ?? "").replace(/\u00a0/g, " ").trim();
    if (!rawTrimmed) {
      return {
        code: "",
        components: [],
        isBlank: true,
        isCombined: false,
        isValid: true,
        status: "blank",
        needsReview: false,
        error: null
      };
    }

    const upper = rawTrimmed.toUpperCase();
    const hasPlus = upper.includes("+");
    const rawParts = hasPlus ? upper.split("+").map((p) => p.trim()) : [upper];

    if (rawParts.some((p) => !p)) {
      return {
        code: rawTrimmed,
        components: [],
        isBlank: false,
        isCombined: hasPlus,
        isValid: false,
        status: "invalid",
        needsReview: true,
        error: `Malformed combined shift "${rawTrimmed}" (empty shift component)`
      };
    }

    const allowedSingle = new Set([...WORKING_SHIFT_CODES, ...NON_WORKING_CODES]);
    const unknown = rawParts.find((p) => !allowedSingle.has(p));
    if (unknown) {
      return {
        code: rawTrimmed,
        components: rawParts,
        isBlank: false,
        isCombined: rawParts.length > 1,
        isValid: false,
        status: "invalid",
        needsReview: true,
        error: `Unknown shift code "${unknown}" in "${rawTrimmed}"`
      };
    }

    if (rawParts.length === 1) {
      return {
        code: rawParts[0],
        components: [rawParts[0]],
        isBlank: false,
        isCombined: false,
        isValid: true,
        status: "valid",
        needsReview: false,
        error: null
      };
    }

    // Multi-shift validation: reject OFF/L mixing & duplicates like A+A
    const hasNonWorking = rawParts.some((p) => NON_WORKING_CODES.includes(p));
    if (hasNonWorking) {
      return {
        code: rawParts.join("+"),
        components: rawParts,
        isBlank: false,
        isCombined: true,
        isValid: false,
        status: "invalid",
        needsReview: true,
        error: `Combined shift "${rawParts.join("+")}" mixes non-working code (OFF/L) and requires Admin review`
      };
    }

    const seen = new Set();
    for (const part of rawParts) {
      if (seen.has(part)) {
        return {
          code: rawParts.join("+"),
          components: rawParts,
          isBlank: false,
          isCombined: true,
          isValid: false,
          status: "invalid",
          needsReview: true,
          error: `Duplicate component "${part}" in combined shift "${rawParts.join("+")}"`
        };
      }
      seen.add(part);
    }

    return {
      code: rawParts.join("+"),
      components: rawParts,
      isBlank: false,
      isCombined: true,
      isValid: true,
      status: "valid",
      needsReview: false,
      error: null
    };
  }

  function splitShiftComponents(code) {
    const parsed = parseShiftAssignment(code);
    return parsed.isValid ? parsed.components : [];
  }

  function shiftContainsComponent(assignedCode, targetComponent) {
    return splitShiftComponents(assignedCode).includes(targetComponent);
  }

  function parseShiftTimingWindow(code, shiftTimings) {
    const meta = SHIFT_META[code];
    if (!code || !meta) {
      return {
        code: "",
        name: "Schedule Not Available",
        timing: "Schedule Not Available",
        startTime: "—",
        endTime: "—",
        startMins: null,
        endMins: null,
        crossesMidnight: false,
        isWorking: false
      };
    }

    const timing = (shiftTimings && shiftTimings[code]) || meta.defaultTiming || "—";
    if (code === "OFF" || code === "L") {
      return {
        code,
        name: meta.name,
        timing,
        startTime: "—",
        endTime: "—",
        startMins: null,
        endMins: null,
        crossesMidnight: false,
        isWorking: false
      };
    }

    const parts = String(timing).split(/[–-]/).map((s) => s.trim());
    const startTime = parts[0] || "—";
    const endTime = parts[1] || "—";
    const startMins = parts.length === 2 ? parseTimeToMins(parts[0]) : null;
    const endMins = parts.length === 2 ? parseTimeToMins(parts[1]) : null;

    const fallbackRanges = {
      A: [360, 840],   // 06:00 AM - 02:00 PM
      B: [840, 1320],  // 02:00 PM - 10:00 PM
      C: [1320, 360],  // 10:00 PM - 06:00 AM
      G: [540, 1080]   // 09:00 AM - 06:00 PM
    };
    const fb = fallbackRanges[code] || [null, null];
    const s = startMins !== null ? startMins : fb[0];
    const e = endMins !== null ? endMins : fb[1];

    return {
      code,
      name: meta.name,
      timing,
      startTime,
      endTime,
      startMins: s,
      endMins: e,
      crossesMidnight: s !== null && e !== null && s > e,
      isWorking: true
    };
  }

  function formatCombinedTiming(assignedCode, shiftTimings) {
    const parsed = parseShiftAssignment(assignedCode);
    if (parsed.isBlank || !parsed.isValid) return "Schedule Not Available";
    if (!parsed.isCombined) {
      return parseShiftTimingWindow(parsed.components[0], shiftTimings).timing;
    }
    return parsed.components
      .map((c) => `${c}: ${parseShiftTimingWindow(c, shiftTimings).timing}`)
      .join(" | ");
  }

  function resolveEmployeeShiftState(empId, dateObj = new Date(), getShiftFn, shiftTimings) {
    const ist = getIstParts(dateObj);
    const calendarIso = ist.isoDate;
    const yesterdayIso = addDaysIso(calendarIso, -1);
    const tomorrowIso = addDaysIso(calendarIso, 1);
    const mins = ist.minutesOfDay;
    const readShift = typeof getShiftFn === "function" ? getShiftFn : () => "";

    const buildNextSummary = (nextCodeRaw) => {
      const np = parseShiftAssignment(nextCodeRaw);
      if (np.isBlank || !np.isValid) {
        return {
          code: "",
          name: "Schedule Not Available",
          timing: "Schedule Not Available"
        };
      }
      return {
        code: np.code,
        name: np.components.map((c) => parseShiftTimingWindow(c, shiftTimings).name).join(" + "),
        timing: formatCombinedTiming(np.code, shiftTimings)
      };
    };

    // 1. Check overnight carryover from yesterday's roster date (supports single C or combined e.g. B+C / C+A)
    const prevRaw = readShift(empId, yesterdayIso);
    const prevParsed = parseShiftAssignment(prevRaw);
    if (prevParsed.isValid && !prevParsed.isBlank) {
      const carryoverComp = prevParsed.components.find((comp) => {
        const w = parseShiftTimingWindow(comp, shiftTimings);
        return w.isWorking && w.crossesMidnight && mins < w.endMins;
      });
      if (carryoverComp) {
        const cWin = parseShiftTimingWindow(carryoverComp, shiftTimings);
        const nextInfo = buildNextSummary(readShift(empId, calendarIso));
        return {
          calendarIso,
          rosterDate: yesterdayIso,
          startDate: yesterdayIso,
          endDate: calendarIso,
          assignedCode: prevParsed.code,
          assignedComponents: prevParsed.components,
          isCombinedShift: prevParsed.isCombined,
          shiftTypeLabel: prevParsed.components.length === 2 ? "Double Shift" : prevParsed.components.length > 2 ? "Multi Shift" : "Single Shift",
          totalAssignedShifts: prevParsed.components.length,
          shiftCode: carryoverComp,
          activeComponent: carryoverComp,
          shiftName: cWin.name,
          timing: cWin.timing,
          startTime: cWin.startTime,
          endTime: cWin.endTime,
          nextTodayComponent: null,
          isWorkingShift: true,
          isOnDuty: true,
          isOvernightCarryover: true,
          isMissing: false,
          statusLabel: "Currently On Duty",
          nextShiftDate: calendarIso,
          nextShiftCode: nextInfo.code,
          nextShiftName: nextInfo.name,
          nextShiftTiming: nextInfo.timing
        };
      }
    }

    // 2. Normal evaluation on today's IST roster date
    const todayRaw = readShift(empId, calendarIso);
    const todayParsed = parseShiftAssignment(todayRaw);
    const nextInfo = buildNextSummary(readShift(empId, tomorrowIso));

    if (todayParsed.isBlank || !todayParsed.isValid) {
      return {
        calendarIso,
        rosterDate: calendarIso,
        startDate: calendarIso,
        endDate: calendarIso,
        assignedCode: "",
        assignedComponents: [],
        isCombinedShift: false,
        shiftTypeLabel: "Unavailable",
        totalAssignedShifts: 0,
        shiftCode: "",
        activeComponent: null,
        shiftName: "Schedule Not Available",
        timing: "Schedule Not Available",
        startTime: "—",
        endTime: "—",
        nextTodayComponent: null,
        isWorkingShift: false,
        isOnDuty: false,
        isOvernightCarryover: false,
        isMissing: true,
        statusLabel: "Schedule Not Available",
        nextShiftDate: tomorrowIso,
        nextShiftCode: nextInfo.code,
        nextShiftName: nextInfo.name,
        nextShiftTiming: nextInfo.timing
      };
    }

    const firstCode = todayParsed.components[0];
    const firstWin = parseShiftTimingWindow(firstCode, shiftTimings);

    if (!todayParsed.isCombined && !firstWin.isWorking) {
      return {
        calendarIso,
        rosterDate: calendarIso,
        startDate: calendarIso,
        endDate: calendarIso,
        assignedCode: todayParsed.code,
        assignedComponents: todayParsed.components,
        isCombinedShift: false,
        shiftTypeLabel: firstCode === "L" ? "Leave" : "Weekly Off",
        totalAssignedShifts: 0,
        shiftCode: firstCode,
        activeComponent: null,
        shiftName: firstWin.name,
        timing: firstWin.timing,
        startTime: "—",
        endTime: "—",
        nextTodayComponent: null,
        isWorkingShift: false,
        isOnDuty: false,
        isOvernightCarryover: false,
        isMissing: false,
        statusLabel: firstCode === "L" ? "On Approved Leave" : "Weekly Off",
        nextShiftDate: tomorrowIso,
        nextShiftCode: nextInfo.code,
        nextShiftName: nextInfo.name,
        nextShiftTiming: nextInfo.timing
      };
    }

    // Working single or combined shift(s) on calendarIso
    const compEntries = todayParsed.components
      .map((code, idx) => ({ code, idx, win: parseShiftTimingWindow(code, shiftTimings) }))
      .filter((e) => e.win.isWorking && e.win.startMins !== null && e.win.endMins !== null);

    const activeEntries = compEntries
      .filter((e) => {
        if (e.win.crossesMidnight) return mins >= e.win.startMins;
        return mins >= e.win.startMins && mins < e.win.endMins;
      })
      .sort((a, b) => a.win.startMins - b.win.startMins || a.idx - b.idx);

    const upcomingEntries = compEntries
      .filter((e) => mins < e.win.startMins)
      .sort((a, b) => a.win.startMins - b.win.startMins || a.idx - b.idx);

    const activeEntry = activeEntries[0] || null;
    const nextTodayEntry = activeEntry
      ? upcomingEntries.find((u) => u.code !== activeEntry.code) || null
      : upcomingEntries[0] || null;

    let displayEntry = activeEntry || nextTodayEntry;
    if (!displayEntry) {
      const completedSorted = [...compEntries].sort((a, b) => a.win.startMins - b.win.startMins || a.idx - b.idx);
      displayEntry = completedSorted[completedSorted.length - 1] || { code: firstCode, win: firstWin };
    }

    const isOnDuty = Boolean(activeEntry);
    const statusLabel = isOnDuty
      ? "Currently On Duty"
      : nextTodayEntry
        ? `Starts at ${nextTodayEntry.win.startTime}`
        : "Shift Completed";

    const endDate = displayEntry.win.crossesMidnight ? tomorrowIso : calendarIso;
    const nextTodayComponent = nextTodayEntry
      ? {
          code: nextTodayEntry.code,
          name: nextTodayEntry.win.name,
          timing: nextTodayEntry.win.timing,
          startTime: nextTodayEntry.win.startTime,
          endTime: nextTodayEntry.win.endTime
        }
      : null;

    return {
      calendarIso,
      rosterDate: calendarIso,
      startDate: calendarIso,
      endDate,
      assignedCode: todayParsed.code,
      assignedComponents: todayParsed.components,
      isCombinedShift: todayParsed.isCombined,
      shiftTypeLabel: todayParsed.components.length === 2 ? "Double Shift" : todayParsed.components.length > 2 ? "Multi Shift" : "Single Shift",
      totalAssignedShifts: todayParsed.components.length,
      shiftCode: displayEntry.code,
      activeComponent: activeEntry ? activeEntry.code : null,
      shiftName: displayEntry.win.name,
      timing: displayEntry.win.timing,
      startTime: displayEntry.win.startTime,
      endTime: displayEntry.win.endTime,
      nextTodayComponent,
      isWorkingShift: true,
      isOnDuty,
      isOvernightCarryover: false,
      isMissing: false,
      statusLabel,
      nextShiftDate: tomorrowIso,
      nextShiftCode: nextInfo.code,
      nextShiftName: nextInfo.name,
      nextShiftTiming: nextInfo.timing
    };
  }

  function getActiveShiftsAtTime(dateObj = new Date(), shiftTimings) {
    const ist = getIstParts(dateObj);
    const calendarIso = ist.isoDate;
    const yesterdayIso = addDaysIso(calendarIso, -1);
    const mins = ist.minutesOfDay;
    const slots = [];

    ["A", "B", "C", "G"].forEach((code) => {
      const win = parseShiftTimingWindow(code, shiftTimings);
      if (!win.isWorking || win.startMins === null || win.endMins === null) return;
      if (win.crossesMidnight) {
        if (mins < win.endMins) {
          slots.push({ code, rosterDate: yesterdayIso, isOvernightCarryover: true, window: win });
        }
        if (mins >= win.startMins) {
          slots.push({ code, rosterDate: calendarIso, isOvernightCarryover: false, window: win });
        }
      } else if (mins >= win.startMins && mins < win.endMins) {
        slots.push({ code, rosterDate: calendarIso, isOvernightCarryover: false, window: win });
      }
    });

    return slots;
  }

  const SHIFT_META = {
    A: { code: "A", name: "A Shift", short: "Morning", color: "#2563eb", defaultTiming: "06:00 AM – 02:00 PM" },
    B: { code: "B", name: "B Shift", short: "Afternoon", color: "#f59e0b", defaultTiming: "02:00 PM – 10:00 PM" },
    C: { code: "C", name: "C Shift", short: "Night", color: "#16a34a", defaultTiming: "10:00 PM – 06:00 AM" },
    G: { code: "G", name: "General Shift", short: "General", color: "#64748b", defaultTiming: "09:00 AM – 06:00 PM" },
    OFF: { code: "OFF", name: "OFF", short: "Weekly Off", color: "#ea580c", defaultTiming: "Rest Day" },
    L: { code: "L", name: "Leave", short: "Leave", color: "#7c3aed", defaultTiming: "Approved Leave" }
  };

  const EMPLOYEES = [
    { sl: 1, id: "200167", name: "Himadri Sarkar", department: "UFM Mechanical", designation: "Assistant Manager", status: "Active", email: "himadri.sarkar@shyammetalics.demo", phone: "9831283677", unit: "UFM Plant", joined: "2018-04-10", patternOffset: 0, track: "general" },
    { sl: 2, id: "200094", name: "Amit Sharma", department: "UFM Mechanical", designation: "Senior Engineer", status: "On Leave", email: "amit.sharma@shyammetalics.demo", phone: "9907456166", unit: "UFM Plant", joined: "2019-06-15", patternOffset: 1, track: "rotational" },
    { sl: 3, id: "200137", name: "Sumohit Rawal", department: "UFM Mechanical", designation: "Engineer", status: "Active", email: "sumohit.rawal@shyammetalics.demo", phone: "8529592544", unit: "UFM Plant", joined: "2021-01-20", patternOffset: 2, track: "rotational" },
    { sl: 4, id: "200042", name: "Bishnu Sahu", department: "UFM Mechanical", designation: "Senior Engineer", status: "Active", email: "bishnu.sahu@shyammetalics.demo", phone: "9861640864", unit: "UFM Plant", joined: "2020-07-01", patternOffset: 3, track: "rotational" },
    { sl: 5, id: "200203", name: "Aditya Giri", department: "UFM Mechanical", designation: "GET", status: "Active", email: "aditya.giri@shyammetalics.demo", phone: "9437525091", unit: "UFM Plant", joined: "2024-07-08", patternOffset: 4, track: "rotational" },
    { sl: 6, id: "200141", name: "Sunil Marandi", department: "UFM Mechanical", designation: "Senior Engineer", status: "Active", email: "sunil.marandi@shyammetalics.demo", phone: "9110281364", unit: "UFM Plant", joined: "2019-11-04", patternOffset: 0, track: "general" },
    { sl: 7, id: "200205", name: "Bikash Das", department: "UFM Mechanical", designation: "GET", status: "Active", email: "bikash.das@shyammetalics.demo", phone: "9668812031", unit: "UFM Plant", joined: "2024-07-08", patternOffset: 0, track: "general" },
    { sl: 8, id: "200122", name: "Raman Kumar", department: "UFM Mechanical", designation: "Supervisor", status: "Active", email: "raman.kumar@shyammetalics.demo", phone: "8815832891", unit: "UFM Plant", joined: "2018-08-19", patternOffset: 1, track: "general" },
    { sl: 9, id: "200130", name: "Anup Chaubey", department: "UFM Mechanical", designation: "Supervisor", status: "Active", email: "anup.chaubey@shyammetalics.demo", phone: "8334801053", unit: "UFM Plant", joined: "2019-02-11", patternOffset: 0, track: "general" },
    { sl: 10, id: "200126", name: "Sushil Dubey", department: "UFM Mechanical", designation: "Supervisor", status: "Active", email: "sushil.dubey@shyammetalics.demo", phone: "6290432036", unit: "UFM Plant", joined: "2018-12-03", patternOffset: 0, track: "general" },
    { sl: 11, id: "200303", name: "Manas Das", department: "UFM Mechanical", designation: "Fitter", status: "Active", email: "manas.das@shyammetalics.demo", phone: "", unit: "UFM Workshop", joined: "2022-03-14", patternOffset: 1, track: "general" },
    { sl: 12, id: "200316", name: "Rakesh Kumar", department: "UFM Mechanical", designation: "Fitter", status: "Active", email: "rakesh.kumar@shyammetalics.demo", phone: "", unit: "UFM Workshop", joined: "2022-09-21", patternOffset: 2, track: "general" },
    { sl: 13, id: "200139", name: "Sonu Kumar", department: "UFM Mechanical", designation: "Fitter", status: "Active", email: "sonu.kumar@shyammetalics.demo", phone: "", unit: "UFM Workshop", joined: "2020-05-18", patternOffset: 2, track: "rotational" },
    { sl: 14, id: "200123", name: "Lokesh Bagde", department: "UFM Mechanical", designation: "Fitter", status: "Active", email: "lokesh.bagde@shyammetalics.demo", phone: "", unit: "UFM Workshop", joined: "2019-07-25", patternOffset: 3, track: "rotational" },
    { sl: 15, id: "200138", name: "Brijesh Chaubey", department: "UFM Mechanical", designation: "Fitter", status: "Active", email: "brijesh.chaubey@shyammetalics.demo", phone: "", unit: "UFM Workshop", joined: "2020-04-06", patternOffset: 0, track: "rotational" },
    { sl: 16, id: "200027", name: "Deepak Bagarti", department: "UFM Mechanical", designation: "DET", status: "Active", email: "deepak.bagarti@shyammetalics.demo", phone: "", unit: "UFM Plant", joined: "2021-08-09", patternOffset: 1, track: "rotational" },
    { sl: 17, id: "200061", name: "Bivek", department: "UFM Mechanical", designation: "ITI", status: "On Leave", email: "bivek@shyammetalics.demo", phone: "", unit: "UFM Plant", joined: "2020-10-12", patternOffset: 2, track: "rotational" },
    { sl: 18, id: "200057", name: "Chandrashkar", department: "UFM Mechanical", designation: "ITI", status: "Active", email: "chandrashkar@shyammetalics.demo", phone: "", unit: "UFM Plant", joined: "2019-09-16", patternOffset: 3, track: "rotational" },
    { sl: 19, id: "200229", name: "Naresh Sahu", department: "UFM Mechanical", designation: "DET", status: "Active", email: "naresh.sahu@shyammetalics.demo", phone: "773590382", unit: "UFM Plant", joined: "2023-01-30", patternOffset: 4, track: "rotational" }
  ];

  // Exact December 2026 schedule (Dates 1..31) provided by the user
  const DEC_2026_ROSTER_ROWS = {
    "200167": ["G","G","A","A","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","A","A","OFF","G","G","G","G","A","A","OFF","L","L","L","L"],
    "200094": ["C","C","OFF","B","B","B","B","B","B","OFF","A","A","A","A","A","A","OFF","L","L","L","L","L","L","OFF","L","L","L","L","L","L","L"],
    "200137": ["B","B","B","OFF","G","A","A","A","A","A","OFF","B","C","C","C","C","C","OFF","B","B","B","B","B","B","OFF","B","G","A","A","A","A"],
    "200042": ["A","A","C","OFF","A","C","C","C","C","C","C","OFF","B","B","B","B","B","B","OFF","A","A","A","A","A","B","OFF","C","C","C","C","C"],
    "200203": ["L","L","L","C","C","OFF","G","G","G","B","B","C","OFF","G","G","G","A","C","C","OFF","C","C","C","C","C","C","OFF","B","B","B","B"],
    "200141": ["G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G"],
    "200205": ["G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G"],
    "200122": ["C","C","C","C","C","OFF","G","G","G","G","B","B","OFF","G","G","G","G","G","G","OFF","G","G","G","G","C","C","OFF","G","G","G","G"],
    "200130": ["G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G"],
    "200126": ["L","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","G","G","OFF","G","G","G","G","G"],
    "200303": ["OFF","G","G","G","G","C","OFF","B","G","G","G","G","G","G","OFF","G","G","G","G","C","OFF","G","G","G","G","G","C","OFF","B","G","G"],
    "200316": ["A","A","G","G","B","B","B","OFF","B","B","G","G","B","OFF","G","G","G","A","A","A","G","OFF","G","B","G","G","B","B","OFF","B","G"],
    "200139": ["L","L","L","OFF","L","L","L","L","L","B","OFF","A","A","A","A","A","A","OFF","C","C","C","C","C","C","OFF","B","B","B","B","B","B"],
    "200123": ["B","B","B","B","OFF","A","A","A","A","A","A","OFF","C","C","C","C","C","C","OFF","B","B","B","B","B","B","OFF","A","A","A","A","A"],
    "200138": ["G","A","A","A","A","OFF","C","C","C","C","C","C","OFF","B","B","B","B","B","B","OFF","A","A","A","A","A","A","OFF","C","C","C","C"],
    "200027": ["B","G","OFF","A","G","G","A","G","B","OFF","B","C","C","C","C","C","OFF","A","A","A","C","C","C","OFF","A","A","A","A","C","C","C"],
    "200061": ["C","C","C","OFF","C","C","C","C","C","C","C","OFF","A","A","A","A","C","OFF","B","B","B","A","A","L","OFF","L","L","L","L","L","B"],
    "200057": ["A","B","A","B","A","A","OFF","A","A","L","L","B","B","OFF","B","B","B","C","C","C","OFF","B","B","C","C","C","C","OFF","A","A","A"],
    "200229": ["OFF","A","B","C","B","B","B","B","OFF","A","A","A","G","B","OFF","G","A","B","G","G","A","OFF","G","A","B","B","B","C","OFF","G","G"]
  };

  // Fallback rotational cycle for adjacent months (Nov 2026 / Jan 2027)
  const ROTATIONAL_CYCLE = ["A", "A", "B", "B", "C", "C", "OFF", "OFF"];
  const ANCHOR_UTC = Date.UTC(2026, 11, 25);

  function computeShiftForDate(employee, isoDate) {
    const [y, m, d] = isoDate.split("-").map(Number);
    if (y === 2026 && m === 12 && DEC_2026_ROSTER_ROWS[employee.id]) {
      return DEC_2026_ROSTER_ROWS[employee.id][d - 1] || "G";
    }

    const targetUtc = Date.UTC(y, m - 1, d);
    const diffDays = Math.round((targetUtc - ANCHOR_UTC) / 86400000);
    const dow = new Date(targetUtc).getUTCDay();

    if (employee.track === "general") {
      return dow === 0 ? "OFF" : "G";
    }
    const cycleOffset = employee.patternOffset * 2;
    const idx = (((diffDays + cycleOffset) % 8) + 8) % 8;
    return ROTATIONAL_CYCLE[idx];
  }

  function daysInMonth(year, month1to12) {
    return new Date(year, month1to12, 0).getDate();
  }

  function toIso(year, month1to12, day) {
    return `${year}-${String(month1to12).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  function buildMonthRoster(year, month1to12) {
    const totalDays = daysInMonth(year, month1to12);
    const map = {};
    EMPLOYEES.forEach((emp) => {
      map[emp.id] = {};
      for (let d = 1; d <= totalDays; d++) {
        const iso = toIso(year, month1to12, d);
        map[emp.id][iso] = computeShiftForDate(emp, iso);
      }
    });
    return map;
  }

  const INITIAL_ROSTER = {};
  [
    [2026, 11],
    [2026, 12],
    [2027, 1]
  ].forEach(([y, m]) => {
    const monthData = buildMonthRoster(y, m);
    Object.keys(monthData).forEach((empId) => {
      INITIAL_ROSTER[empId] = Object.assign(INITIAL_ROSTER[empId] || {}, monthData[empId]);
    });
  });

  const INITIAL_NOTIFICATIONS = [
    {
      id: "n-101",
      title: "December 2026 schedule published",
      message: "The finalized December 2026 shift roster for Shyam Metalics, UFM (19 personnel) is now live.",
      timestamp: "2026-12-25 07:30 AM",
      category: "Roster",
      unread: true,
      targetPage: "roster"
    },
    {
      id: "n-102",
      title: "Employee shift updated",
      message: "Bishnu Sahu (200042) assigned to B Shift (02:00 PM – 10:00 PM) on Dec 25, 2026 followed by OFF on Dec 26.",
      timestamp: "2026-12-24 05:15 PM",
      category: "Shift Change",
      unread: true,
      targetPage: "dashboard"
    },
    {
      id: "n-103",
      title: "Monthly roster updated",
      message: "Leave (L) entries for Amit Sharma (200094), Bivek (200061), and Himadri Sarkar (200167) have been reflected in December 2026.",
      timestamp: "2026-12-23 11:40 AM",
      category: "Update",
      unread: false,
      targetPage: "roster"
    },
    {
      id: "n-104",
      title: "Shift handover checklist reminder",
      message: "B Shift handover log is due 15 minutes before C Shift arrival at 10:00 PM.",
      timestamp: "2026-12-25 06:10 AM",
      category: "Operations",
      unread: false,
      targetPage: "dashboard"
    }
  ];

  const INITIAL_SHIFT_CHANGES = [
    {
      id: "chg-01",
      empId: "200094",
      empName: "Amit Sharma",
      date: "2026-12-25",
      oldShift: "A",
      newShift: "L",
      reason: "Approved planned leave",
      updatedBy: "Admin (Preview)",
      updatedAt: "2026-12-24 17:15"
    },
    {
      id: "chg-02",
      empId: "200061",
      empName: "Bivek",
      date: "2026-12-26",
      oldShift: "A",
      newShift: "L",
      reason: "Approved year-end leave",
      updatedBy: "Admin (Preview)",
      updatedAt: "2026-12-23 10:20"
    }
  ];

  const INITIAL_SETTINGS = {
    defaultEmployeeId: "200042",
    theme: "light",
    notifications: {
      shiftChanges: true,
      rosterPublished: true,
      handoverReminders: true
    },
    plant: {
      name: "Shyam Metalics, UFM",
      code: "SM-UFM",
      location: "Odisha Industrial Corridor",
      cycleType: "Monthly UFM Roster"
    },
    shiftTimings: {
      A: "06:00 AM – 02:00 PM",
      B: "02:00 PM – 10:00 PM",
      C: "10:00 PM – 06:00 AM",
      G: "09:00 AM – 06:00 PM",
      OFF: "Rest Day",
      L: "Approved Leave"
    },
    adminPrefs: {
      allowSwapRequests: true,
      requireChangeReason: true,
      enforceMinOff: true,
      previewPasscode: "1234"
    }
  };

  const SIMULATED_UPLOAD_PREVIEW = {
    fileName: "ShyamMetalics_UFM_Roster_Jan2027_Draft.xlsx",
    fileSize: "48.6 KB",
    uploadedAt: "2026-12-25 10:42 AM",
    rows: [
      { rowNum: 2, empId: "200167", empName: "Himadri Sarkar", dept: "UFM Mechanical", days: ["G", "G", "A", "A", "G", "OFF", "G"], status: "valid", note: "" },
      { rowNum: 3, empId: "200042", empName: "Bishnu Sahu", dept: "UFM Mechanical", days: ["A", "A", "C", "OFF", "A", "C", "C"], status: "valid", note: "" },
      { rowNum: 4, empId: "200137", empName: "Sumohit Rawal", dept: "UFM Mechanical", days: ["B", "B", "B", "OFF", "G", "A", "A"], status: "valid", note: "" },
      { rowNum: 5, empId: "200094", empName: "Amit Sharma", dept: "UFM Mechanical", days: ["C", "C", "OFF", "B", "B", "B", "L"], status: "valid", note: "" },
      { rowNum: 6, empId: "200027", empName: "Deepak Bagarti", dept: "UFM Mechanical", days: ["C", "C", "OFF", "A", "A", "A", "C"], status: "warning", note: "Day 4 transition from C Shift to A Shift rest window (< 12h)" },
      { rowNum: 7, empId: "200229", empName: "Naresh Sahu", dept: "UFM Mechanical", days: ["OFF", "A", "B", "D*", "B", "B", "B"], status: "error", note: "Invalid shift code 'D*' on Day 4 (allowed: A, B, C, G, OFF, L)" },
      { rowNum: 8, empId: "200141", empName: "Sunil Marandi", dept: "UFM Mechanical", days: ["G", "G", "G", "G", "G", "OFF", "G"], status: "valid", note: "" }
    ]
  };

  const exported = {
    PLANT_TIMEZONE,
    WORKING_SHIFT_CODES,
    getIstParts,
    getTodayIso,
    formatIstTime,
    addDaysIso,
    parseTimeToMins,
    parseShiftAssignment,
    splitShiftComponents,
    shiftContainsComponent,
    parseShiftTimingWindow,
    formatCombinedTiming,
    resolveEmployeeShiftState,
    getActiveShiftsAtTime,
    SHIFT_META,
    EMPLOYEES,
    INITIAL_ROSTER,
    INITIAL_NOTIFICATIONS,
    INITIAL_SHIFT_CHANGES,
    INITIAL_SETTINGS,
    SIMULATED_UPLOAD_PREVIEW,
    computeShiftForDate,
    daysInMonth,
    toIso
  };

  Object.defineProperty(exported, "TODAY_ISO", {
    enumerable: true,
    get() {
      return getTodayIso();
    }
  });

  global.SHIFT_MASTER_DATA = exported;
})(window);
