import { normalizePhone } from '@/lib/store';
import { supabase } from '@/lib/supabase';

export type PawaPayProvider = 'MTN_MOMO_RWA' | 'AIRTEL_RWA';

type JsonRecord = Record<string, unknown>;

const providerNames: Record<PawaPayProvider, string> = {
  MTN_MOMO_RWA: 'MTN Mobile Money',
  AIRTEL_RWA: 'Airtel Money',
};

export class PawaPayApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly responseBody: unknown
  ) {
    super(message);
    this.name = 'PawaPayApiError';
  }
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pawaPayBaseUrl() {
  const token = process.env.PAWAPAY_API_TOKEN?.trim();
  if (!token) throw new Error('PawaPay is not configured: PAWAPAY_API_TOKEN is missing.');

  const environment = (process.env.PAWAPAY_ENV ?? 'sandbox').trim().toLowerCase();
  if (environment !== 'sandbox' && environment !== 'production') {
    throw new Error('PAWAPAY_ENV must be either sandbox or production.');
  }

  return {
    token,
    baseUrl: environment === 'production'
      ? 'https://api.pawapay.io'
      : 'https://api.sandbox.pawapay.io',
  };
}

async function requestPawaPay(path: string, init: RequestInit = {}): Promise<unknown> {
  const { token, baseUrl } = pawaPayBaseUrl();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    const responseText = await response.text();
    let responseBody: unknown;
    try {
      responseBody = responseText ? JSON.parse(responseText) : {};
    } catch {
      throw new PawaPayApiError('PawaPay returned an invalid response.', response.status, null);
    }

    if (!response.ok) {
      throw new PawaPayApiError('PawaPay request was rejected.', response.status, responseBody);
    }
    return responseBody;
  } finally {
    clearTimeout(timeout);
  }
}

function depositOperationStatus(operation: unknown): string | null {
  if (!isRecord(operation)) return null;
  if (isRecord(operation.DEPOSIT)) {
    return typeof operation.DEPOSIT.status === 'string' ? operation.DEPOSIT.status : null;
  }
  if (operation.operationType === 'DEPOSIT') {
    return typeof operation.status === 'string' ? operation.status : null;
  }
  return null;
}

export async function getPawaPayProviders(): Promise<Array<{ provider: PawaPayProvider; name: string }>> {
  const result = await requestPawaPay('/v2/active-conf?country=RWA&operationType=DEPOSIT');
  if (!isRecord(result) || !Array.isArray(result.countries)) {
    throw new Error('PawaPay returned an invalid provider configuration.');
  }
  if (
    isRecord(result.signatureConfiguration) &&
    result.signatureConfiguration.signedRequestsOnly === true
  ) {
    throw new Error('PawaPay requires signed API requests, which are not configured on this server.');
  }

  const rwanda = result.countries.find(
    (country) => isRecord(country) && country.country === 'RWA'
  );
  if (!isRecord(rwanda) || !Array.isArray(rwanda.providers)) return [];

  const providers = new Set<PawaPayProvider>();
  for (const item of rwanda.providers) {
    if (!isRecord(item) || !Array.isArray(item.currencies)) continue;
    const provider = item.provider;
    if (provider !== 'MTN_MOMO_RWA' && provider !== 'AIRTEL_RWA') continue;

    const supportsRwfDeposit = item.currencies.some((currency) => {
      if (!isRecord(currency) || currency.currency !== 'RWF' || !Array.isArray(currency.operationTypes)) {
        return false;
      }
      return currency.operationTypes.some((operation) => {
        const status = depositOperationStatus(operation);
        return status === null || status === 'OPERATIONAL';
      });
    });

    if (supportsRwfDeposit) providers.add(provider);
  }

  return [...providers].map((provider) => ({ provider, name: providerNames[provider] }));
}

export async function predictPawaPayProvider(phoneNumber: string): Promise<string> {
  const result = await requestPawaPay('/v2/predict-provider', {
    method: 'POST',
    body: JSON.stringify({ phoneNumber }),
  });
  if (!isRecord(result) || result.country !== 'RWA' || typeof result.phoneNumber !== 'string') {
    throw new Error('PawaPay could not validate this Rwanda mobile number.');
  }
  return normalizePhone(result.phoneNumber);
}

export async function createPawaPayDeposit(input: {
  depositId: string;
  amount: number;
  phoneNumber: string;
  provider: PawaPayProvider;
}): Promise<unknown> {
  return requestPawaPay('/v2/deposits', {
    method: 'POST',
    body: JSON.stringify({
      depositId: input.depositId,
      amount: String(input.amount),
      currency: 'RWF',
      payer: {
        type: 'MMO',
        accountDetails: {
          phoneNumber: input.phoneNumber,
          provider: input.provider,
        },
      },
    }),
  });
}

async function updatePendingPawaPayment(
  paymentId: string,
  values: Record<string, unknown>
) {
  if (!supabase) throw new Error('Database not configured.');
  const { error } = await supabase
    .from('payments')
    .update(values)
    .eq('id', paymentId)
    .eq('provider', 'pawapay')
    .eq('status', 'pending');
  if (error) throw new Error(`Could not update PawaPay payment: ${error.message}`);
}

export async function markPawaPayInitiationRejected(
  paymentId: string,
  providerStatus: string,
  message: string
) {
  await updatePendingPawaPayment(paymentId, {
    status: 'rejected',
    provider_status: providerStatus,
    reviewed_at: new Date().toISOString(),
    reviewed_by: 'PawaPay',
    review_note: message.slice(0, 300),
  });
}

export async function syncPawaPayPayment(depositId: string): Promise<{
  found: boolean;
  status?: string;
}> {
  if (!supabase) throw new Error('Database not configured.');

  const { data: payment, error: paymentError } = await supabase
    .from('payments')
    .select('*')
    .eq('provider', 'pawapay')
    .eq('provider_deposit_id', depositId)
    .maybeSingle();
  if (paymentError) throw new Error(`Could not load PawaPay payment: ${paymentError.message}`);
  if (!payment) return { found: false };
  if (payment.status !== 'pending') return { found: true, status: payment.status };

  const result = await requestPawaPay(`/v2/deposits/${encodeURIComponent(depositId)}`);
  if (!isRecord(result)) throw new Error('PawaPay returned an invalid deposit status.');
  if (result.status === 'NOT_FOUND') {
    if (!isPawaPayProvider(payment.correspondent) || typeof payment.payer_phone !== 'string') {
      throw new Error('Pending PawaPay payment is missing its provider request details.');
    }
    const retry = await createPawaPayDeposit({
      depositId,
      amount: Number(payment.amount),
      phoneNumber: payment.payer_phone,
      provider: payment.correspondent,
    });
    if (isRecord(retry) && retry.status === 'REJECTED') {
      await markPawaPayInitiationRejected(
        String(payment.id),
        'REJECTED',
        getPawaPayFailureMessage(retry)
      );
      return { found: true, status: 'rejected' };
    }
    if (
      isRecord(retry) &&
      retry.depositId === depositId &&
      (retry.status === 'ACCEPTED' || retry.status === 'DUPLICATE_IGNORED')
    ) {
      await updatePendingPawaPayment(String(payment.id), {
        provider_status: String(retry.status),
      });
    }
    return { found: true, status: 'pending' };
  }
  if (result.status !== 'FOUND' || !isRecord(result.data)) {
    throw new Error('PawaPay did not return a deposit status.');
  }

  const deposit = result.data;
  if (deposit.depositId !== depositId || typeof deposit.status !== 'string') {
    throw new Error('PawaPay returned a mismatched deposit status.');
  }

  if (deposit.status === 'FAILED') {
    const reason = isRecord(deposit.failureReason) && typeof deposit.failureReason.failureMessage === 'string'
      ? deposit.failureReason.failureMessage
      : 'PawaPay reported that this payment failed.';
    await markPawaPayInitiationRejected(String(payment.id), 'FAILED', reason);
    return { found: true, status: 'rejected' };
  }

  if (deposit.status !== 'COMPLETED') {
    await updatePendingPawaPayment(String(payment.id), { provider_status: deposit.status });
    return { found: true, status: 'pending' };
  }

  const payer = isRecord(deposit.payer) ? deposit.payer : null;
  const accountDetails = payer && isRecord(payer.accountDetails) ? payer.accountDetails : null;
  const providerPhone = accountDetails?.phoneNumber ?? accountDetails?.phoneNUmber;
  const paymentMatches =
    Number(deposit.amount) === Number(payment.amount) &&
    deposit.currency === payment.currency &&
    deposit.country === 'RWA' &&
    accountDetails?.provider === payment.correspondent &&
    typeof providerPhone === 'string' &&
    normalizePhone(providerPhone) === normalizePhone(String(payment.payer_phone));

  if (!paymentMatches) {
    await markPawaPayInitiationRejected(
      String(payment.id),
      'COMPLETED_MISMATCH',
      'PawaPay payment details did not match the recorded request.'
    );
    return { found: true, status: 'rejected' };
  }

  const { data: settlement, error: settlementError } = await supabase.rpc(
    'complete_pawapay_payment',
    {
      p_payment_id: payment.id,
      p_deposit_id: depositId,
      p_amount: Number(deposit.amount),
      p_currency: String(deposit.currency),
      p_provider_transaction_id: String(deposit.providerTransactionId ?? ''),
    }
  );
  if (settlementError) {
    throw new Error(`Could not settle PawaPay payment: ${settlementError.message}`);
  }
  if (settlement !== 'PAID' && settlement !== 'ALREADY_PAID' && settlement !== 'MISMATCH') {
    throw new Error(`PawaPay payment was not settled (result: ${String(settlement)}).`);
  }

  return {
    found: true,
    status: settlement === 'MISMATCH' ? 'rejected' : 'paid',
  };
}

export function isPawaPayProvider(value: unknown): value is PawaPayProvider {
  return value === 'MTN_MOMO_RWA' || value === 'AIRTEL_RWA';
}

export function getPawaPayFailureMessage(value: unknown): string {
  if (!isRecord(value) || !isRecord(value.failureReason)) {
    return 'PawaPay could not start this payment. Please try again later.';
  }
  return typeof value.failureReason.failureMessage === 'string'
    ? value.failureReason.failureMessage.slice(0, 300)
    : 'PawaPay could not start this payment. Please try again later.';
}

export function getPawaPayResponseStatus(value: unknown): string | null {
  return isRecord(value) && typeof value.status === 'string' ? value.status : null;
}
