import { workoutDateKey } from "./biking.js";

const WEIGHT_STEP = 2.5;

export function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function startOfWeekKey(referenceDate = new Date()) {
  const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  // Rolling Monday-start week (Mon..Sun)
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diff);
  return localDateKey(d);
}

export function isTimedExercise(exercise) {
  return exercise?.type === "timer" || exercise?.type === "timer_per_side";
}

export function isDurationCardioExercise(exercise) {
  return exercise?.type === "duration";
}

export function isWeightedExercise(exercise) {
  return exercise?.type === "reps_weight" || exercise?.type === "reps_weight_per_side";
}

export function matchesExerciseRecord(workout, exercise) {
  if (!workout || !exercise) return false;
  if (workout.coach?.exerciseId && exercise.id) {
    return workout.coach.exerciseId === exercise.id;
  }
  const targetName = String(exercise.trackerExerciseName || exercise.name || "").toLowerCase();
  return String(workout.exerciseName || "").toLowerCase() === targetName;
}

export function getSetsForExerciseOnDay(workouts, exercise, dayKey) {
  return workouts
    .filter((w) => matchesExerciseRecord(w, exercise) && workoutDateKey(w) === dayKey)
    .sort((a, b) => a.timestamp - b.timestamp);
}

export function getPreviousSessionSets(workouts, exercise, todayKey) {
  // Exact same rule as app.js: find the latest local calendar day strictly before today
  // and return all sets from that session in chronological order.
  const earlier = workouts
    .filter((w) => matchesExerciseRecord(w, exercise) && workoutDateKey(w) < todayKey)
    .sort((a, b) => a.timestamp - b.timestamp);
  if (!earlier.length) return { date: null, sets: [] };
  const prevDay = workoutDateKey(earlier[earlier.length - 1]);
  const prevSets = earlier.filter((w) => workoutDateKey(w) === prevDay);
  return { date: prevDay, sets: prevSets };
}

/**
 * Compute initial reps & weight for the next set of a guided exercise.
 *
 * - If prefillMode === "history" (variable strength lifts like DB Bench Press,
 *   RDL, Rows, Squats): mirrors app.js by using the previous session's set[setIndex]
 *   (falling back to the plan's warmup/working target only when no prior set exists).
 * - If prefillMode === "plan" (preset rehab/timed moves like Calf Raises, Face Pulls,
 *   The Founder, Side Plank): uses the plan's exact target reps/duration.
 */
export function computeNextSetPrefill(workouts, exercise, todayKey = localDateKey()) {
  const todaySets = getSetsForExerciseOnDay(workouts, exercise, todayKey);
  const setIndex = todaySets.length;
  const previous = getPreviousSessionSets(workouts, exercise, todayKey);
  const prefillMode = exercise.prefillMode || (isWeightedExercise(exercise) ? "history" : "plan");

  if (isTimedExercise(exercise)) {
    return {
      setIndex,
      todaySets,
      previousSession: previous,
      source: "plan",
      reps: Number(exercise.durationSeconds) || 30,
      weight: 0,
      isDurationSeconds: true
    };
  }

  if (isDurationCardioExercise(exercise)) {
    const mins = Math.max(1, Math.round((Number(exercise.durationSeconds) || 1800) / 60));
    const prevDur = previous.sets[0]?.reps;
    return {
      setIndex,
      todaySets,
      previousSession: previous,
      source: prevDur ? "history" : "plan",
      reps: prefillMode === "history" && prevDur ? prevDur : mins,
      weight: 0,
      isMinutes: true
    };
  }

  if (prefillMode === "history") {
    const prevSet = previous.sets[setIndex];
    if (prevSet) {
      return {
        setIndex,
        todaySets,
        previousSession: previous,
        source: "history",
        reps: Number(prevSet.reps) || Number(exercise.reps) || 8,
        weight: snapWeight(Number(prevSet.weight) || 0)
      };
    }
    // If doing extra sets beyond the previous session, stay at today's last logged set
    if (todaySets.length > 0) {
      const lastToday = todaySets[todaySets.length - 1];
      return {
        setIndex,
        todaySets,
        previousSession: previous,
        source: "today-last",
        reps: Number(lastToday.reps) || Number(exercise.reps) || 8,
        weight: snapWeight(Number(lastToday.weight) || 0)
      };
    }
  }

  // Fall back to plan warmup sets + working sets
  const warmups = Array.isArray(exercise.warmupSets) ? exercise.warmupSets : [];
  if (setIndex < warmups.length) {
    return {
      setIndex,
      todaySets,
      previousSession: previous,
      source: "plan-warmup",
      reps: Number(warmups[setIndex].reps) || Number(exercise.reps) || 10,
      weight: snapWeight(Number(warmups[setIndex].weight) || 0)
    };
  }

  return {
    setIndex,
    todaySets,
    previousSession: previous,
    source: "plan",
    reps: Number(exercise.reps) || 10,
    weight: snapWeight(Number(exercise.weight) || 0)
  };
}

export function snapWeight(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Number((Math.round(num / WEIGHT_STEP) * WEIGHT_STEP).toFixed(1));
}

export function getPlannedSetCount(exercise, previousSets = []) {
  if (exercise.prefillMode === "history" && previousSets.length > 0) {
    return previousSets.length;
  }
  const warmups = Array.isArray(exercise.warmupSets) ? exercise.warmupSets.length : 0;
  return warmups + (Number(exercise.sets) || 1);
}

export function getWorkoutCategoryCompletion(workouts, plan, referenceDate = new Date()) {
  const weekStart = startOfWeekKey(referenceDate);
  const weekWorkouts = workouts.filter((w) => workoutDateKey(w) >= weekStart);

  const daysByCategory = {
    primer: new Set(),
    strength: new Set(),
    cardio: new Set(),
    footArmor: new Set()
  };

  const strengthNames = new Set(["benchpress", "deadlift", "squats", "rows", "overhead press", "lunges"]);
  const cardioNames = new Set(["biking", "vr"]);
  const workoutMap = new Map((plan?.workouts || []).map((w) => [w.id, w]));

  for (const entry of weekWorkouts) {
    const day = workoutDateKey(entry);
    const coachWorkoutId = entry.coach?.workoutId;
    if (coachWorkoutId && workoutMap.has(coachWorkoutId)) {
      const cat = workoutMap.get(coachWorkoutId).category;
      if (daysByCategory[cat]) {
        daysByCategory[cat].add(day);
        continue;
      }
    }
    const name = String(entry.exerciseName || "").toLowerCase();
    if (strengthNames.has(name)) daysByCategory.strength.add(day);
    else if (cardioNames.has(name)) daysByCategory.cardio.add(day);
    else if (name === "rehab" || name === "abs") daysByCategory.primer.add(day);
  }

  const targets = plan?.activePhase?.weeklyTargets || {
    primer: 6,
    strength: 3,
    cardio: 3,
    footArmor: 3
  };

  return {
    weekStart,
    counts: {
      primer: daysByCategory.primer.size,
      strength: daysByCategory.strength.size,
      cardio: daysByCategory.cardio.size,
      footArmor: daysByCategory.footArmor.size
    },
    targets,
    daysByCategory
  };
}

export function getLastWorkoutByCategory(workouts, plan) {
  const workoutMap = new Map((plan?.workouts || []).map((w) => [w.id, w]));
  const sorted = [...workouts].sort((a, b) => b.timestamp - a.timestamp);
  let lastStrength = null;
  let lastStrengthId = null;
  let lastCardio = null;
  let lastPrimer = null;

  for (const w of sorted) {
    const day = workoutDateKey(w);
    const wid = w.coach?.workoutId;
    const cat = wid && workoutMap.has(wid) ? workoutMap.get(wid).category : null;
    const name = String(w.exerciseName || "").toLowerCase();

    if (!lastStrength && (cat === "strength" || ["benchpress", "deadlift", "squats", "rows"].includes(name))) {
      lastStrength = day;
      if (wid === "strength-a" || wid === "strength-b") {
        lastStrengthId = wid;
      } else if (name === "benchpress" || name === "deadlift") {
        lastStrengthId = "strength-a";
      } else if (name === "squats") {
        lastStrengthId = "strength-b";
      }
    }
    if (!lastCardio && (cat === "cardio" || name === "biking" || name === "vr")) {
      lastCardio = day;
    }
    if (!lastPrimer && (cat === "primer" || name === "rehab" || name === "abs")) {
      lastPrimer = day;
    }
  }
  return { lastStrength, lastStrengthId, lastCardio, lastPrimer };
}

/**
 * Recommend the best next workout for today based on:
 * - Active mode (e.g. travel mode recommends travel-friendly workouts only)
 * - Recovery spacing (avoid strength 2 days in a row)
 * - Alternating Strength A <-> Strength B
 * - Balancing weekly targets
 */
export function recommendNextWorkout(workouts, plan, referenceDate = new Date()) {
  const list = plan?.workouts || [];
  if (!list.length) return null;

  const todayKey = localDateKey(referenceDate);
  const yesterday = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() - 1);
  const yesterdayKey = localDateKey(yesterday);

  const isTravel = String(plan?.mode || "").toLowerCase().includes("travel");

  if (isTravel) {
    const primer = list.find((w) => w.id === "daily-primer") || list.find((w) => w.travelFriendly);
    const foot = list.find((w) => w.id === "foot-armor");
    const last = getLastWorkoutByCategory(workouts, plan);
    if (primer && last.lastPrimer !== todayKey) {
      return { workout: primer, reason: "Travel mode: quick 10-min hotel mobility & stability primer." };
    }
    if (foot) {
      return { workout: foot, reason: "Travel mode: quick lower-leg & foot maintenance." };
    }
    return { workout: list[0], reason: "Travel mode." };
  }

  const progress = getWorkoutCategoryCompletion(workouts, plan, referenceDate);
  const last = getLastWorkoutByCategory(workouts, plan);
  const strengthTodayOrYesterday = last.lastStrength === todayKey || last.lastStrength === yesterdayKey;

  const strengthA = list.find((w) => w.id === "strength-a");
  const strengthB = list.find((w) => w.id === "strength-b");
  const nextStrength = last.lastStrengthId === "strength-a" && strengthB ? strengthB : (strengthA || strengthB);
  const bike = list.find((w) => w.id === "bike-zone2") || list.find((w) => w.category === "cardio");
  const vr = list.find((w) => w.id === "vr-cardio");
  const primer = list.find((w) => w.id === "daily-primer");

  if (!strengthTodayOrYesterday && progress.counts.strength < (progress.targets.strength || 3) && nextStrength) {
    const label = last.lastStrengthId === "strength-a" ? "Alternating to Strength B after Strength A." : "Ready for your next strength session.";
    return { workout: nextStrength, reason: label };
  }

  if (last.lastCardio !== todayKey && progress.counts.cardio < (progress.targets.cardio || 3) && (bike || vr)) {
    return {
      workout: bike || vr,
      reason: strengthTodayOrYesterday
        ? "Great recovery day after lifting — Zone 2 cardio for heart health."
        : "Bank a low-impact cardio session toward your 3x/week goal."
    };
  }

  if (primer && last.lastPrimer !== todayKey) {
    return { workout: primer, reason: "Quick 10-minute spine, hip & shoulder primer." };
  }

  return { workout: nextStrength || list[0], reason: "Flexible pick — choose whatever feels best today." };
}

export function getActiveExercisesForMode(workout, mode = "") {
  const isTravel = String(mode).toLowerCase().includes("travel");
  return (workout?.exercises || []).filter((ex) => !(isTravel && ex.travelSkip));
}
