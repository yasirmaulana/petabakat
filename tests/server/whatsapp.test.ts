import { describe, expect, it } from 'vitest'
import { waSafeText } from '../../server/utils/whatsapp'

describe('waSafeText', () => {
  it('nama biasa tidak berubah', () => {
    expect(waSafeText('Muhammad Al-Fatih')).toBe('Muhammad Al-Fatih')
  })

  it('membuang tautan, domain, format WA, dan baris baru', () => {
    expect(waSafeText('Budi\n\n*MENANG HADIAH* klik https://evil.example/x')).toBe('Budi MENANG HADIAH klik')
    expect(waSafeText('Ani cek bit.ly/abc atau promo.xyz')).toBe('Ani cek atau')
  })

  it('memotong teks panjang dan memberi default bila kosong', () => {
    expect(waSafeText('a'.repeat(100))).toBe(`${'a'.repeat(40)}…`)
    expect(waSafeText('https://evil.example')).toBe('Ananda')
  })
})
