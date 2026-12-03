"use client";

import { createContext, useContext } from "react";

import type { Theme } from "./shell-frame";

type ShellActions = {
  theme: Theme;
  toggleTheme: () => void;
  logout: () => Promise<void>;
};

export const ShellContext = createContext<ShellActions | null>(null);

export function useShell(): ShellActions {
  const value = useContext(ShellContext);
  if (!value) throw new Error("useShell doit être utilisé dans la coque du back-office.");
  return value;
}
