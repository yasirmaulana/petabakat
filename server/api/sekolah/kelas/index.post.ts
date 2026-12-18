import { prisma } from '~/server/utils/prisma'
import { requireSchoolAuth } from '~/server/utils/schoolAuth'

export default defineEventHandler(async (event) => {
  const { schoolId, role } = await requireSchoolAuth(event)
  if (role !== 'admin') throw createError({ statusCode: 403, message: 'Hanya admin sekolah yang bisa tambah kelas.' })

  const body = await readBody(event)
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const grade = Number(body?.grade)
  const year = typeof body?.year === 'string' ? body.year.trim() : ''
  if (!name || !year || !body?.grade) throw createError({ statusCode: 400, message: 'Nama, tingkat, dan tahun ajaran wajib diisi.' })
  if (name.length > 100) throw createError({ statusCode: 400, message: 'Nama kelas maksimal 100 karakter.' })
  if (!Number.isInteger(grade) || grade < 1 || grade > 12) throw createError({ statusCode: 400, message: 'Tingkat harus 1–12.' })
  // Kolom year VARCHAR(10), mis. "2025/2026"
  if (year.length > 10) throw createError({ statusCode: 400, message: 'Tahun ajaran tidak valid (contoh: 2025/2026).' })

  const kelas = await prisma.schoolClass.create({
    data: { schoolId, name, grade, year },
  })

  return kelas
})
