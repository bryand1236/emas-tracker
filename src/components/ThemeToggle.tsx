"use client";

import React, { useEffect } from "react";
import { useLocalStorageValue } from "@/lib/use-local-storage";
import { MonitorIcon, MoonIcon, SunIcon } from "./Icons";

type ThemeChoice = "system" | "light" | "dark";

function applySchemeMeta(choice: ThemeChoice) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", choice === "system" ? "light dark" : choice);
  }
}

export function ThemeToggle() {
  const [rawChoice, setRawChoice] = useLocalStorageValue("color-scheme", "system");
  const choice: ThemeChoice =
    rawChoice === "light" || rawChoice === "dark" ? rawChoice : "system";

  useEffect(() => {
    applySchemeMeta(choice);
  }, [choice]);

  const selectTheme = (next: ThemeChoice) => {
    applySchemeMeta(next);
    setRawChoice(next === "system" ? null : next);
  };

  const options: { id: ThemeChoice; label: string; icon: React.ReactNode }[] = [
    { id: "light", label: "Light", icon: <SunIcon className="w-3.5 h-3.5" /> },
    { id: "dark", label: "Dark", icon: <MoonIcon className="w-3.5 h-3.5" /> },
    { id: "system", label: "Auto", icon: <MonitorIcon className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
    >
      {options.map((opt) => {
        const active = choice === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => selectTheme(opt.id)}
            aria-pressed={active}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors ${
              active
                ? "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
