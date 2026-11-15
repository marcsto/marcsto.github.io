const HOUR_MS = 60 * 60 * 1000;
export const SYNC_STALE_MS = 6 * HOUR_MS;
export const SOURCE_STALE_MS = 24 * HOUR_MS;

// Missing timestamps must stay unknown, never default to the current time.
export function optionalTimestampToDate(value) {
  if (value == null || value === "") return null;
  try {
    const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  } catch {
    return null;
  }
}

export function dailyStepsFromData(data, id) {
  return {
    date: data.date || id,
    steps: Math.max(0, Math.round(Number(data.steps) || 0)),
    sourceAppName: data.sourceAppName || "",
    sourceAppPackage: data.sourceAppPackage || "",
    zoneId: data.zoneId || "",
    syncedAt: optionalTimestampToDate(data.syncedAt),
    readAt: optionalTimestampToDate(data.readAt),
    sourceLatestRecordAt: optionalTimestampToDate(data.sourceLatestRecordAt),
    hasSourceTimestamp: Object.hasOwn(data, "sourceLatestRecordAt")
  };
}

export function getStepFreshness(rows, now = new Date()) {
  // Use one upload's metadata together; never combine timestamps from different sources.
  const latest = rows.reduce((best, row) => {
    const time = row.syncedAt?.getTime();
    return Number.isFinite(time) && (!best || time > best.syncedAt.getTime()) ? row : best;
  }, null);
  if (!latest) {
    return {
      tone: "warning",
      message: rows.length ? "Steps: freshness unknown" : "Steps: no synced data",
      detail: "Open Workout Step Sync on your phone to sync steps and enable automatic updates."
    };
  }

  const source = stepSourceName(latest);
  const checkedAt = latest.readAt || latest.syncedAt;
  const sourceAt = latest.sourceLatestRecordAt;
  const syncStale = now - checkedAt >= SYNC_STALE_MS;
  const sourceStale = sourceAt && now - sourceAt >= SOURCE_STALE_MS;
  const invalidClock = [checkedAt, latest.syncedAt, sourceAt]
    .some((date) => date && date - now > 5 * 60 * 1000);
  const issues = [];
  if (invalidClock) issues.push("timestamp is in the future");
  if (syncStale) issues.push(`sync overdue (${relativeAge(checkedAt, now)})`);
  if (sourceStale) issues.push(`${source} data may be stale (${relativeAge(sourceAt, now)})`);
  if (!sourceAt) issues.push(latest.hasSourceTimestamp
    ? `no ${source} records in the last 30 days`
    : "source freshness unknown");

  const timestamps = [
    `Last checked: ${checkedAt.toLocaleString()}.`,
    `Uploaded: ${latest.syncedAt.toLocaleString()}.`,
    sourceAt ? `Newest ${source} step record ends: ${sourceAt.toLocaleString()}.` : ""
  ].filter(Boolean).join(" ");
  const advice = [
    syncStale ? "Open Workout Step Sync and check automatic sync and background access." : "",
    sourceStale || (latest.hasSourceTimestamp && !sourceAt)
      ? `Open ${source} and let it sync to Health Connect; the next automatic upload will refresh the last 30 days.` : "",
    !latest.hasSourceTimestamp ? "Update the Android companion and run a sync to report source freshness." : "",
    invalidClock ? "Check the phone's date and time." : ""
  ].filter(Boolean).join(" ");
  return {
    tone: issues.length ? "warning" : "ok",
    message: issues.length ? `Steps: ${issues.join("; ")}`
      : `Steps checked ${relativeAge(checkedAt, now)} · ${source} record ${relativeAge(sourceAt, now)}`,
    detail: `${timestamps} ${advice} Freshness warnings start after 6 hours without a check or 24 hours without a recent source record. A recent record does not guarantee every day's total is complete.`.trim()
  };
}

// A source timestamp describes the whole upload, not each day's total. Once a
// past day was checked after it ended, newer sync delays do not age that day.
export function getStepDayFreshness(row, now = new Date()) {
  const currentStatus = getStepFreshness(row ? [row] : [], now);
  if (!row?.syncedAt || !/^\d{4}-\d{2}-\d{2}$/.test(row.date || "")) return currentStatus;
  const checkedAt = row.readAt || row.syncedAt;
  const sourceAt = row.sourceLatestRecordAt;
  const dayOf = (date) => dateInZone(date, row.zoneId);
  if (row.date >= dayOf(now)) return currentStatus;
  if ([checkedAt, row.syncedAt, sourceAt].some((date) => date && date - now > 5 * 60 * 1000)) return currentStatus;

  const source = stepSourceName(row);
  const timestamps = `Last checked: ${checkedAt.toLocaleString()}. Uploaded: ${row.syncedAt.toLocaleString()}.`
    + (sourceAt ? ` Newest ${source} step record ends: ${sourceAt.toLocaleString()}.` : "");
  if (dayOf(checkedAt) <= row.date) {
    return {
      tone: "warning",
      message: "Steps: this day may be incomplete",
      detail: `${timestamps} This total was last checked before the day ended. Run Workout Step Sync to refresh it.`
    };
  }
  if (sourceAt && now - sourceAt >= SOURCE_STALE_MS && dayOf(sourceAt) <= row.date) {
    return {
      tone: "warning",
      message: `Steps: ${source} has not caught up to this day`,
      detail: `${timestamps} The newest source record is before the end of this day, so this total may be incomplete. Open ${source} to sync with Health Connect, then run Workout Step Sync.`
    };
  }
  if (!sourceAt && row.hasSourceTimestamp) return currentStatus;
  return {
    tone: "ok",
    message: `Steps: saved total for ${row.date}`,
    detail: `${timestamps} This daily total was checked after the day ended. A delay in newer step records does not by itself make this older total out of sync.`
      + (!sourceAt ? " This upload did not report source freshness." : "")
      + " Saved totals can still change if the source adds or corrects records."
  };
}

function stepSourceName(row) {
  const name = row.sourceAppName || row.sourceAppPackage;
  return name === "com.gdjztech.ringconn" ? "RingConn" : name || "Step source";
}

function dateInZone(date, zoneId) {
  const options = { year: "numeric", month: "2-digit", day: "2-digit" };
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat("en-CA", { ...options, ...(zoneId ? { timeZone: zoneId } : {}) });
  } catch {
    formatter = new Intl.DateTimeFormat("en-CA", options);
  }
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function relativeAge(date, now) {
  const minutes = Math.max(0, Math.floor((now - date) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / (24 * 60))}d ago`;
}
