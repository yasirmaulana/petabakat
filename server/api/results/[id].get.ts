import { prisma } from '~/server/utils/prisma'
import { requireSurveyView, surveyAccessSelect } from '~/server/utils/surveyAccess'

export default defineEventHandler(async (event) => {
  const publicId = getRouterParam(event, 'id')

  const survey = await prisma.survey.findUnique({
    where: { publicId },
    select: { id: true, status: true, ...surveyAccessSelect },
  })

  if (!survey) {
    throw createError({ statusCode: 404, statusMessage: 'Survey not found' })
  }

  await requireSurveyView(event, survey)

  if (survey.status === 'processing') {
    return {
      status: 'processing',
      surveyId: survey.publicId,
      message: 'Analisis masih diprosses, silakan tunggu sebentar.',
    }
  }

  const result = await prisma.surveyResult.findUnique({
    where: { surveyId: survey.id },
    include: {
      // Hasil bisa dilihat mitra/sekolah juga → jangan kirim HP/email orang tua.
      survey: {
        select: {
          publicId: true,
          createdAt: true,
          child: { select: { name: true, gender: true, birthDate: true } },
          parent: { select: { name: true } },
          familyAssessment: {
            select: { status: true, completedAt: true, result: true },
          },
        },
      },
    },
  })

  if (!result) {
    throw createError({ statusCode: 404, statusMessage: 'Result not found' })
  }

  return {
    status: 'completed',
    ...result,
    microdosingPlan: result.microdosingPlan as Record<string, unknown>,
  }
})
