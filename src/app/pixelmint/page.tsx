import type { Metadata } from "next";
import PixelMintClient from "@/components/PixelMintClient";

export const metadata: Metadata = {
  // Absolute: opt out of the root layout title template (PixelMint is its own brand).
  title: { absolute: "PixelMint — AI image studio" },
  description:
    "Describe any scene and PixelMint turns it into a high-quality AI image in seconds. Photoreal, illustration, 3D and poster styles.",
};

export default function PixelMintPage() {
  return <PixelMintClient />;
}
