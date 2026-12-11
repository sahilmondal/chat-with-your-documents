import { create } from "zustand";
import { persist } from "zustand/middleware";
import { setAuthToken, type User } from "@repo/ui-clients";

interface AuthState {
  token: string | null;
  user: User | null;
  /** Stores the session user; `token: undefined` keeps the current token (the
   * bearer token usually arrives via the `set-auth-token` response header). */
  setAuth: (auth: { user: User; token?: string | null }) => void;
  setToken: (token: string) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      setAuth: ({ user, token }) => {
        if (token !== undefined) setAuthToken(token);
        set((state) => ({ user, token: token === undefined ? state.token : token }));
      },
      setToken: (token) => {
        setAuthToken(token);
        set({ token });
      },
      clearAuth: () => {
        setAuthToken(null);
        set({ token: null, user: null });
      },
    }),
    {
      name: "doclens-auth",
      partialize: (state) => ({ token: state.token, user: state.user }),
      onRehydrateStorage: () => (state) => {
        setAuthToken(state?.token ?? null);
      },
    },
  ),
);
