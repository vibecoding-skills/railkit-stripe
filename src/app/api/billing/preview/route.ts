import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { getCustomerById, readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "STRIPE_SECRET_KEY is not configured." },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const requestedId = searchParams.get("customerId");
  const store = readStore();
  const customer = requestedId
    ? getCustomerById(requestedId)
    : store.customers[0] || null;

  if (!customer) {
    return NextResponse.json({
      customer: null,
      invoicePreview: null,
      creditBalance: null,
    });
  }

  const stripe = getStripe();

  let invoicePreview: {
    currency: string;
    subtotal: number;
    total: number;
    amountDue: number;
    lines: Array<{
      description: string | null;
      amount: number;
      quantity: number | null;
    }>;
  } | null = null;

  let creditBalance: {
    availableAmount: number;
    ledgerAmount: number;
    currency: string;
  } | null = null;

  let previewNote: string | undefined;

  if (customer.subscriptionId) {
    try {
      const preview = await stripe.invoices.createPreview({
        customer: customer.stripeCustomerId,
        subscription: customer.subscriptionId,
      });
      invoicePreview = {
        currency: (preview.currency || customer.currency).toUpperCase(),
        subtotal: (preview.subtotal || 0) / 100,
        total: (preview.total || 0) / 100,
        amountDue: (preview.amount_due || 0) / 100,
        lines: preview.lines.data.map((line) => ({
          description: line.description,
          amount: (line.amount || 0) / 100,
          quantity: line.quantity,
        })),
      };
    } catch (err) {
      previewNote =
        err instanceof Error ? err.message : "Invoice preview unavailable";
    }
  }

  try {
    const balance = await stripe.billing.creditBalanceSummary.retrieve({
      customer: customer.stripeCustomerId,
      filter: {
        type: "applicability_scope",
        applicability_scope: {
          price_type: "metered",
        },
      },
    });
    const firstBalance = balance.balances[0];
    if (firstBalance) {
      creditBalance = {
        availableAmount:
          (firstBalance.available_balance?.monetary?.value || 0) / 100,
        ledgerAmount: (firstBalance.ledger_balance?.monetary?.value || 0) / 100,
        currency: (
          firstBalance.available_balance?.monetary?.currency ||
          customer.currency
        ).toUpperCase(),
      };
    }
  } catch {
    // Gracefully omit if no credit balance exists yet
  }

  return NextResponse.json({
    customer,
    invoicePreview,
    creditBalance,
    previewNote,
  });
}
