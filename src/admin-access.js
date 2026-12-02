const adminUids = new Set((import.meta.env.VITE_ADMIN_UIDS ?? '')
  .split(',')
  .map((uid) => uid.trim())
  .filter(Boolean))

export function isAdministrator(user) {
  return adminUids.has(user?.uid)
}
