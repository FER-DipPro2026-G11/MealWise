import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import ThemeSwitcher from "./ThemeSwitcher";

// In tests the system theme is dark (see test/setup.js).
const theme = () => document.documentElement.dataset.theme;

test("follows the system theme until one is chosen", () => {
    render(<ThemeSwitcher />);
    expect(screen.getByLabelText("Theme")).toHaveValue("system");
    expect(theme()).toBe("dark");
});

test("a chosen theme is applied and remembered", async () => {
    render(<ThemeSwitcher />);
    await userEvent.selectOptions(screen.getByLabelText("Theme"), "Light");
    expect(theme()).toBe("light");
    expect(localStorage.getItem("mealwise-theme")).toBe("light");
});

test("the remembered theme is used on the next visit", () => {
    localStorage.setItem("mealwise-theme", "light");
    render(<ThemeSwitcher />);
    expect(screen.getByLabelText("Theme")).toHaveValue("light");
    expect(theme()).toBe("light");
});

test("a broken remembered value is ignored", () => {
    localStorage.setItem("mealwise-theme", "purple");
    render(<ThemeSwitcher />);
    expect(screen.getByLabelText("Theme")).toHaveValue("system");
});
