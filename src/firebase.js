import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { getFirestore, doc, setDoc, getDoc } from "firebase/firestore";
import { getStorage, ref, uploadBytes } from "firebase/storage";

const cfg = {
 apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
 authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
 projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
 storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
 messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
 appId: import.meta.env.VITE_FIREBASE_APP_ID
};
export const cloudEnabled = Object.values(cfg).every(Boolean);
let auth, db, storage;
if (cloudEnabled) { const app=initializeApp(cfg); auth=getAuth(app); db=getFirestore(app); storage=getStorage(app); }
export async function cloudStart() {
 if (!cloudEnabled) return null;
 if (!auth.currentUser) await signInAnonymously(auth);
 return auth.currentUser?.uid || null;
}
export async function cloudSave(data) {
 if (!cloudEnabled || !auth?.currentUser) return;
 await setDoc(doc(db,"users",auth.currentUser.uid,"workspace","main"),{data,updatedAt:Date.now()});
}
export async function cloudLoad() {
 if (!cloudEnabled || !auth?.currentUser) return null;
 const snap=await getDoc(doc(db,"users",auth.currentUser.uid,"workspace","main"));
 return snap.exists()?snap.data().data:null;
}
export async function cloudUpload(file) {
 if (!cloudEnabled || !auth?.currentUser) throw new Error("Configure Firebase to enable cloud file uploads.");
 const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
 await uploadBytes(ref(storage,`users/${auth.currentUser.uid}/papers/${Date.now()}-${safe}`),file);
}
