import { prisma } from '~/server/utils/prisma'
import { FIGURE_STATUSES, type FigureStatus } from '~/server/utils/hasabFamilyCalculator'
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
  // body.status: 'alive' | 'deceased' | 'unknown' (klien lama mengirim isKnown: false untuk skip)
  // body.answers: { questionId: number; value: 1–5 | null }[]  — null = "tidak tahu"
  const status: FigureStatus = body?.isKnown === false ? 'unknown' : (body?.status ?? 'alive')
  if (!FIGURE_STATUSES.includes(status)) throw createError({ statusCode: 400, message: 'Status figur tidak valid.' })

  if (status === 'unknown') {
    // Figur tidak dikenal — hapus jawaban yang ada, tidak dihitung
    await prisma.$transaction([
      prisma.familyAnswer.deleteMany({ where: { figureId: figure.id } }),
      prisma.familyFigure.update({
        where: { id: figure.id },
        data: { isKnown: false, status, completedAt: new Date() },
      }),
    ])
    return { ok: true, skipped: true }
  }

  const rawAnswers: unknown = body.answers ?? []
  if (!Array.isArray(rawAnswers) || !rawAnswers.length) {
    throw createError({ statusCode: 400, message: 'Tidak ada jawaban dikirim.' })
  }

  // Validasi jawaban; jawaban terakhir menang bila questionId dikirim dua kali
  const byQuestion = new Map<number, number | null>()
  for (const a of rawAnswers as { questionId?: unknown; value?: unknown }[]) {
    const questionId = Number(a?.questionId)
    if (!Number.isInteger(questionId) || questionId <= 0) {
      throw createError({ statusCode: 400, message: 'Pertanyaan tidak valid.' })
    }
    const value = a?.value === null ? null : Number(a?.value)
    if (value !== null && (!Number.isInteger(value) || value < 1 || value > 5)) {
      throw createError({ statusCode: 400, message: 'Nilai harus antara 1–5 atau "tidak tahu".' })
    }
    byQuestion.set(questionId, value)
  }
  // questionId yang tidak ada akan melanggar FK (500) → tolak lebih awal dengan 400
  const known = await prisma.familyQuestion.count({ where: { id: { in: [...byQuestion.keys()] } } })
  if (known !== byQuestion.size) throw createError({ statusCode: 400, message: 'Pertanyaan tidak valid.' })
  const answers = [...byQuestion].map(([questionId, value]) => ({ figureId: figure.id, questionId, value }))

  // Ganti jawaban untuk pertanyaan yang dikirim (idempoten, jawaban lain tetap) dalam 3 query.
  // Sebelumnya 1 upsert per jawaban (~30 query) sehingga melewati batas 5 detik transaksi di production.
  await prisma.$transaction([
    prisma.familyAnswer.deleteMany({ where: { figureId: figure.id, questionId: { in: [...byQuestion.keys()] } } }),
    prisma.familyAnswer.createMany({ data: answers }),
    prisma.familyFigure.update({
      where: { id: figure.id },
      data: { isKnown: true, status, completedAt: new Date() },
    }),
  ])

  return { ok: true, saved: answers.length }
})
