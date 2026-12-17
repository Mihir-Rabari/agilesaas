import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableRow,
  buttonVariants,
  cn,
} from "../src";

describe("cn", () => {
  it("merges conflicting tailwind classes", () => {
    expect(cn("px-2", "px-4", undefined)).toBe("px-4");
  });
});

describe("components", () => {
  it("applies button variants", () => {
    expect(buttonVariants({ variant: "destructive", size: "sm" })).toContain("bg-destructive");
    const html = renderToStaticMarkup(createElement(Button, { variant: "outline" }, "Go"));
    expect(html).toContain("<button");
    expect(html).toContain("border-input");
    expect(html).toContain("Go");
  });

  it("renders form and layout primitives", () => {
    expect(renderToStaticMarkup(createElement(Input, { placeholder: "Email" }))).toContain(
      'placeholder="Email"',
    );
    expect(renderToStaticMarkup(createElement(Badge, null, "New"))).toContain("New");
    expect(
      renderToStaticMarkup(createElement(Card, null, createElement(CardTitle, null, "T"))),
    ).toContain("<h3");
    expect(
      renderToStaticMarkup(
        createElement(
          Table,
          null,
          createElement(
            TableBody,
            null,
            createElement(TableRow, null, createElement(TableCell, null, "c")),
          ),
        ),
      ),
    ).toContain("<td");
  });
});
