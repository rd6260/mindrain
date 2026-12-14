import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ARCHITECTURE_OF_PLAY, fromStoredFormData } from '@/config/projects';
import { architectureOfPlay } from '@/lib/projects/architectureOfPlay';
import { requireAdmin } from '@/lib/payments/admin';
import { MANUAL_PAYMENT_METHODS, toMinor } from '@/lib/payments/manual';

const COLUMNS = 'payment_id, razorpay_order_id, razorpay_payment_id, method, amount, currency, razorpay_fee, tax, mindrain_fee, original_amount, created_at';

/** The paid Architecture of Play registration and its captured payments, or an error response. */
async function load(supabase: SupabaseClient, registrationId: string | null | undefined) {
  const fail = (error: string, status: number) => ({ response: NextResponse.json({ error }, { status }) });
  if (!registrationId) return fail('Missing registration_id', 400);

  const { data: reg } = await supabase
    .from('registrations_v3').select('id, event_id, form_data, paid').eq('id', registrationId).maybeSingle();
  if (!reg) return fail('Registration not found', 404);
  if (reg.event_id !== ARCHITECTURE_OF_PLAY.eventId) return fail('Not available for this event', 400);
  if (!reg.paid) return fail('This registration is not paid', 400);

  const { data: payments, error } = await supabase
    .from('payments_v3').select(COLUMNS)
    .eq('registration_id', registrationId).eq('status', 'captured')
    .order('created_at');
  if (error) throw error;
  return { reg, payments: payments ?? [] };
}

/** Admin only: the recorded payment(s) of a paid registration. */
export async function GET(req: NextRequest) {
  try {
    const supabase = await requireAdmin();
    if (!supabase) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const found = await load(supabase, req.nextUrl.searchParams.get('registration_id'));
    if ('response' in found) return found.response;
    return NextResponse.json({ payments: found.payments });
  } catch (error) {
    console.error('Payment details load error:', error);
    return NextResponse.json({ error: 'Failed to load the payment' }, { status: 500 });
  }
}

/**
 * Admin only: correct a recorded payment (`payment_id`), or add one to a paid registration that has none.
 * Only the record changes: nothing is charged or refunded, and referral points stay as they are.
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await requireAdmin();
    if (!supabase) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const body = (await req.json()) ?? {};
    const found = await load(supabase, body.registration_id);
    if ('response' in found) return found.response;
    const { reg, payments } = found;

    const existing = body.payment_id ? payments.find(p => p.payment_id === body.payment_id) : null;
    if (body.payment_id && !existing) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    if (!body.payment_id && payments.length) {
      return NextResponse.json({ error: 'A payment is already recorded, reload and edit it' }, { status: 400 });
    }

    // Online payments keep Razorpay's method name; manually recorded ones are prefixed `manual_`.
    const manual = MANUAL_PAYMENT_METHODS.some(m => `manual_${m.value}` === body.method);
    if (!manual && !(existing && body.method === existing.method)) {
      return NextResponse.json({ error: 'Choose a payment method' }, { status: 400 });
    }
    const amount = toMinor(body.amount);
    if (!amount || amount < 100) return NextResponse.json({ error: 'Enter the amount received' }, { status: 400 });
    const blank = (v: unknown) => v == null || v === '';
    const gatewayFee = blank(body.gateway_fee) ? null : toMinor(body.gateway_fee);
    const tax = blank(body.tax) ? null : toMinor(body.tax);
    if ((!blank(body.gateway_fee) && gatewayFee == null) || (!blank(body.tax) && tax == null)) {
      return NextResponse.json({ error: 'Invalid fee or GST amount' }, { status: 400 });
    }
    const paidAt = body.paid_at ? new Date(body.paid_at) : null;
    if (paidAt && (Number.isNaN(paidAt.getTime()) || paidAt.getTime() > Date.now() + 60_000)) {
      return NextResponse.json({ error: 'Invalid payment date' }, { status: 400 });
    }

    const reference = typeof body.reference === 'string' && body.reference.trim() ? body.reference.trim().slice(0, 200) : null;
    const values = {
      method: body.method as string,
      razorpay_payment_id: reference,
      amount,
      razorpay_fee: gatewayFee,
      tax: tax ?? 0,
      updated_at: new Date().toISOString(),
      ...(paidAt && { created_at: paidAt.toISOString() }),
    };

    if (existing) {
      const amountChanged = amount !== existing.amount;
      const { data: updated, error } = await supabase
        .from('payments_v3')
        .update({
          ...values,
          ...(amountChanged && {
            mindrain_fee: amount,
            ...(existing.original_amount != null && { discount_amount: Math.max(0, existing.original_amount - amount) }),
          }),
        })
        .eq('payment_id', existing.payment_id)
        .select('payment_id');
      if (error || !updated?.length) {
        console.error('Payment update error:', error);
        return NextResponse.json({ error: 'Failed to update the payment' }, { status: 500 });
      }
    } else {
      let fee;
      try {
        fee = architectureOfPlay.getBaseFee(fromStoredFormData(reg.event_id, reg.form_data), paidAt ?? new Date());
      } catch {
        return NextResponse.json({ error: 'Complete the registration details first (Edit)' }, { status: 400 });
      }
      const { error } = await supabase.from('payments_v3').insert({
        ...values,
        registration_id: reg.id,
        currency: fee.currency,
        mindrain_fee: amount,
        status: 'captured',
        original_amount: fee.amountMinor,
        discount_amount: Math.max(0, fee.amountMinor - amount),
      });
      if (error) {
        console.error('Payment insert error:', error);
        return NextResponse.json({ error: 'Failed to record the payment' }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Payment details save error:', error);
    return NextResponse.json({ error: 'Failed to save the payment' }, { status: 500 });
  }
}
