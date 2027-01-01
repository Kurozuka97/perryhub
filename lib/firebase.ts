import { initializeApp, getApps } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
} from 'firebase/firestore'

// Firebase web keys are public in the browser bundle. Configure the key per
// deployment so it can be rotated without committing it to the repository.
const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim()
if (!apiKey) {
  throw new Error('NEXT_PUBLIC_FIREBASE_API_KEY is required to initialize Firebase.')
}

const firebaseConfig = {
  apiKey,
  authDomain: "perry-hub.firebaseapp.com",
  projectId: "perry-hub",
  storageBucket: "perry-hub.firebasestorage.app",
  messagingSenderId: "595059503678",
  appId: "1:595059503678:web:09f550e59b245880d2d76f",
}

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0]
export const auth = getAuth(app)

function createFirestore(): Firestore {
  // Server rendering has no IndexedDB — use the in-memory client there.
  if (typeof window === 'undefined') {
    return getFirestore(app)
  }
  try {
    // Offline-capable local cache: settings stay readable while offline and
    // writes are queued until the connection returns (important on flaky
    // cellular connections and inside an installed iOS home-screen PWA).
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    })
  } catch (error) {
    console.warn('[firebase] persistent cache unavailable, using memory cache:', error)
    try {
      return getFirestore(app)
    } catch {
      return initializeFirestore(app, {})
    }
  }
}

export const db = createFirestore()
export const APP_ID = 'perry-hub-v2'
