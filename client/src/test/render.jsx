import { StrictMode } from "react";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { CURRENT_USER_KEY } from "../api/auth";
import { createQueryClient } from "../api/queryClient";
import AuthProvider from "../auth/AuthProvider";

// Renders ui inside what main.jsx provides around the app: React Query, the
// signed-in user and the router, at the given route.
//
// options.user: the signed-in user ({ id, username, avatarUrl, hasPassword,
// googleEmail }) or
// null for signed out. Left out, the app asks the (fake) server, as on a
// real page load.
//
// Returns Testing Library's result plus `actions`, for typing and clicking
// like a real user (await actions.click(...)), and the query client.
export function renderApp(ui, options = {}) {
    const queryClient = createQueryClient();
    // A failed request fails at once instead of being retried for seconds.
    queryClient.setDefaultOptions({
        ...queryClient.getDefaultOptions(),
        queries: { ...queryClient.getDefaultOptions().queries, retry: false },
    });
    if (Object.hasOwn(options, "user")) {
        queryClient.setQueryData(CURRENT_USER_KEY, options.user);
    }

    const result = render(
        <StrictMode>
            <QueryClientProvider client={queryClient}>
                <AuthProvider>
                    <MemoryRouter initialEntries={[options.route ?? "/"]}>
                        {ui}
                    </MemoryRouter>
                </AuthProvider>
            </QueryClientProvider>
        </StrictMode>,
    );
    return { ...result, actions: userEvent.setup(), queryClient };
}

// A signed-in user, with any field replaced.
export function testUser(fields) {
    return {
        id: 1,
        username: "user123456789",
        avatarUrl: null,
        hasPassword: false,
        googleEmail: "ana@example.com",
        ...fields,
    };
}
