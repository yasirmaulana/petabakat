import { prisma } from '~/server/utils/prisma'
import { requireSchoolAuth } from '~/server/utils/schoolAuth'

export default defineEventHandler(async (event) => {
  const { schoolId, role } = await requireSchoolAuth(event)
  const query = getQuery(event)

  const RUMPUN = ['qiyadah', 'ilmi', 'amali', 'karam']
  const kelasId = query.kelasId === undefined || query.kelasId === '' ? null : Number(query.kelasId)
  if (kelasId !== null && (!Number.isInteger(kelasId) || kelasId <= 0)) {
    throw createError({ statusCode: 400, message: 'Kelas tidak valid.' })
  }
  const rumpun = typeof query.rumpun === 'string' && query.rumpun ? query.rumpun : null
  if (rumpun !== null && !RUMPUN.includes(rumpun)) {
    throw createError({ statusCode: 400, message: 'Rumpun tidak valid.' })
  }

  const kelasFilter = kelasId ? { schoolClassId: kelasId } : {}
  const rumpunFilter = rumpun ? { survey: { result: { dominantHasab: rumpun } } } : {}

  const students = await prisma.surveyStudent.findMany({
    where: {
      consentGiven: true,
      schoolClass: { schoolId },
      ...kelasFilter,
      ...rumpunFilter,
    },
    include: {
      survey: {
        select: {
          publicId: true,
          createdAt: true,
          child: { select: { name: true, gender: true, birthDate: true } },
          result: { select: { personaLabel: true, dominantHasab: true, pctQiyadah: true, pctIlmi: true, pctAmali: true, pctKaram: true } },
          familyAssessment: {
            select: { status: true, result: { select: { fitGapStatus: true, fitGapScore: true } } },
          },
        },
      },
      schoolClass: { select: { id: true, name: true, grade: true } },
    },
    orderBy: { survey: { createdAt: 'desc' } },
  })

  return students
})
