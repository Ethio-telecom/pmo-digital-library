import { PDFDocument, rgb, StandardFonts } from "pdf-lib"

export type CertificatePdfInput = {
  title: string
  issuerName: string
  learnerName: string
  courseTitle: string
  certificateNumber: string
  verificationCode: string
  issuedAt: Date
  completedAt: Date
  logoBytes?: Uint8Array | null
  logoContentType?: string | null
}

function formatDate(value: Date) {
  return value.toISOString().slice(0, 10)
}

/**
 * Renders a landscape certificate PDF with template title/issuer, learner and
 * course identity, completion/issue dates, certificate number, and verification
 * code (CRT-005). Optional logo is embedded when PNG/JPEG bytes are provided.
 */
export async function renderCertificatePdf(input: CertificatePdfInput) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([842, 595]) // A4 landscape
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const { width, height } = page.getSize()

  page.drawRectangle({
    x: 24,
    y: 24,
    width: width - 48,
    height: height - 48,
    borderColor: rgb(0.15, 0.2, 0.3),
    borderWidth: 2,
  })

  let cursorY = height - 90

  if (input.logoBytes && input.logoBytes.byteLength > 0) {
    try {
      const mime = (input.logoContentType ?? "").toLowerCase()
      const image =
        mime.includes("png") || mime === "image/png"
          ? await doc.embedPng(input.logoBytes)
          : await doc.embedJpg(input.logoBytes)
      const maxW = 120
      const maxH = 60
      const scale = Math.min(maxW / image.width, maxH / image.height, 1)
      const logoW = image.width * scale
      const logoH = image.height * scale
      page.drawImage(image, {
        x: (width - logoW) / 2,
        y: cursorY - logoH,
        width: logoW,
        height: logoH,
      })
      cursorY -= logoH + 24
    } catch {
      // Logo embed is best-effort; text fields still satisfy CRT-005.
    }
  }

  const titleSize = 28
  const titleWidth = bold.widthOfTextAtSize(input.title, titleSize)
  page.drawText(input.title, {
    x: (width - titleWidth) / 2,
    y: cursorY,
    size: titleSize,
    font: bold,
    color: rgb(0.1, 0.15, 0.25),
  })
  cursorY -= 36

  const issuer = `Issued by ${input.issuerName}`
  const issuerSize = 12
  page.drawText(issuer, {
    x: (width - font.widthOfTextAtSize(issuer, issuerSize)) / 2,
    y: cursorY,
    size: issuerSize,
    font,
    color: rgb(0.3, 0.35, 0.4),
  })
  cursorY -= 48

  const awarded = "This certifies that"
  page.drawText(awarded, {
    x: (width - font.widthOfTextAtSize(awarded, 12)) / 2,
    y: cursorY,
    size: 12,
    font,
    color: rgb(0.25, 0.3, 0.35),
  })
  cursorY -= 28

  const nameSize = 22
  page.drawText(input.learnerName, {
    x: (width - bold.widthOfTextAtSize(input.learnerName, nameSize)) / 2,
    y: cursorY,
    size: nameSize,
    font: bold,
    color: rgb(0.05, 0.1, 0.2),
  })
  cursorY -= 28

  const completed = "has completed"
  page.drawText(completed, {
    x: (width - font.widthOfTextAtSize(completed, 12)) / 2,
    y: cursorY,
    size: 12,
    font,
    color: rgb(0.25, 0.3, 0.35),
  })
  cursorY -= 28

  const courseSize = 18
  page.drawText(input.courseTitle, {
    x: (width - bold.widthOfTextAtSize(input.courseTitle, courseSize)) / 2,
    y: cursorY,
    size: courseSize,
    font: bold,
    color: rgb(0.1, 0.15, 0.25),
  })
  cursorY -= 48

  const details = [
    `Certificate number: ${input.certificateNumber}`,
    `Completion date: ${formatDate(input.completedAt)}`,
    `Issue date: ${formatDate(input.issuedAt)}`,
    `Verification code: ${input.verificationCode}`,
  ]
  for (const line of details) {
    page.drawText(line, {
      x: (width - font.widthOfTextAtSize(line, 11)) / 2,
      y: cursorY,
      size: 11,
      font,
      color: rgb(0.2, 0.25, 0.3),
    })
    cursorY -= 18
  }

  const bytes = await doc.save()
  return Buffer.from(bytes)
}
