import { dailyStepsFromData } from "./step-freshness.js?v=20261114-1";
import { isBiking, normalizeCycling } from "./biking.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js";
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-auth.js";
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  enableIndexedDbPersistence,
  enableMultiTabIndexedDbPersistence,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  where
} from "https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB9UbtWQ0Ec0Mji0vNigoaFgtaPm6MbQxk",
  authDomain: "workout-tracker-f9441.firebaseapp.com",
  projectId: "workout-tracker-f9441",
  storageBucket: "workout-tracker-f9441.firebasestorage.app",
  messagingSenderId: "1074705976490",
  appId: "1:1074705976490:web:dc1486c0839476cfe0d4d3"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

let firestorePersistenceStatus = "pending";

export const authReady = setPersistence(auth, browserLocalPersistence);

export const firestoreReady = enableIndexedDbPersistence(db)
  .then(() => {
    firestorePersistenceStatus = "enabled";
  })
  .catch((error) => {
    if (error?.code !== "failed-precondition") {
      firestorePersistenceStatus = "unavailable";
      console.warn("Firestore offline persistence unavailable.", error);
      return;
    }

    return enableMultiTabIndexedDbPersistence(db)
      .then(() => {
        firestorePersistenceStatus = "multi-tab";
      })
      .catch((fallbackError) => {
        firestorePersistenceStatus = "unavailable";
        console.warn("Firestore multi-tab persistence unavailable.", fallbackError);
      });
  });

export function getFirestorePersistenceStatus() {
  return firestorePersistenceStatus;
}

export function watchAuth(callback) {
  let unsubscribe = () => {};
  authReady.finally(() => {
    unsubscribe = onAuthStateChanged(auth, callback);
  });
  return () => unsubscribe();
}

export async function signInWithGoogle() {
  await authReady;
  return signInWithPopup(auth, googleProvider);
}

export async function addWorkoutSet(userId, workout) {
  await firestoreReady;
  const cycling = isBiking(workout.exerciseName) ? normalizeCycling(workout.cycling, { strict: true }) : {};
  const coach = workout.coach && typeof workout.coach === "object" ? workout.coach : null;
  return addDoc(workoutsCollection(userId), {
    exerciseName: workout.exerciseName,
    reps: Number(workout.reps) || 0,
    weight: Number(workout.weight) || 0,
    timestamp: Timestamp.fromDate(workout.timestamp || new Date()),
    ...(Object.keys(cycling).length ? { cycling } : {}),
    ...(coach ? { coach } : {})
  });
}

export async function deleteWorkoutSet(userId, workoutId) {
  await firestoreReady;
  return deleteDoc(doc(db, "users", userId, "workouts", workoutId));
}

export async function subscribeWorkouts(userId, onNext, onError) {
  await firestoreReady;
  return onSnapshot(workoutsCollection(userId), (snapshot) => {
    onNext(snapshot.docs.map(workoutFromDocument));
  }, onError);
}

export async function subscribeDailySteps(userId, startDate, onNext, onError) {
  await firestoreReady;
  return onSnapshot(query(
    dailyStepsCollection(userId),
    where("date", ">=", startDate)
  ), { includeMetadataChanges: true }, (snapshot) => {
    onNext(snapshot.docs.map(dailyStepsFromDocument), { fromCache: snapshot.metadata.fromCache });
  }, onError);
}

export async function getWorkoutsForExercise(userId, exerciseName) {
  await firestoreReady;
  const snapshot = await getDocs(query(
    workoutsCollection(userId),
    where("exerciseName", "==", exerciseName)
  ));
  return snapshot.docs.map(workoutFromDocument);
}

function workoutsCollection(userId) {
  return collection(db, "users", userId, "workouts");
}

function dailyStepsCollection(userId) {
  return collection(db, "users", userId, "dailySteps");
}

function workoutFromDocument(documentSnapshot) {
  const data = documentSnapshot.data();
  return {
    id: documentSnapshot.id,
    exerciseName: data.exerciseName || "",
    reps: Number(data.reps) || 0,
    weight: Number(data.weight) || 0,
    cycling: isBiking(data.exerciseName) ? normalizeCycling(data.cycling) : {},
    coach: data.coach || null,
    workoutDate: data.workoutDate || null,
    source: data.source || null,
    timestamp: timestampToDate(data.timestamp)
  };
}

export async function subscribeCoachPlan(userId, onNext, onError) {
  await firestoreReady;
  return onSnapshot(doc(db, "users", userId, "coach", "plan"), (snapshot) => {
    if (!snapshot.exists()) {
      onNext(null);
      return;
    }
    const data = snapshot.data();
    let parsed = null;
    if (typeof data.planJson === "string") {
      try {
        parsed = JSON.parse(data.planJson);
      } catch {
        parsed = null;
      }
    }
    onNext(parsed);
  }, onError);
}

export async function saveCoachPlan(userId, plan, updatedBy = "web") {
  await firestoreReady;
  const nowIso = new Date().toISOString();
  const next = {
    ...plan,
    updatedAt: nowIso.slice(0, 10),
    updatedAtIso: nowIso,
    updatedBy
  };
  await setDoc(doc(db, "users", userId, "coach", "plan"), {
    version: Number(next.version) || 1,
    mode: String(next.mode || "phase-1"),
    updatedAt: next.updatedAt,
    updatedAtIso: nowIso,
    updatedBy,
    planJson: JSON.stringify(next)
  }, { merge: true });
  return next;
}

export async function subscribeCoachMessages(userId, onNext, onError) {
  await firestoreReady;
  return onSnapshot(collection(db, "users", userId, "coachMessages"), (snapshot) => {
    const messages = snapshot.docs.map((snap) => ({
      id: snap.id,
      ...snap.data()
    })).sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
    onNext(messages);
  }, onError);
}

export async function sendCoachMessage(userId, text) {
  await firestoreReady;
  const nowIso = new Date().toISOString();
  return addDoc(collection(db, "users", userId, "coachMessages"), {
    role: "user",
    text: String(text || "").trim(),
    reply: "",
    status: "pending",
    source: "web",
    planUpdated: false,
    planChangeSummary: "",
    createdAt: nowIso,
    updatedAt: nowIso
  });
}

export async function subscribeCoachCheckins(userId, onNext, onError) {
  await firestoreReady;
  return onSnapshot(collection(db, "users", userId, "coachCheckins"), (snapshot) => {
    const rows = snapshot.docs.map((snap) => ({
      id: snap.id,
      ...snap.data()
    })).sort((a, b) => String(a.date || a.id).localeCompare(String(b.date || b.id)));
    onNext(rows);
  }, onError);
}

export async function saveCoachCheckin(userId, dateStr, checkin) {
  await firestoreReady;
  return setDoc(doc(db, "users", userId, "coachCheckins", dateStr), {
    date: dateStr,
    lowBack: Number(checkin.lowBack ?? 0),
    rightHip: Number(checkin.rightHip ?? 0),
    heelNerve: Number(checkin.heelNerve ?? 0),
    rightShoulder: Number(checkin.rightShoulder ?? 0),
    note: String(checkin.note || "").trim(),
    updatedAt: new Date().toISOString()
  }, { merge: true });
}

function dailyStepsFromDocument(documentSnapshot) {
  return dailyStepsFromData(documentSnapshot.data(), documentSnapshot.id);
}

function timestampToDate(timestamp) {
  if (timestamp?.toDate) {
    return timestamp.toDate();
  }

  const date = timestamp ? new Date(timestamp) : new Date();
  return Number.isNaN(date.getTime()) ? new Date() : date;
}
