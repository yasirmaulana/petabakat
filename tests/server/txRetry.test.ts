import { Prisma } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { retryOnWriteConflict } from '../../server/utils/txRetry'

const conflict = () => new Prisma.PrismaClientKnownRequestError('write conflict', { code: 'P2034', clientVersion: 'test' })

describe('retryOnWriteConflict', () => {
  it('mengulang saat P2034 lalu mengembalikan hasil', async () => {
    const fn = vi.fn().mockRejectedValueOnce(conflict()).mockResolvedValueOnce('ok')
    await expect(retryOnWriteConflict(fn)).resolves.toBe('ok')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('menyerah setelah maxAttempts', async () => {
    const fn = vi.fn().mockRejectedValue(conflict())
    await expect(retryOnWriteConflict(fn, 3)).rejects.toMatchObject({ code: 'P2034' })
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('error lain tidak diulang', async () => {
    const fn = vi.fn().mockRejectedValue(Object.assign(new Error('kuota habis'), { statusCode: 400 }))
    await expect(retryOnWriteConflict(fn)).rejects.toMatchObject({ statusCode: 400 })
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
