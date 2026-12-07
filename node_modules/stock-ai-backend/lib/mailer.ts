import nodemailer from 'nodemailer';

function getMailConfiguration() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT ?? '587');
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;
  const from = process.env.SMTP_FROM?.trim();
  const appUrl = process.env.APP_URL?.trim();

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !user || !password || !from || !appUrl) {
    throw new Error('SMTP and APP_URL settings are required to send password reset emails.');
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(appUrl);
  } catch {
    throw new Error('APP_URL must be an absolute URL.');
  }
  if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password) {
    throw new Error('APP_URL must be an HTTP(S) URL without embedded credentials.');
  }
  if (process.env.NODE_ENV === 'production' && baseUrl.protocol !== 'https:') {
    throw new Error('APP_URL must use HTTPS in production.');
  }

  return {
    host,
    port,
    user,
    password,
    from,
    baseUrl,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
  };
}

export function ensureMailConfigured() {
  getMailConfiguration();
}

export async function sendPasswordResetEmail(email: string, token: string) {
  const config = getMailConfiguration();
  const resetUrl = new URL('/reset-password', config.baseUrl.origin);
  resetUrl.searchParams.set('token', token);

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: !config.secure,
    auth: { user: config.user, pass: config.password },
  });

  await transporter.sendMail({
    from: config.from,
    to: email,
    subject: 'Reset your NOZA password',
    text: `Use this link to reset your NOZA password. It expires in 30 minutes:\n\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>Use the link below to reset your NOZA password. It expires in 30 minutes.</p><p><a href="${resetUrl.toString()}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
  });
}
