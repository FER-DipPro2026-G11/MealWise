import { useQueryClient } from "@tanstack/react-query";
import { CURRENT_USER_KEY } from "../api/auth";
import { signInGoogle } from "../api/google";
import GoogleButton from "./GoogleButton";

// Signing in with Google, which signs up a Google account used here for
// the first time: the server creates the user itself. So it's the same on
// the sign-in and sign-up pages, apart from the words.
export default function GoogleSignIn({ title, text }) {
    const queryClient = useQueryClient();
    return (
        <GoogleButton
            title={title}
            text={text}
            action={signInGoogle}
            onSuccess={(user) =>
                queryClient.setQueryData(CURRENT_USER_KEY, user)
            }
        />
    );
}
