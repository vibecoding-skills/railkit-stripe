import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getStripe, isStripeConfigured, stripeDashboardUrl } from "@/lib/stripe";
import { getCustomerById, readStore, upsertCustomer } from "@/lib/store";

export const maxDuration = 60;

export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "STRIPE_SECRET_KEY is not configured." },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as { customerId?: string; days?: number };
    const store = readStore();
    const customer = body.customerId
      ? getCustomerById(body.customerId)
      : store.customers[0] || null;

    if (!customer) {
      return NextResponse.json(
        { error: "No customer found to advance Test Clock." },
        { status: 404 }
      );
    }

    if (!customer.testClockId) {
      return NextResponse.json(
        { error: "This customer does not have a Stripe Test Clock attached." },
        { status: 400 }
      );
    }

    const stripe = getStripe();
    const days = Math.max(1, Math.min(60, Number(body.days) || 30));
    const currentClock = await stripe.testHelpers.testClocks.retrieve(
      customer.testClockId
    );
    const targetTime = currentClock.frozen_time + days * 24 * 60 * 60;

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

    // If clock is ready and newest invoice is still 'draft', wait 2s and retry once
    if (clockStatus === "ready" && invoices.data[0]?.status === "draft") {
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
        amountDue: (latestInvoice.amount_due || 0) / 100,
        total: (latestInvoice.total || 0) / 100,
        subtotal: (latestInvoice.subtotal || 0) / 100,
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
