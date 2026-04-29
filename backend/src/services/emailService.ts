import nodemailer from 'nodemailer'

function requirePositiveNumberEnv(name: string): number {
  const rawValue = process.env[name]?.trim()
  if (!rawValue) {
    throw new Error(`${name} is required`)
  }
  const parsed = Number(rawValue)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number`)
  }
  return parsed
}

const smtpHost = process.env.EMAIL_SMTP_HOST
const smtpPort = requirePositiveNumberEnv('EMAIL_SMTP_PORT')
const smtpUser = process.env.EMAIL_SMTP_USER
const smtpPass = process.env.EMAIL_SMTP_PASS
const fromEmail = process.env.EMAIL_FROM

const transporter =
  smtpHost && smtpUser && smtpPass
    ? nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      })
    : null

export const isEmailConfigured = (): boolean => Boolean(transporter && fromEmail)

export const sendEmail = async (to: string, subject: string, html: string): Promise<void> => {
  if (!transporter || !fromEmail) {
    console.warn('[email] SMTP not configured; skipping send')
    return
  }
  await transporter.sendMail({
    from: fromEmail,
    to,
    subject,
    html,
  })
}
