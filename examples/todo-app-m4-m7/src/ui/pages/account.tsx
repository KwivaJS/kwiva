import { definePage, Link } from "@kwiva/ui";
import type { PageLoadContext } from "@kwiva/ui";
import type { FormEvent } from "react";

import type { TodoStatsApi } from "../../app/services/todo-stats";
import { serviceOf } from "../lib/services";

type AccountProps = {
  email: string;
  owned: number | null;
};

async function submitLogout(event: FormEvent<HTMLFormElement>): Promise<void> {
  event.preventDefault();
  await fetch("/auth/logout", {
    method: "POST",
    credentials: "same-origin",
  });
  window.location.assign("/login");
}

// AccountPage — `/account` under the `account` layout. `RequireAuth` runs
// before `load` (wired at boot), so an authenticated visitor reaches here;
// an anonymous HTML visitor is redirected to `/login`.
export const AccountPage = definePage<AccountProps>({
  head: { title: "Account — Kwiva" },
  load: async (ctx: PageLoadContext): Promise<AccountProps> => {
    const user = ctx.user;
    if (user === null) return { email: "", owned: null };
    const stats = serviceOf<TodoStatsApi>(ctx, "TodoStatsService");
    const owned = stats === undefined ? null : await stats.ownedCount(user.id);
    return {
      email: typeof user.email === "string" ? user.email : user.id,
      owned,
    };
  },
  render: ({ email, owned }) => (
    <section className="account__panel">
      <h2>Account</h2>
      <dl>
        <dt>Email</dt>
        <dd>{email}</dd>
        <dt>Owned todos</dt>
        <dd>{owned === null ? "—" : String(owned)}</dd>
      </dl>
      <p>
        <Link href="/">Back to the board</Link>
      </p>
      <form className="logout" onSubmit={submitLogout}>
        <button type="submit">Sign out</button>
      </form>
    </section>
  ),
});
