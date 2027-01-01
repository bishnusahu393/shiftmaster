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

  const WEEKDAY_MAP = {
    sun: 0, sunday: 0,
    mon: 1, monday: 1,
    tue: 2, tues: 2, tuesday: 2,
    wed: 3, wednesday: 3,
    thu: 4, thur: 4, thurs: 4, thursday: 4,
    fri: 5, friday: 5,
    sat: 6, saturday: 6
  };

  function cleanEmpId(val) {
    const s = cleanCell(val);
    if (!s) return "";
    // Handle Excel numeric IDs formatted with trailing ".0"
    if (/^\d+\.0+$/.test(s)) return s.replace(/\.0+$/, "");
    return s;
  }

  function isEmpIdHeader(val) {
    return /^(emp\s*id|employee\s*id|emp\s*code|employee\s*code|id|staff\s*id)$/i.test(cleanCell(val));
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

  function matchMonthYearText(rawText) {
    const txt = cleanCell(rawText).toLowerCase();
    if (!txt) return null;

    const monthPattern = "(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)";

    // Pattern 1: December26, Dec 26, Dec 2026, December-2026
    const re1 = new RegExp(`\\b${monthPattern}[\\s\\-_/,]*((?:20)?\\d{2})\\b`, "i");
    const m1 = txt.match(re1);
    if (m1) {
      const month = MONTH_ALIASES[m1[1].toLowerCase()];
      const year = normalizeYear(m1[2]);
      if (month && year) return { month, year };
    }

    // Pattern 2: 2026 Dec, 26 December
    const re2 = new RegExp(`\\b((?:20)?\\d{2})[\\s\\-_/,]+${monthPattern}\\b`, "i");
    const m2 = txt.match(re2);
    if (m2) {
      const year = normalizeYear(m2[1]);
      const month = MONTH_ALIASES[m2[2].toLowerCase()];
      if (month && year) return { month, year };
    }

    // Pattern 3: 2026-12 or 12-2026 or 12/2026
    const m3 = txt.match(/\b(20\d{2})[\s\-_/]+(0?[1-9]|1[0-2])\b/);
    if (m3) {
      return { month: parseInt(m3[2], 10), year: parseInt(m3[1], 10) };
    }
    const m4 = txt.match(/\b(0?[1-9]|1[0-2])[\s\-_/]+(20\d{2})\b/);
    if (m4) {
      return { month: parseInt(m4[1], 10), year: parseInt(m4[2], 10) };
    }

    // Pattern 4: Month name only (no year)
    const reMonthOnly = new RegExp(`\\b${monthPattern}\\b`, "i");
    const m5 = txt.match(reMonthOnly);
    if (m5) {
      const month = MONTH_ALIASES[m5[1].toLowerCase()];
      if (month) return { month, year: null };
    }

    return null;
  }

  function detectMonthAndYear(matrix, fileName) {
    const candidates = [];
    // Inspect individual cells in top 6 rows first (avoids mixing "DECEMBER" with day numbers 1..31)
    for (let r = 0; r < Math.min(6, matrix.length); r++) {
      const row = matrix[r] || [];
      row.forEach((cell) => {
        const cleaned = cleanCell(cell);
        if (cleaned && !/^\d{1,2}$/.test(cleaned)) {
          candidates.push({ source: "schedule title", text: cleaned });
        }
      });
      const nonDayText = row
        .map(cleanCell)
        .filter((c) => c && !/^\d{1,2}$/.test(c))
        .join(" ");
      if (nonDayText) candidates.push({ source: "schedule title", text: nonDayText });
    }
    if (fileName) {
      candidates.push({ source: "file name", text: fileName.replace(/[_.-]+/g, " ") });
    }

    let monthOnlyFallback = null;
    for (const c of candidates) {
      const res = matchMonthYearText(c.text);
      if (res && res.month && res.year) {
        return { month: res.month, year: res.year, detectedFrom: `${c.source} ("${c.text.trim().slice(0, 48)}")` };
      }
      if (res && res.month && !monthOnlyFallback) {
        monthOnlyFallback = {
          month: res.month,
          year: null,
          detectedFrom: `${c.source} ("${c.text.trim().slice(0, 48)}")`
        };
      }
    }

    return monthOnlyFallback || { month: null, year: null, detectedFrom: null };
  }

  function inferYearFromWeekdays(month, struct, matrix, anchorYear) {
    if (!month || !struct) return null;
    // Check weekday row immediately below or above day header row
    const candidateRows = [struct.headerRowIdx + 1, struct.headerRowIdx - 1]
      .filter((idx) => idx >= 0 && idx < matrix.length);

    let dayDowPairs = [];
    for (const rIdx of candidateRows) {
      const row = matrix[rIdx] || [];
      const pairs = [];
      for (let d = 1; d <= 14; d++) {
        const colIdx = struct.dayCols[d];
        if (colIdx === undefined) continue;
        const w = cleanCell(row[colIdx]).toLowerCase();
        if (Object.prototype.hasOwnProperty.call(WEEKDAY_MAP, w)) {
          pairs.push({ day: d, dow: WEEKDAY_MAP[w] });
        }
      }
      if (pairs.length >= 3) {
        dayDowPairs = pairs;
        break;
      }
    }
    if (!dayDowPairs.length) return null;

    const base = anchorYear || new Date().getFullYear();
    const offsets = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5];
    for (const off of offsets) {
      const y = base + off;
      if (y < 2000 || y > 2100) continue;
      const matchesAll = dayDowPairs.every(
        ({ day, dow }) => new Date(Date.UTC(y, month - 1, day)).getUTCDay() === dow
      );
      if (matchesAll) return y;
    }
    return null;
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

    // Formats like "01-Dec", "1 Dec", "1-Dec-2026"
    const dayPrefix = s.match(/^(\d{1,2})[\s\-/]+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\b/i);
    if (dayPrefix) {
      const n = parseInt(dayPrefix[1], 10);
      return n >= 1 && n <= 31 ? n : null;
    }

    // Formats like "Dec 1", "Dec-01", "December 1"
    const monthPrefix = s.match(/^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s\-/]+(\d{1,2})(?:[\s\-/,]+\d{2,4})?$/i);
    if (monthPrefix) {
      const n = parseInt(monthPrefix[1], 10);
      return n >= 1 && n <= 31 ? n : null;
    }

    // Short numeric dates like "12/1/26" or "12/01/2026" (Month/Day/Year from Excel raw:false)
    const mdyMatch = s.match(/^(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])\/\d{2,4}$/);
    if (mdyMatch) {
      const n = parseInt(mdyMatch[2], 10);
      return n >= 1 && n <= 31 ? n : null;
    }

    return null;
  }

  function extractDayColumnsFromRow(row) {
    const dayCols = {};
    const trailingOverflowCols = [];
    let dayCount = 0;
    let maxDaySeen = 0;
    let overflowStarted = false;

    row.forEach((cell, colIdx) => {
      const dayNum = parseDayHeaderCell(cell);
      if (dayNum === null) return;

      // Detect spillover days at end of month (e.g., 1..31 followed by 1, 2, 3 of next month)
      if (overflowStarted) {
        trailingOverflowCols.push({ colIdx, dayNum, label: cleanCell(cell) });
        return;
      }
      if (maxDaySeen >= 20 && dayNum <= 7 && dayCols[dayNum] !== undefined) {
        overflowStarted = true;
        trailingOverflowCols.push({ colIdx, dayNum, label: cleanCell(cell) });
        return;
      }

      if (dayCols[dayNum] === undefined) {
        dayCols[dayNum] = colIdx;
        dayCount++;
        if (dayNum > maxDaySeen) maxDaySeen = dayNum;
      }
    });

    return { dayCols, trailingOverflowCols, dayCount };
  }

  function findHeaderStructure(matrix) {
    let bestRowIdx = -1;
    let bestScore = -1;
    let bestDayCols = {};
    let bestTrailingCols = [];

    for (let r = 0; r < Math.min(12, matrix.length); r++) {
      const row = matrix[r] || [];
      const { dayCols, trailingOverflowCols, dayCount } = extractDayColumnsFromRow(row);
      const hasEmpIdHeader = row.some((cell) => isEmpIdHeader(cell));

      const score = dayCount * 2 + (hasEmpIdHeader ? 10 : 0);
      if (dayCount >= 7 && score > bestScore) {
        bestScore = score;
        bestRowIdx = r;
        bestDayCols = dayCols;
        bestTrailingCols = trailingOverflowCols;
      }
    }

    if (bestRowIdx === -1) {
      throw new Error("Could not detect a header row with Day columns (1–31). Ensure your table includes day numbers across the top.");
    }

    let firstDayCol = Math.min(...Object.values(bestDayCols));

    // If Row 1 has a merged title cell whose extra tabs collapsed during copy/paste
    // (e.g. "DECEMBER\t1\t2..." vs Row 2 "SL NO\tEmp Name\tEmp ID\tTue\tWed..."),
    // auto-align Day columns with the weekday run on the next row.
    if (bestRowIdx + 1 < matrix.length) {
      const nextRow = matrix[bestRowIdx + 1] || [];
      let firstWeekdayCol = -1;
      for (let c = 0; c < nextRow.length - 2; c++) {
        const w0 = cleanCell(nextRow[c]).toLowerCase();
        const w1 = cleanCell(nextRow[c + 1]).toLowerCase();
        const w2 = cleanCell(nextRow[c + 2]).toLowerCase();
        if (
          Object.prototype.hasOwnProperty.call(WEEKDAY_MAP, w0) &&
          Object.prototype.hasOwnProperty.call(WEEKDAY_MAP, w1) &&
          Object.prototype.hasOwnProperty.call(WEEKDAY_MAP, w2)
        ) {
          firstWeekdayCol = c;
          break;
        }
      }
      if (firstWeekdayCol > firstDayCol) {
        const shift = firstWeekdayCol - firstDayCol;
        Object.keys(bestDayCols).forEach((d) => {
          bestDayCols[d] += shift;
        });
        bestTrailingCols = bestTrailingCols.map((item) => ({
          ...item,
          colIdx: item.colIdx + shift
        }));
        firstDayCol = firstWeekdayCol;
      }
    }

    let empIdCol = -1;
    let empNameCol = -1;
    let slCol = -1;
    let desigCol = -1;
    const subheaderRows = new Set();

    // Check day header row itself, plus immediate next/previous rows (supports 2-row merged Excel headers)
    const headerCandidateIndices = [bestRowIdx, bestRowIdx + 1, bestRowIdx - 1]
      .filter((idx) => idx >= 0 && idx < matrix.length);

    headerCandidateIndices.forEach((rIdx) => {
      const row = matrix[rIdx] || [];
      let matchedLabelOnRow = false;
      row.forEach((cell, colIdx) => {
        if (colIdx >= firstDayCol) return;
        const lower = cleanCell(cell).toLowerCase();
        if (isEmpIdHeader(cell)) {
          if (empIdCol === -1) empIdCol = colIdx;
          matchedLabelOnRow = true;
        } else if (/^(emp\s*name|employee\s*name|name|staff\s*name)$/.test(lower)) {
          if (empNameCol === -1) empNameCol = colIdx;
          matchedLabelOnRow = true;
        } else if (/^(sl|sl\s*no|s\.?\s*no\.?|sr\s*no|serial\s*no)$/.test(lower)) {
          if (slCol === -1) slCol = colIdx;
          matchedLabelOnRow = true;
        } else if (/^(designation|desig|role|post)$/.test(lower)) {
          if (desigCol === -1) desigCol = colIdx;
          matchedLabelOnRow = true;
        }
      });
      if (rIdx > bestRowIdx && matchedLabelOnRow) {
        subheaderRows.add(rIdx);
      }
    });

    // Fallback: if Emp ID header wasn't explicitly named, infer from data rows below header
    if (empIdCol === -1) {
      for (let c = 0; c < firstDayCol; c++) {
        if (c === slCol || c === empNameCol || c === desigCol) continue;
        let numericLike = 0;
        for (let r = bestRowIdx + 1; r < Math.min(matrix.length, bestRowIdx + 10); r++) {
          const val = cleanEmpId((matrix[r] || [])[c]);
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
      trailingOverflowCols: bestTrailingCols,
      subheaderRows,
      firstDayCol
    };
  }

  function isWeekdayOrSubheaderRow(row, struct, rowIdx) {
    if (struct.subheaderRows && struct.subheaderRows.has(rowIdx)) return true;

    const idVal = cleanCell(row[struct.empIdCol]);
    if (isEmpIdHeader(idVal)) return true;

    let hits = 0;
    Object.values(struct.dayCols).forEach((colIdx) => {
      const v = cleanCell(row[colIdx]).toLowerCase();
      if (Object.prototype.hasOwnProperty.call(WEEKDAY_MAP, v)) hits++;
    });
    if (hits >= 3) return true;

    return false;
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
    if (global.SHIFT_MASTER_DATA && typeof global.SHIFT_MASTER_DATA.parseShiftAssignment === "function") {
      return global.SHIFT_MASTER_DATA.parseShiftAssignment(rawVal);
    }
    const trimmed = cleanCell(rawVal);
    if (!trimmed) return { code: "", components: [], isBlank: true, isCombined: false, isValid: true, error: null };
    const upper = trimmed.toUpperCase();
    if (VALID_SHIFT_CODES.has(upper)) {
      return { code: upper, components: [upper], isBlank: false, isCombined: false, isValid: true, error: null };
    }
    return { code: trimmed, components: [], isBlank: false, isCombined: false, isValid: false, error: `Unknown shift code "${trimmed}"` };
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

    const now = new Date();
    const detected = detectMonthAndYear(matrix, fileName);
    const struct = findHeaderStructure(matrix);

    const month = targetMonth || detected.month || (now.getMonth() + 1);
    const weekdayInferredYear = !targetYear && !detected.year
      ? inferYearFromWeekdays(month, struct, matrix, now.getFullYear())
      : null;
    const year = targetYear || detected.year || weekdayInferredYear || now.getFullYear();

    const monthMissing = !targetYear && !detected.month;
    const yearMissing = !targetYear && !detected.year && !weekdayInferredYear;

    let detectedFromLabel = detected.detectedFrom;
    if (weekdayInferredYear && detectedFromLabel) {
      detectedFromLabel = `${detectedFromLabel} + weekday match (${weekdayInferredYear})`;
    } else if (weekdayInferredYear) {
      detectedFromLabel = `weekday headers (${weekdayInferredYear})`;
    }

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
      combinedShiftCells: 0,
      blankCells: 0,
      invalidEntries: 0,
      outOfMonthEntries: 0,
      hasLeaveCodes: false
    };

    const normalizedRecords = [];

    for (let r = struct.headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      if (!row.some((c) => cleanCell(c) !== "")) continue;

      if (isWeekdayOrSubheaderRow(row, struct, r)) {
        ignoredRows.push({ rowNum: r + 1, reason: "Column / weekday header row" });
        continue;
      }
      if (isSummaryOrTotalRow(row, struct)) {
        ignoredRows.push({ rowNum: r + 1, reason: "Total / summary row" });
        continue;
      }

      const rawEmpId = cleanEmpId(row[struct.empIdCol]);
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
          days[d] = { code: "", components: [], isCombined: false, status: "blank" };
        } else if (!parsed.isValid) {
          stats.invalidEntries++;
          const errMsg = parsed.error || `Unknown shift code "${parsed.code}" on Day ${d}`;
          days[d] = { code: parsed.code, components: parsed.components || [], isCombined: Boolean(parsed.isCombined), status: "invalid", error: `${errMsg} (Day ${d})` };
          rowErrors.push(`${errMsg} on Day ${d}`);
        } else {
          const comps = parsed.components && parsed.components.length ? parsed.components : [parsed.code];
          comps.forEach((comp) => {
            stats.shiftCounts[comp] = (stats.shiftCounts[comp] || 0) + 1;
            if (comp === "L") stats.hasLeaveCodes = true;
          });
          if (parsed.isCombined) stats.combinedShiftCells++;
          days[d] = { code: parsed.code, components: comps, isCombined: Boolean(parsed.isCombined), status: "valid" };

          if (isMatched && !isDuplicate) {
            normalizedRecords.push({
              employee_id: dbEmp.id,
              shift_date: toIso(year, month, d),
              shift_code: parsed.code,
              shift_components: comps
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
      detectedYear: detected.year || weekdayInferredYear,
      detectedFrom: detectedFromLabel,
      needsManualMonthYear: monthMissing || yearMissing,
      targetYear: year,
      targetMonth: month,
      validDayCount,
      trailingOverflowCount: struct.trailingOverflowCols.length,
      trailingOverflowLabels: struct.trailingOverflowCols.map((c) => c.label),
      dayCols: struct.dayCols,
      empIdCol: struct.empIdCol,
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
