import {
  DEFAULT_EXERCISES,
  abbreviateExercise,
  getExerciseStyle,
  isDurationExerciseName
} from "./config.js";
import {
  getFirestorePersistenceStatus,
  signInWithGoogle,
  subscribeDailySteps,
  subscribeWorkouts,
  watchAuth
} from "./firebase.js?v=20261207-1";
import { getStepDayFreshness } from "./step-freshness.js?v=20261114-1";
import { isBiking, bikeNumber, bikeSummaryLines, bikeDetailMetrics, workoutDateKey } from "./biking.js";

const CALENDAR_DAYS = 28;
const DAYS_PER_WEEK = 7;
const VISIBLE_WORKOUT_LINES = 4;
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const COACH_ROUTINE_ORDER = ["daily-primer", "spine-hang", "foot-armor"];
const COACH_ROUTINES = {
  "daily-primer": { badge: "PRIMER", title: "Morning Primer", color: "#5cd6c8", tint: "#123133" },
  "spine-hang": { badge: "HANG", title: "Decompression Hang", color: "#78bdf4", tint: "#142b43" },
  "foot-armor": { badge: "FOOT", title: "Foot & Calf Armor", color: "#f4c56f", tint: "#3a2b13" }
};

const calendarState = {
  user: null,
  workouts: [],
  dailySteps: [],
  stepsLoaded: false,
  stepsFromCache: false,
  stepsError: false,
  authRun: 0,
  unsubscribeWorkouts: null,
  unsubscribeDailySteps: null
};

const calendarEls = {};

document.addEventListener("DOMContentLoaded", initCalendar);

function initCalendar() {
  cacheCalendarElements();
  bindCalendarEvents();
  renderCalendarSkeleton();
  setStatus("Loading", "");
  watchAuth(handleAuthState);
  // Age warnings even when Firestore hasn't changed or the tab was asleep.
  window.setInterval(renderStepFreshness, 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) renderStepFreshness();
  });
}

function cacheCalendarElements() {
  // HTML and modules can be cached independently during a static-site deployment.
  // Step details must not prevent the calendar from starting with older markup.
  ensureStepsDialog();
  ensureBikeDialog();
  ensureRoutineDialog();
  document.getElementById("stepsSync")?.remove();
  calendarEls.status = document.getElementById("calendarStatus");
  calendarEls.signInButton = document.getElementById("signInButton");
  calendarEls.refreshButton = document.getElementById("refreshButton");
  calendarEls.dateRangeLabel = document.getElementById("dateRangeLabel");
  calendarEls.grid = document.getElementById("calendarGrid");
  calendarEls.stepsDialog = document.getElementById("stepsDetailDialog");
  calendarEls.stepsHeading = document.getElementById("stepsDetailHeading");
  calendarEls.stepsStatus = document.getElementById("stepsDetailStatus");
  calendarEls.stepsDetail = document.getElementById("stepsDetailText");
  calendarEls.bikeDialog = document.getElementById("bikeDetailDialog");
  calendarEls.routineDialog = document.getElementById("routineDetailDialog");
}

function ensureRoutineDialog() {
  if (document.getElementById("routineDetailDialog")) return;
  const dialog = document.createElement("dialog");
  dialog.id = "routineDetailDialog";
  dialog.className = "steps-detail-dialog routine-detail-dialog";
  dialog.setAttribute("aria-labelledby", "routineDetailHeading");
  const heading = document.createElement("h2");
  heading.id = "routineDetailHeading";
  const details = document.createElement("div");
  details.id = "routineDetailContent";
  const form = document.createElement("form");
  form.method = "dialog";
  const close = document.createElement("button");
  close.className = "icon-text-button";
  close.textContent = "Close";
  close.autofocus = true;
  form.append(close);
  dialog.append(heading, details, form);
  document.body.append(dialog);
}

function showRoutineDetails(date, workoutId) {
  const meta = COACH_ROUTINES[workoutId] || { title: workoutId, color: "#5cd6c8" };
  document.getElementById("routineDetailHeading").textContent = `${meta.title} · ${date}`;
  const content = document.getElementById("routineDetailContent");
  content.replaceChildren();

  const rows = calendarState.workouts
    .filter((row) => workoutDateKey(row) === date && row.coach?.workoutId === workoutId)
    .sort((a, b) => a.timestamp - b.timestamp);

  const byMove = new Map();
  rows.forEach((row) => {
    const key = row.coach?.exerciseId || row.coach?.exerciseLabel || row.exerciseName;
    if (!byMove.has(key)) {
      byMove.set(key, { label: row.coach?.exerciseLabel || row.exerciseName, sets: [] });
    }
    byMove.get(key).sets.push(row);
  });

  const list = document.createElement("dl");
  list.className = "routine-detail-list";
  for (const move of byMove.values()) {
    const group = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = move.label;
    const dd = document.createElement("dd");
    dd.textContent = formatCompactRoutineSets(move.sets);
    group.append(dt, dd);
    list.append(group);
  }
  content.append(list);
  calendarEls.routineDialog.showModal();
}

function ensureBikeDialog() {
  if (document.getElementById("bikeDetailDialog")) return;
  const dialog = document.createElement("dialog");
  dialog.id = "bikeDetailDialog";
  dialog.className = "steps-detail-dialog bike-detail-dialog";
  dialog.setAttribute("aria-labelledby", "bikeDetailHeading");
  const heading = document.createElement("h2");
  heading.id = "bikeDetailHeading";
  const details = document.createElement("div");
  details.id = "bikeDetailContent";
  const form = document.createElement("form");
  form.method = "dialog";
  const close = document.createElement("button");
  close.className = "icon-text-button";
  close.textContent = "Close";
  close.autofocus = true;
  form.append(close);
  dialog.append(heading, details, form);
  document.body.append(dialog);
}

function showBikeDetails(date) {
  document.getElementById("bikeDetailHeading").textContent = `Biking · ${date}`;
  const content = document.getElementById("bikeDetailContent");
  content.replaceChildren();
  const rides = calendarState.workouts.filter((row) => isBiking(row.exerciseName) && workoutDateKey(row) === date)
    .sort((a, b) => a.timestamp - b.timestamp);
  rides.forEach((ride, index) => {
    const section = document.createElement("section");
    const subtitle = document.createElement("p");
    subtitle.textContent = `${rides.length > 1 ? `Ride ${index + 1} · ` : ""}${ride.source?.device || "Ride summary"}`;
    const metrics = document.createElement("dl");
    metrics.className = "bike-detail-metrics";
    for (const metric of bikeDetailMetrics(ride)) {
      const group = document.createElement("div");
      const label = document.createElement("dt");
      label.textContent = metric.label;
      const value = document.createElement("dd");
      value.textContent = metric.value;
      group.append(label, value);
      metrics.append(group);
    }
    section.append(subtitle, metrics);
    if (ride.source?.type === "photo") {
      const note = document.createElement("p");
      note.textContent = "Transcribed from a workout photo. Workout date supplied separately; time of day not recorded.";
      section.append(note);
    }
    content.append(section);
  });
  const progress = document.createElement("a");
  progress.href = "progress.html?exercise=Biking";
  progress.className = "bike-progress-link";
  progress.textContent = "View biking progress →";
  content.append(progress);
  calendarEls.bikeDialog.showModal();
}

function ensureStepsDialog() {
  if (document.getElementById("stepsDetailDialog")) return;

  const dialog = document.createElement("dialog");
  dialog.id = "stepsDetailDialog";
  dialog.className = "steps-detail-dialog";
  dialog.setAttribute("aria-labelledby", "stepsDetailHeading");
  dialog.setAttribute("aria-describedby", "stepsDetailStatus stepsDetailText");
  const heading = document.createElement("h2");
  heading.id = "stepsDetailHeading";
  heading.textContent = "Steps";
  const status = document.createElement("p");
  status.id = "stepsDetailStatus";
  const detail = document.createElement("p");
  detail.id = "stepsDetailText";
  const form = document.createElement("form");
  form.method = "dialog";
  const close = document.createElement("button");
  close.className = "icon-text-button";
  close.textContent = "Close";
  close.autofocus = true;
  form.append(close);
  dialog.append(heading, status, detail, form);
  document.body.append(dialog);
}

function bindCalendarEvents() {
  calendarEls.signInButton.addEventListener("click", handleSignIn);
  calendarEls.refreshButton.addEventListener("click", renderCurrentCalendar);
  calendarEls.grid.addEventListener("click", (event) => {
    const bike = event.target.closest("button.bike-line");
    if (bike) {
      showBikeDetails(bike.dataset.date);
      return;
    }
    const routine = event.target.closest("button.routine-line");
    if (routine) {
      showRoutineDetails(routine.dataset.date, routine.dataset.workoutId);
      return;
    }
    const button = event.target.closest("button.steps-line");
    if (!button) return;
    calendarEls.stepsDialog.dataset.date = button.dataset.date;
    renderStepDetails();
    calendarEls.stepsDialog.showModal();
  });
}

async function handleAuthState(user) {
  const run = ++calendarState.authRun;
  calendarEls.stepsDialog.close();
  calendarEls.bikeDialog.close();
  calendarEls.routineDialog?.close();
  calendarState.user = user;
  calendarState.workouts = [];
  calendarState.dailySteps = [];
  calendarState.stepsLoaded = false;
  calendarState.stepsFromCache = false;
  calendarState.stepsError = false;
  updateAuthUi();
  renderCalendarSkeleton();
  renderStepFreshness();

  if (calendarState.unsubscribeWorkouts) {
    calendarState.unsubscribeWorkouts();
    calendarState.unsubscribeWorkouts = null;
  }

  if (calendarState.unsubscribeDailySteps) {
    calendarState.unsubscribeDailySteps();
    calendarState.unsubscribeDailySteps = null;
  }

  if (!user) {
    calendarState.workouts = [];
    calendarState.dailySteps = [];
    renderCalendarSkeleton("Sign in to load your workout history.");
    setStatus("Sign in", "");
    return;
  }

  setStatus("Loading", "");
  try {
    const unsubscribeWorkouts = await subscribeWorkouts(user.uid, (workouts) => {
      if (run !== calendarState.authRun) return;
      calendarState.workouts = workouts;
      renderCurrentCalendar();
      setStatus(getReadyStatus(), "ok");
    }, (error) => {
      if (run !== calendarState.authRun) return;
      renderCalendarSkeleton(error.message || "Could not load workouts.");
      setStatus("Sync error", "error");
    });
    if (run !== calendarState.authRun) {
      unsubscribeWorkouts();
      return;
    }
    calendarState.unsubscribeWorkouts = unsubscribeWorkouts;
    const visibleDays = getCalendarDays();
    const unsubscribeDailySteps = await subscribeDailySteps(user.uid, dateKey(visibleDays[0]), (dailySteps, metadata) => {
      if (run !== calendarState.authRun) return;
      calendarState.dailySteps = dailySteps;
      calendarState.stepsLoaded = true;
      calendarState.stepsFromCache = Boolean(metadata?.fromCache);
      calendarState.stepsError = false;
      renderCurrentCalendar();
      setStatus(getReadyStatus(), "ok");
    }, () => {
      if (run !== calendarState.authRun) return;
      calendarState.stepsError = true;
      renderCurrentCalendar();
      setStatus("Steps error", "error");
    });
    if (run !== calendarState.authRun) {
      unsubscribeDailySteps();
      return;
    }
    calendarState.unsubscribeDailySteps = unsubscribeDailySteps;
  } catch (error) {
    if (run !== calendarState.authRun) return;
    calendarState.stepsError = true;
    renderStepFreshness();
    renderCalendarSkeleton(error.message || "Could not start Firestore.");
    setStatus("Sync error", "error");
  }
}

async function handleSignIn() {
  if (calendarState.user) {
    setStatus(getReadyStatus(), "ok");
    return;
  }

  try {
    setStatus("Signing in", "");
    await signInWithGoogle();
  } catch (error) {
    setStatus("Sign-in failed", "error");
    renderCalendarSkeleton(error.message || "Sign-in failed.");
  }
}

function updateAuthUi() {
  const label = calendarEls.signInButton.querySelector("span:last-child");
  if (label) {
    label.textContent = calendarState.user ? "Signed in" : "Sign in";
  }

  calendarEls.signInButton.title = calendarState.user
    ? `Signed in as ${calendarState.user.email || "Google user"}`
    : "Sign in with Google";
  calendarEls.signInButton.setAttribute("aria-label", calendarEls.signInButton.title);
}

function getReadyStatus() {
  return getFirestorePersistenceStatus() === "unavailable" ? "Online" : "Synced";
}

function renderCurrentCalendar() {
  const days = getCalendarDays();
  const byDate = groupRowsByDate(calendarState.workouts, days[0], days[days.length - 1]);
  const stepsByDate = new Map(calendarState.dailySteps.map((dailySteps) => [dailySteps.date, dailySteps]));
  renderCalendar(days, byDate, stepsByDate);
}

function renderStepFreshness() {
  const stepsByDate = new Map(calendarState.dailySteps.map((row) => [row.date, row]));
  calendarEls.grid.querySelectorAll("button.steps-line").forEach((button) => {
    const dailySteps = stepsByDate.get(button.dataset.date);
    const freshness = getDailyStepFreshness(dailySteps);
    const warning = freshness.tone === "warning";
    button.classList.toggle("is-warning", warning);
    button.querySelector(".material-symbols-rounded").textContent = warning ? "warning" : "directions_walk";
    const count = dailySteps ? `${dailySteps.steps.toLocaleString()} steps` : "No step data";
    const label = `${button.dataset.date}: ${count}. ${freshness.message}. View step details.`;
    button.title = label;
    button.setAttribute("aria-label", label);
  });
  if (calendarEls.stepsDialog.open) renderStepDetails();
}

function renderStepDetails() {
  const date = calendarEls.stepsDialog.dataset.date;
  const dailySteps = calendarState.dailySteps.find((row) => row.date === date);
  const freshness = getDailyStepFreshness(dailySteps);
  calendarEls.stepsHeading.textContent = `${date} · ${dailySteps ? `${dailySteps.steps.toLocaleString()} steps` : "No step data"}`;
  calendarEls.stepsStatus.textContent = freshness.message;
  calendarEls.stepsDetail.textContent = freshness.detail;
  calendarEls.stepsDialog.classList.toggle("is-warning", freshness.tone === "warning");
}

function getDailyStepFreshness(dailySteps) {
  let freshness;
  if (!calendarState.user) {
    freshness = { message: "Steps: sign in to view sync status", detail: "", tone: "" };
  } else if (calendarState.stepsError) {
    freshness = {
      message: "Steps: unable to verify sync status",
      detail: "Step updates could not be loaded. Any displayed counts may be cached. Check your connection and reload the page.",
      tone: "warning"
    };
  } else if (!calendarState.stepsLoaded) {
    freshness = { message: "Steps: loading", detail: "", tone: "" };
  } else {
    freshness = getStepDayFreshness(dailySteps);
    if (calendarState.stepsFromCache) {
      freshness.message = `Cached · ${freshness.message}`;
      freshness.detail = `Showing saved data; waiting for a server connection. ${freshness.detail}`;
      freshness.tone = "warning";
    }
  }
  return freshness;
}

function renderCalendarSkeleton(message = "") {
  const days = getCalendarDays();
  const byDate = new Map();
  renderCalendar(days, byDate, new Map());

  if (message) {
    const firstPastCell = calendarEls.grid.querySelector(".calendar-cell:not(.is-future) .workout-lines");
    if (firstPastCell) {
      firstPastCell.textContent = message;
    }
  }
}

function renderCalendar(days, workoutsByDate, stepsByDate) {
  calendarEls.grid.replaceChildren();
  calendarEls.dateRangeLabel.textContent = formatDateRange(days[0], days[days.length - 1]);
  const today = startOfDay(new Date());

  days.forEach((date) => {
    const key = dateKey(date);
    const summaries = summarizeDay(workoutsByDate.get(key) || []);
    const dailySteps = stepsByDate.get(key);
    const isToday = sameDate(date, today);
    const isFuture = date > today;

    const cell = document.createElement("article");
    cell.className = "calendar-cell";
    cell.classList.toggle("is-today", isToday);
    cell.classList.toggle("is-future", isFuture);
    cell.classList.toggle("has-workout", summaries.length > 0);
    cell.classList.toggle("has-steps", Boolean(dailySteps));
    cell.setAttribute("role", "gridcell");
    cell.setAttribute("aria-label", buildCellLabel(date, summaries, dailySteps));

    const dateBar = document.createElement("div");
    dateBar.className = "cell-date";

    const dayNumber = document.createElement("span");
    dayNumber.textContent = String(date.getDate());
    dateBar.append(dayNumber);

    if (isToday) {
      const todayLabel = document.createElement("span");
      todayLabel.className = "today-label";
      todayLabel.textContent = "Today";
      dateBar.append(todayLabel);
    }

    const showSteps = !isFuture && (dailySteps || (isToday && calendarState.user && (calendarState.stepsLoaded || calendarState.stepsError)));
    const stepsLine = document.createElement(showSteps ? "button" : "div");
    stepsLine.className = "steps-line";
    if (showSteps) {
      stepsLine.type = "button";
      stepsLine.dataset.date = key;
      stepsLine.setAttribute("aria-haspopup", "dialog");
      const stepsIcon = document.createElement("span");
      stepsIcon.className = "material-symbols-rounded";
      stepsIcon.setAttribute("aria-hidden", "true");
      stepsIcon.textContent = "directions_walk";

      const stepsCount = document.createElement("span");
      stepsCount.textContent = dailySteps ? dailySteps.steps.toLocaleString() : "—";
      stepsLine.append(stepsIcon, stepsCount);
    }

    const lines = document.createElement("div");
    lines.className = "workout-lines";

    summaries.slice(0, VISIBLE_WORKOUT_LINES).forEach((summary) => {
      const isButton = Boolean(summary.bike || summary.routine);
      const line = document.createElement(isButton ? "button" : "div");
      line.className = summary.bike
        ? "workout-line bike-line"
        : summary.routine
          ? "workout-line routine-line"
          : "workout-line";
      line.style.setProperty("--exercise-color", summary.color);
      line.style.setProperty("--exercise-bg", summary.tint);
      if (summary.bike) {
        line.type = "button";
        line.dataset.date = key;
        line.setAttribute("aria-haspopup", "dialog");
        line.setAttribute("aria-label", `${summary.fullText}. View ride details.`);
        const label = document.createElement("span");
        label.className = "bike-label";
        label.textContent = "BIKE";
        line.append(label);
        summary.lines.forEach((text, index) => {
          const metric = document.createElement("span");
          metric.className = index < 2 ? "bike-primary" : "bike-secondary";
          metric.textContent = text;
          line.append(metric);
        });
        if (summary.calories != null) {
          const calories = document.createElement("span");
          calories.className = "bike-calories";
          calories.textContent = `${summary.caloriesEstimated ? "≈" : ""}${bikeNumber(summary.calories)} cal`;
          calories.title = `${bikeNumber(summary.calories)} ${summary.caloriesEstimated ? "estimated " : ""}calories`;
          line.append(calories);
        }
      } else if (summary.routine) {
        line.type = "button";
        line.dataset.date = key;
        line.dataset.workoutId = summary.workoutId;
        line.setAttribute("aria-haspopup", "dialog");
        line.setAttribute("aria-label", `${summary.fullText}. View routine details.`);
        const badge = document.createElement("span");
        badge.className = "routine-badge";
        badge.textContent = summary.badge;
        const meta = document.createElement("span");
        meta.className = "routine-meta";
        meta.textContent = summary.detailText;
        line.append(badge, meta);
      } else {
        line.textContent = summary.shortText;
      }
      line.title = summary.fullText;
      lines.append(line);
    });

    if (summaries.length > VISIBLE_WORKOUT_LINES) {
      const moreLine = document.createElement("div");
      moreLine.className = "workout-line more-line";
      moreLine.textContent = `+${summaries.length - VISIBLE_WORKOUT_LINES} more`;
      lines.append(moreLine);
    }

    cell.append(dateBar, stepsLine, lines);
    calendarEls.grid.append(cell);
  });
  renderStepFreshness();
}

function getCalendarDays() {
  const today = startOfDay(new Date());
  const currentSunday = addDays(today, -today.getDay());
  const start = addDays(currentSunday, -(CALENDAR_DAYS - DAYS_PER_WEEK));
  return Array.from({ length: CALENDAR_DAYS }, (_, index) => addDays(start, index));
}

function groupRowsByDate(rows, startDate, endDate) {
  const start = startOfDay(startDate);
  const end = addDays(startOfDay(endDate), 1);
  const byDate = new Map();

  rows
    .filter((row) => workoutDateKey(row) >= dateKey(start) && workoutDateKey(row) < dateKey(end))
    .sort((a, b) => a.timestamp - b.timestamp)
    .forEach((row) => {
      const key = workoutDateKey(row);
      if (!byDate.has(key)) {
        byDate.set(key, []);
      }

      byDate.get(key).push(row);
    });

  return byDate;
}

function summarizeDay(rows) {
  const byExercise = new Map();
  const byRoutine = new Map();
  const rides = rows.filter((row) => isBiking(row.exerciseName));

  rows.forEach((row) => {
    if (isBiking(row.exerciseName)) return;
    const routineId = row.coach?.workoutId;
    if (routineId && COACH_ROUTINES[routineId]) {
      if (!byRoutine.has(routineId)) {
        byRoutine.set(routineId, []);
      }
      byRoutine.get(routineId).push(row);
      return;
    }
    if (!byExercise.has(row.exerciseName)) {
      byExercise.set(row.exerciseName, []);
    }

    byExercise.get(row.exerciseName).push(row);
  });

  const bikeStyle = getExerciseStyle("Biking");
  const bikeSummaries = rides.map((ride) => ({
    bike: true,
    lines: bikeSummaryLines(ride),
    calories: ride.cycling?.calories,
    caloriesEstimated: ride.cycling?.caloriesEstimated,
    fullText: `Biking: ${bikeDetailMetrics(ride).filter((m) => m.value !== "Not recorded").map((m) => `${m.label}: ${m.value}`).join(", ")}`,
    ...bikeStyle
  }));
  const exerciseSummaries = Array.from(byExercise.entries()).map(([exerciseName, sets]) => summarizeExercise(exerciseName, sets));
  const routineSummaries = Array.from(byRoutine.entries())
    .sort(([a], [b]) => COACH_ROUTINE_ORDER.indexOf(a) - COACH_ROUTINE_ORDER.indexOf(b))
    .map(([workoutId, sets]) => summarizeRoutine(workoutId, sets));
  return [...bikeSummaries, ...exerciseSummaries, ...routineSummaries];
}

function summarizeRoutine(workoutId, sets) {
  const meta = COACH_ROUTINES[workoutId];
  const moves = new Map();
  sets.forEach((row) => {
    const key = row.coach?.exerciseId || row.coach?.exerciseLabel || row.exerciseName;
    if (!moves.has(key)) {
      moves.set(key, { label: row.coach?.exerciseLabel || row.exerciseName, sets: [] });
    }
    moves.get(key).sets.push(row);
  });

  let detailText;
  if (moves.size === 1) {
    const only = Array.from(moves.values())[0];
    detailText = formatCompactRoutineSets(only.sets);
  } else {
    detailText = `${moves.size} moves`;
  }

  const fullParts = Array.from(moves.values()).map((m) => `${m.label}: ${formatCompactRoutineSets(m.sets)}`);
  return {
    routine: true,
    workoutId,
    badge: meta.badge,
    detailText,
    shortText: `${meta.badge} ${detailText}`,
    fullText: `${meta.title} (${fullParts.join(", ")})`,
    color: meta.color,
    tint: meta.tint
  };
}

function formatCompactRoutineSets(sets) {
  if (!sets.length) return "";
  const isSec = sets.every((s) => s.coach?.unit === "seconds");
  const allZeroWeight = sets.every((s) => Number(s.weight) === 0);
  const allSameReps = sets.every((s) => Number(s.reps) === Number(sets[0].reps));
  const unit = isSec ? "s" : "";

  if (allZeroWeight && allSameReps && sets.length > 1) {
    return `${sets.length}×${formatNumber(sets[0].reps)}${unit}`;
  }
  if (isSec) {
    return sets.map((s) => `${formatNumber(s.reps)}s`).join(" ");
  }
  if (allZeroWeight) {
    return sets.map((s) => formatNumber(s.reps)).join(" ");
  }
  return formatWeightedSets(sets);
}

function summarizeExercise(exerciseName, sets) {
  const exerciseStyle = getExerciseStyle(exerciseName);
  const shortName = abbreviateExercise(exerciseName);
  const isDuration = isDurationExerciseName(exerciseName);
  const isSec = sets.length > 0 && sets.every((s) => s.coach?.unit === "seconds");
  const isBodyweightOnly = (exerciseName === "Rehab" || exerciseName === "Abs") && sets.every((s) => Number(s.weight) === 0);
  const detail = isDuration
    ? formatDurationSets(sets)
    : (isSec || isBodyweightOnly)
      ? formatCompactRoutineSets(sets)
      : formatWeightedSets(sets);

  const shortText = `${shortName}${sets.length} ${detail}`;
  return {
    shortText,
    fullText: isDuration
      ? `${exerciseName}: ${sets.map((set) => `${formatNumber(set.reps)} minutes`).join(", ")}`
      : isSec
        ? `${exerciseName}: ${sets.map((set) => `${formatNumber(set.reps)}s`).join(", ")}`
        : `${exerciseName}: ${sets.map((set) => `${formatNumber(set.reps)} reps at ${formatNumber(set.weight)} lb`).join(", ")}`,
    color: exerciseStyle.color,
    tint: exerciseStyle.tint
  };
}

function formatWeightedSets(sets) {
  return sets
    .map((set) => `${formatNumber(set.reps)}@${formatNumber(set.weight)}`)
    .join(" ");
}

function formatDurationSets(sets) {
  return sets
    .map((set) => `${formatNumber(set.reps)}m`)
    .join(" ");
}

function setStatus(message, tone) {
  calendarEls.status.textContent = message;
  calendarEls.status.classList.toggle("is-ok", tone === "ok");
  calendarEls.status.classList.toggle("is-error", tone === "error");
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function sameDate(a, b) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDateRange(start, end) {
  const formatter = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric"
  });
  return `${formatter.format(start)} - ${formatter.format(end)}`;
}

function formatNumber(value) {
  const number = Number(value);
  return Number.isInteger(number) ? String(number) : number.toFixed(1);
}

function buildCellLabel(date, summaries, dailySteps) {
  const dateLabel = `${WEEKDAY_LABELS[date.getDay()]}, ${date.toLocaleDateString()}`;
  const stepLabel = dailySteps ? `${dailySteps.steps.toLocaleString()} steps` : "no step data";

  if (!summaries.length) {
    return `${dateLabel}: ${stepLabel}; no workouts`;
  }

  return `${dateLabel}: ${stepLabel}; ${summaries.map((summary) => summary.fullText).join("; ")}`;
}
