import { Prisma } from '@prisma/client'

/**
 * Jalankan ulang transaksi Serializable yang gagal karena konflik tulis
 * (Postgres 40001 → Prisma P2034). Error lain langsung diteruskan.
 */
export async function retryOnWriteConflict<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn()
    } catch (err) {
      const conflict = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034'
      if (!conflict || attempt >= maxAttempts) throw err
      await new Promise((r) => setTimeout(r, 50 * attempt + Math.random() * 100))
    }
  }
}
