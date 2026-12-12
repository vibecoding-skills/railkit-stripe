import { NextResponse } from "next/server";
import { generatePricingBlueprint } from "@/lib/architect";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      productName?: string;
      description?: string;
      modelStack?: string;
      avgCostPerCallUsd?: number;
    };

    const blueprint = await generatePricingBlueprint({
      productName: body.productName || "VoxDub AI",
      description:
        body.description ||
        "AI-native SaaS workflow API with real-time metered inference.",
      modelStack: body.modelStack || "Gemini 2.5 Flash + Reasoning",
      avgCostPerCallUsd: Number(body.avgCostPerCallUsd) || 0.045,
    });

    return NextResponse.json({ blueprint });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate blueprint";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
