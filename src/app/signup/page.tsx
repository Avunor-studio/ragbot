"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GraduationCap, IdCard, Lock, Mail, User, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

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
      const data = (await res.json()) as {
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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#FAF6EF] px-4 py-12 text-[#231B15]">
      {/* Subtle sunlit campus ambient radial glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(217,155,56,0.14),transparent_48%),radial-gradient(circle_at_85%_85%,rgba(194,89,63,0.12),transparent_48%)]"
      />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-md rounded-3xl border border-[#E2D6C5] bg-[#FFFDF9] p-7 shadow-[0_18px_50px_-20px_rgba(68,42,24,0.16)] sm:p-9"
      >
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex h-13 w-13 items-center justify-center rounded-2xl border border-[#C2593F]/20 bg-[#F9EAE4] text-[#C2593F] shadow-[0_8px_20px_-8px_rgba(194,89,63,0.35)]">
            <GraduationCap className="h-6 w-6" />
          </div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C2593F]">
            New Student Onboarding
          </span>
          <h1
            className="mt-1.5 text-2xl font-semibold tracking-tight text-[#231B15]"
            style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
          >
            Student Registration
          </h1>
          <p className="mt-1 text-sm font-medium text-[#635447]">
            Jain University of Engineering, Kanakapura
          </p>
        </div>

        <AnimatePresence initial={false}>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="mb-4 rounded-xl border border-[#C2593F]/30 bg-[#F9EAE4] px-3.5 py-2.5 text-sm text-[#8F3520]"
            >
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {notice && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="mb-4 rounded-xl border border-[#3F6E58]/30 bg-[#EEF5F0] px-3.5 py-2.5 text-sm text-[#2E5442]"
            >
              {notice}{" "}
              <Link href="/login" className="font-semibold underline underline-offset-2">
                Go to Login
              </Link>
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#635447]">
              Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8C7B6B]" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Rahul Sharma"
                className="w-full rounded-xl border border-[#E2D6C5] bg-[#FAF6EF]/65 py-2.5 pl-10 pr-3.5 text-sm text-[#231B15] placeholder:text-[#8C7B6B]/75 outline-none transition focus:border-[#C2593F] focus:bg-[#FFFDF9] focus:ring-3 focus:ring-[#C2593F]/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#635447]">
              USN / Student ID (Optional)
            </label>
            <div className="relative">
              <IdCard className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8C7B6B]" />
              <input
                type="text"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="e.g. 23BTRCS001"
                className="w-full rounded-xl border border-[#E2D6C5] bg-[#FAF6EF]/65 py-2.5 pl-10 pr-3.5 text-sm text-[#231B15] placeholder:text-[#8C7B6B]/75 outline-none transition focus:border-[#C2593F] focus:bg-[#FFFDF9] focus:ring-3 focus:ring-[#C2593F]/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#635447]">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8C7B6B]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@jainuniversity.ac.in"
                className="w-full rounded-xl border border-[#E2D6C5] bg-[#FAF6EF]/65 py-2.5 pl-10 pr-3.5 text-sm text-[#231B15] placeholder:text-[#8C7B6B]/75 outline-none transition focus:border-[#C2593F] focus:bg-[#FFFDF9] focus:ring-3 focus:ring-[#C2593F]/20"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#635447]">
              Password (min 6 characters)
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8C7B6B]" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full rounded-xl border border-[#E2D6C5] bg-[#FAF6EF]/65 py-2.5 pl-10 pr-3.5 text-sm text-[#231B15] placeholder:text-[#8C7B6B]/75 outline-none transition focus:border-[#C2593F] focus:bg-[#FFFDF9] focus:ring-3 focus:ring-[#C2593F]/20"
              />
            </div>
          </div>

          <motion.button
            type="submit"
            disabled={loading}
            whileHover={loading ? undefined : { y: -1 }}
            whileTap={loading ? undefined : { scale: 0.98 }}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#C2593F] px-4 py-2.5 text-sm font-semibold text-[#FFFDF9] shadow-[0_10px_24px_-10px_rgba(194,89,63,0.65)] transition hover:bg-[#A84831] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {loading ? "Creating account..." : "Create Student Account"}
          </motion.button>
        </form>

        <p className="mt-6 border-t border-[#F2EAE0] pt-5 text-center text-sm text-[#635447]">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-semibold text-[#C2593F] underline decoration-[#C2593F]/35 underline-offset-4 transition hover:text-[#A84831]"
          >
            Sign in
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
