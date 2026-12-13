import { fromMinor } from "@/lib/currency";
import { NextResponse } from "next/server";
import { authorizeCustomer } from "@/lib/auth";
import { isStripeConfigured, stripeDashboardUrl, stripeFor } from "@/lib/stripe";
import { upsertCustomer, getProjectById } from "@/lib/store";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "STRIPE_SECRET_KEY is not configured." },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as { customerId?: string; days?: number };
    const auth = authorizeCustomer(req, body.customerId);
    if ("error" in auth) return auth.error;
    const customer = auth.customer;

    if (!customer.testClockId) {
      return NextResponse.json(
        { error: "This customer does not have a Stripe Test Clock attached." },
        { status: 400 }
      );
    }

    const stripe = stripeFor(getProjectById(customer.projectId));
    const days = Math.max(1, Math.min(60, Number(body.days) || 30));
    const currentClock = await stripe.testHelpers.testClocks.retrieve(
      customer.testClockId
    );
    let targetTime = currentClock.frozen_time + days * 24 * 60 * 60;

    // "30 days" can land short of the billing date in 31-day months, which
    // yields no invoice. Always cross the current period end (+2h so Stripe
    // auto-finalizes the renewal invoice, which it does ~1h after creation).
    if (customer.subscriptionId) {
      try {
        const sub = await stripe.subscriptions.retrieve(customer.subscriptionId);
        const periodEnd =
          sub.items?.data?.[0]?.current_period_end ??
          (sub as unknown as { current_period_end?: number }).current_period_end;
        if (periodEnd && periodEnd > currentClock.frozen_time) {
          targetTime = Math.max(targetTime, periodEnd + 2 * 60 * 60);
        }
      } catch {
        // fall back to the plain +N days advance
      }
    }

    await stripe.testHelpers.testClocks.advance(customer.testClockId, {
      frozen_time: targetTime,
    });

    // Poll until Test Clock status returns to 'ready' (up to ~46s: 23 iterations × 2s)
    let clockStatus = "advancing";
    for (let i = 0; i < 23; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const updated = await stripe.testHelpers.testClocks.retrieve(
        customer.testClockId
      );
      clockStatus = updated.status;
      if (updated.status === "ready") {
        break;
      }
    }

    let invoices = await stripe.invoices.list({
      customer: customer.stripeCustomerId,
      limit: 5,
    });

    // If the newest invoice is still 'draft', finalize it ourselves (Stripe
    // applies the credit grant and auto-pays) so one click yields a final invoice.
    const newest = invoices.data[0];
    if (clockStatus === "ready" && newest?.status === "draft" && newest.id) {
      try {
        await stripe.invoices.finalizeInvoice(newest.id);
      } catch {
        // already finalizing — fall through to refetch
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
      invoices = await stripe.invoices.list({
        customer: customer.stripeCustomerId,
        limit: 5,
      });
    }

    const latestInvoice =
      invoices.data.find(
        (inv) => inv.status === "paid" || inv.status === "open"
      ) ||
      invoices.data[0] ||
      null;

    const livemode = process.env.STRIPE_SECRET_KEY!.startsWith("sk_live_");
    let finalizedSummary = customer.finalizedInvoice;

    if (latestInvoice && latestInvoice.id) {
      finalizedSummary = {
        id: latestInvoice.id,
        number: latestInvoice.number ?? null,
        status: latestInvoice.status ?? null,
        currency: (latestInvoice.currency || customer.currency).toUpperCase(),
        amountDue: fromMinor(latestInvoice.amount_due || 0, latestInvoice.currency || customer.currency),
        total: fromMinor(latestInvoice.total || 0, latestInvoice.currency || customer.currency),
        subtotal: fromMinor(latestInvoice.subtotal || 0, latestInvoice.currency || customer.currency),
        hostedInvoiceUrl: latestInvoice.hosted_invoice_url ?? null,
        invoicePdf: latestInvoice.invoice_pdf ?? null,
        dashboardUrl: stripeDashboardUrl(
          `/invoices/${latestInvoice.id}`,
          livemode
        ),
        finalizedAt: new Date().toISOString(),
      };
      customer.finalizedInvoice = finalizedSummary;
    }

    customer.lastClockAdvancedAt = new Date().toISOString();
    upsertCustomer(customer);

    return NextResponse.json({
      clockStatus,
      advancedDays: days,
      invoice: finalizedSummary ?? null,
      customer,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to advance Stripe Test Clock";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
