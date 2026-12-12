import type { Metadata } from "next";
import PixelMintClient from "@/components/PixelMintClient";

export const metadata: Metadata = {
  title: "PixelMint Studio — AI Image Generation",
  description:
    "Create studio-grade visuals with Gemini 3.1 Flash-Lite Image, metered in real time by RailKit & Stripe.",
};

export default function PixelMintPage() {
  return <PixelMintClient />;
}
