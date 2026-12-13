// Run: TOKENTILL_WEBHOOK_SECRET=... npx tsx examples/webhook-express.ts   (needs `npm i express`)
// @ts-ignore express is not a dependency of the SDK
import express from "express";
import { Tokentill, TokentillSignatureError } from "../src/index.js";

const app = express();

// Use the RAW body: the signature covers the exact bytes Tokentill sent.
app.post("/webhooks/tokentill", express.raw({ type: "application/json" }), (req: any, res: any) => {
  try {
    const event = Tokentill.verifyWebhook(
      req.body.toString("utf8"),
      req.header("Tokentill-Signature"),
      process.env.TOKENTILL_WEBHOOK_SECRET!
    );
    switch (event.type) {
      case "credits.purchased":
        console.log("Credits bought", event.data);
        break;
      case "balance.low":
        console.log(`User ${event.data.userId} is low: ${event.data.balance} left`);
        break;
      case "topup.failed":
        console.log("Auto top-up failed", event.data);
        break;
      default:
        console.log("Event", event.type);
    }
    res.sendStatus(200);
  } catch (err) {
    if (err instanceof TokentillSignatureError) return res.status(400).send(err.message);
    throw err;
  }
});

app.listen(3001, () => console.log("Listening on http://localhost:3001/webhooks/tokentill"));
