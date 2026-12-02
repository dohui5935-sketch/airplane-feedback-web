import { initializeApp } from 'firebase/app'
import {
  browserSessionPersistence,
  getAuth,
  getIdTokenResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import { firebaseConfig } from './firebaseConfig.js'

export const schoolDomain = 'young-dong.ms.kr'

export async function createSchoolAuth() {
  const { apiKey, authDomain, projectId, appId } = firebaseConfig
  if (!apiKey || !authDomain || !projectId || !appId) return null

  const auth = getAuth(initializeApp(firebaseConfig))
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ hd: schoolDomain, prompt: 'select_account' })
  await setPersistence(auth, browserSessionPersistence)

  return {
    signIn: () => signInWithPopup(auth, provider),
    signOut: () => signOut(auth),
    observe(onUser, onStatus = () => {}) {
      onAuthStateChanged(auth, async (user) => {
        if (!user) {
          onUser(null)
          return
        }
        try {
          const { signInProvider } = await getIdTokenResult(user)
          if (auth.currentUser !== user) return

          const [name, domain, extra] = user.email?.toLowerCase().split('@') ?? []
          if (signInProvider === 'google.com' && user.emailVerified && name && domain === schoolDomain && extra === undefined) {
            onUser(user)
            return
          }
          onUser(null)
          onStatus('young-dong.ms.kr 학교 Google 계정으로 다시 로그인해 주세요.')
          await signOut(auth)
        } catch {
          if (auth.currentUser !== user) return
          onUser(null)
          onStatus('학교 계정을 확인할 수 없습니다. 다시 로그인해 주세요.')
        }
      })
    },
  }
}
