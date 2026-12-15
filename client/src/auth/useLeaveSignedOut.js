import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "./useAuth";

// For pages only signed-in users see, after the server has logged the user
// out or deleted the account: returns a function that goes to the home page
// and signs out here (forgetUser) once the calling component has left.
//
// Not both at once: React Router navigates in a transition, which renders
// after the user change. Forgetting the user straight away would let
// RequireAuth see a signed-out user on this page first and send them to the
// sign-in page instead of home.
export function useLeaveSignedOut() {
    const { forgetUser } = useAuth();
    const navigate = useNavigate();
    const leaving = useRef(false);

    useEffect(
        () => () => {
            if (leaving.current) forgetUser();
        },
        [forgetUser],
    );

    return () => {
        leaving.current = true;
        navigate("/", { replace: true });
    };
}
