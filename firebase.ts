import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyCKb6VmKV3X5n16Gt8ChokuHlSd1FX4RC4",
  authDomain: "lostlink-e7f81.firebaseapp.com",
  projectId: "lostlink-e7f81",
  storageBucket: "lostlink-e7f81.firebasestorage.app",
  messagingSenderId: "842224886262",
  appId: "1:842224886262:web:54ac24b8426278cfdba7d7"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export default app;
