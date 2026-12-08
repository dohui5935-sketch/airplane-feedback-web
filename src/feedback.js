import { countGroups, flightStateLabel, groupCount } from './classroom.js'

const colors = {
  current: { fill: '#b6d6ea', line: '#507b9b' },
  recommended: { fill: '#1c537dbd', line: '#1c537d' },
  hero: { fill: '#a6daf72c', line: '#a6daf7' },
}

export function isValidDesign(design) {
  return Boolean(design)
    && [design.body, design.leftWing, design.rightWing].every((value) => Number.isFinite(value) && value > 0)
    && Number.isFinite(design.clip) && design.clip >= 0 && design.clip <= design.body
}

export function isValidLandingCell(value) {
  return Number.isSafeInteger(value) && value >= 1
}

export function isCompleteAttempt(attempt) {
  return isValidDesign(attempt?.design) && isValidLandingCell(attempt.landingCell) && Array.isArray(attempt.flightStates)
}

export function releasedGroupCount(release, classNumber) {
  // A release published for class 1 before group 8 was added still applies to groups 1–7.
  return classNumber === 1 && release?.submittedGroups?.length === groupCount()
    ? groupCount()
    : groupCount(classNumber)
}

export function canOpenFeedback(release, classNumber) {
  const total = releasedGroupCount(release, classNumber)
  return Boolean(release?.id)
    && (release.active ?? release.applied) === true
    && countGroups(release.submittedGroups, total) === total
    && countGroups(release.confirmedGroups, total) < total
}

export function calculateDesignAverages(referenceDesigns) {
  let leftRatio = 0
  let rightRatio = 0
  let clipRatio = 0
  let count = 0

  for (const { landingCell, flightStates, score: savedScore, stable: savedStable, design } of referenceDesigns) {
    const score = landingCell ?? savedScore
    const stable = Array.isArray(flightStates)
      ? flightStates.some((state) => flightStateLabel(state) === '활공함')
      : savedStable
    if (!Number.isFinite(score) || score < 10 || stable !== true || !isValidDesign(design)) continue
    count += 1
    leftRatio += (design.leftWing / design.body - leftRatio) / count
    rightRatio += (design.rightWing / design.body - rightRatio) / count
    clipRatio += (design.clip / design.body - clipRatio) / count
  }

  return count > 0 && [leftRatio, rightRatio, clipRatio].every(Number.isFinite)
    ? { leftRatio, rightRatio, clipRatio, count }
    : null
}

export function recommendDesign(body, referenceDesigns, averages = calculateDesignAverages(referenceDesigns)) {
  if (!averages) return null

  const recommendation = {
    body,
    leftWing: body * averages.leftRatio,
    rightWing: body * averages.rightRatio,
    clip: body * averages.clipRatio,
  }
  return isValidDesign(recommendation) ? recommendation : null
}

function tracePlane(context, body, left, right) {
  const half = Math.min(body * .045, left * .28, right * .28)
  const tail = Math.min(body * .14, left * .55, right * .55)

  context.beginPath()
  context.moveTo(0, 0)
  context.quadraticCurveTo(half, body * .015, half, body * .16)
  context.lineTo(half, body * .28)
  context.lineTo(right, body * .43)
  context.lineTo(right * .94, body * .53)
  context.lineTo(half, body * .49)
  context.lineTo(half, body * .77)
  context.lineTo(tail, body * .84)
  context.lineTo(tail * .93, body * .91)
  context.lineTo(half * .6, body * .89)
  context.lineTo(0, body)
  context.lineTo(-half * .6, body * .89)
  context.lineTo(-tail * .93, body * .91)
  context.lineTo(-tail, body * .84)
  context.lineTo(-half, body * .77)
  context.lineTo(-half, body * .49)
  context.lineTo(-left * .94, body * .53)
  context.lineTo(-left, body * .43)
  context.lineTo(-half, body * .28)
  context.lineTo(-half, body * .16)
  context.quadraticCurveTo(-half, body * .015, 0, 0)
  context.closePath()
}

function drawPlane(context, dimensions, palette) {
  tracePlane(context, dimensions.body, dimensions.leftWing, dimensions.rightWing)
  context.fillStyle = palette.fill
  context.strokeStyle = palette.line
  context.lineWidth = 3
  context.lineJoin = 'round'
  context.fill()
  context.stroke()
}

function drawMarker(context, offset, radius, color, filled) {
  context.beginPath()
  context.arc(0, offset, radius, 0, Math.PI * 2)
  if (filled) {
    context.fillStyle = color
    context.fill()
  }
  context.strokeStyle = filled ? '#fff' : color
  context.lineWidth = 2.5
  context.stroke()
}

export function drawHero(canvas) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.save()
  context.translate(canvas.width * .55, canvas.height * .15)
  context.rotate(-Math.PI / 11)
  context.setLineDash([9, 8])
  context.beginPath()
  context.moveTo(0, -34)
  context.lineTo(0, 466)
  context.strokeStyle = '#a6daf77a'
  context.lineWidth = 2
  context.stroke()
  context.setLineDash([])
  drawPlane(context, { body: 408, leftWing: 245, rightWing: 245 }, colors.hero)
  drawMarker(context, 146, 8, '#ffd498', true)
  context.restore()
}

export function drawComparison(canvas, current, recommended) {
  const context = canvas.getContext('2d')
  if (!context) return
  const left = Math.max(current.leftWing, recommended?.leftWing ?? 0)
  const right = Math.max(current.rightWing, recommended?.rightWing ?? 0)
  const largest = Math.max(current.body, left, right)
  const span = left / largest + right / largest
  const scale = Math.min((canvas.width - 104) / span, (canvas.height - 92) / (current.body / largest))
  const pixels = ({ body, leftWing, rightWing, clip }) => ({
    body: body / largest * scale,
    leftWing: leftWing / largest * scale,
    rightWing: rightWing / largest * scale,
    clip: clip / largest * scale,
  })

  const original = pixels(current)
  const revision = recommended && pixels(recommended)
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.save()
  context.translate(canvas.width / 2 + (left / largest - right / largest) * scale / 2, (canvas.height - original.body) / 2)
  drawPlane(context, original, colors.current)
  if (revision) {
    drawPlane(context, revision, colors.recommended)
    tracePlane(context, original.body, original.leftWing, original.rightWing)
    context.setLineDash([7, 7])
    context.strokeStyle = '#bee3fa'
    context.stroke()
    context.setLineDash([])
  }
  drawMarker(context, original.clip, 11, colors.current.line, false)
  if (revision) drawMarker(context, revision.clip, 6, colors.recommended.line, true)
  context.restore()
}
