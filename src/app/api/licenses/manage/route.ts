import { NextResponse } from "next/server";
import { readState, revokeLicenseKey, writeState } from "@/lib/store";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      licenseId?: string;
      action?: "revoke" | "restore";
      reason?: string;
    };

    if (!body.licenseId) {
      return NextResponse.json(
        { error: "Missing licenseId." },
        { status: 400 }
      );
    }

    if (body.action === "restore") {
      const state = readState();
      const lic = state.licenses.find(
        (l) => l.id === body.licenseId || l.key === body.licenseId
      );
      if (!lic) {
        return NextResponse.json({ error: "License not found." }, { status: 404 });
      }
      lic.status = "active";
      delete lic.revokedAt;
      delete lic.revokedReason;
      writeState(state);
      return NextResponse.json({ license: lic });
    }

    const revoked = revokeLicenseKey(
      body.licenseId,
      body.reason || "Revoked from RailKit Founder Vault"
    );
    if (!revoked) {
      return NextResponse.json({ error: "License not found." }, { status: 404 });
    }

    return NextResponse.json({ license: revoked });
  } catch (err) {
    const message = err instanceof Error ? err.message : "License update failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
