import { NextResponse } from "next/server";
import { activateLicenseDevice, readState } from "@/lib/store";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      key?: string;
      deviceLabel?: string;
    };

    const key = body.key?.trim();
    if (!key) {
      return NextResponse.json(
        { valid: false, reason: "MISSING_LICENSE_KEY" },
        { status: 400 }
      );
    }

    if (body.deviceLabel) {
      const result = activateLicenseDevice(key, body.deviceLabel);
      return NextResponse.json(
        {
          valid: result.ok,
          reason: result.reason,
          license: result.license ?? null,
        },
        { status: result.ok ? 200 : 403 }
      );
    }

    const state = readState();
    const license = state.licenses.find((l) => l.key === key);
    if (!license) {
      return NextResponse.json(
        { valid: false, reason: "LICENSE_NOT_FOUND" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        valid: license.status === "active",
        reason: license.status === "active" ? undefined : "LICENSE_REVOKED",
        license,
      },
      { status: license.status === "active" ? 200 : 403 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "License verification failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
