import { prisma } from '~/server/utils/prisma'
import { requireSurveyOwner } from '~/server/utils/surveyAccess'

export default defineEventHandler(async (event) => {
  const surveyPublicId = getRouterParam(event, 'surveyId')
  const role = getRouterParam(event, 'role')

  const survey = await prisma.survey.findUnique({
    where: { publicId: surveyPublicId },
    include: {
      parent: { select: { phone: true } },
      familyAssessment: {
        include: { figures: { where: { role } } },
      },
    },
  })
  if (!survey) throw createError({ statusCode: 404, message: 'Survey tidak ditemukan.' })
  await requireSurveyOwner(event, survey)

  const assessment = survey.familyAssessment
  if (!assessment) throw createError({ statusCode: 404, message: 'Assessment belum dimulai.' })
  if (assessment.status === 'completed') throw createError({ statusCode: 400, message: 'Assessment sudah selesai.' })

  const figure = assessment.figures[0]
  if (!figure) throw createError({ statusCode: 404, message: `Figur ${role} tidak ditemukan.` })

  const body = await readBody(event)
  // body.isKnown: boolean — tandai figur tidak dikenal/meninggal
  // body.answers: { questionId: number; value: number }[]

  if (typeof body.isKnown === 'boolean' && !body.isKnown) {
    // Figur di-skip — hapus jawaban yang ada, tandai tidak dikenal
    await prisma.$transaction([
      prisma.familyAnswer.deleteMany({ where: { figureId: figure.id } }),
      prisma.familyFigure.update({
        where: { id: figure.id },
        data: { isKnown: false, completedAt: new Date() },
      }),
    ])
    return { ok: true, skipped: true }
  }

  const rawAnswers: unknown = body.answers ?? []
  if (!Array.isArray(rawAnswers) || !rawAnswers.length) {
    throw createError({ statusCode: 400, message: 'Tidak ada jawaban dikirim.' })
  }

  // Validasi jawaban; jawaban terakhir menang bila questionId dikirim dua kali
  const byQuestion = new Map<number, number>()
  for (const a of rawAnswers as { questionId?: unknown; value?: unknown }[]) {
    const questionId = Number(a?.questionId)
    const value = Number(a?.value)
    if (!Number.isInteger(questionId) || questionId <= 0) {
      throw createError({ statusCode: 400, message: 'Pertanyaan tidak valid.' })
    }
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      throw createError({ statusCode: 400, message: 'Nilai harus antara 1–5.' })
    }
    byQuestion.set(questionId, value)
  }
  const answers = [...byQuestion].map(([questionId, value]) => ({ figureId: figure.id, questionId, value }))

  // Ganti jawaban untuk pertanyaan yang dikirim (idempoten, jawaban lain tetap) dalam 3 query.
  // Sebelumnya 1 upsert per jawaban (~30 query) sehingga melewati batas 5 detik transaksi di production.
  await prisma.$transaction([
    prisma.familyAnswer.deleteMany({ where: { figureId: figure.id, questionId: { in: [...byQuestion.keys()] } } }),
    prisma.familyAnswer.createMany({ data: answers }),
    prisma.familyFigure.update({
      where: { id: figure.id },
      data: { isKnown: true, completedAt: new Date() },
    }),
  ])

  return { ok: true, saved: answers.length }
})
