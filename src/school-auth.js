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
  provider.setCustomParameters({ prompt: 'select_account' })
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

          const [name, domain, extra] = user.email?.split('@') ?? []
          if (signInProvider === 'google.com' && user.emailVerified && name && domain && extra === undefined) {
            onUser(user)
            return
          }
          onUser(null)
          onStatus('이메일 인증을 마친 Google 계정으로 로그인해 주세요.')
          await signOut(auth)
        } catch {
          if (auth.currentUser !== user) return
          onUser(null)
          onStatus('Google 계정을 확인할 수 없습니다. 다시 로그인해 주세요.')
        }
      })
    },
  }
}
