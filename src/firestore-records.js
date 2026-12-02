import { getApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { collection, doc, getDocsFromServer, getFirestore, onSnapshot, runTransaction } from 'firebase/firestore'
import { groupCount } from './classroom.js'
import { calculateDesignAverages, canOpenFeedback, isCompleteAttempt } from './feedback.js'

function watchPair(first, second, onNext, onError) {
  let firstSnapshot
  let secondSnapshot
  let failed = false
  const notify = () => {
    if (!failed && firstSnapshot && secondSnapshot) onNext(firstSnapshot, secondSnapshot)
  }
  const fail = (error) => {
    if (failed) return
    failed = true
    onError(error)
  }
  const stopFirst = onSnapshot(first, (snapshot) => {
    firstSnapshot = snapshot
    notify()
  }, fail)
  const stopSecond = onSnapshot(second, (snapshot) => {
    secondSnapshot = snapshot
    notify()
  }, fail)
  return () => {
    stopFirst()
    stopSecond()
  }
}

async function readForSubmission(transaction, reference, deniedCode) {
  try {
    return (await transaction.get(reference)).data()
  } catch (error) {
    if (error?.code !== 'permission-denied') throw error
    throw Object.assign(new Error('Firestore submission read denied', { cause: error }), {
      code: deniedCode,
      documentPath: reference.path,
    })
  }
}

export function createFirestoreRecords() {
  if (import.meta.env.VITE_FIRESTORE_RECORDS_ENABLED !== 'true') return null

  const app = getApp()
  const database = getFirestore(app)
  const submissions = collection(database, 'submissions')
  const groupDocument = (classNumber, teamNumber) => doc(submissions, `${classNumber}_${teamNumber}`)
  const feedbackDocument = (classNumber) => doc(database, 'feedback', String(classNumber))

  return {
    watchTeam({ uid, classNumber, teamNumber }, onNext, onError) {
      return watchPair(groupDocument(classNumber, teamNumber), feedbackDocument(classNumber),
        (submission, feedback) => {
          const entry = submission.data()
          onNext({ attempt: entry?.ownerUid === uid ? entry : null, release: feedback.data() ?? null })
        }, onError)
    },

    watchClass(classNumber, onNext, onError) {
      return watchPair(submissions, feedbackDocument(classNumber), (snapshot, feedback) => {
        const referenceDesigns = snapshot.docs.map((document) => document.data())
        const attempts = referenceDesigns.filter((entry) => entry.classNumber === classNumber)
        onNext({ attempts, referenceDesigns, release: feedback.data() ?? null })
      }, onError)
    },

    async saveAttempt({ uid, classNumber, teamNumber }, attempt) {
      if (!isCompleteAttempt(attempt)) throw new Error('Incomplete submission')
      const group = groupDocument(classNumber, teamNumber)
      const feedback = feedbackDocument(classNumber)
      const save = () => runTransaction(database, async (transaction) => {
        const release = await readForSubmission(transaction, feedback, 'feedback-read-denied')
        if (release?.applied) {
          throw Object.assign(new Error('Feedback has already been applied'), { code: 'feedback-already-applied' })
        }
        const submission = await readForSubmission(transaction, group, 'submission-read-denied')
        if (submission && submission.ownerUid !== uid) {
          throw Object.assign(new Error('Submission belongs to another account'), { code: 'submission-owner-mismatch' })
        }
        const { design, landingCell, flightStates } = attempt
        transaction.set(group, { ownerUid: uid, classNumber, teamNumber, design, landingCell, flightStates })
      })
      try {
        await save()
      } catch (error) {
        if (error?.code !== 'feedback-read-denied') throw error

        const auth = getAuth(app)
        const user = auth.currentUser
        const token = user?.uid === uid ? await user.getIdTokenResult(true).catch(() => null) : null
        if (!token || auth.currentUser !== user || token.signInProvider !== 'google.com'
          || token.claims.email_verified !== true || token.claims.aud !== app.options.projectId
          || typeof token.claims.email !== 'string' || !/^[^@]+@[^@]+$/.test(token.claims.email)) {
          error.code = 'firestore-reauth-required'
          throw error
        }

        try {
          await save()
        } catch (retryError) {
          if (retryError?.code === 'feedback-read-denied') retryError.code = 'feedback-read-denied-verified'
          throw retryError
        }
      }
    },

    async activateFeedback(classNumber, release) {
      const feedback = feedbackDocument(classNumber)
      const snapshot = await getDocsFromServer(submissions)
      const averages = calculateDesignAverages(snapshot.docs.map((document) => document.data()))
      const nextRelease = { ...release, averages }
      await runTransaction(database, async (transaction) => {
        const groups = Array.from({ length: groupCount }, (_, index) => groupDocument(classNumber, index + 1))
        const snapshots = await Promise.all(groups.map((group) => transaction.get(group)))
        if (!snapshots.every((snapshot) => isCompleteAttempt(snapshot.data()))) throw new Error('Incomplete class submissions')
        transaction.set(feedback, nextRelease)
      })
      return nextRelease
    },

    async deactivateFeedback(classNumber, releaseId) {
      const feedback = feedbackDocument(classNumber)
      await runTransaction(database, async (transaction) => {
        const release = (await transaction.get(feedback)).data()
        if (release?.id !== releaseId) throw new Error('Feedback release changed')
        transaction.update(feedback, { active: false })
      })
    },

    async confirmFeedback({ uid, classNumber, teamNumber }, releaseId) {
      const feedback = feedbackDocument(classNumber)
      await runTransaction(database, async (transaction) => {
        const submission = (await transaction.get(groupDocument(classNumber, teamNumber))).data()
        const release = (await transaction.get(feedback)).data()
        if (submission?.ownerUid !== uid || release?.id !== releaseId || (release.active ?? release.applied) !== true) {
          throw new Error('Feedback is unavailable')
        }
        if (release.confirmedGroups.includes(teamNumber)) return
        if (!canOpenFeedback(release)) throw new Error('Feedback is unavailable')
        transaction.update(feedback, { confirmedGroups: [...release.confirmedGroups, teamNumber] })
      })
    },
  }
}
