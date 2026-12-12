import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AuthContext } from "./AuthContext";
import {
    CURRENT_USER_KEY,
    fetchCurrentUser,
    logout as logoutRequest,
} from "../api/auth";

export default function AuthProvider({ children }) {
    const queryClient = useQueryClient();

    // Asks the server who is logged in (the cookie is sent automatically).
    // Only changes through logout below and GoogleSignIn, so it never goes
    // stale.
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

    const setUser = (newUser) =>
        queryClient.setQueryData(CURRENT_USER_KEY, newUser);

    const logout = useMutation({
        mutationFn: logoutRequest,
        onSuccess: () => {
            // Drop everything cached for the previous user.
            queryClient.clear();
            setUser(null);
        },
    });

    const value = {
        user: user ?? null,
        isLoading: isPending && isFetching,
        connectionError: error,
        retryConnection: refetch,
        logout,
    };

    return <AuthContext value={value}>{children}</AuthContext>;
}
