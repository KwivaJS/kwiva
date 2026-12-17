import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { NavMain } from "./nav-main";

function render(pathname: string) {
  return renderToStaticMarkup(
    <NavMain
      pathname={pathname}
      groups={[
        {
          label: "Content",
          items: [
            {
              title: "Posts",
              url: "/panel/posts",
              items: [{ title: "All posts", url: "/panel/posts" }],
            },
          ],
        },
      ]}
    />
  );
}

describe("NavMain link semantics", () => {
  test("child navigation renders an anchor, not an anchor inside a button", () => {
    const html = render("/panel/posts");
    expect(html).toContain('href="/panel/posts"');
    expect(html).not.toMatch(/<button[^>]*>\s*<a\b/);
  });

  test("the parent trigger stays a button with expanded state", () => {
    const html = render("/panel/posts");
    expect(html).toMatch(/<button[^>]*aria-expanded="true"/);
  });
});
