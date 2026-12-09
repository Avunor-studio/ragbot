"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GraduationCap, IdCard, Loader2, Lock, Mail, User } from "lucide-react";

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [studentId, setStudentId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, studentId, email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        requiresEmailConfirmation?: boolean;
        message?: string;
      };

      if (!res.ok) {
        setError(data.error || "Registration failed.");
        setLoading(false);
        return;
      }

      if (data.requiresEmailConfirmation) {
        setNotice(data.message || "Please confirm your email before signing in.");
        setLoading(false);
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while creating account.");
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#212121] px-4 py-12 text-[#ECECEC]">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#171717] p-7 shadow-lg sm:p-9">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-full border border-white/10 bg-[#2F2F2F] text-[#FFFFFF]">
            <GraduationCap className="size-6" aria-hidden="true" />
          </div>
          <p className="text-xs font-medium text-[#B4B4B4]">New Student Onboarding</p>
          <h1 className="mt-1.5 text-2xl font-semibold text-balance text-[#FFFFFF]">
            Student Registration
          </h1>
          <p className="mt-1 text-sm text-pretty text-[#B4B4B4]">
            Jain University of Engineering
          </p>
        </div>

        {error && (
          <div
            role="alert"
            id="signup-error"
            className="mb-4 rounded-xl border border-red-500/30 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mb-4 rounded-xl border border-white/20 bg-[#2F2F2F] px-3.5 py-2.5 text-sm text-[#ECECEC]"
          >
            {notice}{" "}
            <Link href="/login" className="font-semibold text-[#FFFFFF] underline underline-offset-2">
              Go to Login
            </Link>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="signup-name"
              className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
            >
              Full name
            </label>
            <div className="relative">
              <User
                className="pointer-events-none absolute left-3.5 top-3 size-4 text-[#FFFFFF]"
                aria-hidden="true"
              />
              <input
                id="signup-name"
                type="text"
                required
                maxLength={100}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "signup-error" : undefined}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Rahul Sharma"
                className="w-full rounded-xl border border-white/15 bg-[#212121] py-2.5 pl-10 pr-3.5 text-sm text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none transition-colors duration-150 focus:border-white/40 focus:bg-[#2A2A2A]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="signup-id"
              className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
            >
              USN / Student ID (optional)
            </label>
            <div className="relative">
              <IdCard
                className="pointer-events-none absolute left-3.5 top-3 size-4 text-[#FFFFFF]"
                aria-hidden="true"
              />
              <input
                id="signup-id"
                type="text"
                maxLength={40}
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="e.g. 23BTRCS001"
                className="w-full rounded-xl border border-white/15 bg-[#212121] py-2.5 pl-10 pr-3.5 text-sm text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none transition-colors duration-150 focus:border-white/40 focus:bg-[#2A2A2A]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="signup-email"
              className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
            >
              Email address
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-3 size-4 text-[#FFFFFF]"
                aria-hidden="true"
              />
              <input
                id="signup-email"
                type="email"
                required
                maxLength={254}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "signup-error" : undefined}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@jainuniversity.ac.in"
                className="w-full rounded-xl border border-white/15 bg-[#212121] py-2.5 pl-10 pr-3.5 text-sm text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none transition-colors duration-150 focus:border-white/40 focus:bg-[#2A2A2A]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="mb-1.5 block text-xs font-medium text-[#B4B4B4]"
            >
              Password (min 6 characters)
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3.5 top-3 size-4 text-[#FFFFFF]"
                aria-hidden="true"
              />
              <input
                id="signup-password"
                type="password"
                required
                minLength={6}
                maxLength={128}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "signup-error" : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full rounded-xl border border-white/15 bg-[#212121] py-2.5 pl-10 pr-3.5 text-sm text-[#ECECEC] placeholder:text-[#8E8E8E] outline-none transition-colors duration-150 focus:border-white/40 focus:bg-[#2A2A2A]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#0D0D0D] transition-colors duration-150 hover:bg-[#E5E5E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {loading ? "Creating account..." : "Create Student Account"}
          </button>
        </form>

        <p className="mt-6 border-t border-white/10 pt-5 text-center text-sm text-[#B4B4B4]">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-[#FFFFFF] underline underline-offset-4 transition-colors duration-150 hover:text-[#B4B4B4]"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
