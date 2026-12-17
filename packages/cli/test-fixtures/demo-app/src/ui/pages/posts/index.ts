// Fixture app for route-tree codegen tests (NOT shipped — outside src/).
import { createElement } from "react";

import { definePage } from "@kwivajs/ui";

export const PostsIndexPage = definePage({
  load: async () => ({ title: "Posts" }),
  render: ({ title }: { title: string }) => createElement("p", null, title),
});
