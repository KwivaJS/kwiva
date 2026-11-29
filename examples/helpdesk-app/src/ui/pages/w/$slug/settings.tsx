import { useForm } from "@kwiva/client";
import { definePage } from "@kwiva/ui";
import type { FormEvent } from "react";

import { pageHead } from "../../../layouts/root";
import { requireWorkspace, workspacePath } from "../../../lib/workspace";
import type { Role, WorkspaceView } from "../../../../app/contracts";

type SettingsRow = { key: string; value: string };

type SettingsPageProps = {
  workspace: WorkspaceView;
  role: Role;
  rows: SettingsRow[];
};

function formatSetting(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value) ?? "";
}

function SettingsForm({ slug, name }: { slug: string; name: string }) {
  const form = useForm({ name });
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    await form.patch("DeskWorkspaceController.updateWorkspaces", {
      params: { slug },
    });
    window.location.reload();
  };
  return (
    <form className="settings-form" onSubmit={submit}>
      <label>
        Workspace name
        <input
          name="name"
          value={form.data.name}
          onChange={(event) => form.setData("name", event.target.value)}
          required
        />
      </label>
      <button type="submit" disabled={form.processing}>
        Save settings
      </button>
      <p className="settings-form__error" role="alert">
        {form.errors.name?.[0] ?? ""}
      </p>
    </form>
  );
}

// SettingsPage — `/w/:slug/settings`. `load` flattens the opaque settings
// record into string key/value rows so the payload stays plain wire data.
export const SettingsPage = definePage<SettingsPageProps>({
  head: ({ workspace }) =>
    pageHead({
      title: `Settings — ${workspace.name}`,
      path: workspacePath(workspace.slug, "settings"),
      robots: "noindex",
    }),
  load: async (ctx) => {
    const { workspace, role } = await requireWorkspace(ctx);
    const rows = Object.entries(workspace.settings).map(([key, value]) => ({
      key,
      value: formatSetting(value),
    }));
    return { workspace, role, rows };
  },
  render: ({ workspace, role, rows }) => (
    <section className="settings">
      <h2>Settings for {workspace.name}</h2>
      <p>Your role: {role}</p>
      {role === "owner" || role === "agent" ? (
        <SettingsForm slug={workspace.slug} name={workspace.name} />
      ) : (
        <p>Read-only access.</p>
      )}
      <dl className="settings__rows">
        {rows.map((row) => (
          <div key={row.key}>
            <dt>{row.key}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  ),
});
