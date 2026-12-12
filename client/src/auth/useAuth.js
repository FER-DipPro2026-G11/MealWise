import { useContext } from "react";
import { AuthContext } from "./AuthContext";

// Returns { user, isLoading, connectionError, retryConnection, logout }.
// user is null when logged out. Signing in happens in GoogleSignIn. logout
// is a TanStack Query mutation: call logout.mutate(), and read
// logout.isPending / logout.error for the UI.
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used inside <AuthProvider>");
    }
    return context;
}
