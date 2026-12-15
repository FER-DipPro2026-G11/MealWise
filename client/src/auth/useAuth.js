import { useContext } from "react";
import { AuthContext } from "./AuthContext";

// Returns { user, isLoading, connectionError, retryConnection, logout,
// forgetUser }. user is null when logged out. Signing in happens on the
// sign-in and sign-up pages. logout is a TanStack Query mutation: call
// logout.mutate(), and read logout.isPending / logout.error for the UI.
// forgetUser() signs out here only, after the server has (account deleted).
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used inside <AuthProvider>");
    }
    return context;
}
