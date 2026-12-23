/**
 * Time utility functions for cinema show interval calculation,
 * duration parsing, timezone consistency (Asia/Kolkata - IST),
 * midnight-crossing calculation, and interval overlap checking.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // UTC+05:30 in milliseconds

/**
 * Parse human movie duration string into integer minutes.
 * Examples: "2h 44m" -> 164, "2h" -> 120, "150m" -> 150, 140 -> 140
 */
export const parseDurationMinutes = (durationInput) => {
  if (typeof durationInput === "number" && !isNaN(durationInput) && durationInput > 0) {
    return Math.round(durationInput);
  }

  if (!durationInput || typeof durationInput !== "string") {
    return 120; // Safe industry default: 2 hours
  }

  const clean = durationInput.trim().toLowerCase();
  const hourMatch = clean.match(/(\d+)\s*(?:h|hr|hrs|hours?)/);
  const minMatch = clean.match(/(\d+)\s*(?:m|min|mins|minutes?)/);

  let totalMinutes = 0;
  if (hourMatch) {
    totalMinutes += parseInt(hourMatch[1], 10) * 60;
  }
  if (minMatch) {
    totalMinutes += parseInt(minMatch[1], 10);
  }

  // If no "h" or "m" labels were found, try matching plain numbers
  if (!hourMatch && !minMatch) {
    const rawDigits = clean.match(/\d+/);
    if (rawDigits) {
      totalMinutes = parseInt(rawDigits[0], 10);
    }
  }

  return totalMinutes > 0 ? totalMinutes : 120;
};

/**
 * Parse time string (e.g. "06:30 PM", "11:45 PM", "10:00 AM", "14:30")
 * into hours (0-23) and minutes (0-59).
 */
export const parseTimeString = (timeStr) => {
  if (!timeStr || typeof timeStr !== "string") {
    return { hours: 18, minutes: 0 }; // Default 6:00 PM
  }

  const clean = timeStr.trim();
  const ampmMatch = clean.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);

  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = parseInt(ampmMatch[2], 10);
    const meridian = ampmMatch[3]?.toLowerCase();

    if (meridian === "pm" && hours < 12) {
      hours += 12;
    } else if (meridian === "am" && hours === 12) {
      hours = 0;
    }

    return { hours, minutes };
  }

  // Fallback for 24-hr "HH:MM"
  const parts = clean.split(":");
  if (parts.length >= 2) {
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (!isNaN(h) && !isNaN(m)) {
      return { hours: h, minutes: m };
    }
  }

  return { hours: 18, minutes: 0 };
};

/**
 * Resolve calendar date components [year, monthIndex, day]
 * handling ISO "YYYY-MM-DD" and relative labels like "Today", "Tomorrow".
 */
export const resolveDateComponents = (dateInput) => {
  const now = new Date();
  // Get current date components in IST
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);

  if (!dateInput || typeof dateInput !== "string" || dateInput.toLowerCase() === "today") {
    return {
      year: istNow.getUTCFullYear(),
      month: istNow.getUTCMonth(),
      day: istNow.getUTCDate(),
    };
  }

  if (dateInput.toLowerCase() === "tomorrow") {
    const tomorrow = new Date(istNow.getTime() + 24 * 60 * 60 * 1000);
    return {
      year: tomorrow.getUTCFullYear(),
      month: tomorrow.getUTCMonth(),
      day: tomorrow.getUTCDate(),
    };
  }

  // Check for ISO YYYY-MM-DD
  const isoMatch = dateInput.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return {
      year: parseInt(isoMatch[1], 10),
      month: parseInt(isoMatch[2], 10) - 1,
      day: parseInt(isoMatch[3], 10),
    };
  }

  // General Date parse fallback
  const parsed = new Date(dateInput);
  if (!isNaN(parsed.getTime())) {
    return {
      year: parsed.getFullYear(),
      month: parsed.getMonth(),
      day: parsed.getDate(),
    };
  }

  // Default to today in IST
  return {
    year: istNow.getUTCFullYear(),
    month: istNow.getUTCMonth(),
    day: istNow.getUTCDate(),
  };
};

/**
 * Compute UTC start and end Date objects for a show interval in Indian Standard Time (IST).
 * Includes runtime and cleaning buffer, properly handling shows crossing midnight.
 */
export const parseShowDateTimeInterval = (
  showDate,
  showTime,
  durationMinutes = 120,
  bufferMinutes = 20
) => {
  const { year, month, day } = resolveDateComponents(showDate);
  const { hours, minutes } = parseTimeString(showTime);

  // Construct UTC timestamp corresponding to local IST time:
  // Since IST is UTC + 5:30, UTC = IST - 5:30
  const utcMillis = Date.UTC(year, month, day, hours, minutes, 0, 0) - IST_OFFSET_MS;
  const startDateTime = new Date(utcMillis);

  // Duration + cleaning buffer in milliseconds
  const totalOccupiedMs = (durationMinutes + bufferMinutes) * 60 * 1000;
  const endDateTime = new Date(startDateTime.getTime() + totalOccupiedMs);

  return {
    startDateTime,
    endDateTime,
    durationMinutes,
    bufferMinutes,
  };
};

/**
 * Check if two time intervals overlap:
 * Interval A overlaps Interval B if: A.start < B.end AND A.end > B.start
 */
export const checkIntervalOverlap = (startA, endA, startB, endB) => {
  const tStartA = new Date(startA).getTime();
  const tEndA = new Date(endA).getTime();
  const tStartB = new Date(startB).getTime();
  const tEndB = new Date(endB).getTime();

  return tStartA < tEndB && tEndA > tStartB;
};

