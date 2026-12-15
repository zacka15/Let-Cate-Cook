import type { Prospect, Research } from './store'

export function panelOnly(mode: 'preview' | 'team', prospect: Prospect) {
  return mode === 'team' && !Object.prototype.hasOwnProperty.call(prospect, 'research')
}

type Check = NonNullable<Research['verified']>[string]

export function verificationState(check?: Check) {
  if (!check) return 'unchecked'
  if (check.status === 'safe' && check.safe === true) return 'safe'
  if (check.status === 'pending' || check.status === 'unknown') return 'retry'
  return 'unsafe'
}

// Keep the result attached to the mailbox. A new person or a new guess
// must never inherit an old mailbox's verification.
export function mergeResearch(found: Research, previous?: Research | null): Research {
  const current = new Set([
    ...found.emails.map(item => item.email),
    ...found.people.flatMap(person => [person.email, ...person.guesses]),
  ])
  const verified = Object.fromEntries(Object.entries(previous?.verified || {}).filter(([email]) => current.has(email)))
  return { ...found, verified, checked_at: new Date().toISOString() }
}
