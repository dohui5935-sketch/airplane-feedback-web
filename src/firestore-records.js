import { getApp } from 'firebase/app'
import { collection, doc, getDocsFromServer, getFirestore, onSnapshot, runTransaction, setDoc, writeBatch } from 'firebase/firestore'
import { classCount, groupCount } from './classroom.js'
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

export function createFirestoreRecords() {
  if (import.meta.env.VITE_FIRESTORE_RECORDS_ENABLED !== 'true') return null

  const database = getFirestore(getApp())
  const submissions = collection(database, 'submissions')
  const groupDocument = (classNumber, teamNumber) => doc(submissions, `${classNumber}_${teamNumber}`)
  const feedbackDocument = (classNumber) => doc(database, 'feedback', String(classNumber))

  return {
    watchTeam({ uid, classNumber, teamNumber }, { onAttempt, onRelease, onError }) {
      const stopAttempt = onSnapshot(groupDocument(classNumber, teamNumber), { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites || (!snapshot.exists() && snapshot.metadata.fromCache)) return
          const entry = snapshot.data()
          onAttempt(entry?.ownerUid === uid ? entry : null)
        }, () => onError('attempt'))
      const stopRelease = onSnapshot(feedbackDocument(classNumber), { includeMetadataChanges: true },
        (snapshot) => {
          if (!snapshot.exists() && snapshot.metadata.fromCache) return
          onRelease(snapshot.data() ?? null)
        }, () => onError('release'))
      return () => {
        stopAttempt()
        stopRelease()
      }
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
      const { design, landingCell, flightStates } = attempt
      // Submission rules enforce ownership and check the feedback lock on the server.
      await setDoc(groupDocument(classNumber, teamNumber), {
        ownerUid: uid, classNumber, teamNumber, design, landingCell, flightStates,
      })
    },

    async deleteAttempt(classNumber, teamNumber) {
      const batch = writeBatch(database)
      batch.delete(groupDocument(classNumber, teamNumber))
      batch.delete(feedbackDocument(classNumber))
      await batch.commit()
    },

    async resetAll() {
      const batch = writeBatch(database)
      for (let classNumber = 1; classNumber <= classCount; classNumber += 1) {
        batch.delete(feedbackDocument(classNumber))
        for (let teamNumber = 1; teamNumber <= groupCount(classNumber); teamNumber += 1) {
          batch.delete(groupDocument(classNumber, teamNumber))
        }
      }
      await batch.commit()
    },

    async activateFeedback(classNumber, release) {
      const feedback = feedbackDocument(classNumber)
      const snapshot = await getDocsFromServer(submissions)
      const averages = calculateDesignAverages(snapshot.docs.map((document) => document.data()))
      const nextRelease = { ...release, averages }
      await runTransaction(database, async (transaction) => {
        const groups = Array.from({ length: groupCount(classNumber) }, (_, index) => groupDocument(classNumber, index + 1))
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
        if (!canOpenFeedback(release, classNumber) || !release.submittedGroups.includes(teamNumber)) {
          throw new Error('Feedback is unavailable')
        }
        transaction.update(feedback, { confirmedGroups: [...release.confirmedGroups, teamNumber] })
      })
    },
  }
}
