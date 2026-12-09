import { defineSeeder } from "@kwiva/data";

import { Activity } from "../../app/models/activity";
import { Comment } from "../../app/models/comment";
import { Membership } from "../../app/models/membership";
import { Tag } from "../../app/models/tag";
import { Ticket } from "../../app/models/ticket";
import { TicketTag } from "../../app/models/ticket-tag";
import { User } from "../../app/models/user";
import { Workspace } from "../../app/models/workspace";

interface TicketSeed {
  readonly subject: string;
  readonly body: string;
  readonly status: "open" | "pending" | "resolved" | "closed";
  readonly priority: "low" | "normal" | "high" | "urgent";
  readonly tags: readonly string[];
}

const TICKETS: readonly TicketSeed[] = [
  {
    subject: "Checkout fails with 502",
    body: "Payment gateway returns 502 on checkout after the upgrade.",
    status: "open",
    priority: "urgent",
    tags: ["bug", "urgent"],
  },
  {
    subject: "Invoice PDF is blank",
    body: "The downloaded invoice PDF has no line items this month.",
    status: "open",
    priority: "high",
    tags: ["billing"],
  },
  {
    subject: "Cannot reset my password",
    body: "Password reset email never arrives in my inbox.",
    status: "open",
    priority: "normal",
    tags: ["question"],
  },
  {
    subject: "SSO login redirects in a loop",
    body: "SAML login keeps bouncing back to the sign-in page.",
    status: "pending",
    priority: "high",
    tags: ["bug"],
  },
  {
    subject: "Refund hasn't arrived",
    body: "The refund was approved but is not on my card statement.",
    status: "pending",
    priority: "normal",
    tags: ["billing"],
  },
  {
    subject: "API rate limit errors",
    body: "Our integration receives 429 responses well below the documented limit.",
    status: "open",
    priority: "high",
    tags: ["bug", "urgent"],
  },
  {
    subject: "Billing address not saved",
    body: "The updated billing address reverts after checkout.",
    status: "pending",
    priority: "low",
    tags: ["billing"],
  },
  {
    subject: "Feature request: dark mode",
    body: "Please add a dark theme to the customer portal.",
    status: "open",
    priority: "low",
    tags: ["question"],
  },
  {
    subject: "Webhook delivered twice",
    body: "We receive duplicate ticket.created webhooks for one event.",
    status: "resolved",
    priority: "high",
    tags: ["bug"],
  },
  {
    subject: "Export CSV missing columns",
    body: "The tickets CSV export omits priority and assignee columns.",
    status: "resolved",
    priority: "normal",
    tags: ["bug"],
  },
  {
    subject: "Subscription renewal failed",
    body: "Renewal declined even though the card has sufficient funds.",
    status: "resolved",
    priority: "urgent",
    tags: ["billing", "urgent"],
  },
  {
    subject: "How do I invite teammates?",
    body: "Looking for the right permission to invite new agents.",
    status: "resolved",
    priority: "low",
    tags: ["question"],
  },
  {
    subject: "Mobile app crashes on launch",
    body: "The iOS app closes immediately after the splash screen.",
    status: "open",
    priority: "urgent",
    tags: ["bug", "urgent"],
  },
  {
    subject: "Search returns no results",
    body: "Full text search finds nothing for terms present in ticket bodies.",
    status: "pending",
    priority: "normal",
    tags: ["bug"],
  },
  {
    subject: "Duplicate charge on card",
    body: "Two identical charges appeared for a single order.",
    status: "closed",
    priority: "urgent",
    tags: ["billing", "urgent"],
  },
  {
    subject: "Status page shows stale data",
    body: "The public status page lags several minutes behind incidents.",
    status: "closed",
    priority: "low",
    tags: ["question"],
  },
];

const COMMENTS: readonly {
  readonly index: number;
  readonly by: "owner" | "agent";
  readonly body: string;
}[] = [
  {
    index: 0,
    by: "owner",
    body: "We can reproduce this on the production checkout.",
  },
  {
    index: 1,
    by: "agent",
    body: "Escalated to billing; the template was missing line items.",
  },
  {
    index: 4,
    by: "agent",
    body: "Refund is queued with the processor, ETA three days.",
  },
  {
    index: 8,
    by: "owner",
    body: "Confirmed the duplicate delivery stopped after the retry fix.",
  },
  {
    index: 12,
    by: "owner",
    body: "Crash happens on iOS 18 only; logs attached.",
  },
];

async function ensureUser(
  email: string,
  name: string,
  passwordHash: string
): Promise<{ id: string }> {
  const existing = await User.where((f) => f.email, email).first();
  if (existing !== null) return existing;
  return User.create({ email, name, passwordHash, password: passwordHash });
}

async function ensureMembership(
  workspaceId: string,
  userId: string,
  role: "owner" | "agent" | "viewer"
): Promise<void> {
  const existing = await Membership.where((f) => f.workspaceId, workspaceId)
    .where((f) => f.userId, userId)
    .first();
  if (existing === null) await Membership.create({ workspaceId, userId, role });
}

async function ensureTicket(
  workspaceId: string,
  requesterId: string,
  agentId: string,
  seed: TicketSeed,
  index: number
): Promise<{ id: string; subject: string }> {
  const existing = await Ticket.withTrashed()
    .where((f) => f.workspaceId, workspaceId)
    .where((f) => f.subject, seed.subject)
    .first();
  if (existing !== null) return existing;
  return Ticket.create({
    workspaceId,
    requesterId,
    subject: seed.subject,
    body: seed.body,
    status: seed.status,
    priority: seed.priority,
    ...(index % 2 === 0 ? { assigneeId: agentId } : {}),
  });
}

/**
 * Idempotent demo dataset: stable keys, check-then-insert via model queries.
 * Credentials are owned by Better Auth; these app rows carry membership and
 * profile data only, so the password columns hold a managed marker.
 */
export async function seedDemo(): Promise<void> {
  const demoHash = "managed-by-better-auth";
  const workspace =
    (await Workspace.where((f) => f.slug, "acme-support").first()) ??
    (await Workspace.create({
      slug: "acme-support",
      name: "Acme Support",
      settings: { plan: "pro", locale: "en" },
    }));
  const owner = await ensureUser("owner@acme.test", "Ada Owner", demoHash);
  const agent = await ensureUser("agent@acme.test", "Grace Agent", demoHash);
  const viewer = await ensureUser("viewer@acme.test", "Vic Viewer", demoHash);

  await ensureMembership(workspace.id, owner.id, "owner");
  await ensureMembership(workspace.id, agent.id, "agent");
  await ensureMembership(workspace.id, viewer.id, "viewer");

  const seeded: Array<{
    id: string;
    subject: string;
    tags: readonly string[];
  }> = [];
  for (const [index, seed] of TICKETS.entries()) {
    const ticket = await ensureTicket(
      workspace.id,
      index % 2 === 0 ? viewer.id : owner.id,
      agent.id,
      seed,
      index
    );
    seeded.push({ id: ticket.id, subject: ticket.subject, tags: seed.tags });
  }

  const tagIds = new Map<string, string>();
  for (const name of ["billing", "bug", "urgent", "question"]) {
    const existing = await Tag.where((f) => f.workspaceId, workspace.id)
      .where((f) => f.name, name)
      .first();
    const tag =
      existing ?? (await Tag.create({ workspaceId: workspace.id, name }));
    tagIds.set(name, tag.id);
  }

  for (const ticket of seeded) {
    for (const name of ticket.tags) {
      const tagId = tagIds.get(name);
      if (tagId === undefined) continue;
      const pivot = await TicketTag.where((f) => f.ticketId, ticket.id)
        .where((f) => f.tagId, tagId)
        .first();
      if (pivot === null)
        await TicketTag.create({ ticketId: ticket.id, tagId });
    }
  }

  for (const comment of COMMENTS) {
    const ticket = seeded[comment.index];
    if (ticket === undefined) continue;
    const userId = comment.by === "owner" ? owner.id : agent.id;
    const existing = await Comment.where((f) => f.ticketId, ticket.id)
      .where((f) => f.userId, userId)
      .where((f) => f.body, comment.body)
      .first();
    if (existing === null)
      await Comment.create({
        ticketId: ticket.id,
        userId,
        workspaceId: workspace.id,
        body: comment.body,
      });
  }

  for (const ticket of seeded.slice(0, 4)) {
    const existing = await Activity.forSubject("ticket", ticket.id)
      .where((f) => f.action, "ticket.created")
      .first();
    if (existing === null)
      await Activity.create({
        workspaceId: workspace.id,
        actorId: owner.id,
        action: "ticket.created",
        subjectType: "ticket",
        subjectId: ticket.id,
        meta: { subject: ticket.subject },
        createdBy: owner.id,
        updatedBy: owner.id,
      });
  }
}

/** Registered seeder wrapper (const name is the discovery identity). */
export const DemoSeeder = defineSeeder(seedDemo);
