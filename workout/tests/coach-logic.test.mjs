import test from "node:test";
import assert from "node:assert/strict";
import {
  computeNextSetPrefill,
  getActiveExercisesForMode,
  getPlannedSetCount,
  getWorkoutCategoryCompletion,
  recommendNextWorkout
} from "../coach-logic.js";

const benchExercise = {
  id: "db-bench-press",
  name: "DB Bench Press",
  trackerExerciseName: "Benchpress",
  prefillMode: "history",
  type: "reps_weight",
  warmupSets: [{ reps: 12, weight: 60 }],
  sets: 3,
  reps: 8,
  weight: 105
};

const calfExercise = {
  id: "standing-calf-raise",
  name: "Slow Standing Calf Raise",
  trackerExerciseName: "Rehab",
  prefillMode: "plan",
  type: "reps",
  sets: 3,
  reps: 12
};

const founderExercise = {
  id: "founder-hold",
  name: "The Founder",
  trackerExerciseName: "Abs",
  prefillMode: "plan",
  type: "timer",
  sets: 2,
  durationSeconds: 25
};

const samplePlan = {
  mode: "phase-1",
  activePhase: { weeklyTargets: { primer: 6, strength: 3, cardio: 3, footArmor: 3 } },
  workouts: [
    {
      id: "daily-primer",
      name: "Daily Primer",
      category: "primer",
      travelFriendly: true,
      exercises: [
        { id: "assisted-dead-hang", name: "Assisted Hang", travelSkip: true, type: "timer", durationSeconds: 25 },
        founderExercise
      ]
    },
    { id: "strength-a", name: "Strength A", category: "strength", exercises: [benchExercise] },
    { id: "strength-b", name: "Strength B", category: "strength", exercises: [] },
    { id: "bike-zone2", name: "S22i Bike", category: "cardio", exercises: [] }
  ]
};

test("history-prefill exercises remember each set's reps and weight from the last session", () => {
  const prevDay = [
    { exerciseName: "Benchpress", reps: 12, weight: 60, timestamp: new Date("2026-12-06T18:00:00") },
    { exerciseName: "Benchpress", reps: 12, weight: 70, timestamp: new Date("2026-12-06T18:02:00") },
    { exerciseName: "Benchpress", reps: 10, weight: 90, timestamp: new Date("2026-12-06T18:04:00") },
    { exerciseName: "Benchpress", reps: 6, weight: 105, timestamp: new Date("2026-12-06T18:06:00") }
  ];

  // Set 1 on Dec 8 -> matches prev set 1
  let p = computeNextSetPrefill(prevDay, benchExercise, "2026-12-08");
  assert.equal(p.source, "history");
  assert.equal(p.reps, 12);
  assert.equal(p.weight, 60);
  assert.equal(getPlannedSetCount(benchExercise, p.previousSession.sets), 4);

  // After logging Set 1 & Set 2 today -> Set 3 matches prev set 3 (10 @ 90)
  const withTwoToday = [
    ...prevDay,
    { exerciseName: "Benchpress", reps: 12, weight: 60, timestamp: new Date("2026-12-08T10:00:00") },
    { exerciseName: "Benchpress", reps: 12, weight: 75, timestamp: new Date("2026-12-08T10:02:00") }
  ];
  p = computeNextSetPrefill(withTwoToday, benchExercise, "2026-12-08");
  assert.equal(p.setIndex, 2);
  assert.equal(p.reps, 10);
  assert.equal(p.weight, 90);

  // Extra 5th set beyond previous session -> stays at today's last set
  const withFourToday = [
    ...withTwoToday,
    { exerciseName: "Benchpress", reps: 10, weight: 90, timestamp: new Date("2026-12-08T10:04:00") },
    { exerciseName: "Benchpress", reps: 7, weight: 105, timestamp: new Date("2026-12-08T10:06:00") }
  ];
  p = computeNextSetPrefill(withFourToday, benchExercise, "2026-12-08");
  assert.equal(p.source, "today-last");
  assert.equal(p.reps, 7);
  assert.equal(p.weight, 105);
});

test("plan-prefill and timed exercises keep preset targets and coach.exerciseId disambiguates shared tracker names", () => {
  const workouts = [
    {
      exerciseName: "Rehab",
      reps: 15,
      weight: 0,
      coach: { exerciseId: "band-face-pulls" },
      timestamp: new Date("2026-12-08T08:00:00")
    }
  ];
  const p = computeNextSetPrefill(workouts, calfExercise, "2026-12-08");
  assert.equal(p.todaySets.length, 0);
  assert.equal(p.source, "plan");
  assert.equal(p.reps, 12);

  const t = computeNextSetPrefill(workouts, founderExercise, "2026-12-08");
  assert.equal(t.isDurationSeconds, true);
  assert.equal(t.reps, 25);
});

test("flexible Up Next recommender enforces recovery spacing, alternates Strength A/B, and honors Travel Mode", () => {
  // Day after Strength A (Dec 6) -> Dec 7 should recommend Zone 2 cardio
  const afterA = [
    { exerciseName: "Benchpress", reps: 10, weight: 90, coach: { workoutId: "strength-a" }, timestamp: new Date("2026-12-06T18:00:00") }
  ];
  const dec7 = recommendNextWorkout(afterA, samplePlan, new Date("2026-12-07T10:00:00"));
  assert.equal(dec7.workout.id, "bike-zone2");

  // Two days after Strength A (Dec 8) -> alternates to Strength B
  const dec8 = recommendNextWorkout(afterA, samplePlan, new Date("2026-12-08T10:00:00"));
  assert.equal(dec8.workout.id, "strength-b");

  // Travel mode recommends primer and filters out travelSkip exercises
  const travelPlan = { ...samplePlan, mode: "travel" };
  const travelRec = recommendNextWorkout([], travelPlan, new Date("2026-12-11T10:00:00"));
  assert.equal(travelRec.workout.id, "daily-primer");
  const active = getActiveExercisesForMode(travelRec.workout, travelPlan.mode);
  assert.deepEqual(active.map((e) => e.id), ["founder-hold"]);

  // Weekly progress counts distinct days per category
  const prog = getWorkoutCategoryCompletion(
    [
      { exerciseName: "Benchpress", reps: 10, weight: 90, coach: { workoutId: "strength-a" }, timestamp: new Date("2026-12-07T10:00:00") },
      { exerciseName: "Benchpress", reps: 8, weight: 105, coach: { workoutId: "strength-a" }, timestamp: new Date("2026-12-07T10:05:00") },
      { exerciseName: "Biking", reps: 28, weight: 0, timestamp: new Date("2026-12-08T10:00:00") }
    ],
    samplePlan,
    new Date("2026-12-08T12:00:00")
  );
  assert.equal(prog.counts.strength, 1);
  assert.equal(prog.counts.cardio, 1);
});
