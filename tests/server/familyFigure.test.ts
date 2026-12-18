import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  survey: { findUnique: vi.fn() },
  familyAnswer: { deleteMany: vi.fn((q) => ({ op: 'deleteMany', q })), createMany: vi.fn((q) => ({ op: 'createMany', q })) },
  familyFigure: { update: vi.fn((q) => ({ op: 'update', q })) },
  // semua questionId yang dikirim dianggap ada, kecuali id >= 900
  familyQuestion: { count: vi.fn(async ({ where }: { where: { id: { in: number[] } } }) => where.id.in.filter((id) => id < 900).length) },
  $transaction: vi.fn(async (ops: unknown[]) => ops),
}))
vi.mock('~/server/utils/prisma', () => ({ prisma: db }))
vi.mock('~/server/utils/surveyAccess', () => ({ requireSurveyOwner: vi.fn() }))

import handler from '../../server/api/family-assessment/[surveyId]/figure/[role].put'
import { mockEvent } from '../helpers'

Object.assign(globalThis, { getRouterParam: (_: unknown, name: string) => (name === 'role' ? 'kakek_ayah' : 'sid') })

type Handler = (event: ReturnType<typeof mockEvent>) => Promise<unknown>
const put = (body: unknown) => (handler as unknown as Handler)(mockEvent({}, '1.1.1.1', body))

beforeEach(() => {
  vi.clearAllMocks()
  db.survey.findUnique.mockResolvedValue({
    publicId: 'sid',
    parent: { phone: '0811' },
    familyAssessment: { status: 'draft', figures: [{ id: 25, role: 'kakek_ayah' }] },
  })
})

describe('PUT /api/family-assessment/:id/figure/:role', () => {
  it('menyimpan 30 jawaban dalam satu transaksi berisi 3 query (bukan 1 query per jawaban)', async () => {
    const answers = Array.from({ length: 30 }, (_, i) => ({ questionId: i + 1, value: 3 }))
    await expect(put({ isKnown: true, answers })).resolves.toEqual({ ok: true, saved: 30 })

    const ops = db.$transaction.mock.calls[0]![0] as { op: string }[]
    expect(ops.map((o) => o.op)).toEqual(['deleteMany', 'createMany', 'update'])
    expect(db.familyAnswer.deleteMany).toHaveBeenCalledWith({
      where: { figureId: 25, questionId: { in: answers.map((a) => a.questionId) } },
    })
    expect(db.familyAnswer.createMany.mock.calls[0]![0].data).toHaveLength(30)
  })

  it('figur sudah wafat: jawaban tetap disimpan dan status "deceased" dicatat; "tidak tahu" disimpan sebagai null', async () => {
    await put({ status: 'deceased', answers: [{ questionId: 1, value: 4 }, { questionId: 2, value: null }] })
    expect(db.familyAnswer.createMany).toHaveBeenCalledWith({
      data: [{ figureId: 25, questionId: 1, value: 4 }, { figureId: 25, questionId: 2, value: null }],
    })
    expect(db.familyFigure.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ isKnown: true, status: 'deceased' }),
    }))
  })

  it.each([
    ['status unknown', { status: 'unknown', answers: [] }],
    ['klien lama isKnown=false', { isKnown: false, answers: [] }],
  ])('%s: jawaban dihapus dan figur ditandai tidak dikenal', async (_, body) => {
    await expect(put(body)).resolves.toEqual({ ok: true, skipped: true })
    expect(db.familyAnswer.deleteMany).toHaveBeenCalledWith({ where: { figureId: 25 } })
    expect(db.familyFigure.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ isKnown: false, status: 'unknown' }),
    }))
  })

  it('status tidak dikenal sistem: 400', async () => {
    await expect(put({ status: 'hilang', answers: [{ questionId: 1, value: 3 }] })).rejects.toMatchObject({ statusCode: 400 })
  })

  it('questionId ganda: jawaban terakhir yang dipakai (tidak bentrok unique)', async () => {
    await put({ isKnown: true, answers: [{ questionId: 1, value: 2 }, { questionId: 1, value: 5 }] })
    expect(db.familyAnswer.createMany).toHaveBeenCalledWith({ data: [{ figureId: 25, questionId: 1, value: 5 }] })
  })

  it.each([
    ['tanpa jawaban', []],
    ['nilai di luar 1-5', [{ questionId: 1, value: 6 }]],
    ['nilai bukan bilangan bulat', [{ questionId: 1, value: 2.5 }]],
    ['questionId tidak valid', [{ questionId: 'x', value: 3 }]],
  ])('400 untuk %s', async (_, answers) => {
    await expect(put({ isKnown: true, answers })).rejects.toMatchObject({ statusCode: 400 })
    expect(db.$transaction).not.toHaveBeenCalled()
  })

  it('questionId yang tidak ada di DB: 400, tidak menulis apa pun', async () => {
    await expect(put({ status: 'alive', answers: [{ questionId: 1, value: 3 }, { questionId: 999, value: 2 }] }))
      .rejects.toMatchObject({ statusCode: 400 })
    expect(db.$transaction).not.toHaveBeenCalled()
  })
})
