import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AuthContext } from "./AuthContext";
import { CURRENT_USER_KEY, fetchCurrentUser } from "../api/auth";

export default function AuthProvider({ children }) {
    const queryClient = useQueryClient();

    // Asks the server who is logged in (the cookie is sent automatically).
    // Only changes through what this app does (signing in and out, editing
    // the profile), which updates it, so it never goes stale.
    const {
        data: user,
        isPending,
        isFetching,
        error,
        refetch,
    } = useQuery({
        queryKey: CURRENT_USER_KEY,
        queryFn: fetchCurrentUser,
        staleTime: Infinity,
    });

    // After logging out or deleting the account: drop everything cached for
    // the previous user. Leave pages that need a signed-in user first, in
    // the same callback, or RequireAuth sends the user to sign in again.
    function forgetUser() {
        queryClient.clear();
        queryClient.setQueryData(CURRENT_USER_KEY, null);
    }

    const value = {
        user: user ?? null,
        isLoading: isPending && isFetching,
        connectionError: error,
        retryConnection: refetch,
        forgetUser,
    };

    return <AuthContext value={value}>{children}</AuthContext>;
}
