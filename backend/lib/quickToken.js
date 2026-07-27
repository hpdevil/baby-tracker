import crypto from 'crypto'

export function generateQuickToken() {
  return crypto.randomBytes(24).toString('hex')
}
