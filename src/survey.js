import { fillOptions, maxGroupCount } from './classroom.js'

// Use the action published by this form for public responses.
const endpoint = 'https://docs.google.com/forms/d/e/1FAIpQLSfSTiU_HRdil42FY2HbtiEw1MyIMQT06V835BbTpt2Rwe2wZg/formResponse'

export function startSurveyForm() {
  const form = document.getElementById('survey-form')
  const classSelect = form.elements.classNumber
  const teamSelect = form.elements.teamNumber
  const reasons = document.getElementById('survey-reasons')
  const reasonsQuestion = document.getElementById('survey-reasons-question')
  const reasonGroups = [document.getElementById('survey-helped'), document.getElementById('survey-not-helped')]
  const choices = [...form.querySelectorAll('[name="applied"]')]
  const submit = document.getElementById('survey-submit')
  const status = document.getElementById('survey-status')

  fillOptions(classSelect, 8, '반')
  fillOptions(teamSelect, maxGroupCount, '모둠')
  classSelect.selectedIndex = 0
  teamSelect.selectedIndex = 0

  function updateReasons() {
    const active = choices.find((choice) => choice.checked)
    const applied = active?.value === '예'
    reasons.hidden = !active
    reasons.disabled = !active
    reasonsQuestion.textContent = applied ? '어떤 점이 도움이 되었나요?' : '피드백을 반영하지 않은 이유는 무엇인가요?'
    const activeGroup = applied ? reasonGroups[0] : reasonGroups[1]

    for (const group of reasonGroups) {
      group.hidden = !active || group !== activeGroup
      for (const checkbox of group.querySelectorAll('input')) {
        checkbox.disabled = group.hidden
        if (group.hidden) checkbox.checked = false
      }
    }
  }

  form.addEventListener('change', (event) => {
    if (event.target.name === 'applied') updateReasons()
    if (!submit.disabled) status.textContent = ''
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (submit.disabled) return

    const answers = new FormData(form)
    const body = new URLSearchParams({
      'entry.1746936199': `${answers.get('classNumber')}반`,
      'entry.436913988': `${answers.get('teamNumber')}모둠`,
      'entry.883322651': answers.get('applied'),
      'entry.1567405337': answers.getAll('reasons').join(','),
    })

    submit.disabled = true
    status.classList.remove('error')
    status.textContent = '응답을 보내고 있습니다.'
    try {
      await fetch(endpoint, { method: 'POST', mode: 'no-cors', body })
      form.reset()
      updateReasons()
      status.textContent = '전송 요청을 보냈습니다.'
    } catch {
      status.classList.add('error')
      status.textContent = '응답을 전송할 수 없습니다. 다시 시도해 주세요.'
    } finally {
      submit.disabled = false
    }
  })

  updateReasons()

  return ({ classNumber, teamNumber }) => {
    if (submit.disabled || (classSelect.value === String(classNumber) && teamSelect.value === String(teamNumber))) return
    form.reset()
    classSelect.value = String(classNumber)
    teamSelect.value = String(teamNumber)
    updateReasons()
    status.textContent = ''
  }
}
