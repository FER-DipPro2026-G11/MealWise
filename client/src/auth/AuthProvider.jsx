import { useCallback } from "react";
import { hashKey, useQuery, useQueryClient } from "@tanstack/react-query";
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
    // the previous user. Pages that need a signed-in user call it through
    // useLeaveSignedOut, which leaves the page first.
    //
    // The current-user query is kept and set to null, not removed with the
    // rest: the useQuery above stays attached to the query it started with
    // and never hears of a replacement (queryClient.clear() would leave the
    // header showing the old user until something re-rendered this provider).
    const forgetUser = useCallback(() => {
        queryClient.setQueryData(CURRENT_USER_KEY, null);
        queryClient.removeQueries({
            predicate: (query) => query.queryHash !== hashKey(CURRENT_USER_KEY),
        });
        queryClient.getMutationCache().clear();
    }, [queryClient]);

    const value = {
        user: user ?? null,
        isLoading: isPending && isFetching,
        connectionError: error,
        retryConnection: refetch,
        forgetUser,
    };

    return <AuthContext value={value}>{children}</AuthContext>;
}
