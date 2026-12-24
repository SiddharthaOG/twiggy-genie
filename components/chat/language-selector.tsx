"use client";

import { useEffect, useState } from "react";

type Language = "en" | "hinglish" | "hi" | "auto";
const STORAGE_KEY = "twiggy:language";
const options: Array<{ value: Language; label: string }> = [
  { value: "en", label: "English" },
  { value: "hinglish", label: "Hinglish" },
  { value: "hi", label: "हिन्दी" },
  { value: "auto", label: "Auto" }
];

function isLanguage(value: string | null): value is Language {
  return value === "en" || value === "hinglish" || value === "hi" || value === "auto";
}

export function LanguageSelector() {
  const [language, setLanguage] = useState<Language>("en");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const cached = window.localStorage.getItem(STORAGE_KEY);
    if (isLanguage(cached)) {
      window.requestAnimationFrame(() => {
        if (active) setLanguage(cached);
      });
    }
    void fetch("/api/profile", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const profile = await response.json() as { language?: string };
      const stored: Language = isLanguage(profile.language ?? null) ? profile.language as Language : "en";
      if (!active) return;
      setLanguage(stored);
      window.localStorage.setItem(STORAGE_KEY, stored);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  async function update(next: Language) {
    const previous = language;
    setLanguage(next);
    setError("");
    window.localStorage.setItem(STORAGE_KEY, next);
    setSaving(true);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: next })
      });
      if (!response.ok) throw new Error("Could not save language preference.");
    } catch (cause) {
      setLanguage(previous);
      window.localStorage.setItem(STORAGE_KEY, previous);
      setError(cause instanceof Error ? cause.message : "Could not save language preference.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <label className="tw-language-selector inline-flex items-center gap-1.5 rounded-full border border-[var(--tw-line)] bg-white/85 px-2.5 py-1.5 text-[10px] font-semibold text-[var(--tw-cocoa)]">
      <span aria-hidden="true">文</span>
      <span className="sr-only">Genie response language</span>
      <select
        aria-label="Genie response language"
        className="max-w-[92px] bg-transparent text-[10px] outline-none"
        value={language}
        disabled={saving}
        onChange={(event) => void update(event.target.value as Language)}
        title={error || "Choose how Genie replies"}
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      {saving && <span className="text-[var(--tw-muted)]" aria-label="Saving">…</span>}
    </label>
  );
}
