import { initializeApp } from "firebase/app";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  getAdditionalUserInfo,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  updateProfile,
  deleteUser,
  signOut,
  onAuthStateChanged,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore,
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  onSnapshot,
  runTransaction,
} from "firebase/firestore";
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";

export const MAX_USERS = 5;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const cloudEnabled = Object.values(cfg).every(Boolean);

let auth = null;
let db = null;
let storage = null;

if (cloudEnabled) {
  const app = initializeApp(cfg);
  auth = getAuth(app);
  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    db = getFirestore(app);
  }
  storage = getStorage(app);
}

const registryRef = () => doc(db, "appMeta", "registry");
const profileRef = (uid) => doc(db, "users", uid, "profile", "info");
const workspaceRef = (uid) => doc(db, "users", uid, "workspace", "main");

function makeError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function authErrorMessage(err) {
  const code = err?.code || "";
  if (code === "SEAT_LIMIT_REACHED") {
    return `This workspace is full (${MAX_USERS} of ${MAX_USERS} user seats are taken). Ask an existing user to remove their account to free a seat.`;
  }
  if (code === "auth/email-already-in-use") return "An account with this email already exists. Try logging in instead.";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Incorrect email or password.";
  }
  if (code === "auth/weak-password") return "Password must be at least 6 characters.";
  if (code === "auth/invalid-email") return "Please enter a valid email address.";
  if (code === "auth/too-many-requests") return "Too many attempts. Please wait a moment and try again.";
  if (code === "auth/operation-not-allowed") {
    return "Email/Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method).";
  }
  if (code === "auth/network-request-failed") return "Network error. Check your internet connection and try again.";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return "Google sign-in was cancelled.";
  }
  if (code === "auth/popup-blocked") {
    return "Popup was blocked by your browser. Allow popups for this site and try again.";
  }
  if (code === "auth/account-exists-with-different-credential") {
    return "An account already exists with this email using a different sign-in method. Try logging in with Email/Password.";
  }
  if (code === "auth/unauthorized-domain") {
    return "This domain is not authorized in Firebase Console (Authentication → Settings → Authorized domains).";
  }
  if (code === "auth/requires-recent-login") return "Please re-authenticate to confirm this action.";
  if (code === "permission-denied") {
    return "Access denied by Firebase security rules. Confirm firestore.rules is published and a user seat is available.";
  }
  return err?.message || "Something went wrong. Please try again.";
}

export function watchAuth(callback) {
  if (!cloudEnabled || !auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function getSeatStatus() {
  if (!cloudEnabled || !db || !auth?.currentUser) return { count: 0, max: MAX_USERS, full: false };
  const snap = await getDoc(registryRef());
  if (!snap.exists()) return { count: 0, max: MAX_USERS, full: false };
  const list = Array.isArray(snap.data().memberUids) ? snap.data().memberUids : [];
  return { count: list.length, max: MAX_USERS, full: list.length >= MAX_USERS };
}

export async function claimSeat(uid) {
  if (!cloudEnabled || !db) throw makeError("CLOUD_DISABLED", "Firebase is not configured.");
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(registryRef());
    if (!snap.exists()) {
      tx.set(registryRef(), { maxUsers: MAX_USERS, memberUids: [uid] });
      return { count: 1, max: MAX_USERS };
    }
    const existing = Array.isArray(snap.data().memberUids) ? snap.data().memberUids : [];
    if (existing.includes(uid)) {
      return { count: existing.length, max: MAX_USERS };
    }
    if (existing.length >= MAX_USERS) {
      throw makeError("SEAT_LIMIT_REACHED", `Maximum of ${MAX_USERS} users reached.`);
    }
    const next = [...existing, uid];
    tx.update(registryRef(), { memberUids: next });
    return { count: next.length, max: MAX_USERS };
  });
}

export async function signUpWithEmail({ name, email, password }) {
  if (!cloudEnabled || !auth) throw makeError("CLOUD_DISABLED", "Firebase is not configured.");
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName) throw makeError("VALIDATION", "Please enter your name.");
  if (!cleanEmail) throw makeError("VALIDATION", "Please enter your email address.");
  if (password.length < 6) throw makeError("auth/weak-password", "Password must be at least 6 characters.");

  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  try {
    const seats = await claimSeat(cred.user.uid);
    await updateProfile(cred.user, { displayName: cleanName });
    await setDoc(profileRef(cred.user.uid), {
      name: cleanName,
      email: cleanEmail,
      createdAt: Date.now(),
    });
    return { user: cred.user, seats, displayName: cleanName };
  } catch (err) {
    // Only delete the brand-new account if the workspace seat cap rejected it;
    // on transient network/rules errors, sign out so the user can retry cleanly.
    if (err?.code === "SEAT_LIMIT_REACHED") {
      await deleteUser(cred.user).catch(() => signOut(auth).catch(() => {}));
    } else {
      await signOut(auth).catch(() => {});
    }
    throw err;
  }
}

export async function signInWithEmail({ email, password }) {
  if (!cloudEnabled || !auth) throw makeError("CLOUD_DISABLED", "Firebase is not configured.");
  const cleanEmail = email.trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  try {
    const seats = await claimSeat(cred.user.uid);
    return { user: cred.user, seats };
  } catch (err) {
    await signOut(auth).catch(() => {});
    throw err;
  }
}

export async function signInWithGoogle() {
  if (!cloudEnabled || !auth) throw makeError("CLOUD_DISABLED", "Firebase is not configured.");
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  const isNewUser = Boolean(getAdditionalUserInfo(cred)?.isNewUser);
  try {
    const seats = await claimSeat(cred.user.uid);
    await setDoc(
      profileRef(cred.user.uid),
      {
        name: cred.user.displayName || "",
        email: (cred.user.email || "").toLowerCase(),
        updatedAt: Date.now(),
      },
      { merge: true }
    );
    return { user: cred.user, seats };
  } catch (err) {
    // Critical safety: never delete an existing Google account on transient errors.
    if (isNewUser && err?.code === "SEAT_LIMIT_REACHED") {
      await deleteUser(cred.user).catch(() => signOut(auth).catch(() => {}));
    } else {
      await signOut(auth).catch(() => {});
    }
    throw err;
  }
}

export function isPasswordUser(user) {
  return Boolean(user?.providerData?.some((p) => p.providerId === "password"));
}

export async function sendPasswordReset(email) {
  if (!cloudEnabled || !auth) throw makeError("CLOUD_DISABLED", "Firebase is not configured.");
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) throw makeError("VALIDATION", "Please enter your email address first.");
  await sendPasswordResetEmail(auth, cleanEmail);
}

export async function signOutUser() {
  if (!cloudEnabled || !auth) return;
  await signOut(auth);
}

export async function deleteCurrentAccount(password) {
  if (!cloudEnabled || !auth?.currentUser || !db) {
    throw makeError("CLOUD_DISABLED", "Firebase is not configured.");
  }
  const user = auth.currentUser;
  if (isPasswordUser(user)) {
    if (!password) throw makeError("VALIDATION", "Enter your current password to delete your account.");
    const credential = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, credential);
  } else {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await reauthenticateWithPopup(user, provider);
  }

  // Remove private docs while membership is still active.
  await deleteDoc(workspaceRef(user.uid)).catch(() => {});
  await deleteDoc(profileRef(user.uid)).catch(() => {});

  // Free the seat atomically in appMeta/registry.
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(registryRef());
    if (!snap.exists()) return;
    const existing = Array.isArray(snap.data().memberUids) ? snap.data().memberUids : [];
    if (!existing.includes(user.uid)) return;
    tx.update(registryRef(), { memberUids: existing.filter((id) => id !== user.uid) });
  });

  await deleteUser(user);
}

export function subscribeWorkspace(uid, onUpdate, onError) {
  if (!cloudEnabled || !db || !uid) return () => {};
  return onSnapshot(
    workspaceRef(uid),
    { includeMetadataChanges: true },
    (snap) => {
      const exists = snap.exists();
      const raw = exists ? snap.data() : null;
      onUpdate({
        exists,
        data: raw?.data || null,
        updatedAt: typeof raw?.updatedAt === "number" ? raw.updatedAt : 0,
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function saveWorkspace(uid, data, updatedAt) {
  if (!cloudEnabled || !db || !uid) return;
  await setDoc(workspaceRef(uid), { data, updatedAt });
}

export async function cloudUpload(uid, file) {
  if (!cloudEnabled || !storage || !uid) {
    throw new Error("Sign in with Firebase configured to enable cloud file uploads.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("File is larger than 25 MB. Please upload a smaller file.");
  }
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `users/${uid}/papers/${Date.now()}-${safe}`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file);
  const downloadUrl = await getDownloadURL(storageRef);
  return { storagePath: path, downloadUrl };
}

export async function deleteUploadedFile(storagePath) {
  if (!cloudEnabled || !storage || !storagePath) return;
  await deleteObject(ref(storage, storagePath));
}
