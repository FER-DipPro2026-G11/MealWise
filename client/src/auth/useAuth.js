import { useContext } from "react";
import { AuthContext } from "./AuthContext";

// Returns { user, isLoading, connectionError, retryConnection, forgetUser }.
// user is null when logged out. Signing in happens on the sign-in and
// sign-up pages. forgetUser() signs out here, after the server has (logged
// out or account deleted).
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used inside <AuthProvider>");
    }
    return context;
}
