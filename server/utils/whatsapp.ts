interface SendWhatsAppOptions {
  target: string
  message: string
}

export async function sendWhatsAppMessage(options: SendWhatsAppOptions): Promise<any> {
  const config = useRuntimeConfig()

  if (!config.whatsappApiUrl || !config.whatsappFonnteToken) {
    throw new Error('WhatsApp API URL or token not configured')
  }

  return $fetch(config.whatsappApiUrl, {
    method: 'POST',
    timeout: 8000,
    headers: { Authorization: config.whatsappFonnteToken },
    body: {
      target: options.target,
      message: options.message,
    },
  })
}

/**
 * Bersihkan teks dari pengguna sebelum disisipkan ke pesan WA ke nomor yang
 * belum tentu terverifikasi: buang tautan, format WA (*_~`), dan baris baru,
 * lalu potong — agar tidak bisa dipakai menyisipkan pesan/tautan spam.
 */
export function waSafeText(text: string, max = 40): string {
  const clean = text
    .replace(/(https?:\/\/|www\.)\S*/gi, '')
    .replace(/\b\S+\.(com|id|net|org|io|xyz|me|co|ly|info|link|site)\b\S*/gi, '')
    .replace(/[*_~`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return (clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean) || 'Ananda'
}
