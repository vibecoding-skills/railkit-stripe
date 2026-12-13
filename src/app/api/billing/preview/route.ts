import { fromMinor } from "@/lib/currency";
import { NextResponse } from "next/server";
import { authorizeCustomer } from "@/lib/auth";
import { isStripeConfigured, stripeFor } from "@/lib/stripe";
import { getProjectById } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "STRIPE_SECRET_KEY is not configured." },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const auth = authorizeCustomer(req, searchParams.get("customerId"));
  if ("error" in auth) return auth.error;
  const customer = auth.customer;

  const stripe = stripeFor(getProjectById(customer.projectId));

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
        subtotal: fromMinor(preview.subtotal || 0, preview.currency || customer.currency),
        total: fromMinor(preview.total || 0, preview.currency || customer.currency),
        amountDue: fromMinor(preview.amount_due || 0, preview.currency || customer.currency),
        lines: preview.lines.data.map((line) => ({
          description: line.description,
          amount: fromMinor(line.amount || 0, preview.currency || customer.currency),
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
          fromMinor(firstBalance.available_balance?.monetary?.value || 0, firstBalance.available_balance?.monetary?.currency || customer.currency),
        ledgerAmount: fromMinor(firstBalance.ledger_balance?.monetary?.value || 0, firstBalance.ledger_balance?.monetary?.currency || customer.currency),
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
