import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyA-fMLXsa81KPjDLGGhteoyW18IAW7D3zg",
  authDomain: "dealersluck-desk.firebaseapp.com",
  projectId: "dealersluck-desk",
  storageBucket: "dealersluck-desk.appspot.com",
  messagingSenderId: "699335587919",
  appId: "1:699335587919:web:da96f7add060e044cad23a",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
