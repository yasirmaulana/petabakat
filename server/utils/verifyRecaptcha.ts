const MIN_SCORE = 0.5

function isProduction(): boolean {
  return process.env.VERCEL_ENV ? process.env.VERCEL_ENV === 'production' : process.env.NODE_ENV === 'production'
}

const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, '')

export async function verifyRecaptcha(token: string, expectedAction?: string): Promise<void> {
  const config = useRuntimeConfig()
  const secretKey = (config.recaptchaSecretKey as string | undefined)?.trim()

  // Tanpa secret: dilewati di dev/preview, DITOLAK di production (fail-closed).
  if (!secretKey) {
    if (!isProduction()) return
    console.error('[recaptcha] RECAPTCHA_SECRET_KEY belum di-set di production')
    throw createError({ statusCode: 503, message: 'Verifikasi keamanan belum siap. Coba lagi nanti.' })
  }

  if (!token) throw createError({ statusCode: 400, message: 'reCAPTCHA token diperlukan.' })

  const res = await $fetch<{
    success: boolean
    score: number
    action: string
    hostname?: string
    'error-codes'?: string[]
  }>('https://www.google.com/recaptcha/api/siteverify', {
    method: 'POST',
    timeout: 8000,
    body: new URLSearchParams({ secret: secretKey, response: token }).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  })

  if (!res.success || res.score < MIN_SCORE) {
    console.warn('[recaptcha] ditolak', {
      success: res.success, score: res.score, action: res.action, hostname: res.hostname, errors: res['error-codes'],
    })
    throw createError({ statusCode: 403, message: 'Verifikasi keamanan gagal. Coba lagi.' })
  }

  if (expectedAction && res.action !== expectedAction) {
    throw createError({ statusCode: 403, message: 'Verifikasi keamanan tidak valid.' })
  }

  // Token harus berasal dari domain kita sendiri (hanya di production; preview punya domain lain).
  const siteUrl = (config.public as { siteUrl?: string } | undefined)?.siteUrl
  if (isProduction() && siteUrl && res.hostname && bareHost(res.hostname) !== bareHost(new URL(siteUrl).hostname)) {
    throw createError({ statusCode: 403, message: 'Verifikasi keamanan tidak valid.' })
  }
}
