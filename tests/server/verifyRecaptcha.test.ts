import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { verifyRecaptcha } from '../../server/utils/verifyRecaptcha'

const config = (secret?: string) =>
  vi.stubGlobal('useRuntimeConfig', () => ({ recaptchaSecretKey: secret, public: { siteUrl: 'https://petaminatbakat.id' } }))
const google = (res: object) => vi.mocked(globalThis.$fetch).mockResolvedValueOnce(res as never)
const ok = { success: true, score: 0.9, action: 'survey_submit', hostname: 'petaminatbakat.id' }

let savedEnv: string | undefined
beforeEach(() => {
  savedEnv = process.env.VERCEL_ENV
  vi.mocked(globalThis.$fetch).mockReset()
})
afterEach(() => {
  if (savedEnv === undefined) delete process.env.VERCEL_ENV
  else process.env.VERCEL_ENV = savedEnv
})

describe('verifyRecaptcha', () => {
  it('tanpa secret: dilewati di preview, 503 di production', async () => {
    config(undefined)
    process.env.VERCEL_ENV = 'preview'
    await expect(verifyRecaptcha('t')).resolves.toBeUndefined()
    process.env.VERCEL_ENV = 'production'
    await expect(verifyRecaptcha('t')).rejects.toMatchObject({ statusCode: 503 })
  })

  it('token valid dari domain sendiri (termasuk www) lolos', async () => {
    config('secret')
    process.env.VERCEL_ENV = 'production'
    google(ok)
    await expect(verifyRecaptcha('t', 'survey_submit')).resolves.toBeUndefined()
    google({ ...ok, hostname: 'www.petaminatbakat.id' })
    await expect(verifyRecaptcha('t', 'survey_submit')).resolves.toBeUndefined()
  })

  it('skor rendah, action salah, atau hostname asing ditolak 403', async () => {
    config('secret')
    process.env.VERCEL_ENV = 'production'
    google({ ...ok, score: 0.1 })
    await expect(verifyRecaptcha('t', 'survey_submit')).rejects.toMatchObject({ statusCode: 403 })
    google({ ...ok, action: 'login' })
    await expect(verifyRecaptcha('t', 'survey_submit')).rejects.toMatchObject({ statusCode: 403 })
    google({ ...ok, hostname: 'evil.example' })
    await expect(verifyRecaptcha('t', 'survey_submit')).rejects.toMatchObject({ statusCode: 403 })
  })

  it('token kosong: 400', async () => {
    config('secret')
    await expect(verifyRecaptcha('')).rejects.toMatchObject({ statusCode: 400 })
  })
})
