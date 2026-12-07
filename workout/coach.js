import {
  addWorkoutSet,
  deleteWorkoutSet,
  getFirestorePersistenceStatus,
  saveCoachCheckin,
  saveCoachPlan,
  sendCoachMessage,
  signInWithGoogle,
  subscribeCoachCheckins,
  subscribeCoachMessages,
  subscribeCoachPlan,
  subscribeWorkouts,
  watchAuth
} from "./firebase.js?v=20261206-2";
import {
  addDaysToKey,
  computeNextSetPrefill,
  getActiveExercisesForMode,
  getDaySchedule,
  getPlannedSetCount,
  getWeekSchedule,
  getWorkoutCategoryCompletion,
  isDurationCardioExercise,
  isTimedExercise,
  isWeightedExercise,
  localDateKey,
  parseLocalDateKey,
  shiftDayWorkoutsToNextDay,
  snapWeight,
  startOfWeekKey
} from "./coach-logic.js?v=20261206-2";
import { getExerciseVisual } from "./coach-visuals.js?v=20261206-2";

const READY_SECONDS = 5;
const DOW_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const state = {
  user: null,
  plan: null,
  workouts: [],
  messages: [],
  checkins: [],
  unsubs: [],
  viewMode: "day", // "day" | "week"
  selectedDate: localDateKey(),
  activeWorkout: null,
  activeWorkoutMode: "normal",
  activeExerciseIndex: 0,
  entryEdited: false,
  prefillKey: null,
  // Exercise countdown timer
  timerHandle: null,
  timerState: "idle", // idle | ready | work1 | switch | work2 | paused
  timerRemaining: 0,
  timerPausedFrom: null,
  // Rest timer
  restHandle: null,
  restRemaining: 0,
  audioCtx: null
};

const els = {};

document.addEventListener("DOMContentLoaded", init);

function init() {
  cacheEls();
  bindEvents();
  setStatus("Loading", "");
  watchAuth(handleAuth);
}

function cacheEls() {
  const ids = [
    "coachStatus", "signInButton", "emptySignInButton", "chatToggleButton",
    "signedOutState", "noPlanState", "dashboardView", "playerView",
    "tabDayButton", "tabWeekButton", "prevPeriodButton", "jumpTodayButton", "nextPeriodButton",
    "pillStrength", "pillCardio", "pillPrimer", "pillFoot",
    "dayViewPanel", "weekViewPanel", "weekMiniStrip",
    "dayTitleDate", "dayModeChip", "dayPlanLabel", "dayPlanNote", "dayTotalDuration",
    "dayChecklist", "shiftDayButton", "askAdjustDayButton", "toggleTravelButton", "workoutList",
    "weekRangeHeading", "weekBoardNotes", "weekBoardList",
    "painBack", "painBackVal", "painHip", "painHipVal", "painHeel", "painHeelVal",
    "painShoulder", "painShoulderVal", "painNote", "savePainButton", "painSavedBadge",
    "exitPlayerButton", "playerWorkoutTitle", "playerProgressLabel", "exerciseStepper",
    "restBanner", "restRemaining", "restAdd15", "restSkip",
    "exerciseSetBadge", "exerciseName", "prefillSourceBadge", "exerciseVisual", "exerciseCue",
    "historyStrip", "timerPanel", "timerPhaseLabel", "timerDisplay", "timerSubLabel",
    "timerStartButton", "timerResetButton", "timerQuickLogButton",
    "repsWeightPanel", "logSetButton", "logSetLabel",
    "coachRepsDown", "coachRepsUp", "coachRepsLabel", "coachRepsValue", "coachRepsSlider",
    "coachWeightControl", "coachWeightDown", "coachWeightUp", "coachWeightValue", "coachWeightSlider",
    "coachStatusLine", "todaySetsList", "prevExerciseButton", "nextExerciseButton",
    "chatDialog", "closeChatButton", "chatMessages", "chatForm", "chatInput", "chatSendButton"
  ];
  ids.forEach((id) => { els[id] = document.getElementById(id); });
}

function bindEvents() {
  els.signInButton.addEventListener("click", handleSignIn);
  els.emptySignInButton.addEventListener("click", handleSignIn);
  els.chatToggleButton.addEventListener("click", () => openChatWithPrompt(""));
  els.closeChatButton.addEventListener("click", () => els.chatDialog.close());

  // View & date navigation
  els.tabDayButton.addEventListener("click", () => setViewMode("day"));
  els.tabWeekButton.addEventListener("click", () => setViewMode("week"));
  els.prevPeriodButton.addEventListener("click", () => {
    const step = state.viewMode === "week" ? -7 : -1;
    state.selectedDate = addDaysToKey(state.selectedDate, step);
    renderDashboard();
  });
  els.nextPeriodButton.addEventListener("click", () => {
    const step = state.viewMode === "week" ? 7 : 1;
    state.selectedDate = addDaysToKey(state.selectedDate, step);
    renderDashboard();
  });
  els.jumpTodayButton.addEventListener("click", () => {
    state.selectedDate = localDateKey();
    renderDashboard();
  });

  els.shiftDayButton.addEventListener("click", handleShiftDayToTomorrow);
  els.askAdjustDayButton.addEventListener("click", () => {
    openChatWithPrompt(`Can you adjust my workouts for ${formatLongDate(state.selectedDate)} (${state.selectedDate})? `);
  });
  els.toggleTravelButton.addEventListener("click", handleToggleTravelMode);

  // Pain sliders
  [
    [els.painBack, els.painBackVal],
    [els.painHip, els.painHipVal],
    [els.painHeel, els.painHeelVal],
    [els.painShoulder, els.painShoulderVal]
  ].forEach(([input, out]) => {
    input.addEventListener("input", () => { out.textContent = input.value; });
  });
  els.savePainButton.addEventListener("click", handleSavePain);

  // Player controls
  els.exitPlayerButton.addEventListener("click", exitPlayer);
  els.prevExerciseButton.addEventListener("click", () => selectExercise(state.activeExerciseIndex - 1));
  els.nextExerciseButton.addEventListener("click", handleNextOrFinish);

  els.coachRepsSlider.addEventListener("input", () => {
    state.entryEdited = true;
    setRepsDisplay(els.coachRepsSlider.value);
  });
  els.coachRepsDown.addEventListener("click", () => {
    state.entryEdited = true;
    const step = Number(els.coachRepsSlider.step) || 1;
    setRepsDisplay(Number(els.coachRepsSlider.value) - step);
  });
  els.coachRepsUp.addEventListener("click", () => {
    state.entryEdited = true;
    const step = Number(els.coachRepsSlider.step) || 1;
    setRepsDisplay(Number(els.coachRepsSlider.value) + step);
  });

  els.coachWeightSlider.addEventListener("input", () => {
    state.entryEdited = true;
    setWeightDisplay(els.coachWeightSlider.value);
  });
  els.coachWeightDown.addEventListener("click", () => {
    state.entryEdited = true;
    setWeightDisplay(Number(els.coachWeightSlider.value) - 2.5);
  });
  els.coachWeightUp.addEventListener("click", () => {
    state.entryEdited = true;
    setWeightDisplay(Number(els.coachWeightSlider.value) + 2.5);
  });

  els.logSetButton.addEventListener("click", handleLogCurrentSet);

  // Timers
  els.timerStartButton.addEventListener("click", handleTimerStartPause);
  els.timerResetButton.addEventListener("click", resetExerciseTimer);
  els.timerQuickLogButton.addEventListener("click", () => logTimedExerciseSet());
  els.restAdd15.addEventListener("click", () => adjustRest(15));
  els.restSkip.addEventListener("click", stopRestTimer);

  // Chat
  els.chatForm.addEventListener("submit", handleChatSubmit);
  document.querySelectorAll(".quick-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      els.chatInput.value = btn.dataset.prompt || "";
      els.chatInput.focus();
    });
  });
}

function setViewMode(mode) {
  state.viewMode = mode;
  els.tabDayButton.classList.toggle("is-active", mode === "day");
  els.tabDayButton.setAttribute("aria-selected", String(mode === "day"));
  els.tabWeekButton.classList.toggle("is-active", mode === "week");
  els.tabWeekButton.setAttribute("aria-selected", String(mode === "week"));
  els.dayViewPanel.hidden = mode !== "day";
  els.weekViewPanel.hidden = mode !== "week";
  renderDashboard();
}

function openChatWithPrompt(prefill) {
  els.chatDialog.showModal();
  if (prefill) {
    els.chatInput.value = prefill;
    els.chatInput.focus();
  }
  scrollChatBottom();
}

async function handleAuth(user) {
  state.user = user;
  state.unsubs.forEach((fn) => fn?.());
  state.unsubs = [];

  const label = els.signInButton.querySelector("span:last-child");
  if (label) label.textContent = user ? "Signed in" : "Sign in";

  if (!user) {
    state.plan = null;
    state.workouts = [];
    state.messages = [];
    state.checkins = [];
    setStatus("Sign in", "");
    renderVisibility();
    return;
  }

  setStatus("Loading", "");
  try {
    const u1 = await subscribeWorkouts(user.uid, (workouts) => {
      state.workouts = workouts;
      renderAll();
      setStatus(getReadyStatus(), "ok");
    }, (err) => setStatus(err.message || "Sync error", "error"));

    const u2 = await subscribeCoachPlan(user.uid, (plan) => {
      state.plan = plan;
      if (state.activeWorkout && plan?.workouts) {
        const refreshed = plan.workouts.find((w) => w.id === state.activeWorkout.id);
        if (refreshed) state.activeWorkout = refreshed;
      }
      renderAll();
    }, (err) => setStatus(err.message || "Plan error", "error"));

    const u3 = await subscribeCoachMessages(user.uid, (msgs) => {
      state.messages = msgs;
      renderChat();
    }, () => {});

    const u4 = await subscribeCoachCheckins(user.uid, (rows) => {
      state.checkins = rows;
      hydrateTodayPain();
    }, () => {});

    state.unsubs = [u1, u2, u3, u4];
  } catch (err) {
    setStatus(err.message || "Sync error", "error");
  }
}

async function handleSignIn() {
  if (state.user) return;
  try {
    setStatus("Signing in", "");
    await signInWithGoogle();
  } catch (err) {
    setStatus(err.message || "Sign-in failed", "error");
  }
}

function getReadyStatus() {
  return getFirestorePersistenceStatus() === "unavailable" ? "Online" : "Synced";
}

function setStatus(text, tone) {
  els.coachStatus.textContent = text;
  els.coachStatus.classList.toggle("is-ok", tone === "ok");
  els.coachStatus.classList.toggle("is-error", tone === "error");
}

function renderVisibility() {
  const signedIn = Boolean(state.user);
  const hasPlan = Boolean(state.plan?.workouts?.length);
  const inPlayer = Boolean(state.activeWorkout);
  els.signedOutState.hidden = signedIn;
  els.noPlanState.hidden = !signedIn || hasPlan;
  els.dashboardView.hidden = !signedIn || !hasPlan || inPlayer;
  els.playerView.hidden = !signedIn || !hasPlan || !inPlayer;
}

function renderAll() {
  renderVisibility();
  if (!state.user || !state.plan?.workouts?.length) return;
  if (state.activeWorkout) {
    renderPlayer();
  } else {
    renderDashboard();
  }
}

function renderDashboard() {
  if (!state.plan) return;
  const plan = state.plan;
  const todayKey = localDateKey();
  const selDate = parseLocalDateKey(state.selectedDate);
  const weekStart = startOfWeekKey(selDate);
  const weekDays = getWeekSchedule(plan, state.workouts, weekStart);

  // Weekly progress strip (for the selected week)
  const prog = getWorkoutCategoryCompletion(state.workouts, plan, selDate);
  updateWeekPill(els.pillStrength, prog.counts.strength, prog.targets.strength || 3);
  updateWeekPill(els.pillCardio, prog.counts.cardio, prog.targets.cardio || 3);
  updateWeekPill(els.pillPrimer, prog.counts.primer, prog.targets.primer || 6);
  updateWeekPill(els.pillFoot, prog.counts.footArmor, prog.targets.footArmor || 3);

  const planTravel = String(plan.mode || "").toLowerCase().includes("travel");
  els.toggleTravelButton.textContent = planTravel ? "Exit Travel Mode" : "Travel Mode";

  if (state.viewMode === "day") {
    renderDayPanel(weekDays, todayKey);
  } else {
    renderWeekBoard(weekDays, todayKey);
  }
}

function renderDayPanel(weekDays, todayKey) {
  const plan = state.plan;
  const selectedDay = weekDays.find((d) => d.date === state.selectedDate) || {
    ...getDaySchedule(plan, state.selectedDate),
    items: [],
    completedCount: 0,
    allDone: false
  };

  // Interactive 7-day mini strip
  els.weekMiniStrip.replaceChildren();
  for (const d of weekDays) {
    const dt = parseLocalDateKey(d.date);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `day-strip-btn${d.date === state.selectedDate ? " is-selected" : ""}${d.date === todayKey ? " is-today" : ""}`;
    btn.addEventListener("click", () => {
      state.selectedDate = d.date;
      renderDashboard();
    });

    const dow = document.createElement("span");
    dow.className = "day-strip-dow";
    dow.textContent = DOW_SHORT[dt.getDay()];

    const num = document.createElement("span");
    num.className = "day-strip-num";
    num.textContent = String(dt.getDate());

    const dot = document.createElement("span");
    dot.className = `day-strip-dot${d.allDone ? " is-done" : ""}${d.isTravel && !d.allDone ? " is-travel" : ""}`;
    if (d.allDone) {
      dot.textContent = "✓";
    } else if (d.isRest) {
      dot.textContent = "Rest";
    } else if (d.isTravel) {
      dot.textContent = "✈";
    } else {
      dot.textContent = `${d.completedCount}/${d.items.length}`;
    }

    btn.append(dow, num, dot);
    els.weekMiniStrip.append(btn);
  }

  // Selected Day Plan Card
  const isToday = selectedDay.date === todayKey;
  els.dayTitleDate.textContent = `${formatLongDate(selectedDay.date)}${isToday ? " · TODAY" : ""}`;
  els.dayPlanLabel.textContent = selectedDay.label;
  els.dayPlanNote.textContent = selectedDay.note || plan.scheduleNotes || "";
  els.dayTotalDuration.textContent = selectedDay.totalMinutes > 0 ? `~${selectedDay.totalMinutes} min` : "Rest";

  if (selectedDay.isTravel) {
    els.dayModeChip.textContent = "Travel Mode";
    els.dayModeChip.className = "mode-badge is-travel";
    els.dayModeChip.hidden = false;
  } else if (selectedDay.allDone) {
    els.dayModeChip.textContent = "All Done ✓";
    els.dayModeChip.className = "mode-badge";
    els.dayModeChip.hidden = false;
  } else {
    els.dayModeChip.hidden = true;
  }

  // Day's ordered workout checklist
  els.dayChecklist.replaceChildren();
  if (!selectedDay.items.length) {
    const rest = document.createElement("p");
    rest.className = "muted";
    rest.textContent = "Rest & recovery day — no structured sessions scheduled. Enjoy a comfortable walk or open any workout below.";
    els.dayChecklist.append(rest);
  } else {
    selectedDay.items.forEach(({ workout, completed }, idx) => {
      const activeEx = getActiveExercisesForMode(workout, selectedDay.mode);
      const row = document.createElement("div");
      row.className = `checklist-item${completed ? " is-done" : ""}`;

      const left = document.createElement("div");
      left.className = "checklist-item-left";

      const badge = document.createElement("span");
      badge.className = "checklist-badge";
      badge.textContent = completed ? "✓" : String(idx + 1);

      const info = document.createElement("div");
      const title = document.createElement("div");
      title.className = "checklist-title";
      title.textContent = `${workout.name} (${workout.estimatedMinutes || 15}m)`;
      const meta = document.createElement("div");
      meta.className = "checklist-meta";
      meta.textContent = activeEx.map((e) => e.name).join(" · ");
      info.append(title, meta);

      left.append(badge, info);

      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = `${completed ? "secondary-cta" : "primary-cta"} checklist-start-btn`;
      startBtn.textContent = completed ? "Open" : "Start";
      startBtn.addEventListener("click", () => startWorkout(workout, selectedDay.mode));

      row.append(left, startBtn);
      els.dayChecklist.append(row);
    });
  }

  els.shiftDayButton.hidden = selectedDay.items.length === 0;

  // Extra / swap workouts drawer
  els.workoutList.replaceChildren();
  for (const w of plan.workouts) {
    const activeEx = getActiveExercisesForMode(w, selectedDay.mode);
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "workout-tile";
    tile.addEventListener("click", () => startWorkout(w, selectedDay.mode));

    const top = document.createElement("div");
    top.className = "workout-tile-top";
    const title = document.createElement("span");
    title.className = "workout-tile-title";
    title.textContent = w.name;
    const dur = document.createElement("span");
    dur.className = "duration-chip";
    dur.textContent = `${w.estimatedMinutes || 15}m`;
    top.append(title, dur);

    const meta = document.createElement("span");
    meta.className = "workout-tile-meta";
    meta.textContent = activeEx.map((e) => e.name).join(" · ");

    tile.append(top, meta);
    els.workoutList.append(tile);
  }
}

function renderWeekBoard(weekDays, todayKey) {
  const first = weekDays[0]?.date;
  const last = weekDays[weekDays.length - 1]?.date;
  els.weekRangeHeading.textContent = first && last
    ? `${formatShortMonthDay(first)} – ${formatShortMonthDay(last)}`
    : "Week Schedule";
  els.weekBoardNotes.textContent = state.plan?.scheduleNotes || "Tap any workout to start, or tap a day header to inspect.";

  els.weekBoardList.replaceChildren();
  for (const d of weekDays) {
    const card = document.createElement("div");
    card.className = `week-day-card${d.date === todayKey ? " is-today" : ""}${d.allDone ? " is-all-done" : ""}`;

    const top = document.createElement("div");
    top.className = "week-day-top";
    top.addEventListener("click", () => {
      state.selectedDate = d.date;
      setViewMode("day");
    });

    const heading = document.createElement("div");
    heading.className = "week-day-heading";

    const name = document.createElement("span");
    name.className = "week-day-name";
    name.textContent = formatLongDate(d.date);
    heading.append(name);

    if (d.date === todayKey) {
      const tag = document.createElement("span");
      tag.className = "mode-badge";
      tag.textContent = "Today";
      heading.append(tag);
    }
    if (d.isTravel) {
      const tag = document.createElement("span");
      tag.className = "mode-badge is-travel";
      tag.textContent = "Travel";
      heading.append(tag);
    }

    const dur = document.createElement("span");
    dur.className = "duration-chip";
    dur.textContent = d.totalMinutes > 0 ? `${d.totalMinutes}m` : "Rest";

    top.append(heading, dur);
    card.append(top);

    const subtitle = document.createElement("div");
    subtitle.className = "week-day-label";
    subtitle.textContent = d.note ? `${d.label} — ${d.note}` : d.label;
    card.append(subtitle);

    const chips = document.createElement("div");
    chips.className = "week-day-chips";
    if (!d.items.length) {
      const restChip = document.createElement("span");
      restChip.className = "muted small";
      restChip.textContent = "Rest / recovery";
      chips.append(restChip);
    } else {
      for (const { workout, completed } of d.items) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `week-workout-chip${completed ? " is-done" : ""}`;
        chip.textContent = `${completed ? "✓ " : ""}${workout.name} · ${workout.estimatedMinutes || 15}m`;
        chip.addEventListener("click", () => {
          state.selectedDate = d.date;
          startWorkout(workout, d.mode);
        });
        chips.append(chip);
      }
    }
    card.append(chips);
    els.weekBoardList.append(card);
  }
}

function updateWeekPill(el, count, target) {
  el.querySelector(".week-pill-val").textContent = `${count}/${target}`;
  el.classList.toggle("is-hit", count >= target);
}

async function handleShiftDayToTomorrow() {
  if (!state.user || !state.plan) return;
  const nextPlan = shiftDayWorkoutsToNextDay(state.plan, state.selectedDate);
  try {
    setStatus("Rescheduling", "");
    await saveCoachPlan(state.user.uid, nextPlan, "web");
    setStatus(getReadyStatus(), "ok");
  } catch (err) {
    setStatus(err.message || "Could not shift day", "error");
  }
}

async function handleToggleTravelMode() {
  if (!state.user || !state.plan) return;
  const cur = String(state.plan.mode || "phase-1").toLowerCase();
  const nextMode = cur.includes("travel") ? "phase-1" : "travel";
  const nextPlan = { ...state.plan, mode: nextMode, version: (Number(state.plan.version) || 1) + 1 };
  try {
    setStatus("Saving mode", "");
    await saveCoachPlan(state.user.uid, nextPlan, "web");
    setStatus(getReadyStatus(), "ok");
  } catch (err) {
    setStatus(err.message || "Could not update mode", "error");
  }
}

function hydrateTodayPain() {
  const today = localDateKey();
  const entry = state.checkins.find((c) => (c.date || c.id) === today);
  if (!entry) return;
  els.painBack.value = String(entry.lowBack ?? 0);
  els.painBackVal.textContent = els.painBack.value;
  els.painHip.value = String(entry.rightHip ?? 0);
  els.painHipVal.textContent = els.painHip.value;
  els.painHeel.value = String(entry.heelNerve ?? 0);
  els.painHeelVal.textContent = els.painHeel.value;
  els.painShoulder.value = String(entry.rightShoulder ?? 0);
  els.painShoulderVal.textContent = els.painShoulder.value;
  els.painNote.value = entry.note || "";
  els.painSavedBadge.textContent = "Saved today";
}

async function handleSavePain() {
  if (!state.user) return;
  const today = localDateKey();
  try {
    els.savePainButton.disabled = true;
    await saveCoachCheckin(state.user.uid, today, {
      lowBack: Number(els.painBack.value),
      rightHip: Number(els.painHip.value),
      heelNerve: Number(els.painHeel.value),
      rightShoulder: Number(els.painShoulder.value),
      note: els.painNote.value
    });
    els.painSavedBadge.textContent = "Saved today ✓";
  } catch (err) {
    els.painSavedBadge.textContent = err.message || "Save failed";
  } finally {
    els.savePainButton.disabled = false;
  }
}

/* ==================== GUIDED PLAYER ==================== */

function startWorkout(workout, modeOverride) {
  state.activeWorkout = workout;
  state.activeWorkoutMode = modeOverride || state.plan?.mode || "normal";
  state.activeExerciseIndex = 0;
  state.entryEdited = false;
  state.prefillKey = null;
  stopExerciseTimer();
  stopRestTimer();
  renderAll();
}

function exitPlayer() {
  stopExerciseTimer();
  stopRestTimer();
  state.activeWorkout = null;
  state.entryEdited = false;
  state.prefillKey = null;
  renderAll();
}

function getPlayerExercises() {
  return getActiveExercisesForMode(state.activeWorkout, state.activeWorkoutMode || state.plan?.mode || "");
}

function selectExercise(index) {
  const exercises = getPlayerExercises();
  if (index < 0 || index >= exercises.length) return;
  stopExerciseTimer();
  state.activeExerciseIndex = index;
  state.entryEdited = false;
  state.prefillKey = null;
  els.coachStatusLine.textContent = "";
  renderPlayer();
}

function handleNextOrFinish() {
  const exercises = getPlayerExercises();
  if (state.activeExerciseIndex < exercises.length - 1) {
    selectExercise(state.activeExerciseIndex + 1);
  } else {
    exitPlayer();
    els.painPulseCard?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function renderPlayer() {
  const exercises = getPlayerExercises();
  if (!exercises.length) {
    exitPlayer();
    return;
  }
  if (state.activeExerciseIndex >= exercises.length) {
    state.activeExerciseIndex = exercises.length - 1;
  }

  const ex = exercises[state.activeExerciseIndex];
  const todayKey = localDateKey();
  const prefill = computeNextSetPrefill(state.workouts, ex, todayKey);
  const targetSets = getPlannedSetCount(ex, prefill.previousSession.sets);

  els.playerWorkoutTitle.textContent = state.activeWorkout.name;
  els.playerProgressLabel.textContent = `Exercise ${state.activeExerciseIndex + 1} of ${exercises.length}`;

  els.exerciseStepper.replaceChildren();
  exercises.forEach((item, idx) => {
    const p = computeNextSetPrefill(state.workouts, item, todayKey);
    const total = getPlannedSetCount(item, p.previousSession.sets);
    const done = p.todaySets.length >= total;
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = `step-pill${idx === state.activeExerciseIndex ? " is-active" : ""}${done ? " is-done" : ""}`;
    pill.textContent = `${done ? "✓ " : ""}${idx + 1}. ${item.name}`;
    pill.addEventListener("click", () => selectExercise(idx));
    els.exerciseStepper.append(pill);
  });

  els.exerciseSetBadge.textContent = `Set ${prefill.setIndex + 1} of ${targetSets}${ex.type?.includes("per_side") ? " · Per Side" : ""}`;
  els.exerciseName.textContent = ex.name;

  const sourceLabels = {
    "history": `Prefilled from ${prefill.previousSession.date}`,
    "today-last": "Matches last set",
    "plan-warmup": "Warm-up target",
    "plan": "Plan target"
  };
  els.prefillSourceBadge.textContent = sourceLabels[prefill.source] || "Plan";

  const visual = getExerciseVisual(ex.visual || ex.id);
  els.exerciseVisual.innerHTML = visual.svg;
  els.exerciseCue.textContent = ex.cue || visual.caption;

  if (prefill.previousSession.sets.length) {
    const summary = prefill.previousSession.sets.map((s) => formatSetBrief(s, ex)).join(" · ");
    els.historyStrip.textContent = `Last (${prefill.previousSession.date}): ${summary}`;
    els.historyStrip.hidden = false;
  } else {
    els.historyStrip.hidden = true;
  }

  const timed = isTimedExercise(ex);
  els.timerPanel.hidden = !timed;
  els.repsWeightPanel.hidden = timed;

  if (timed) {
    if (state.timerState === "idle") {
      els.timerPhaseLabel.textContent = ex.type === "timer_per_side" ? "Side 1 Ready" : "Ready";
      els.timerDisplay.textContent = formatClock(ex.durationSeconds || 25);
      els.timerSubLabel.textContent = ex.type === "timer_per_side"
        ? `5s prep → ${ex.durationSeconds}s Side 1 → 5s switch → ${ex.durationSeconds}s Side 2`
        : `5s prep → ${ex.durationSeconds}s hold → auto-log`;
      els.timerStartButton.querySelector("span:last-child").textContent = "Start Timer";
    }
  } else {
    configureRepWeightInputs(ex, prefill, todayKey);
  }

  els.todaySetsList.replaceChildren();
  if (prefill.todaySets.length) {
    els.todaySetsList.hidden = false;
    prefill.todaySets.forEach((s, idx) => {
      const chip = document.createElement("span");
      chip.className = "today-set-chip";
      const txt = document.createElement("span");
      txt.textContent = `#${idx + 1}: ${formatSetBrief(s, ex)}`;
      const del = document.createElement("button");
      del.type = "button";
      del.title = "Undo set";
      del.textContent = "×";
      del.addEventListener("click", () => handleDeleteLoggedSet(s));
      chip.append(txt, del);
      els.todaySetsList.append(chip);
    });
  } else {
    els.todaySetsList.hidden = true;
  }

  els.prevExerciseButton.disabled = state.activeExerciseIndex === 0;
  els.nextExerciseButton.textContent = state.activeExerciseIndex === exercises.length - 1
    ? "Finish & Pain Check"
    : "Next Exercise →";
}

function configureRepWeightInputs(ex, prefill, todayKey) {
  const isCardio = isDurationCardioExercise(ex);
  const weighted = isWeightedExercise(ex);
  const step = isCardio ? (ex.trackerExerciseName === "Biking" ? 1 : 5) : 1;

  els.coachRepsLabel.textContent = isCardio ? "Minutes" : "Reps";
  els.coachRepsDown.textContent = isCardio ? `-${step}` : "-1";
  els.coachRepsUp.textContent = isCardio ? `+${step}` : "+1";
  els.coachRepsSlider.min = "1";
  els.coachRepsSlider.max = String(isCardio ? 120 : 30);
  els.coachRepsSlider.step = String(step);
  els.coachWeightControl.hidden = !weighted;

  const key = `${ex.id}:${todayKey}:${prefill.setIndex}`;
  if (!state.entryEdited || state.prefillKey !== key) {
    state.prefillKey = key;
    state.entryEdited = false;
    setRepsDisplay(prefill.reps, isCardio);
    if (weighted) {
      const maxW = Math.max(150, Math.ceil((prefill.weight + 20) / 25) * 25);
      els.coachWeightSlider.max = String(maxW);
      setWeightDisplay(prefill.weight);
    }
  }

  refreshLogButtonLabel();
}

function setRepsDisplay(val, isCardioOverride) {
  const ex = getPlayerExercises()[state.activeExerciseIndex];
  const isCardio = isCardioOverride ?? isDurationCardioExercise(ex);
  const min = Number(els.coachRepsSlider.min) || 1;
  const max = Number(els.coachRepsSlider.max) || 30;
  const clamped = Math.min(max, Math.max(min, Math.round(Number(val) || min)));
  els.coachRepsSlider.value = String(clamped);
  els.coachRepsValue.textContent = isCardio ? `${clamped} min` : String(clamped);
  refreshLogButtonLabel();
}

function setWeightDisplay(val) {
  const snapped = snapWeight(val);
  if (snapped > Number(els.coachWeightSlider.max)) {
    els.coachWeightSlider.max = String(Math.ceil(snapped / 25) * 25);
  }
  els.coachWeightSlider.value = String(snapped);
  els.coachWeightValue.textContent = `${snapped} lb`;
  refreshLogButtonLabel();
}

function refreshLogButtonLabel() {
  const ex = getPlayerExercises()[state.activeExerciseIndex];
  if (!ex || isTimedExercise(ex)) return;
  const prefill = computeNextSetPrefill(state.workouts, ex, localDateKey());
  const isCardio = isDurationCardioExercise(ex);
  const weighted = isWeightedExercise(ex);
  els.logSetLabel.textContent = isCardio
    ? `Log ${els.coachRepsSlider.value} min`
    : weighted
      ? `Log Set ${prefill.setIndex + 1} (${els.coachRepsSlider.value} × ${els.coachWeightSlider.value} lb)`
      : `Done — Log Set ${prefill.setIndex + 1} (${els.coachRepsSlider.value} reps)`;
}

async function handleLogCurrentSet() {
  const ex = getPlayerExercises()[state.activeExerciseIndex];
  if (!state.user || !ex) return;
  const weighted = isWeightedExercise(ex);
  const reps = Number(els.coachRepsSlider.value) || 1;
  const weight = weighted ? snapWeight(els.coachWeightSlider.value) : 0;

  els.logSetButton.disabled = true;
  state.entryEdited = false;
  try {
    await addWorkoutSet(state.user.uid, {
      exerciseName: ex.trackerExerciseName || ex.name,
      reps,
      weight,
      timestamp: new Date(),
      coach: {
        workoutId: state.activeWorkout.id,
        exerciseId: ex.id,
        exerciseLabel: ex.name
      }
    });
    els.coachStatusLine.textContent = "Logged ✓";
    els.coachStatusLine.className = "entry-status is-ok";
    playChime(660, 0.12);
    if (ex.restSeconds) startRestTimer(ex.restSeconds);
  } catch (err) {
    els.coachStatusLine.textContent = err.message || "Save failed";
    els.coachStatusLine.className = "entry-status is-error";
  } finally {
    window.setTimeout(() => { els.logSetButton.disabled = false; }, 450);
  }
}

async function logTimedExerciseSet() {
  const ex = getPlayerExercises()[state.activeExerciseIndex];
  if (!state.user || !ex) return;
  const secs = Number(ex.durationSeconds) || 25;
  try {
    await addWorkoutSet(state.user.uid, {
      exerciseName: ex.trackerExerciseName || "Rehab",
      reps: secs,
      weight: 0,
      timestamp: new Date(),
      coach: {
        workoutId: state.activeWorkout.id,
        exerciseId: ex.id,
        exerciseLabel: ex.name,
        unit: "seconds"
      }
    });
    if (ex.restSeconds) startRestTimer(ex.restSeconds);
  } catch (err) {
    setStatus(err.message || "Log error", "error");
  }
}

async function handleDeleteLoggedSet(workout) {
  if (!state.user || !workout?.id) return;
  try {
    await deleteWorkoutSet(state.user.uid, workout.id);
  } catch (err) {
    setStatus(err.message || "Delete failed", "error");
  }
}

/* ==================== AUTO TIMERS + WEB AUDIO ==================== */

function handleTimerStartPause() {
  const ex = getPlayerExercises()[state.activeExerciseIndex];
  if (!ex) return;
  ensureAudio();

  if (state.timerState === "idle") {
    state.timerState = "ready";
    state.timerRemaining = READY_SECONDS;
    startTicking(ex);
    return;
  }

  if (state.timerState === "paused") {
    state.timerState = state.timerPausedFrom || "work1";
    startTicking(ex);
    return;
  }

  window.clearInterval(state.timerHandle);
  state.timerHandle = null;
  state.timerPausedFrom = state.timerState;
  state.timerState = "paused";
  els.timerPhaseLabel.textContent = "Paused";
  els.timerStartButton.querySelector("span:last-child").textContent = "Resume";
}

function startTicking(ex) {
  window.clearInterval(state.timerHandle);
  renderTimerUi(ex);
  els.timerStartButton.querySelector("span:last-child").textContent = "Pause";

  state.timerHandle = window.setInterval(() => {
    state.timerRemaining -= 1;
    if (state.timerRemaining > 0) {
      if (state.timerRemaining <= 3) playChime(440, 0.08);
      renderTimerUi(ex);
      return;
    }

    const perSide = ex.type === "timer_per_side";
    if (state.timerState === "ready") {
      playChime(880, 0.22);
      state.timerState = "work1";
      state.timerRemaining = Number(ex.durationSeconds) || 25;
      renderTimerUi(ex);
    } else if (state.timerState === "work1" && perSide) {
      playChime(660, 0.2);
      state.timerState = "switch";
      state.timerRemaining = READY_SECONDS;
      renderTimerUi(ex);
    } else if (state.timerState === "switch") {
      playChime(880, 0.22);
      state.timerState = "work2";
      state.timerRemaining = Number(ex.durationSeconds) || 25;
      renderTimerUi(ex);
    } else {
      playChime(988, 0.16);
      window.setTimeout(() => playChime(1318, 0.28), 180);
      stopExerciseTimer();
      logTimedExerciseSet();
    }
  }, 1000);
}

function renderTimerUi(ex) {
  const ring = els.timerPanel.querySelector(".timer-ring-box");
  ring.classList.remove("is-ready", "is-work");
  if (state.timerState === "ready") {
    els.timerPhaseLabel.textContent = "Get Ready";
    ring.classList.add("is-ready");
  } else if (state.timerState === "work1") {
    els.timerPhaseLabel.textContent = ex.type === "timer_per_side" ? "Side 1 — Hold" : "Hold";
    ring.classList.add("is-work");
  } else if (state.timerState === "switch") {
    els.timerPhaseLabel.textContent = "Switch Sides";
    ring.classList.add("is-ready");
  } else if (state.timerState === "work2") {
    els.timerPhaseLabel.textContent = "Side 2 — Hold";
    ring.classList.add("is-work");
  }
  els.timerDisplay.textContent = formatClock(state.timerRemaining);
}

function resetExerciseTimer() {
  stopExerciseTimer();
  renderPlayer();
}

function stopExerciseTimer() {
  window.clearInterval(state.timerHandle);
  state.timerHandle = null;
  state.timerState = "idle";
  state.timerPausedFrom = null;
  const ring = els.timerPanel?.querySelector(".timer-ring-box");
  ring?.classList.remove("is-ready", "is-work");
}

function startRestTimer(seconds) {
  stopRestTimer();
  state.restRemaining = Number(seconds) || 60;
  els.restBanner.hidden = false;
  els.restRemaining.textContent = formatClock(state.restRemaining);
  state.restHandle = window.setInterval(() => {
    state.restRemaining -= 1;
    if (state.restRemaining <= 0) {
      playChime(784, 0.22);
      stopRestTimer();
      return;
    }
    els.restRemaining.textContent = formatClock(state.restRemaining);
  }, 1000);
}

function adjustRest(delta) {
  state.restRemaining = Math.max(5, state.restRemaining + delta);
  els.restRemaining.textContent = formatClock(state.restRemaining);
}

function stopRestTimer() {
  window.clearInterval(state.restHandle);
  state.restHandle = null;
  state.restRemaining = 0;
  if (els.restBanner) els.restBanner.hidden = true;
}

function ensureAudio() {
  if (!state.audioCtx && (window.AudioContext || window.webkitAudioContext)) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    state.audioCtx = new Ctx();
  }
  if (state.audioCtx?.state === "suspended") {
    state.audioCtx.resume().catch(() => {});
  }
}

function playChime(freq, duration) {
  try {
    ensureAudio();
    if (!state.audioCtx) return;
    const osc = state.audioCtx.createOscillator();
    const gain = state.audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.14, state.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, state.audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(state.audioCtx.destination);
    osc.start();
    osc.stop(state.audioCtx.currentTime + duration);
  } catch {
    // Audio optional
  }
}

/* ==================== SHARED COACH CHAT ==================== */

function renderChat() {
  els.chatMessages.replaceChildren();
  if (!state.messages.length) {
    const empty = document.createElement("p");
    empty.className = "muted small";
    empty.textContent = "Ask your coach to adjust a specific day's workouts, shift missed days, or review your recent workouts & nutrition.";
    els.chatMessages.append(empty);
    return;
  }

  for (const m of state.messages) {
    if (m.role === "user" && m.text) {
      els.chatMessages.append(buildBubble("user", m.text, m.createdAt, m.source));
    }
    if (m.role === "assistant" && (m.reply || m.text)) {
      els.chatMessages.append(buildBubble("coach", m.reply || m.text, m.createdAt, m.source, m.planUpdated, m.planChangeSummary));
    } else if (m.role === "user") {
      if (m.status === "pending" || m.status === "processing") {
        const thinking = m.status === "processing" ? "Coach is checking your logs & updating your schedule..." : "Waiting for Coach worker...";
        els.chatMessages.append(buildBubble("coach", thinking, m.updatedAt, "live"));
      } else if (m.status === "error") {
        els.chatMessages.append(buildBubble("coach", `Error: ${m.error || "Could not process message."}`, m.updatedAt, "error"));
      } else if (m.reply) {
        els.chatMessages.append(buildBubble("coach", m.reply, m.updatedAt, "in-app-coach", m.planUpdated, m.planChangeSummary));
      }
    }
  }
  scrollChatBottom();
}

function buildBubble(who, text, iso, source, planUpdated = false, planSummary = "") {
  const div = document.createElement("div");
  div.className = `chat-bubble ${who === "user" ? "is-user" : "is-coach"}`;

  const meta = document.createElement("span");
  meta.className = "chat-meta";
  const srcTag = source === "antigravity" ? " · from Antigravity" : "";
  meta.textContent = `${who === "user" ? "You" : "Coach"}${srcTag}${iso ? " · " + formatShortTime(iso) : ""}`;
  div.append(meta, document.createTextNode(text));

  if (planUpdated) {
    const pill = document.createElement("span");
    pill.className = "chat-plan-pill";
    pill.textContent = `Plan updated live ✓${planSummary ? " — " + planSummary : ""}`;
    div.append(document.createElement("br"), pill);
  }
  return div;
}

async function handleChatSubmit(event) {
  event.preventDefault();
  const text = els.chatInput.value.trim();
  if (!text || !state.user) return;
  els.chatSendButton.disabled = true;
  els.chatInput.value = "";
  try {
    await sendCoachMessage(state.user.uid, text);
  } catch (err) {
    setStatus(err.message || "Chat send failed", "error");
  } finally {
    els.chatSendButton.disabled = false;
  }
}

function scrollChatBottom() {
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
}

/* ==================== FORMATTERS ==================== */

function formatClock(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, "0");
  return `${mins}:${rem}`;
}

function formatSetBrief(set, exercise) {
  if (isDurationCardioExercise(exercise)) return `${set.reps}m`;
  if (isTimedExercise(exercise) || set.coach?.unit === "seconds") return `${set.reps}s`;
  if (Number(set.weight) > 0) return `${set.reps}@${set.weight}lb`;
  return `${set.reps} reps`;
}

function formatLongDate(key) {
  const d = parseLocalDateKey(key);
  return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(d);
}

function formatShortMonthDay(key) {
  const d = parseLocalDateKey(key);
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(d);
}

function formatShortTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
}
