"use client";

import { LoginForm } from "@/features/auth/components/login-form";
import { Navbar } from "@/shared/components/layout/navbar";

export default function LoginPage() {
  return (
    <>
      <Navbar />
      <div className="flex min-h-[calc(100svh-7rem)] flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <LoginForm />
        </div>
      </div>
    </>
  );
}
