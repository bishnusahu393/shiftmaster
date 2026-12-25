/* ==========================================================================
   SHIFT MASTER — Smart Monthly Shift Schedule Parser & Validator
   Supports Excel (.xlsx/.xls via SheetJS), CSV, and Pasted Tabular Data
   ========================================================================== */

(function (global) {
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  const MONTH_ALIASES = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12
  };

  const VALID_SHIFT_CODES = new Set(["A", "B", "C", "G", "OFF", "L"]);

  function daysInMonth(year, month1to12) {
    return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
  }

  function toIso(year, month1to12, day) {
    return `${year}-${String(month1to12).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  function cleanCell(val) {
    if (val === null || val === undefined) return "";
    return String(val).replace(/\u00a0/g, " ").trim();
  }

  /* ------------------------------------------------------------------------
     1. Parse Text (CSV / TSV / Pasted Tables) into 2D Matrix
     ------------------------------------------------------------------------ */
  function parseCsvLine(line, delimiter) {
    const out = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseDelimitedText(text) {
    const rawLines = String(text || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n")
      .filter((l) => l.trim().length > 0);

    if (!rawLines.length) return [];

    // Detect delimiter across sample lines: tab > pipe > semicolon > comma > whitespace
    const sample = rawLines.slice(0, 8).join("\n");
    let delimiter = ",";
    if (sample.includes("\t")) delimiter = "\t";
    else if ((sample.match(/\|/g) || []).length >= 3) delimiter = "|";
    else if ((sample.match(/;/g) || []).length > (sample.match(/,/g) || []).length) delimiter = ";";
    else if (!sample.includes(",")) delimiter = "whitespace";

    return rawLines.map((line) => {
      if (delimiter === "|") {
        const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
        // Ignore markdown separator rows like |---|---|
        if (/^[\s|:-]+$/.test(trimmed)) return [];
        return trimmed.split("|").map((c) => c.trim());
      }
      if (delimiter === "whitespace") {
        return line.trim().split(/\s{2,}|\s+/).map((c) => c.trim());
      }
      return parseCsvLine(line, delimiter);
    }).filter((row) => row.length > 0 && row.some((c) => c !== ""));
  }

  /* ------------------------------------------------------------------------
     2. Read Excel (.xlsx/.xls) or CSV File into 2D Matrix
     ------------------------------------------------------------------------ */
  async function readFileToMatrix(file) {
    const name = file.name || "uploaded_schedule";
    const lower = name.toLowerCase();

    if (lower.endsWith(".csv") || lower.endsWith(".tsv") || lower.endsWith(".txt")) {
      const text = await file.text();
      return parseDelimitedText(text);
    }

    if (global.XLSX && typeof global.XLSX.read === "function") {
      const buf = await file.arrayBuffer();
      const workbook = global.XLSX.read(buf, { type: "array", raw: false });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) return [];
      const sheet = workbook.Sheets[firstSheetName];
      const rows = global.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false });
      return rows.map((r) => (Array.isArray(r) ? r.map(cleanCell) : []));
    }

    throw new Error("Excel parser library (SheetJS) is not loaded. Please check your internet connection or use CSV / Paste Table.");
  }

  /* ------------------------------------------------------------------------
     3. Month & Year Detection from Title Rows & Filename
     ------------------------------------------------------------------------ */
  function normalizeYear(yrStr) {
    const n = parseInt(yrStr, 10);
    if (Number.isNaN(n)) return null;
    if (yrStr.length === 2) return 2000 + n;
    if (n >= 2000 && n <= 2100) return n;
    return null;
  }

  function detectMonthAndYear(matrix, fileName) {
    const candidates = [];
    // Inspect first 6 rows of the sheet (title/header region)
    for (let r = 0; r < Math.min(6, matrix.length); r++) {
      const rowText = (matrix[r] || []).filter(Boolean).join(" ");
      if (rowText) candidates.push({ source: "schedule title", text: rowText });
    }
    if (fileName) {
      candidates.push({ source: "file name", text: fileName.replace(/[_.-]+/g, " ") });
    }

    const monthPattern = "(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)";

    for (const c of candidates) {
      const txt = c.text.toLowerCase();

      // Pattern 1: December26, Dec 26, Dec 2026, December-2026
      const re1 = new RegExp(`\\b${monthPattern}[\\s\\-_/,]*((?:20)?\\d{2})\\b`, "i");
      const m1 = txt.match(re1);
      if (m1) {
        const month = MONTH_ALIASES[m1[1].toLowerCase()];
        const year = normalizeYear(m1[2]);
        if (month && year) {
          return { month, year, detectedFrom: `${c.source} ("${c.text.trim().slice(0, 48)}")` };
        }
      }

      // Pattern 2: 2026 Dec, 26 December
      const re2 = new RegExp(`\\b((?:20)?\\d{2})[\\s\\-_/,]+${monthPattern}\\b`, "i");
      const m2 = txt.match(re2);
      if (m2) {
        const year = normalizeYear(m2[1]);
        const month = MONTH_ALIASES[m2[2].toLowerCase()];
        if (month && year) {
          return { month, year, detectedFrom: `${c.source} ("${c.text.trim().slice(0, 48)}")` };
        }
      }

      // Pattern 3: 2026-12 or 12-2026 or 12/2026
      const m3 = txt.match(/\b(20\d{2})[\s\-_/]+(0?[1-9]|1[0-2])\b/);
      if (m3) {
        return { month: parseInt(m3[2], 10), year: parseInt(m3[1], 10), detectedFrom: `${c.source}` };
      }
      const m4 = txt.match(/\b(0?[1-9]|1[0-2])[\s\-_/]+(20\d{2})\b/);
      if (m4) {
        return { month: parseInt(m4[1], 10), year: parseInt(m4[2], 10), detectedFrom: `${c.source}` };
      }

      // Pattern 4: Month name only (no year)
      const reMonthOnly = new RegExp(`\\b${monthPattern}\\b`, "i");
      const m5 = txt.match(reMonthOnly);
      if (m5) {
        const month = MONTH_ALIASES[m5[1].toLowerCase()];
        if (month) {
          return { month, year: null, detectedFrom: `${c.source} (year not found)` };
        }
      }
    }

    return { month: null, year: null, detectedFrom: null };
  }

  /* ------------------------------------------------------------------------
     4. Header, Column & Employee Row Detection
     ------------------------------------------------------------------------ */
  function parseDayHeaderCell(val) {
    const s = cleanCell(val);
    if (!s) return null;

    // Pure integer 1..31
    if (/^\d{1,2}$/.test(s)) {
      const n = parseInt(s, 10);
      return n >= 1 && n <= 31 ? n : null;
    }

    // ISO date YYYY-MM-DD
    const isoMatch = s.match(/^\d{4}-(\d{2})-(\d{2})$/);
    if (isoMatch) {
      const n = parseInt(isoMatch[2], 10);
      return n >= 1 && n <= 31 ? n : null;
    }

    // Formats like "01-Dec", "1 Dec", "Dec 1", "01/12"
    const dayPrefix = s.match(/^(\d{1,2})[\s\-/]+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)/i);
    if (dayPrefix) {
      const n = parseInt(dayPrefix[1], 10);
      return n >= 1 && n <= 31 ? n : null;
    }

    return null;
  }

  function findHeaderStructure(matrix) {
    let bestRowIdx = -1;
    let bestScore = -1;
    let bestDayCols = {};

    for (let r = 0; r < Math.min(12, matrix.length); r++) {
      const row = matrix[r] || [];
      const dayCols = {};
      let dayCount = 0;
      let hasEmpIdHeader = false;

      row.forEach((cell, colIdx) => {
        const lower = cleanCell(cell).toLowerCase();
        if (/^(emp\s*id|employee\s*id|emp\s*code|employee\s*code|id|staff\s*id)$/.test(lower)) {
          hasEmpIdHeader = true;
        }
        const dayNum = parseDayHeaderCell(cell);
        if (dayNum !== null && !dayCols[dayNum]) {
          dayCols[dayNum] = colIdx;
          dayCount++;
        }
      });

      const score = dayCount * 2 + (hasEmpIdHeader ? 10 : 0);
      if (dayCount >= 7 && score > bestScore) {
        bestScore = score;
        bestRowIdx = r;
        bestDayCols = dayCols;
      }
    }

    if (bestRowIdx === -1) {
      throw new Error("Could not detect a header row with Day columns (1–31). Ensure your table includes day numbers across the top.");
    }

    const headerRow = matrix[bestRowIdx];
    const firstDayCol = Math.min(...Object.values(bestDayCols));

    let empIdCol = -1;
    let empNameCol = -1;
    let slCol = -1;
    let desigCol = -1;

    headerRow.forEach((cell, colIdx) => {
      if (colIdx >= firstDayCol) return;
      const lower = cleanCell(cell).toLowerCase();
      if (/^(emp\s*id|employee\s*id|emp\s*code|employee\s*code|id|staff\s*id)$/.test(lower)) {
        empIdCol = colIdx;
      } else if (/^(emp\s*name|employee\s*name|name|staff\s*name)$/.test(lower)) {
        empNameCol = colIdx;
      } else if (/^(sl|sl\s*no|s\.?\s*no\.?|sr\s*no)$/.test(lower)) {
        slCol = colIdx;
      } else if (/^(designation|desig|role|post)$/.test(lower)) {
        desigCol = colIdx;
      }
    });

    // Fallback: if Emp ID header wasn't explicitly named, infer from data rows below header
    if (empIdCol === -1) {
      for (let c = 0; c < firstDayCol; c++) {
        if (c === slCol || c === empNameCol || c === desigCol) continue;
        let numericLike = 0;
        for (let r = bestRowIdx + 1; r < Math.min(matrix.length, bestRowIdx + 8); r++) {
          const val = cleanCell((matrix[r] || [])[c]);
          if (/^[A-Za-z0-9]{4,12}$/.test(val) && /\d{3,}/.test(val)) numericLike++;
        }
        if (numericLike >= 1) {
          empIdCol = c;
          break;
        }
      }
    }

    if (empIdCol === -1) {
      throw new Error("Could not locate an 'Emp ID' column before the Day columns.");
    }

    return {
      headerRowIdx: bestRowIdx,
      empIdCol,
      empNameCol,
      slCol,
      desigCol,
      dayCols: bestDayCols,
      firstDayCol
    };
  }

  function isWeekdayOrSubheaderRow(row, struct) {
    const idVal = cleanCell(row[struct.empIdCol]);
    if (idVal) return false;

    const weekdayTokens = new Set(["mon", "tue", "wed", "thu", "fri", "sat", "sun", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]);
    let hits = 0;
    Object.values(struct.dayCols).forEach((colIdx) => {
      const v = cleanCell(row[colIdx]).toLowerCase();
      if (weekdayTokens.has(v)) hits++;
    });
    return hits >= 3;
  }

  function isSummaryOrTotalRow(row, struct) {
    const preColsText = row
      .slice(0, struct.firstDayCol)
      .map(cleanCell)
      .join(" ")
      .toLowerCase();

    if (/\b(total|grand\s*total|manpower|summary|headcount|present|absent|shift\s*count|a\s*shift|b\s*shift|c\s*shift|g\s*shift)\b/.test(preColsText)) {
      return true;
    }

    // If Emp ID cell is blank or non-ID label while day cells hold numbers (counts like 4, 5, 6)
    const empId = cleanCell(row[struct.empIdCol]);
    if (!empId) {
      let numCells = 0;
      Object.values(struct.dayCols).forEach((colIdx) => {
        if (/^\d+$/.test(cleanCell(row[colIdx]))) numCells++;
      });
      if (numCells >= 3) return true;
    }

    return false;
  }

  function normalizeShiftCode(rawVal) {
    const trimmed = cleanCell(rawVal);
    if (!trimmed) return { code: "", isBlank: true, isValid: true };
    const upper = trimmed.toUpperCase();
    if (VALID_SHIFT_CODES.has(upper)) {
      return { code: upper, isBlank: false, isValid: true };
    }
    return { code: trimmed, isBlank: false, isValid: false };
  }

  /* ------------------------------------------------------------------------
     5. Build Validated Preview Model Against Live Employee List & Month/Year
     ------------------------------------------------------------------------ */
  function parseAndValidateMatrix({
    matrix,
    fileName,
    sourceType,
    targetYear,
    targetMonth,
    employees
  }) {
    if (!Array.isArray(matrix) || matrix.length < 2) {
      throw new Error("The uploaded schedule appears empty or has fewer than 2 rows.");
    }

    const detected = detectMonthAndYear(matrix, fileName);
    const year = targetYear || detected.year || 2026;
    const month = targetMonth || detected.month || 12;
    const monthMissing = !targetYear && !detected.month;
    const yearMissing = !targetYear && !detected.year;

    const struct = findHeaderStructure(matrix);
    const validDayCount = daysInMonth(year, month);

    const empMap = new Map();
    (employees || []).forEach((e) => {
      empMap.set(String(e.id).trim(), e);
    });

    const seenEmpIds = new Set();
    const rows = [];
    const ignoredRows = [];

    const stats = {
      totalEmployees: 0,
      matchedEmployees: 0,
      unmatchedEmpIds: [],
      duplicateEmpIds: [],
      shiftCounts: { A: 0, B: 0, C: 0, G: 0, OFF: 0, L: 0 },
      blankCells: 0,
      invalidEntries: 0,
      outOfMonthEntries: 0,
      hasLeaveCodes: false
    };

    const normalizedRecords = [];

    for (let r = struct.headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      if (!row.some((c) => cleanCell(c) !== "")) continue;

      if (isWeekdayOrSubheaderRow(row, struct)) {
        ignoredRows.push({ rowNum: r + 1, reason: "Weekday header row" });
        continue;
      }
      if (isSummaryOrTotalRow(row, struct)) {
        ignoredRows.push({ rowNum: r + 1, reason: "Total / summary row" });
        continue;
      }

      const rawEmpId = cleanCell(row[struct.empIdCol]);
      const rawName = struct.empNameCol !== -1 ? cleanCell(row[struct.empNameCol]) : "";
      const rawDesig = struct.desigCol !== -1 ? cleanCell(row[struct.desigCol]) : "";

      if (!rawEmpId) {
        // Check if row has any shift-like content; if not, ignore as blank/noise
        const anyContent = Object.values(struct.dayCols).some((colIdx) => cleanCell(row[colIdx]) !== "");
        if (!anyContent) continue;
      }

      const dbEmp = empMap.get(rawEmpId);
      const isMatched = Boolean(dbEmp);
      const isDuplicate = rawEmpId !== "" && seenEmpIds.has(rawEmpId);
      if (rawEmpId) seenEmpIds.add(rawEmpId);

      stats.totalEmployees++;
      if (isMatched) stats.matchedEmployees++;
      else if (rawEmpId && !stats.unmatchedEmpIds.includes(rawEmpId)) stats.unmatchedEmpIds.push(rawEmpId);
      else if (!rawEmpId) stats.unmatchedEmpIds.push(`Row ${r + 1} (blank ID)`);

      if (isDuplicate && !stats.duplicateEmpIds.includes(rawEmpId)) {
        stats.duplicateEmpIds.push(rawEmpId);
      }

      const days = {};
      const rowErrors = [];
      if (!rawEmpId) rowErrors.push("Missing Employee ID");
      else if (!isMatched) rowErrors.push(`Employee ID "${rawEmpId}" not found in Supabase`);
      if (isDuplicate) rowErrors.push(`Duplicate Employee ID "${rawEmpId}" in upload`);

      for (let d = 1; d <= 31; d++) {
        const colIdx = struct.dayCols[d];
        const rawCell = colIdx !== undefined ? cleanCell(row[colIdx]) : "";

        if (d > validDayCount) {
          if (rawCell !== "") {
            stats.outOfMonthEntries++;
            stats.invalidEntries++;
            days[d] = { code: rawCell, status: "out_of_month", error: `Day ${d} exceeds ${MONTH_NAMES[month - 1]} ${year} (${validDayCount} days)` };
            rowErrors.push(`Day ${d} (${rawCell}) does not exist in ${MONTH_NAMES[month - 1]} ${year}`);
          } else {
            days[d] = { code: "", status: "na" };
          }
          continue;
        }

        const parsed = normalizeShiftCode(rawCell);
        if (parsed.isBlank) {
          stats.blankCells++;
          days[d] = { code: "", status: "blank" };
        } else if (!parsed.isValid) {
          stats.invalidEntries++;
          days[d] = { code: parsed.code, status: "invalid", error: `Unknown shift code "${parsed.code}" on Day ${d}` };
          rowErrors.push(`Invalid code "${parsed.code}" on Day ${d}`);
        } else {
          stats.shiftCounts[parsed.code] = (stats.shiftCounts[parsed.code] || 0) + 1;
          if (parsed.code === "L") stats.hasLeaveCodes = true;
          days[d] = { code: parsed.code, status: "valid" };

          if (isMatched && !isDuplicate) {
            normalizedRecords.push({
              employee_id: dbEmp.id,
              shift_date: toIso(year, month, d),
              shift_code: parsed.code
            });
          }
        }
      }

      const rowStatus = rowErrors.length > 0 ? "error" : "valid";
      rows.push({
        rowNum: r + 1,
        empId: rawEmpId,
        empName: dbEmp ? dbEmp.name : rawName || "(Unmatched Employee)",
        uploadedName: rawName,
        designation: dbEmp ? dbEmp.designation : rawDesig || "—",
        department: dbEmp ? dbEmp.department : "—",
        isMatched,
        isDuplicate,
        days,
        status: rowStatus,
        errors: rowErrors
      });
    }

    if (rows.length === 0) {
      throw new Error("No employee schedule rows were found below the detected header row.");
    }

    const totalErrors =
      stats.unmatchedEmpIds.length +
      stats.duplicateEmpIds.length +
      stats.invalidEntries;

    return {
      fileName: fileName || "Pasted_Schedule",
      sourceType: sourceType || "excel",
      uploadedAt: new Date().toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }),
      detectedMonth: detected.month,
      detectedYear: detected.year,
      detectedFrom: detected.detectedFrom,
      needsManualMonthYear: monthMissing || yearMissing,
      targetYear: year,
      targetMonth: month,
      validDayCount,
      monthLabel: `${MONTH_NAMES[month - 1]} ${year}`,
      ignoredRows,
      rows,
      stats,
      normalizedRecords,
      hasBlockingErrors: totalErrors > 0,
      matrix
    };
  }

  global.SHIFT_PARSER = {
    MONTH_NAMES,
    daysInMonth,
    toIso,
    parseDelimitedText,
    readFileToMatrix,
    detectMonthAndYear,
    parseAndValidateMatrix
  };
})(window);
