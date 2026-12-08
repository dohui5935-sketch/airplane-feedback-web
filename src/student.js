import { classCount, countGroups, fillOptions, flightStateLabel, groupCount, maxGroupCount } from './classroom.js'
import { canOpenFeedback, drawComparison, isValidDesign, isValidLandingCell, recommendDesign, releasedGroupCount } from './feedback.js'

export { canOpenFeedback } from './feedback.js'

const byId = (id) => document.getElementById(id)
const stepNodes = [...document.querySelectorAll('[data-step]')]
const progressNodes = [...document.querySelectorAll('[data-progress]')]
const units = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 })
const submissionErrors = {
  'permission-denied': 'Firestore에서 모둠 기록의 저장을 거부했습니다. 처음 제출한 계정인지 또는 피드백이 이미 반영됐는지 확인해 주세요.',
  unauthenticated: 'Firestore에서 로그인 정보를 확인하지 못했습니다. 다시 로그인해 주세요.',
  unavailable: 'Firestore에 연결할 수 없습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.',
  'deadline-exceeded': 'Firestore 응답 시간이 초과되었습니다. 잠시 뒤 다시 시도해 주세요.',
}

function renderFeedback(design, release) {
  const recommendation = recommendDesign(design.body, release.referenceDesigns ?? [], release.averages)
  drawComparison(byId('feedback-plane'), design, recommendation)

  document.querySelectorAll('[data-current]').forEach((cell) => {
    cell.textContent = units.format(design[cell.dataset.current])
  })
  document.querySelectorAll('[data-recommended]').forEach((cell) => {
    cell.textContent = recommendation ? units.format(recommendation[cell.dataset.recommended]) : ''
  })
  byId('recommendation-status').textContent = recommendation ? '' : '추천 치수를 계산할 수 있는 기록이 아직 없습니다.'
  document.querySelector('.recommended-key').hidden = !recommendation
}

export function startStudentFlow({ auth, records, prefillSurvey, loginMessage }) {
  const teamForm = byId('team-form')
  const classSelect = teamForm.elements.classNumber
  const teamSelect = teamForm.elements.teamNumber
  const designForm = byId('design-form')
  const flightForm = byId('flight-form')
  const teamLabel = byId('team-label')
  const signIn = byId('sign-in')
  const signOut = byId('sign-out')
  const identity = byId('student-identity')
  const name = byId('student-name')
  const email = byId('student-email')
  const authStatus = byId('auth-status')
  const accountError = byId('account-error')
  const flightError = byId('flight-error')
  const submitFlight = byId('submit-flight')
  const openFeedback = byId('open-feedback')
  const waitingStatus = byId('waiting-status')
  let student = null
  let team = null
  let design = null
  let attempt = null
  let release = null
  let stopWatching
  let step = 'login'
  let waitingError = ''
  let confirming = false

  fillOptions(classSelect, classCount, '반')
  updateTeamOptions()
  classSelect.addEventListener('change', updateTeamOptions)
  byId('survey-link').addEventListener('click', () => {
    if (team) prefillSurvey(team)
  })

  function show(next) {
    step = next
    for (const section of stepNodes) section.hidden = section.dataset.step !== step
    for (const item of progressNodes) {
      if (item.dataset.progress === step) item.setAttribute('aria-current', 'step')
      else item.removeAttribute('aria-current')
    }
    teamLabel.hidden = !team || step === 'team' || step === 'login'
    byId(`${step}-title`).focus()
  }

  function updateTeamOptions() {
    const selectedTeam = teamSelect.value
    teamSelect.replaceChildren(teamSelect.options[0])
    const total = groupCount(Number(classSelect.value))
    fillOptions(teamSelect, total, '모둠')
    teamSelect.value = Number(selectedTeam) <= total ? selectedTeam : ''
  }

  function submissionLocked() {
    return release?.applied && (team?.teamNumber !== maxGroupCount || release.submittedGroups?.includes(maxGroupCount))
  }

  function refreshWaiting() {
    const total = releasedGroupCount(release, team?.classNumber)
    openFeedback.disabled = confirming || !records || !attempt || !canOpenFeedback(release, team?.classNumber)
      || !release.submittedGroups.includes(team?.teamNumber)
    byId('edit-flight').disabled = Boolean(submissionLocked())
    if (waitingError) waitingStatus.textContent = waitingError
    else if (!records) waitingStatus.textContent = 'Firestore 연결 전입니다. 화면을 닫으면 입력한 기록이 사라집니다.'
    else if (confirming) waitingStatus.textContent = '피드백 확인을 기록하고 있습니다.'
    else if (release?.applied && release.submittedGroups?.includes(team?.teamNumber)
      && countGroups(release.confirmedGroups, total) === total) waitingStatus.textContent = `${total}개 모둠이 피드백을 확인했습니다.`
    else if (release?.active === false) waitingStatus.textContent = '교사가 피드백 보기를 비활성화했습니다.'
    else if (!openFeedback.disabled) waitingStatus.textContent = '피드백을 확인할 수 있습니다.'
    else waitingStatus.textContent = '기록을 저장했습니다. 교사의 피드백 반영을 기다리고 있습니다.'
  }

  function clearAttempt() {
    design = null
    attempt = null
    designForm.reset()
    flightForm.reset()
    for (const input of designForm.querySelectorAll('input')) input.setCustomValidity('')
    flightError.hidden = true
    submitFlight.disabled = false
  }

  function clearTeam() {
    stopWatching?.()
    stopWatching = undefined
    team = null
    release = null
    waitingError = ''
    confirming = false
    clearAttempt()
  }

  function loadAttempt(savedAttempt) {
    attempt = savedAttempt
    design = attempt.design
    for (const input of designForm.querySelectorAll('input')) input.value = design[input.name]
    flightForm.elements.landingCell.value = attempt.landingCell
    for (const choice of flightForm.elements.flightState) {
      choice.checked = attempt.flightStates.some((state) => flightStateLabel(state) === choice.value)
    }
  }

  function watchTeam(scope) {
    stopWatching = records.watchTeam(scope, {
      onAttempt(savedAttempt) {
        if (team !== scope) return
        if (!savedAttempt) {
          if (!attempt) return
          if (step === 'waiting' || step === 'feedback') {
            clearAttempt()
            show('design')
          } else {
            attempt = null
          }
          refreshWaiting()
          return
        }
        if (attempt && step !== 'waiting') return
        loadAttempt(savedAttempt)
        refreshWaiting()
        if (step !== 'waiting') show('waiting')
      },
      onRelease(nextRelease) {
        if (team !== scope) return
        const previousReleaseId = release?.id
        release = nextRelease
        const feedbackClosed = !release || release.active === false
        if (step === 'feedback' && feedbackClosed && !byId('student-view').hidden) {
          byId('step-feedback').hidden = true
          stopWatching?.()
          location.replace('./')
          return
        }
        if (step === 'feedback' && (feedbackClosed || (release?.id !== previousReleaseId && canOpenFeedback(release, scope.classNumber)))) {
          show('waiting')
        }
        waitingError = ''
        refreshWaiting()
      },
      onError(source) {
        if (team !== scope) return
        if (source === 'release') {
          release = null
          waitingError = '기록을 저장했습니다. 피드백 상태를 불러올 수 없습니다.'
        } else {
          waitingError ||= '저장된 모둠 기록을 불러올 수 없습니다.'
        }
        refreshWaiting()
      },
    })
  }

  teamForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!student || step !== 'team') return
    const data = new FormData(teamForm)
    const classNumber = Number(data.get('classNumber'))
    const teamNumber = Number(data.get('teamNumber'))

    if (team?.classNumber !== classNumber || team.teamNumber !== teamNumber) {
      clearTeam()
      team = { uid: student.uid, classNumber, teamNumber }
      teamLabel.textContent = `${classNumber}반 · ${teamNumber}모둠`
      show('design')
      if (records) watchTeam(team)
    } else {
      show(attempt ? 'waiting' : 'design')
    }
  })

  designForm.addEventListener('input', () => {
    for (const input of designForm.querySelectorAll('input')) input.setCustomValidity('')
  })

  designForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!team || step !== 'design') return
    const data = new FormData(designForm)
    const dimensions = Object.fromEntries([...data].map(([key, value]) => [key, Number(value)]))
    if (!isValidDesign(dimensions)) {
      const invalidLength = ['body', 'leftWing', 'rightWing'].find((key) => !(dimensions[key] > 0))
      const input = designForm.elements[invalidLength ?? 'clip']
      input.setCustomValidity(invalidLength ? '0보다 큰 길이를 입력하세요.' : '집게 위치는 앞코에서 몸체 끝 사이여야 합니다.')
      input.reportValidity()
      return
    }
    design = dimensions
    show('flight')
  })

  flightForm.addEventListener('change', () => { flightError.hidden = true })

  flightForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!team || step !== 'flight' || submitFlight.disabled) return
    if (submissionLocked()) {
      flightError.textContent = '이 반은 피드백이 이미 반영되어 기록이 잠겨 있습니다.'
      flightError.hidden = false
      return
    }
    const { landingCell } = flightForm.elements
    if (!isValidLandingCell(landingCell.valueAsNumber)) {
      flightError.textContent = '착륙한 칸 번호를 양의 정수로 입력하세요.'
      flightError.hidden = false
      landingCell.focus()
      return
    }

    const entry = {
      design,
      landingCell: landingCell.valueAsNumber,
      flightStates: new FormData(flightForm).getAll('flightState'),
    }
    const scope = team
    submitFlight.disabled = true
    try {
      if (records) await records.saveAttempt(scope, entry)
      if (team !== scope) return
      attempt = entry
      refreshWaiting()
      show('waiting')
    } catch (error) {
      if (team !== scope) return
      const code = error?.code
      const fallback = typeof code === 'string' && /^[a-z-]+$/.test(code)
        ? `기록을 저장할 수 없습니다. 오류 코드 ${code}`
        : '기록을 저장할 수 없습니다. 다시 시도해 주세요.'
      const message = submissionErrors[code] ?? fallback
      const path = code === 'permission-denied' ? `submissions/${scope.classNumber}_${scope.teamNumber}` : ''
      flightError.textContent = path ? `${message} (${path})` : message
      flightError.hidden = false
    } finally {
      if (team === scope) submitFlight.disabled = false
    }
  })

  for (const button of document.querySelectorAll('[data-back]')) {
    button.addEventListener('click', () => {
      if (team && !submitFlight.disabled) show(button.dataset.back)
    })
  }

  openFeedback.addEventListener('click', async () => {
    if (openFeedback.disabled || step !== 'waiting') return
    const scope = team
    const feedback = release
    const current = attempt.design
    confirming = true
    waitingError = ''
    refreshWaiting()
    try {
      await records.confirmFeedback(scope, feedback.id)
      if (team !== scope || release?.id !== feedback.id || release.active === false) return
      renderFeedback(current, feedback)
      show('feedback')
    } catch {
      if (team === scope) waitingError = '피드백을 열 수 없습니다. 다시 시도해 주세요.'
    } finally {
      if (team === scope) {
        confirming = false
        refreshWaiting()
      }
    }
  })

  if (!auth) {
    authStatus.textContent = loginMessage ?? 'Firebase 로그인 연결 정보가 필요합니다.'
    return
  }

  authStatus.textContent = ''
  auth.observe((user) => {
    name.textContent = user?.displayName?.trim() ?? ''
    name.hidden = !name.textContent
    email.textContent = user?.email ?? ''
    identity.hidden = !user

    if (student?.uid === user?.uid && step !== 'login') return
    const hadStudent = Boolean(student)
    student = user
    accountError.hidden = true
    clearTeam()
    teamForm.reset()
    updateTeamOptions()
    signOut.hidden = !user
    signIn.disabled = Boolean(user)
    if (user) show('team')
    else if (hadStudent) show('login')
  }, (message) => { authStatus.textContent = message })

  signIn.addEventListener('click', async () => {
    signIn.disabled = true
    authStatus.textContent = ''
    try {
      await auth.signIn()
    } catch (error) {
      const popupClosed = error.code === 'auth/popup-closed-by-user'
      authStatus.textContent = popupClosed ? '로그인 창이 닫혔습니다.' : 'Google 로그인에 실패했습니다. 다시 시도해 주세요.'
      signIn.disabled = false
    }
  })

  signOut.addEventListener('click', async () => {
    signOut.disabled = true
    accountError.hidden = true
    try {
      await auth.signOut()
    } catch {
      accountError.textContent = '로그아웃할 수 없습니다. 다시 시도해 주세요.'
      accountError.hidden = false
    } finally {
      signOut.disabled = false
    }
  })
}
