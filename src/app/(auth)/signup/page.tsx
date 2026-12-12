import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { getServerViewer } from "@/lib/serverAuth";

export const metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default async function Page() {
  if (await getServerViewer()) redirect("/dashboard");
  return (
    <Suspense>
      <AuthForm mode="signup" />
    </Suspense>
  );
}
