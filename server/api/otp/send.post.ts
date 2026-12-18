import { prisma } from '~/server/utils/prisma'
import { checkRateLimit } from '~/server/utils/rateLimiter'
import { randomInt } from 'node:crypto'
import { sendWhatsAppMessage } from '~/server/utils/whatsapp'

const RESEND_COOLDOWN_MS = 60_000

export default defineEventHandler(async (event) => {
  checkRateLimit(event, { max: 3, windowMs: 5 * 60_000, keyPrefix: 'otp-send' })

  const { phone: rawPhone } = await readBody(event)
  if (typeof rawPhone !== 'string' || !rawPhone.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'phone required' })
  }
  const phone = rawPhone.trim()

  // Respons SELALU { sent: true } — nomor terdaftar/tidak, dalam cooldown/tidak —
  // agar keberadaan nomor orang tua tidak bisa ditebak. UI sudah menahan 60 s.
  const last = await prisma.otpCode.findFirst({ where: { phone }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } })
  if (last && Date.now() - last.createdAt.getTime() < RESEND_COOLDOWN_MS) return { sent: true }

  const parent = await prisma.parent.findUnique({ where: { phone }, select: { id: true } })
  if (!parent) return { sent: true }

  // Hapus OTP lama yang belum dipakai untuk nomor ini
  await prisma.otpCode.deleteMany({ where: { phone, used: false } })

  const code = String(randomInt(100000, 1000000))
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000) // 5 menit

  await prisma.otpCode.create({ data: { phone, code, expiresAt } })

  const message = `Kode verifikasi PetaMinatBakat Anda: *${code}*\n\nBerlaku 5 menit. Jangan bagikan ke siapapun.`
  await sendWhatsAppMessage({ target: phone, message })

  return { sent: true }
})
