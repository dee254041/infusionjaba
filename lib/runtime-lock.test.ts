import { describe, expect, it } from 'vitest'
import { runtimeLicenseOk } from './runtime-lock'

describe('runtime license', () => {
  it('refuses a copy that has no runtime key', async () => {
    const previous = process.env.INFUSION_RUNTIME_KEY
    delete process.env.INFUSION_RUNTIME_KEY
    await expect(runtimeLicenseOk()).resolves.toBe(false)
    process.env.INFUSION_RUNTIME_KEY = 'not-the-real-key-and-still-long-enough'
    await expect(runtimeLicenseOk()).resolves.toBe(false)
    if (previous === undefined) delete process.env.INFUSION_RUNTIME_KEY
    else process.env.INFUSION_RUNTIME_KEY = previous
  })
})