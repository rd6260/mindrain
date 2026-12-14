'use client';

import { useEffect, useState } from 'react';
import { MANUAL_PAYMENT_METHODS } from '@/lib/payments/manual';

type Payment = {
  payment_id: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  method: string | null;
  amount: number;
  currency: 'INR' | 'USD';
  razorpay_fee: number | null;
  tax: number | null;
  created_at: string;
};

const field = 'w-full px-3 py-2 bg-white border border-[#D0CEC2] rounded-xl outline-none focus:border-[#2C5F5F] disabled:opacity-60';
const label = 'block font-semibold text-[#1A1A1A] mb-1.5';

/** yyyy-mm-dd in local time. */
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const toForm = (p?: Payment) => ({
  amount: p ? String(p.amount / 100) : '',
  method: p?.method || 'manual_upi',
  reference: p?.razorpay_payment_id || '',
  paidAt: day(p ? new Date(p.created_at) : new Date()),
  gatewayFee: p?.razorpay_fee != null ? String(p.razorpay_fee / 100) : '',
  tax: p?.tax ? String(p.tax / 100) : '',
});

export default function EditAopPayment({ registrationId, teamId, currency, onClose }: {
  registrationId: string;
  teamId: string;
  /** Used when there is no payment record yet. */
  currency: 'INR' | 'USD';
  onClose: () => void;
}) {
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [selected, setSelected] = useState(0);
  const [form, setForm] = useState(() => toForm());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/v3/admin/payment-details?registration_id=${encodeURIComponent(registrationId)}`)
      .then(async res => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Failed to load the payment');
        setPayments(body.payments);
        setForm(toForm(body.payments[0]));
      })
      .catch(err => setError(err.message));
  }, [registrationId]);

  const payment = payments?.[selected];
  const online = !!payment?.razorpay_order_id;
  const symbol = (payment?.currency ?? currency) === 'USD' ? '$' : '₹';
  const set = (key: keyof ReturnType<typeof toForm>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(f => ({ ...f, [key]: e.target.value }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      // An unchanged date is not sent, so the original time of payment is kept.
      const dateChanged = !payment || form.paidAt !== toForm(payment).paidAt;
      const res = await fetch('/api/v3/admin/payment-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registration_id: registrationId,
          payment_id: payment?.payment_id,
          amount: form.amount,
          method: form.method,
          reference: form.reference,
          paid_at: dateChanged ? new Date(`${form.paidAt}T00:00:00`).toISOString() : null,
          gateway_fee: form.gatewayFee,
          tax: form.tax,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Failed to save the payment');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save the payment');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A1A1A]/60 backdrop-blur-sm">
      <div className="bg-[#F8F7F2] rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-[#D0CEC2] text-sm">
        <h3 className="text-xl font-bold text-[#1A1A1A] mb-1">Payment Details</h3>
        <p className="text-[#6B6B6B] mb-5">
          {teamId} · Changes only the record; nothing is charged or refunded.
        </p>

        {error && (
          <div className="mb-4 p-3 bg-[#C85D3E]/10 border border-[#C85D3E]/30 rounded-xl text-[#C85D3E]">{error}</div>
        )}

        {!payments ? (
          !error && <p className="text-[#8B8B8B]">Loading…</p>
        ) : (
          <div className="space-y-4">
            {payments.length === 0 && (
              <p className="text-[#D97757] font-semibold">Marked paid, but no payment is recorded. Saving adds one.</p>
            )}
            {payments.length > 1 && (
              <label className="block">
                <span className={label}>Payment</span>
                <select className={field} value={selected}
                  onChange={e => { const i = Number(e.target.value); setSelected(i); setForm(toForm(payments[i])); }}>
                  {payments.map((p, i) => (
                    <option key={p.payment_id} value={i}>
                      {new Date(p.created_at).toLocaleDateString()} · {p.currency} {p.amount / 100}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {online && (
              <p className="p-3 bg-[#D97757]/10 border border-[#D97757]/30 rounded-xl text-[#C04B2B]">
                This is an online Razorpay payment. Editing it makes this record differ from Razorpay&apos;s.
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={label}>Amount received ({symbol})</span>
                <input type="number" min="1" step="0.01" className={field} value={form.amount} onChange={set('amount')} />
              </label>
              <label className="block">
                <span className={label}>Payment date</span>
                <input type="date" max={day(new Date())} className={field} value={form.paidAt} onChange={set('paidAt')} />
              </label>
            </div>
            <label className="block">
              <span className={label}>Method</span>
              <select className={field} value={form.method} onChange={set('method')}>
                {payment?.method && !payment.method.startsWith('manual_') && (
                  <option value={payment.method}>{payment.method} (online)</option>
                )}
                {MANUAL_PAYMENT_METHODS.map(m => <option key={m.value} value={`manual_${m.value}`}>{m.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className={label}>Transaction / reference ID</span>
              <input className={field} value={form.reference} onChange={set('reference')} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={label}>Gateway fee ({symbol})</span>
                <input type="number" min="0" step="0.01" className={field} value={form.gatewayFee} onChange={set('gatewayFee')} />
              </label>
              <label className="block">
                <span className={label}>GST on fee ({symbol})</span>
                <input type="number" min="0" step="0.01" className={field} value={form.tax} onChange={set('tax')} />
              </label>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-3 mt-6">
          <button onClick={onClose} disabled={saving}
            className="px-5 py-2.5 rounded-xl font-semibold text-[#6B6B6B] bg-white border border-[#D0CEC2] hover:bg-[#F0EFE6] disabled:opacity-50">
            Cancel
          </button>
          <button onClick={save} disabled={saving || !payments || Number(form.amount) <= 0}
            className="px-5 py-2.5 rounded-xl font-bold text-white bg-[#2C5F5F] hover:bg-[#1A4D4D] disabled:opacity-50">
            {saving ? 'Saving…' : 'Save Payment'}
          </button>
        </div>
      </div>
    </div>
  );
}
