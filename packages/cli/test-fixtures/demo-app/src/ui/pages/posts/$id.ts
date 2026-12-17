// Fixture app for route-tree codegen tests (NOT shipped — outside src/).
import { createElement } from "react";

import { definePage } from "@kwivajs/ui";

export const PostShowPage = definePage({
  load: async (ctx) => ({ id: ctx.params["id"] ?? "?" }),
  render: ({ id }: { id: string }) => createElement("h1", null, `post ${id}`),
});
