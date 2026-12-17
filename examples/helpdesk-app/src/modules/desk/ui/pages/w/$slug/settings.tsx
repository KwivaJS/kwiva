import { useForm } from "@kwivajs/client";
import { definePage } from "@kwivajs/ui";
import { Lock, Save, Settings } from "lucide-react";
import type { FormEvent } from "react";

import type { Role, WorkspaceView } from "#/app/contracts";
import { PageHeader } from "#/ui/components/page-header";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from "#/ui/components/ui";
import { pageHead } from "#/ui/lib/head";
import { requireWorkspace, workspacePath } from "#/ui/lib/workspace";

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
    await form.patch("workspace.DeskWorkspaceController.updateWorkspaces", {
      params: { slug },
    });
    window.location.reload();
  };
  return (
    <form className="grid gap-4" onSubmit={submit}>
      <div className="grid gap-2">
        <Label htmlFor="workspace-name-setting">Workspace name</Label>
        <Input
          id="workspace-name-setting"
          name="name"
          value={form.data.name}
          onChange={(event) => form.setData("name", event.target.value)}
          required
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-destructive" role="alert">
          {form.errors.name?.[0] ?? ""}
        </p>
        <Button type="submit" disabled={form.processing}>
          <Save />
          {form.processing ? "Saving…" : "Save settings"}
        </Button>
      </div>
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
  render: ({ workspace, role, rows }) => {
    const canEdit = role === "owner" || role === "agent";
    return (
      <div className="space-y-6">
        <PageHeader
          title="Settings"
          description={`Configuration for ${workspace.name}.`}
          meta={
            <Badge variant="secondary" className="capitalize">
              {role}
            </Badge>
          }
        />

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="size-4" />
                Workspace
              </CardTitle>
              <CardDescription>
                The display name shown across the desk.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {canEdit ? (
                <SettingsForm slug={workspace.slug} name={workspace.name} />
              ) : (
                <Alert>
                  <Lock />
                  <AlertTitle>Read-only access</AlertTitle>
                  <AlertDescription>
                    Viewers can see settings but cannot change them.
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Properties</CardTitle>
              <CardDescription>
                Raw settings stored on this workspace.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No custom settings stored.
                </p>
              ) : (
                <dl className="divide-y text-sm">
                  {rows.map((row) => (
                    <div
                      key={row.key}
                      className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                    >
                      <dt className="text-muted-foreground">{row.key}</dt>
                      <dd className="max-w-[60%] truncate text-right font-medium">
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    );
  },
});
