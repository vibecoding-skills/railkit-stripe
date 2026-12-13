// Run: TOKENTILL_SECRET_KEY=rk_proj_... TOKENTILL_PROJECT=your-site npx tsx examples/meter.ts
import { Tokentill } from "../src/index.js";

const tt = new Tokentill({
  apiKey: process.env.TOKENTILL_SECRET_KEY!,
  projectSlug: process.env.TOKENTILL_PROJECT,
  // baseUrl: "https://tokentill.io", // optional; defaults to the hosted API
});

const userId = "user_123";

// 1. Meter a request you already made to your LLM provider.
const billing = await tt.meter({
  userId,
  modelId: "gpt-4o-mini",
  inputTokens: 1200,
  outputTokens: 350,
});

if (billing.blocked) {
  // 402 (out of credits) or 429 (hourly limit / monthly budget). Not thrown.
  console.log(`Blocked: ${billing.error}. Send the user to buy credits: ${billing.topupUrl ?? "(open the widget)"}`);
} else {
  console.log(`Charged ${billing.creditsDeducted} credits, ${billing.remainingCredits} left.`);
}

// 2. Or wrap the LLM call and let the SDK read the usage for you.
const { result, billing: b2 } = await tt.withMetering(userId, "gpt-4o-mini", async () => {
  // e.g. return openai.chat.completions.create({ model: "gpt-4o-mini", messages })
  return { choices: [{ message: { content: "hi" } }], usage: { prompt_tokens: 12, completion_tokens: 3 } };
});
console.log(result.choices[0].message.content, b2.blocked ? b2.error : b2.remainingCredits);

// 3. Balance, prices and a checkout link.
const bal = await tt.balance(userId);
console.log(`${bal.remainingCredits} ${bal.project.creditUnitName} left`);
if (tt.projectSlug) {
  const quote = await tt.prices({ country: "IN" });
  console.log(quote.packs.map((p) => `${p.name}: ${p.finalAmount} ${p.currency}`));
  const { url } = await tt.checkout({ userId, packId: quote.packs[0]?.id });
  console.log("Checkout:", url);
}
