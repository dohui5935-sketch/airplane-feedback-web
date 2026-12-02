import './style.css'
import { isAdministrator } from './admin-access.js'
import { createSchoolAuth } from './school-auth.js'
import { startTeacherView } from './teacher.js'

const view = document.getElementById('teacher-view')
const name = document.getElementById('teacher-name')
const email = document.getElementById('teacher-email')

function returnHome() {
  view.hidden = true
  location.replace('./')
}

window.addEventListener('pagehide', () => { view.hidden = true })
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})

const auth = await createSchoolAuth().catch(() => null)
if (!auth) {
  returnHome()
} else {
  const firestore = import.meta.env.VITE_FIRESTORE_RECORDS_ENABLED === 'true'
    ? await import('./firestore-records.js').catch(() => null)
    : null
  let initialized = false
  auth.observe((user) => {
    if (!isAdministrator(user)) {
      returnHome()
      return
    }

    if (!initialized) {
      startTeacherView(firestore?.createFirestoreRecords() ?? null)
      initialized = true
    }
    name.textContent = user.displayName?.trim() ?? ''
    name.hidden = !name.textContent
    email.textContent = user.email ?? ''
    view.hidden = false
  })
}
