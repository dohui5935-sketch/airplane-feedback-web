import './style.css'
import { isAdministrator } from './admin-access.js'
import { drawHero } from './feedback.js'
import { createSchoolAuth, schoolDomain } from './school-auth.js'

const previousPages = {
  '#student': './student.html',
  '#teacher': './teacherMonitor.html',
  '#survey': './student.html#survey',
}

const signInErrors = {
  'auth/popup-closed-by-user': 'Google 로그인 창이 닫혔습니다.',
  'auth/popup-blocked': '이 사이트의 팝업을 허용하고 다시 로그인해 주세요.',
  'auth/unauthorized-domain': '현재 사이트 주소를 Firebase Authentication의 승인된 도메인에 추가해 주세요.',
}

const teacherEntry = document.getElementById('home-teacher-entry')
let currentUser = null

function followPreviousLink() {
  const { hash } = location
  const destination = previousPages[hash]
  if (!destination) return
  if (hash === '#survey' || (currentUser && (hash !== '#teacher' || isAdministrator(currentUser)))) location.replace(destination)
}

async function startHomeLogin() {
  const status = document.getElementById('home-login-status')
  const signIn = document.getElementById('home-sign-in')
  const signOut = document.getElementById('home-sign-out')
  const entryLinks = document.getElementById('home-entry-links')
  const signInPrompt = `@${schoolDomain} 학교 Google 계정으로 로그인해 주세요. 개인 Google 계정도 사용할 수 있습니다.`
  let auth
  try {
    auth = await createSchoolAuth()
  } catch {
    status.textContent = 'Firebase 로그인 설정을 확인해 주세요.'
    return
  }

  if (!auth) {
    status.textContent = '로컬 환경 변수에 Firebase 웹 앱 설정을 입력해 주세요.'
    return
  }

  status.textContent = signInPrompt
  auth.observe((user) => {
    const wasSignedIn = Boolean(currentUser)
    currentUser = user
    const signedIn = Boolean(user)
    entryLinks.hidden = !signedIn
    teacherEntry.hidden = !isAdministrator(user)
    signOut.hidden = !signedIn
    signIn.hidden = signedIn
    signIn.disabled = signedIn

    if (signedIn) {
      status.textContent = 'Google 계정으로 로그인했습니다.'
      followPreviousLink()
    } else if (wasSignedIn) {
      status.textContent = signInPrompt
    }
  }, (message) => { status.textContent = message })

  signIn.addEventListener('click', async () => {
    signIn.disabled = true
    status.textContent = 'Google 로그인 창에서 사용할 계정을 선택해 주세요.'
    try {
      await auth.signIn()
    } catch (error) {
      status.textContent = signInErrors[error?.code] ?? 'Google 로그인에 실패했습니다. 다시 시도해 주세요.'
      signIn.disabled = false
    }
  })

  signOut.addEventListener('click', async () => {
    signOut.disabled = true
    try {
      await auth.signOut()
    } catch {
      status.textContent = '로그아웃할 수 없습니다. 다시 시도해 주세요.'
    } finally {
      signOut.disabled = false
    }
  })
}

followPreviousLink()
window.addEventListener('hashchange', followPreviousLink)
window.addEventListener('pagehide', () => { teacherEntry.hidden = true })
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})
drawHero(document.getElementById('hero-plane'))
await startHomeLogin()
