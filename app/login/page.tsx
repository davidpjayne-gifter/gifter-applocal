import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import BrandMark from "@/app/components/BrandMark";
import { safeNext } from "@/lib/safeNext";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

async function getSessionTokensFromCookies() {
  const store = await cookies();
  const accessToken =
    store.get("sb-access-token")?.value ??
    store.get("supabase-auth-token")?.value ??
    null;
  const refreshToken =
    store.get("sb-refresh-token")?.value ??
    store.get("supabase-refresh-token")?.value ??
    null;
  return { accessToken, refreshToken };
}

export default async function LoginPage(props: {
  searchParams?: Promise<{ next?: string }> | { next?: string };
}) {
  const searchParams = props.searchParams ? await props.searchParams : undefined;
  const nextPath = safeNext(typeof searchParams?.next === "string" ? searchParams.next : undefined);
  const redirectTo = nextPath || "/";
  const { accessToken, refreshToken } = await getSessionTokensFromCookies();

  if (accessToken && refreshToken) {
    const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
    if (!error && data?.user) {
      redirect(redirectTo);
    }
  }

  return (
    <main className="app-screen app-screen-center">
      <div className="mx-auto w-full max-w-md">
        <BrandMark />
        <div className="mt-5 text-center">
          <h1 className="large-title">GIFTer</h1>
          <p className="headline mt-2">Done GIFTing, stress-free.</p>
          <p className="subhead mt-2">
            Send yourself a magic link. No password. Takes about 10 seconds.
          </p>
        </div>

        <div className="mt-8">
          <LoginForm nextPath={nextPath} />
        </div>

        <p className="footnote mt-6 text-center">
          After you’re in, add GIFTer to your Home Screen.
        </p>
      </div>
    </main>
  );
}
