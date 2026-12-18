import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Each server gets its own inbox. Concurrent registrations use separate addresses.
export function createSignupMailbox() {
  const inbox = new Map()
  async function signupDelivery(address, code) {
    inbox.set(address, code)
  }
  async function verification(call, invitation) {
    const address = randomUUID() + '@example.test'
    const result = await call('/api/register-code', {
      method: 'POST', data: { address, invitation }, status: 200,
    })
    assert.equal((result.body ?? result).ok, true)
    const code = inbox.get(address)
    inbox.delete(address)
    assert.match(code, /^\d{6}$/)
    return { address, code }
  }
  return { signupDelivery, verification }
}
