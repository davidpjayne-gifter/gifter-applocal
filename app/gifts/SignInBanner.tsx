"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import SignInCtaButton from "@/app/components/SignInCtaButton";

export default function SignInBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setShow(!data.session);
    });

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      setShow(!session);
    });

    return () => {
      mounted = false;
      authSub?.subscription?.unsubscribe();
    };
  }, []);

  if (!show) return null;

  return (
    <div className="group mb-4 flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="subhead">Please sign in to edit gifts or make changes.</span>
      <SignInCtaButton className="btn btn-primary w-auto px-4">Go to sign in</SignInCtaButton>
    </div>
  );
}
