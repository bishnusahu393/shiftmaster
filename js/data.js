/* ==========================================================================
   SHIFT MASTER — Local Sample Data (UI Preview Only)
   Exact 19-employee Shyam Metalics, UFM December 2026 roster + consistent data.
   ========================================================================== */

(function (global) {
  function getTodayIso(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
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
    getTodayIso,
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
