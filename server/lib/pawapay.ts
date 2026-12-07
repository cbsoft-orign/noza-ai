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

function isAvailableOperationConfiguration(configuration: unknown): boolean {
  if (!isRecord(configuration)) return false;
  return configuration.status === undefined ||
    configuration.status === 'OPERATIONAL' ||
    configuration.status === 'DELAYED';
}

function isOperationConfigured(
  operationTypes: unknown,
  operationType: 'DEPOSIT' | 'PAYOUT'
): boolean {
  if (isRecord(operationTypes)) {
    return isAvailableOperationConfiguration(operationTypes[operationType]);
  }
  if (!Array.isArray(operationTypes)) return false;
  return operationTypes.some((operation) => {
    if (!isRecord(operation)) return false;
    const configuration = isRecord(operation[operationType])
      ? operation[operationType]
      : operation.operationType === operationType
        ? operation
        : null;
    return isAvailableOperationConfiguration(configuration);
  });
}

export async function getPawaPayProviders(operationType: 'DEPOSIT' | 'PAYOUT' = 'DEPOSIT'): Promise<Array<{ provider: PawaPayProvider; name: string }>> {
  const result = await requestPawaPay(`/v2/active-conf?country=RWA&operationType=${operationType}`);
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

    const supportsOperation = item.currencies.some((currency) => {
      if (!isRecord(currency) || currency.currency !== 'RWF') {
        return false;
      }
      return isOperationConfigured(currency.operationTypes, operationType);
    });

    if (supportsOperation) providers.add(provider);
  }

  return [...providers].map((provider) => ({ provider, name: providerNames[provider] }));
}

export async function predictPawaPayRecipient(phoneNumber: string): Promise<{ phoneNumber: string; provider: string }> {
  const result = await requestPawaPay('/v2/predict-provider', {
    method: 'POST',
    body: JSON.stringify({ phoneNumber }),
  });
  if (
    !isRecord(result) ||
    result.country !== 'RWA' ||
    typeof result.phoneNumber !== 'string' ||
    typeof result.provider !== 'string'
  ) {
    throw new Error('PawaPay could not validate this Rwanda mobile number.');
  }
  return {
    phoneNumber: normalizePhone(result.phoneNumber),
    provider: result.provider,
  };
}

export async function predictPawaPayProvider(phoneNumber: string): Promise<string> {
  return (await predictPawaPayRecipient(phoneNumber)).phoneNumber;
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

export async function createPawaPayPayout(input: {
  payoutId: string;
  amount: number;
  phoneNumber: string;
  provider: PawaPayProvider;
}): Promise<unknown> {
  return requestPawaPay('/v2/payouts', {
    method: 'POST',
    body: JSON.stringify({
      payoutId: input.payoutId,
      amount: String(input.amount),
      currency: 'RWF',
      recipient: {
        type: 'MMO',
        accountDetails: {
          phoneNumber: input.phoneNumber,
          provider: input.provider,
        },
      },
      customerMessage: 'NOZA shop payout',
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

  const { data: shopTransaction, error: shopTransactionError } = await supabase
    .from('shop_mobile_transactions')
    .select('*')
    .eq('deposit_id', depositId)
    .maybeSingle();
  if (shopTransactionError) throw new Error(`Could not load shop sale payment: ${shopTransactionError.message}`);
  if (shopTransaction) {
    if (shopTransaction.status !== 'pending') return { found: true, status: shopTransaction.status };
    const result = await requestPawaPay(`/v2/deposits/${encodeURIComponent(depositId)}`);
    if (!isRecord(result)) throw new Error('PawaPay returned an invalid sale payment status.');
    if (result.status === 'NOT_FOUND') {
      if (!isPawaPayProvider(shopTransaction.correspondent)) {
        throw new Error('Pending shop sale is missing its mobile-money provider.');
      }
      const retry = await createPawaPayDeposit({
        depositId,
        amount: Number(shopTransaction.amount),
        phoneNumber: String(shopTransaction.payer_phone),
        provider: shopTransaction.correspondent,
      });
      if (isRecord(retry) && retry.status === 'REJECTED') {
        await supabase.rpc('reject_shop_mobile_sale', { p_deposit_id: depositId, p_status: 'REJECTED' });
        return { found: true, status: 'rejected' };
      }
      return { found: true, status: 'pending' };
    }
    if (result.status !== 'FOUND' || !isRecord(result.data)) {
      throw new Error('PawaPay did not return this shop sale payment status.');
    }
    const deposit = result.data;
    if (deposit.depositId !== depositId || typeof deposit.status !== 'string') {
      throw new Error('PawaPay returned a mismatched shop sale payment.');
    }
    if (deposit.status === 'FAILED') {
      const { error } = await supabase.rpc('reject_shop_mobile_sale', {
        p_deposit_id: depositId, p_status: 'FAILED',
      });
      if (error) throw new Error(`Could not record failed shop sale payment: ${error.message}`);
      return { found: true, status: 'rejected' };
    }
    if (deposit.status !== 'COMPLETED') {
      const { error } = await supabase.from('shop_mobile_transactions')
        .update({ provider_status: deposit.status })
        .eq('deposit_id', depositId)
        .eq('status', 'pending');
      if (error) throw new Error(`Could not update shop sale payment status: ${error.message}`);
      return { found: true, status: 'pending' };
    }
    const payer = isRecord(deposit.payer) ? deposit.payer : null;
    const accountDetails = payer && isRecord(payer.accountDetails) ? payer.accountDetails : null;
    const providerPhone = accountDetails?.phoneNumber ?? accountDetails?.phoneNUmber;
    if (
      !accountDetails ||
      Number(deposit.amount) !== Number(shopTransaction.amount) ||
      deposit.currency !== shopTransaction.currency ||
      deposit.country !== 'RWA' ||
      accountDetails.provider !== shopTransaction.correspondent ||
      typeof providerPhone !== 'string' ||
      normalizePhone(providerPhone) !== normalizePhone(String(shopTransaction.payer_phone))
    ) {
      const { error } = await supabase.rpc('reject_shop_mobile_sale', {
        p_deposit_id: depositId, p_status: 'COMPLETED_MISMATCH',
      });
      if (error) throw new Error(`Could not record mismatched shop sale payment: ${error.message}`);
      return { found: true, status: 'rejected' };
    }
    const { data: settled, error: settlementError } = await supabase.rpc('complete_shop_mobile_sale', {
      p_deposit_id: depositId,
      p_amount: Number(deposit.amount),
      p_currency: String(deposit.currency),
      p_phone: normalizePhone(providerPhone),
      p_correspondent: String(accountDetails.provider),
      p_provider_transaction_id: String(deposit.providerTransactionId ?? ''),
    });
    if (settlementError) throw new Error(`Could not settle shop sale payment: ${settlementError.message}`);
    if (settled !== 'PAID' && settled !== 'ALREADY_PAID') {
      throw new Error(`Shop sale payment was not settled (result: ${String(settled)}).`);
    }
    return { found: true, status: 'paid' };
  }

  const { data: customerOrder, error: customerOrderError } = await supabase
    .from('customer_orders')
    .select('id, shop_id, total_amount, status, payment_status, payment_method, payer_phone, mobile_provider, currency, provider_deposit_id, provider_status')
    .eq('provider_deposit_id', depositId)
    .maybeSingle();
  if (customerOrderError) throw new Error(`Could not load customer order payment: ${customerOrderError.message}`);
  if (customerOrder) {
    if (customerOrder.payment_status !== 'pending' || customerOrder.status !== 'payment_pending') {
      return { found: true, status: customerOrder.payment_status };
    }

    const result = await requestPawaPay(`/v2/deposits/${encodeURIComponent(depositId)}`);
    if (!isRecord(result)) throw new Error('PawaPay returned an invalid deposit status.');
    if (result.status === 'NOT_FOUND') {
      if (customerOrder.provider_status !== 'INITIATING') {
        return { found: true, status: 'pending' };
      }
      if (
        !isPawaPayProvider(customerOrder.mobile_provider) ||
        !/^2507\d{8}$/.test(String(customerOrder.payer_phone ?? ''))
      ) {
        throw new Error('Pending customer order is missing valid payment details.');
      }

      let retry: unknown;
      try {
        retry = await createPawaPayDeposit({
          depositId,
          amount: Number(customerOrder.total_amount),
          phoneNumber: String(customerOrder.payer_phone),
          provider: customerOrder.mobile_provider,
        });
      } catch (error) {
        if (!(error instanceof PawaPayApiError) || getPawaPayResponseStatus(error.responseBody) !== 'REJECTED') {
          throw error;
        }
        retry = error.responseBody;
      }

      if (isRecord(retry) && retry.status === 'REJECTED') {
        const { error } = await supabase
          .from('customer_orders')
          .update({
            status: 'awaiting_payment',
            payment_status: 'rejected',
            provider_status: 'REJECTED',
            stock_reserved_until: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
          })
          .eq('id', customerOrder.id)
          .eq('provider_deposit_id', depositId)
          .eq('status', 'payment_pending')
          .eq('payment_status', 'pending');
        if (error) throw new Error(`Could not record rejected customer payment retry: ${error.message}`);
        return { found: true, status: 'rejected' };
      }

      if (
        !isRecord(retry) ||
        retry.depositId !== depositId ||
        (retry.status !== 'ACCEPTED' && retry.status !== 'DUPLICATE_IGNORED')
      ) {
        throw new Error('PawaPay returned an invalid customer payment retry response.');
      }
      const { error: retryStatusError } = await supabase
        .from('customer_orders')
        .update({ provider_status: String(retry.status) })
        .eq('id', customerOrder.id)
        .eq('provider_deposit_id', depositId)
        .eq('status', 'payment_pending')
        .eq('payment_status', 'pending');
      if (retryStatusError) {
        throw new Error(`Could not save retried customer payment status: ${retryStatusError.message}`);
      }
      return { found: true, status: 'pending' };
    }
    if (result.status !== 'FOUND' || !isRecord(result.data)) {
      throw new Error('PawaPay did not return this customer payment status.');
    }

    const deposit = result.data;
    if (deposit.depositId !== depositId || typeof deposit.status !== 'string') {
      throw new Error('PawaPay returned a mismatched customer deposit.');
    }
    if (deposit.status === 'FAILED') {
      const { error } = await supabase
        .from('customer_orders')
        .update({
          status: 'awaiting_payment',
          payment_status: 'rejected',
          provider_status: 'FAILED',
          stock_reserved_until: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
        })
        .eq('id', customerOrder.id)
        .eq('payment_status', 'pending');
      if (error) throw new Error(`Could not record failed customer payment: ${error.message}`);
      return { found: true, status: 'rejected' };
    }
    if (deposit.status !== 'COMPLETED') {
      const { error } = await supabase.from('customer_orders')
        .update({ provider_status: deposit.status })
        .eq('id', customerOrder.id)
        .eq('payment_status', 'pending');
      if (error) throw new Error(`Could not update customer payment status: ${error.message}`);
      return { found: true, status: 'pending' };
    }

    const payer = isRecord(deposit.payer) ? deposit.payer : null;
    const accountDetails = payer && isRecord(payer.accountDetails) ? payer.accountDetails : null;
    const providerPhone = accountDetails?.phoneNumber ?? accountDetails?.phoneNUmber;
    if (
      Number(deposit.amount) !== Number(customerOrder.total_amount) ||
      deposit.currency !== customerOrder.currency ||
      deposit.country !== 'RWA' ||
      accountDetails?.provider !== customerOrder.mobile_provider ||
      typeof providerPhone !== 'string' ||
      normalizePhone(providerPhone) !== normalizePhone(String(customerOrder.payer_phone))
    ) {
      const { error } = await supabase
        .from('customer_orders')
        .update({
          status: 'awaiting_payment',
          payment_status: 'rejected',
          provider_status: 'COMPLETED_MISMATCH',
          stock_reserved_until: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
        })
        .eq('id', customerOrder.id)
        .eq('payment_status', 'pending');
      if (error) throw new Error(`Could not record mismatched customer payment: ${error.message}`);
      return { found: true, status: 'rejected' };
    }

    const { data: settled, error: settlementError } = await supabase.rpc('complete_customer_order_payment', {
      p_order_id: customerOrder.id,
      p_deposit_id: depositId,
      p_amount: Number(deposit.amount),
      p_currency: String(deposit.currency),
      p_provider_transaction_id: String(deposit.providerTransactionId ?? ''),
    });
    if (settlementError) throw new Error(`Could not settle customer order payment: ${settlementError.message}`);
    if (settled !== 'PAID' && settled !== 'ALREADY_PAID') {
      throw new Error(`Customer order payment was not settled (result: ${String(settled)}).`);
    }
    return { found: true, status: 'paid' };
  }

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

export async function syncPawaPayPayout(payoutId: string): Promise<{ found: boolean; status?: string }> {
  if (!supabase) throw new Error('Database not configured.');
  const { data: payout, error } = await supabase
    .from('shop_payout_requests')
    .select('*')
    .eq('payout_id', payoutId)
    .maybeSingle();
  if (error) throw new Error(`Could not load payout request: ${error.message}`);
  if (!payout) return { found: false };
  if (payout.status !== 'pending') return { found: true, status: payout.status };

  const result = await requestPawaPay(`/v2/payouts/${encodeURIComponent(payoutId)}`);
  if (!isRecord(result)) throw new Error('PawaPay returned an invalid payout status.');
  if (result.status === 'NOT_FOUND') return { found: true, status: 'pending' };
  if (result.status !== 'FOUND' || !isRecord(result.data)) {
    throw new Error('PawaPay did not return this payout status.');
  }

  const payoutData = result.data;
  const recipient = isRecord(payoutData.recipient) ? payoutData.recipient : null;
  const accountDetails = recipient && isRecord(recipient.accountDetails) ? recipient.accountDetails : null;
  if (
    !accountDetails ||
    payoutData.payoutId !== payoutId ||
    Number(payoutData.amount) !== Number(payout.amount) ||
    payoutData.currency !== 'RWF' ||
    payoutData.country !== 'RWA' ||
    accountDetails.provider !== payout.correspondent ||
    typeof accountDetails.phoneNumber !== 'string' ||
    normalizePhone(accountDetails.phoneNumber) !== normalizePhone(String(payout.phone_number))
  ) {
    console.error('PawaPay payout details did not match the recorded request', { payoutId });
    const { error: updateError } = await supabase.rpc('complete_shop_payout', {
      p_payout_id: payoutId,
      p_status: 'pending',
      p_provider_status: 'COMPLETED_MISMATCH',
      p_provider_transaction_id: '',
      p_failure_message: 'PawaPay payout details did not match the stored request.',
    });
    if (updateError) throw new Error(`Could not save payout mismatch: ${updateError.message}`);
    return { found: true, status: 'pending' };
  }

  const isComplete = payoutData.status === 'COMPLETED';
  const isFailed = payoutData.status === 'FAILED';
  const { error: updateError } = await supabase.rpc('complete_shop_payout', {
    p_payout_id: payoutId,
    p_status: isComplete ? 'paid' : isFailed ? 'failed' : 'pending',
    p_provider_status: String(payoutData.status),
    p_provider_transaction_id: String(payoutData.providerTransactionId ?? ''),
    p_failure_message: isRecord(payoutData.failureReason)
      ? String(payoutData.failureReason.failureMessage ?? '')
      : '',
  });
  if (updateError) throw new Error(`Could not update payout status: ${updateError.message}`);
  return { found: true, status: isComplete ? 'paid' : isFailed ? 'failed' : 'pending' };
}

async function checkPawaPayCallbackStatus(
  resource: 'checkouts' | 'refunds',
  idField: 'checkoutId' | 'refundId',
  id: string
): Promise<{ found: boolean; status?: string }> {
  const result = await requestPawaPay(`/v2/${resource}/${encodeURIComponent(id)}`);
  if (!isRecord(result)) throw new Error(`PawaPay returned an invalid ${resource} callback status.`);
  if (result.status === 'NOT_FOUND') return { found: false };
  if (result.status !== 'FOUND' || !isRecord(result.data)) {
    throw new Error(`PawaPay could not verify this ${resource} callback.`);
  }

  const transaction = result.data;
  if (transaction[idField] !== id || typeof transaction.status !== 'string') {
    throw new Error(`PawaPay returned a mismatched ${resource} callback.`);
  }
  return { found: true, status: transaction.status };
}

export async function checkPawaPayCheckoutCallback(checkoutId: string) {
  return checkPawaPayCallbackStatus('checkouts', 'checkoutId', checkoutId);
}

export async function checkPawaPayRefundCallback(refundId: string) {
  return checkPawaPayCallbackStatus('refunds', 'refundId', refundId);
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
