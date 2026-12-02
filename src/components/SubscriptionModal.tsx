import React, { useState } from 'react';
import { Check, Lock, ShieldCheck, X } from 'lucide-react';
import { SUBSCRIPTION_PLANS } from '../lib/education';
import type { PlanDefinition, PlanId } from '../lib/education';

interface SubscriptionViewProps {
  currentPlan: PlanId;
  userId?: string;
  userEmail?: string;
  onSubscriptionVerified: (receipt: {
    id: string;
    planId: 'student' | 'premium' | 'family';
    amountInr: number;
    orderId: string;
    paymentId: string;
    verifiedAt: string;
  }) => Promise<void>;
}

type CheckoutStage =
  | 'idle'
  | 'creating_order'
  | 'gateway_prompt'
  | 'verifying_server'
  | 'verified'
  | 'failed';

export function SubscriptionView({
  currentPlan,
  userId,
  onSubscriptionVerified,
}: SubscriptionViewProps) {
  const [selectedPlan, setSelectedPlan] = useState<PlanDefinition | null>(null);
  const [stage, setStage] = useState<CheckoutStage>('idle');
  const [orderId, setOrderId] = useState<string>('');
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [payerRef, setPayerRef] = useState('student@upi');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptInfo, setReceiptInfo] = useState<{
    id: string;
    paymentId: string;
    orderId: string;
    planId: string;
    amountInr: number;
  } | null>(null);

  const beginCheckout = async (plan: PlanDefinition) => {
    if (plan.id === 'free' || plan.id === currentPlan) return;
    setSelectedPlan(plan);
    setStage('creating_order');
    setErrorMsg(null);
    setReceiptInfo(null);

    try {
      const res = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: plan.id, userId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not initiate checkout order.');
      }
      setOrderId(data.orderId);
      setStage('gateway_prompt');
    } catch (err) {
      setStage('failed');
      setErrorMsg(err instanceof Error ? err.message : 'Order creation failed.');
    }
  };

  const authorizeAndVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || !orderId) return;
    setErrorMsg(null);

    try {
      setStage('verifying_server');

      // Step 1: Authorized Payment Gateway Capture
      const authRes = await fetch('/api/payments/gateway-authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, method, payerRef }),
      });
      const authData = await authRes.json();
      if (!authRes.ok) {
        throw new Error(authData.error || 'Gateway authorization declined.');
      }

      // Step 2: Strict Server Signature Verification (Never show success before server confirms)
      const verifyRes = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: authData.orderId,
          paymentId: authData.paymentId,
          signature: authData.signature,
          userId,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.verified) {
        throw new Error(
          verifyData.error || 'Server payment signature verification failed.',
        );
      }

      setReceiptInfo(verifyData.receipt);
      await onSubscriptionVerified(verifyData.receipt);
      setStage('verified');
    } catch (err) {
      setStage('failed');
      setErrorMsg(err instanceof Error ? err.message : 'Payment verification failed.');
    }
  };

  const closeModal = () => {
    setSelectedPlan(null);
    setStage('idle');
    setErrorMsg(null);
  };

  return (
    <section aria-label="Subscription Plans" className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
        <div className="max-w-2xl">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 text-balance">
            Simple, Affordable Plans for Every Student
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Start free or unlock unlimited 3D AI Avatar tutoring, Camera Question scans, and Daily Tests. All transactions require server-side signature verification before activation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 mt-6">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const isCurrent = plan.id === currentPlan;
            return (
              <div
                key={plan.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between transition-colors ${
                  plan.highlighted
                    ? 'border-blue-600 bg-blue-50/30 shadow-sm'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="space-y-4">
                  <div>
                    <div className="text-xs font-semibold text-blue-700">
                      {plan.highlighted ? 'Most Popular' : isCurrent ? 'Active Plan' : 'Monthly'}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 mt-0.5">{plan.name}</h3>
                    <div className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
                      ₹{plan.priceInr}
                      <span className="text-xs font-normal text-slate-500">
                        {plan.priceInr === 0 ? ' / forever' : ' / month'}
                      </span>
                    </div>
                  </div>

                  <ul className="space-y-2.5 text-xs text-slate-700">
                    {plan.features.map((feat, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-5">
                  <button
                    type="button"
                    disabled={isCurrent || plan.id === 'free'}
                    onClick={() => void beginCheckout(plan)}
                    className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-colors ${
                      isCurrent
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-default'
                        : plan.id === 'free'
                          ? 'bg-slate-100 text-slate-500 cursor-default'
                          : plan.highlighted
                            ? 'bg-blue-600 text-white hover:bg-blue-700'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {isCurrent
                      ? 'Current Plan'
                      : plan.id === 'free'
                        ? 'Included Free'
                        : `Choose ${plan.name}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Authorized Server-Verified Checkout Dialog */}
      {selectedPlan && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-dialog-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-blue-600" />
                <h3 id="checkout-dialog-title" className="text-base font-bold text-slate-900">
                  Authorized Checkout · {selectedPlan.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close payment checkout"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex items-center justify-between text-sm">
              <span className="text-slate-600">Total Payable</span>
              <span className="font-bold text-slate-900 tabular-nums">
                ₹{selectedPlan.priceInr}.00 INR
              </span>
            </div>

            {stage === 'creating_order' && (
              <p className="text-sm text-slate-600 py-6 text-center">
                Creating encrypted checkout order on server...
              </p>
            )}

            {stage === 'gateway_prompt' && (
              <form onSubmit={(e) => void authorizeAndVerify(e)} className="space-y-4">
                <div className="text-xs text-slate-500 font-mono">Order ID: {orderId}</div>

                <div>
                  <span className="block text-xs font-medium text-slate-600 mb-1.5">
                    Payment Method
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(['upi', 'card', 'netbanking'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setMethod(m);
                          setPayerRef(
                            m === 'upi'
                              ? 'student@upi'
                              : m === 'card'
                                ? '4111-XXXX-XXXX-4242'
                                : 'HDFC-NETBANK',
                          );
                        }}
                        className={`py-2 rounded-lg border text-xs font-semibold uppercase ${
                          method === m
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="payer-ref" className="block text-xs font-medium text-slate-600 mb-1">
                    {method === 'upi'
                      ? 'UPI ID'
                      : method === 'card'
                        ? 'Card Reference'
                        : 'Bank Reference'}
                  </label>
                  <input
                    id="payer-ref"
                    type="text"
                    required
                    value={payerRef}
                    onChange={(e) => setPayerRef(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
                >
                  Authorize & Verify ₹{selectedPlan.priceInr}
                </button>
              </form>
            )}

            {stage === 'verifying_server' && (
              <div className="py-8 text-center space-y-2">
                <div className="h-8 w-8 rounded-full border-2 border-blue-600 border-t-transparent animate-spin mx-auto" />
                <p className="text-sm font-medium text-slate-800">
                  Verifying payment signature with server...
                </p>
                <p className="text-xs text-slate-500">
                  Activation happens only after server cryptographic verification.
                </p>
              </div>
            )}

            {stage === 'verified' && receiptInfo && (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Server-Verified Payment Successful</span>
                  </div>
                  <div className="text-xs text-emerald-900 font-mono space-y-0.5">
                    <div>Receipt: {receiptInfo.id}</div>
                    <div>Payment ID: {receiptInfo.paymentId}</div>
                    <div>Plan Active: {selectedPlan.name}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                >
                  Continue Learning
                </button>
              </div>
            )}

            {stage === 'failed' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
                  {errorMsg || 'Payment could not be verified by the server.'}
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  className="w-full py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
