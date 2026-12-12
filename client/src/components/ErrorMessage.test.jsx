import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import i18n from "../i18n";
import ErrorMessage from "./ErrorMessage";

test("shows the translated text for the error's code, with its values", () => {
    render(
        <ErrorMessage
            error={{
                code: "TOO_MANY_SIGN_IN_ATTEMPTS",
                params: { minutes: 5 },
            }}
        />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
        "Too many sign-in attempts. Try again in 5 minutes.",
    );
});

test("shows it in the chosen language, with that language's plural forms", async () => {
    await i18n.changeLanguage("hr");
    render(
        <ErrorMessage
            error={{
                code: "TOO_MANY_SIGN_IN_ATTEMPTS",
                params: { minutes: 3 },
            }}
        />,
    );
    // Croatian: "3 minute", but "5 minuta".
    expect(screen.getByRole("alert")).toHaveTextContent("za 3 minute.");
});

test("an error code without a translation gets a general message", () => {
    render(<ErrorMessage error={{ code: "SOMETHING_NEW" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent(
        "Something went wrong.",
    );
});

test("shows nothing without an error", () => {
    const { container } = render(<ErrorMessage error={null} />);
    expect(container).toBeEmptyDOMElement();
});
