// Markdown mail rendering — interpolation, conversion, components.

import { describe, expect, test } from "bun:test";

import { mailButton, mailPanel, mailTable } from "./components";
import { markdownToHtml, renderMarkdown } from "./markdown";

describe("markdown mail", () => {
  test("markdownToHtml converts headings, emphasis, and links", () => {
    const html = markdownToHtml(
      "# Welcome\n\nHello **Ada**, [docs](https://x.test)."
    );
    expect(html).toContain("<h1>Welcome</h1>");
    expect(html).toContain("<strong>Ada</strong>");
    expect(html).toContain('href="https://x.test"');
  });

  test("renderMarkdown interpolates before converting", () => {
    const html = renderMarkdown("Hello **{{ name }}**!", { name: "Ada" });
    expect(html).toContain("<strong>Ada</strong>");
    expect(html).not.toContain("{{");
  });

  test("mailButton renders an email-safe link button", () => {
    const html = mailButton({ text: "Verify", url: "https://x.test/verify" });
    expect(html).toContain("https://x.test/verify");
    expect(html).toContain("Verify");
    expect(html).toContain("<table");
    expect(html).toContain("<a");
  });

  test("mailButton escapes text and url", () => {
    const html = mailButton({ text: "<b>", url: "https://x.test/?a=1&b=2" });
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain("&amp;");
  });

  test("mailPanel wraps content", () => {
    const html = mailPanel("Heads up");
    expect(html).toContain("Heads up");
    expect(html).toContain("<table");
  });

  test("mailPanel escapes content unless raw is requested", () => {
    expect(mailPanel("<b>x</b>")).not.toContain("<b>x</b>");
    expect(mailPanel("<b>x</b>")).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(mailPanel("<b>x</b>", { raw: true })).toContain("<b>x</b>");
  });

  test("markdown output strips scripts, handlers, and dangerous URLs", () => {
    expect(markdownToHtml("<script>alert(1)</script>")).not.toContain(
      "<script"
    );
    expect(markdownToHtml('<img src="x" onerror="alert(1)">')).not.toContain(
      "onerror"
    );
    expect(markdownToHtml("[x](javascript:alert(1))")).not.toContain(
      "javascript:"
    );
  });

  test("mailTable renders escaped headers and rows", () => {
    const html = mailTable(["Plan", "Price"], [["Pro", "$9 <mo>"]]);
    expect(html).toContain("<th>Plan</th>");
    expect(html).toContain("<td>Pro</td>");
    expect(html).toContain("$9 &lt;mo&gt;");
  });
});
