"use client";

import { create } from "zustand";
import type { AuthAccount, AuthStatus } from "@/modules/disconnect/store/authStore";

interface InventoryAuthState {
  status: AuthStatus;
  account: AuthAccount | null;
  setStatus: (status: AuthStatus) => void;
  setAccount: (account: AuthAccount | null) => void;
  reset: () => void;
}

export const useInventoryAuthStore = create<InventoryAuthState>((set) => ({
  status: "initializing",
  account: null,
  setStatus: (status) => set({ status }),
  setAccount: (account) => set({ account }),
  reset: () => set({ status: "unauthenticated", account: null }),
}));