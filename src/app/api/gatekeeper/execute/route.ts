import crypto from "crypto";
import { NextResponse } from "next/server";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import {
  appendEvent,
  computePnlSummary,
  readState,
  reserveAndDeductCredits,
} from "@/lib/store";

type GatekeeperAction = "standard" | "burst" | "heavy_reasoning";

const ACTION_CONFIG: Record<
  GatekeeperAction,
  {
    label: string;
    credits: number;
    cogsMultiplier: number;
    tokensOut: number;
  }
> = {
  standard: {
    label: "Standard AI Task",
    credits: 25,
    cogsMultiplier: 1.0,
    tokensOut: 1420,
  },
  burst: {
    label: "10x Batch Burst",
    credits: 250,
    cogsMultiplier: 10.0,
    tokensOut: 14200,
  },
  heavy_reasoning: {
    label: "Heavy Reasoning Loop",
    credits: 150,
    cogsMultiplier: 26.5, // Intentionally high LLM token COGS to trigger live Margin Alert!
    tokensOut: 38400,
  },
};

function buildAiOutput(
  productName: string,
  action: GatekeeperAction,
  prompt?: string
): string {
  const cleanPrompt =
    prompt?.trim() || "Process enterprise customer batch with multi-step verification";
  if (action === "burst") {
    return `[${productName} · 10x Batch Pipeline] Completed 10 parallel inference jobs for "${cleanPrompt.slice(
      0,
      72
    )}". Verified 10/10 artifacts with 99.4% confidence across multi-region workers.`;
  }
  if (action === "heavy_reasoning") {
    return `[${productName} · Deep Reasoning Trace] Executed 18-step chain-of-thought verification on "${cleanPrompt.slice(
      0,
      72
    )}". High token fan-out (38.4k tokens) flagged in RailKit Shadow COGS telemetry for margin review.`;
  }
  return `[${productName} · Real-Time Inference] Successfully processed "${cleanPrompt.slice(
    0,
    72
  )}" in 312ms. Output signed and metered to Stripe Billing.`;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      customerId?: string;
      action?: GatekeeperAction;
      prompt?: string;
    };

    const state = readState();
    const workspace = state.workspace;
    if (!workspace) {
      return NextResponse.json(
        { error: "No provisioned workspace found." },
        { status: 400 }
      );
    }

    const action: GatekeeperAction =
      body.action === "burst" || body.action === "heavy_reasoning"
        ? body.action
        : "standard";
    const cfg = ACTION_CONFIG[action];
    const targetCustomerId = body.customerId || state.customers[0]?.id;

    if (!targetCustomerId) {
      return NextResponse.json(
        { error: "No active customer found. Complete Stripe Checkout first." },
        { status: 404 }
      );
    }

    // 1. Atomic <5ms Credit Gatekeeper Reservation
    const gate = reserveAndDeductCredits(targetCustomerId, cfg.credits);

    if (!gate.allowed) {
      const status = gate.reason === "LICENSE_REVOKED" ? 403 : 402;
      if (gate.customer) {
        appendEvent({
          id: `evt_${crypto.randomBytes(5).toString("hex")}`,
          timestamp: new Date().toISOString(),
          customerId: gate.customer.id,
          stripeCustomerId: gate.customer.stripeCustomerId,
          action,
          creditsConsumed: 0,
          revenueUsd: 0,
          shadowCogsUsd: 0,
          marginPercent: 0,
          gatekeeperLatencyMs: gate.latencyMs,
          status: gate.reason === "LICENSE_REVOKED" ? "revoked" : "blocked_402",
          summary:
            gate.reason === "LICENSE_REVOKED"
              ? `HTTP 403 Blocked — License key revoked for ${gate.customer.name} (${gate.latencyMs}ms)`
              : `HTTP 402 Circuit Breaker Tripped — Needed ${cfg.credits} credits, balance ${gate.remainingCredits} (${gate.latencyMs}ms)`,
        });
      }

      return NextResponse.json(
        {
          blocked: true,
          reason: gate.reason,
          topupRequired: gate.reason === "INSUFFICIENT_CREDITS",
          creditsNeeded: cfg.credits,
          remainingCredits: gate.remainingCredits,
          latencyMs: gate.latencyMs,
        },
        { status }
      );
    }

    const customer = gate.customer!;

    // 2. Compute Revenue vs. Shadow COGS
    const rateCents = Number(workspace.blueprint.meteredRateCentsPerCredit) || 1;
    const revenueUsd = Number(((cfg.credits * rateCents) / 100).toFixed(4));
    const shadowCogsUsd = Number(
      ((workspace.blueprint.avgCostPerCallUsd || 0.045) * cfg.cogsMultiplier).toFixed(4)
    );
    const marginPercent =
      revenueUsd > 0
        ? Number((((revenueUsd - shadowCogsUsd) / revenueUsd) * 100).toFixed(1))
        : 0;

    // 3. Emit real idempotent Stripe Billing Meter Event
    const identifier = `rk_evt_${crypto.randomUUID()}`;
    let stripeMeterEventId: string | undefined;
    let stripeMeterError: string | undefined;

    if (isStripeConfigured()) {
      try {
        const stripe = getStripe();
        const meterEvent = await stripe.billing.meterEvents.create({
          event_name: workspace.stripe.meterEventName,
          identifier,
          payload: {
            stripe_customer_id: customer.stripeCustomerId,
            value: String(cfg.credits),
          },
        });
        stripeMeterEventId = meterEvent.identifier;
      } catch (err) {
        stripeMeterError =
          err instanceof Error ? err.message : "Meter event error";
      }
    }

    const eventRecord = {
      id: `evt_${crypto.randomBytes(5).toString("hex")}`,
      timestamp: new Date().toISOString(),
      customerId: customer.id,
      stripeCustomerId: customer.stripeCustomerId,
      action,
      creditsConsumed: cfg.credits,
      revenueUsd,
      shadowCogsUsd,
      marginPercent,
      gatekeeperLatencyMs: gate.latencyMs,
      status: "allowed" as const,
      stripeMeterEventId: stripeMeterEventId || identifier,
      stripeEventIdentifier: identifier,
      summary: `${cfg.label} (-${cfg.credits} credits) · Rev $${revenueUsd.toFixed(
        2
      )} vs COGS $${shadowCogsUsd.toFixed(3)} (${marginPercent}% margin) · ${
        gate.latencyMs
      }ms${stripeMeterError ? ` · Stripe note: ${stripeMeterError}` : ""}`,
    };

    const updatedState = appendEvent(eventRecord);
    const pnl = computePnlSummary(updatedState);

    return NextResponse.json({
      blocked: false,
      action,
      actionLabel: cfg.label,
      output: buildAiOutput(workspace.blueprint.productName, action, body.prompt),
      tokensOut: cfg.tokensOut,
      creditsConsumed: cfg.credits,
      remainingCredits: gate.remainingCredits,
      latencyMs: gate.latencyMs,
      revenueUsd,
      shadowCogsUsd,
      marginPercent,
      stripeMeterEventId: stripeMeterEventId || identifier,
      stripeMeterError,
      pnl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gatekeeper execution failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
