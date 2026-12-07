import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { hashShopPassword } from '@/lib/shop-password';
import { supabase } from '@/lib/supabase';

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsedBody = await request.json();
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ ok: false, message: 'Invalid reset request.' }, { status: 400 });
    }
    body = parsedBody;
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid reset request.' }, { status: 400 });
  }

  const token = typeof body.token === 'string' ? body.token : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return NextResponse.json({ ok: false, message: 'This password reset link is invalid or expired.' }, { status: 400 });
  }
  if (password.length < 8 || password.length > 128) {
    return NextResponse.json({ ok: false, message: 'Password must be between 8 and 128 characters.' }, { status: 400 });
  }
  if (!supabase) return NextResponse.json({ ok: false, message: 'Password reset is temporarily unavailable.' }, { status: 503 });

  const tokenHash = createHash('sha256').update(token).digest('hex');
  const now = new Date().toISOString();
  const { data: user, error: lookupError } = await supabase
    .from('users')
    .select('id')
    .eq('password_reset_token_hash', tokenHash)
    .gt('password_reset_expires_at', now)
    .maybeSingle();
  if (lookupError) {
    console.error('Password reset token lookup failed', lookupError);
    return NextResponse.json({ ok: false, message: 'Could not reset the password. Please try again.' }, { status: 500 });
  }
  if (!user) {
    return NextResponse.json({ ok: false, message: 'This password reset link is invalid or expired.' }, { status: 400 });
  }

  const { data: updatedUser, error: updateError } = await supabase
    .from('users')
    .update({
      ...hashShopPassword(password),
      password_reset_token_hash: null,
      password_reset_expires_at: null,
      password_reset_requested_at: null,
    })
    .eq('id', user.id)
    .eq('password_reset_token_hash', tokenHash)
    .gt('password_reset_expires_at', now)
    .select('id')
    .maybeSingle();
  if (updateError) {
    console.error('Password reset update failed', updateError);
    return NextResponse.json({ ok: false, message: 'Could not reset the password. Please try again.' }, { status: 500 });
  }
  if (!updatedUser) {
    return NextResponse.json({ ok: false, message: 'This password reset link is invalid or expired.' }, { status: 400 });
  }

  return NextResponse.json({ ok: true, message: 'Password updated. You can now sign in.' });
}
