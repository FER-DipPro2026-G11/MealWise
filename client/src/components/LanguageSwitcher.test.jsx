import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import LanguageSwitcher from "./LanguageSwitcher";

test("each language is named in itself", () => {
    render(<LanguageSwitcher />);
    expect(screen.getByRole("option", { name: "Hrvatski" })).toHaveAttribute(
        "lang",
        "hr",
    );
    expect(screen.getByRole("option", { name: "English" })).toHaveAttribute(
        "lang",
        "en",
    );
});

test("choosing a language translates the page and is remembered", async () => {
    render(<LanguageSwitcher />);
    await userEvent.selectOptions(
        screen.getByLabelText("Language"),
        "Hrvatski",
    );

    // Its own label is now in Croatian.
    expect(screen.getByLabelText("Jezik")).toHaveValue("hr");
    // For screen readers, spellcheck and browser translation.
    expect(document.documentElement.lang).toBe("hr");
    expect(localStorage.getItem("language")).toBe("hr");
});
