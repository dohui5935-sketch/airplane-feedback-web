import { classCount, flightStateLabel, groupCount, maxGroupCount } from './classroom.js'
import { calculateDesignAverages, canOpenFeedback, isCompleteAttempt, isValidLandingCell } from './feedback.js'

const ratio = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })
const length = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 })

export function startTeacherView(records) {
  const byId = (id) => document.getElementById(id)
  const classFilters = byId('teacher-classes')
  const teamFilters = byId('teacher-teams')
  const filterTemplate = byId('teacher-filter-template').content.querySelector('label')
  const tableWrap = byId('teacher-table-wrap')
  const rowTemplate = byId('teacher-row-template').content.querySelector('tr')
  const recordsStatus = byId('teacher-records-status')
  const filterStatus = byId('teacher-filter-status')
  const actionStatus = byId('teacher-action-status')
  const reset = byId('teacher-reset')
  const canDelete = typeof records?.deleteAttempt === 'function'
  const canReset = typeof records?.resetAll === 'function'
  const completed = byId('teacher-completed')
  const progress = byId('teacher-completion-bar')
  const enableFeedback = byId('teacher-enable-feedback')
  const disableFeedback = byId('teacher-disable-feedback')
  const feedbackStatus = byId('teacher-feedback-status')
  const canChangeFeedback = typeof records?.activateFeedback === 'function' && typeof records?.deactivateFeedback === 'function'
  const averagesStatus = byId('teacher-averages-status')
  const averageCells = {
    leftRatio: byId('teacher-average-left'),
    rightRatio: byId('teacher-average-right'),
    clipRatio: byId('teacher-average-clip'),
  }
  const rows = Array.from({ length: maxGroupCount }, (_, index) => {
    const row = rowTemplate.cloneNode(true)
    const teamNumber = index + 1
    row.querySelector('[data-team]').textContent = `${teamNumber}모둠`
    const deleteButton = row.querySelector('[data-delete]')
    deleteButton.dataset.delete = teamNumber
    deleteButton.setAttribute('aria-label', `${teamNumber}모둠 기록 삭제`)
    return row
  })
  byId('teacher-rows').append(...rows)
  const totalLabel = byId('teacher-total')

  function addFilters(container, count, type, name, unit) {
    return Array.from({ length: count }, (_, index) => {
      const label = filterTemplate.cloneNode(true)
      const input = label.querySelector('input')
      input.type = type
      input.name = name
      input.value = index + 1
      input.checked = type === 'checkbox'
      label.querySelector('span').textContent = `${index + 1}${unit}`
      container.append(label)
      return input
    })
  }

  addFilters(classFilters, classCount, 'radio', 'classNumber', '반')
  const teamChoices = addFilters(teamFilters, maxGroupCount, 'checkbox', 'teamNumber', '모둠')
  if (!canDelete && !canReset) actionStatus.textContent = records ? '기록 삭제와 초기화 연결을 준비 중입니다.' : 'Firestore 연결 후 삭제와 초기화를 사용할 수 있습니다.'

  let selection = null
  let stopWatching
  let changingRecords = false
  const updatingClasses = new Set()

  function updateVisibleRows() {
    const total = groupCount(selection?.classNumber)
    for (const [index, row] of rows.entries()) {
      const choice = teamChoices[index]
      choice.closest('label').hidden = index >= total
      row.hidden = index >= total || !choice.checked
    }
    const noVisibleRows = rows.every((row) => row.hidden)
    tableWrap.hidden = !selection || noVisibleRows
    filterStatus.hidden = !selection || !noVisibleRows
  }

  function render() {
    const total = groupCount(selection?.classNumber)
    const snapshot = selection?.snapshot
    const attempts = new Map((snapshot?.attempts ?? []).map((attempt) => [attempt.teamNumber, attempt]))
    const updating = updatingClasses.has(selection?.classNumber)
    let count = 0
    for (const [index, row] of rows.entries()) {
      const entry = index < total ? attempts.get(index + 1) : null
      const design = entry?.design
      const hasLanding = isValidLandingCell(entry?.landingCell)
      const hasFlightStates = Array.isArray(entry?.flightStates)
      const done = isCompleteAttempt(entry)
      if (done) count += 1

      for (const cell of row.querySelectorAll('[data-design]')) {
        const value = design?.[cell.dataset.design]
        cell.textContent = Number.isFinite(value) ? length.format(value) : '—'
      }
      row.querySelector('[data-landing]').textContent = hasLanding ? `${entry.landingCell}번째 칸` : '—'
      row.querySelector('[data-flight-state]').textContent = hasFlightStates ? entry.flightStates.map(flightStateLabel).join(' · ') : ''
      const badge = row.querySelector('[data-record-status]')
      badge.toggleAttribute('data-complete', done)
      badge.textContent = done ? '완료' : snapshot ? '미완료' : '—'
      row.querySelector('[data-delete]').disabled = !canDelete || !entry || changingRecords || updating
    }

    updateVisibleRows()
    reset.disabled = !canReset || changingRecords || updatingClasses.size > 0
    const countLabel = snapshot ? String(count) : '—'
    if (completed.textContent !== countLabel) completed.textContent = countLabel
    totalLabel.textContent = total
    progress.max = total
    progress.hidden = !snapshot
    progress.value = count

    const averages = calculateDesignAverages(snapshot?.referenceDesigns ?? [])
    for (const [key, cell] of Object.entries(averageCells)) {
      cell.textContent = averages ? ratio.format(averages[key]) : '—'
    }
    averagesStatus.textContent = averages
      ? `기준에 포함된 기록 ${averages.count}건`
      : snapshot ? '기준에 해당하는 기록이 아직 없습니다.' : ''

    const feedbackActive = canOpenFeedback(snapshot?.release, selection?.classNumber)
    const feedbackUnavailable = !canChangeFeedback || !snapshot || updating || changingRecords
    enableFeedback.disabled = feedbackUnavailable || count !== total
    disableFeedback.disabled = feedbackUnavailable || !feedbackActive
    enableFeedback.textContent = feedbackActive ? '피드백 보기 다시 활성화' : '피드백 보기 활성화'

    if (!selection) recordsStatus.textContent = '확인할 반을 선택하세요.'
    else if (!records) recordsStatus.textContent = 'Firestore 연결 후 선택한 반의 기록이 표시됩니다.'
    else if (selection.watchFailed) recordsStatus.textContent = '기록을 불러올 수 없습니다. 반을 다시 선택해 주세요.'
    else recordsStatus.textContent = snapshot ? '' : '모둠별 기록을 불러오고 있습니다.'

    if (!canChangeFeedback) feedbackStatus.textContent = 'Firestore 연결 후 피드백 보기를 켜고 끌 수 있습니다.'
    else if (!selection) feedbackStatus.textContent = '학급을 선택하면 피드백 공개 상태를 확인할 수 있습니다.'
    else if (updating) feedbackStatus.textContent = '피드백 상태를 변경하고 있습니다.'
    else if (selection.feedbackFailed) feedbackStatus.textContent = '피드백 상태를 변경할 수 없습니다. 다시 시도해 주세요.'
    else if (!snapshot) feedbackStatus.textContent = '제출 현황을 확인하고 있습니다.'
    else if (feedbackActive) feedbackStatus.textContent = `${selection.classNumber}반 피드백 보기가 활성화되어 있습니다.`
    else if (count < total) feedbackStatus.textContent = `${total}개 모둠이 모두 제출하면 피드백 보기를 활성화할 수 있습니다.`
    else feedbackStatus.textContent = `${selection.classNumber}반 피드백 보기가 비활성화되어 있습니다.`
  }

  function selectClass(event) {
    const classNumber = Number(event.target.value)
    selection = { classNumber }
    stopWatching?.()
    stopWatching = undefined
    render()
    if (!records) return

    const current = selection
    // referenceDesigns contains the cumulative records across all classes.
    const onError = () => {
      if (selection !== current) return
      current.snapshot = null
      current.watchFailed = true
      render()
    }
    try {
      stopWatching = records.watchClass(classNumber, (snapshot) => {
        if (selection !== current) return
        current.snapshot = snapshot
        current.watchFailed = false
        render()
      }, onError)
    } catch {
      onError()
    }
  }

  async function changeRecords(question, successMessage, execute) {
    if (!window.confirm(question)) return
    changingRecords = true
    actionStatus.classList.remove('error')
    actionStatus.textContent = '기록을 처리하고 있습니다.'
    render()
    try {
      await execute()
      actionStatus.textContent = successMessage
    } catch {
      actionStatus.classList.add('error')
      actionStatus.textContent = '기록을 변경할 수 없습니다. 다시 시도해 주세요.'
    } finally {
      changingRecords = false
      render()
    }
  }

  classFilters.addEventListener('change', selectClass)
  teamFilters.addEventListener('change', updateVisibleRows)
  tableWrap.addEventListener('click', (event) => {
    const button = event.target.closest('[data-delete]')
    if (!button || button.disabled || !selection) return
    const { classNumber } = selection
    const teamNumber = Number(button.dataset.delete)
    const teamLabel = `${classNumber}반 ${teamNumber}모둠`
    changeRecords(`${teamLabel} 기록을 삭제하고 해당 반의 피드백을 초기화할까요?`, `${teamLabel} 기록을 삭제했습니다.`,
      () => records.deleteAttempt(classNumber, teamNumber))
  })

  reset.addEventListener('click', () => {
    if (reset.disabled) return
    changeRecords('전체 반의 제출 기록과 피드백을 초기화할까요?', '전체 기록을 초기화했습니다.', () => records.resetAll())
  })

  async function changeFeedback(active) {
    const button = active ? enableFeedback : disableFeedback
    if (button.disabled) return
    const current = selection
    const { classNumber, snapshot } = current
    current.feedbackFailed = false
    updatingClasses.add(classNumber)
    render()
    try {
      if (active) {
        const release = {
          id: crypto.randomUUID(),
          active: true,
          applied: true,
          submittedGroups: Array.from({ length: groupCount(classNumber) }, (_, index) => index + 1),
          confirmedGroups: [],
          averages: calculateDesignAverages(snapshot.referenceDesigns ?? []),
        }
        const savedRelease = await records.activateFeedback(classNumber, release)
        if (current.snapshot === snapshot) current.snapshot = { ...snapshot, release: savedRelease ?? release }
      } else {
        const { id } = snapshot.release
        await records.deactivateFeedback(classNumber, id)
        if (current.snapshot?.release?.id === id) {
          current.snapshot = { ...current.snapshot, release: { ...current.snapshot.release, active: false } }
        }
      }
    } catch {
      current.feedbackFailed = true
    } finally {
      updatingClasses.delete(classNumber)
      render()
    }
  }

  enableFeedback.addEventListener('click', () => changeFeedback(true))
  disableFeedback.addEventListener('click', () => changeFeedback(false))

  render()
}
