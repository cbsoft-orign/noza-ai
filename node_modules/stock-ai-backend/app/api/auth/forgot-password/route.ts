import { createHash, randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { ensureMailConfigured, sendPasswordResetEmail } from '@/lib/mailer';
import { isValidShopEmail, normalizeShopEmail } from '@/lib/shop-email';
import { supabase } from '@/lib/supabase';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RESET_REQUEST_COOLDOWN_MS = 60 * 1000;
const GENERIC_RESPONSE = {
  ok: true,
  message: 'If an account uses that email, a password reset link will be sent.',
};

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsedBody = await request.json();
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ ok: false, message: 'Enter a valid email address.' }, { status: 400 });
    }
    body = parsedBody;
  } catch {
    return NextResponse.json({ ok: false, message: 'Enter a valid email address.' }, { status: 400 });
  }

  const email = normalizeShopEmail(String(body.email ?? ''));
  if (!isValidShopEmail(email)) {
    return NextResponse.json({ ok: false, message: 'Enter a valid email address.' }, { status: 400 });
  }
  if (!supabase) return NextResponse.json({ ok: false, message: 'Password reset is temporarily unavailable.' }, { status: 503 });

  try {
    ensureMailConfigured();
  } catch (error) {
    console.error('Password reset email is not configured', error);
    return NextResponse.json({ ok: false, message: 'Password reset email is temporarily unavailable.' }, { status: 503 });
  }

  const { data: user, error } = await supabase
    .from('users')
    .select('id, email, password_reset_requested_at')
    .eq('email', email)
    .maybeSingle();
  if (error) {
    console.error('Password reset account lookup failed', error);
    return NextResponse.json({ ok: false, message: 'Could not process the password reset request.' }, { status: 500 });
  }
  if (!user) return NextResponse.json(GENERIC_RESPONSE);

  const lastRequested = user.password_reset_requested_at ? Date.parse(user.password_reset_requested_at) : 0;
  if (Number.isFinite(lastRequested) && Date.now() - lastRequested < RESET_REQUEST_COOLDOWN_MS) {
    return NextResponse.json(GENERIC_RESPONSE);
  }

  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const { data: updatedUser, error: updateError } = await supabase
    .from('users')
    .update({
      password_reset_token_hash: tokenHash,
      password_reset_expires_at: new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString(),
      password_reset_requested_at: new Date().toISOString(),
    })
    .eq('id', user.id)
    .select('id')
    .maybeSingle();
  if (updateError || !updatedUser) {
    console.error('Could not store password reset token', updateError);
    return NextResponse.json({ ok: false, message: 'Could not process the password reset request.' }, { status: 500 });
  }

  try {
    await sendPasswordResetEmail(user.email, token);
  } catch (sendError) {
    console.error('Could not send password reset email', sendError);
    const { error: clearError } = await supabase
      .from('users')
      .update({
        password_reset_token_hash: null,
        password_reset_expires_at: null,
        password_reset_requested_at: null,
      })
      .eq('id', user.id)
      .eq('password_reset_token_hash', tokenHash);
    if (clearError) console.error('Could not clear undelivered password reset token', clearError);
    return NextResponse.json(
      { ok: false, message: 'Could not send the reset email. Please try again later.' },
      { status: 503 },
    );
  }
  return NextResponse.json(GENERIC_RESPONSE);
}
