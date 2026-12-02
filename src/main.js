import './style.css'
import { drawHero } from './feedback.js'
import { createSchoolAuth } from './school-auth.js'
import { startStudentFlow } from './student.js'
import { startSurveyForm } from './survey.js'

drawHero(document.getElementById('hero-plane'))
const prefillSurvey = startSurveyForm()

function updateView(focusHeading = false) {
  const survey = location.hash === '#survey'
  document.getElementById('student-view').hidden = survey
  document.getElementById('survey-view').hidden = !survey
  document.getElementById('student-account').hidden = survey
  const studentLink = document.querySelector('.view-nav a[href="#student"]')
  if (survey) studentLink.removeAttribute('aria-current')
  else studentLink.setAttribute('aria-current', 'page')
  if (focusHeading) document.getElementById(survey ? 'survey-title' : 'student-title').focus()
}

updateView()
window.addEventListener('hashchange', () => updateView(true))

let auth = null
let loginMessage
try {
  auth = await createSchoolAuth()
} catch {
  loginMessage = 'Firebase 로그인 설정을 확인해 주세요.'
}

const firestore = auth && import.meta.env.VITE_FIRESTORE_RECORDS_ENABLED === 'true'
  ? await import('./firestore-records.js').catch(() => null)
  : null

startStudentFlow({
  auth,
  records: firestore?.createFirestoreRecords() ?? null,
  prefillSurvey,
  loginMessage,
})
