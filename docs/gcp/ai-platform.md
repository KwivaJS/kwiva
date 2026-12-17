# AI Platform

**Status:** plan
**Parent:** `README.md`
**Scope:** Kwiva Cloud AI and `@kwivajs/ai` implemented on Vertex AI.

## 1. Principles

1. Model access lives only in the Cloud-side builder service, behind
   `@kwivajs/ai/providers`. No LLM call in framework runtime or MCP.
2. The builder emits reviewable `AiPatch` artifacts. It never writes arbitrary source into
   an app.
3. No secret, production row, or credential enters model context, patches, logs, traces,
   cache, or audit diffs.
4. Every model, prompt, or provider change passes the evaluation gate before release.
5. Tenant data stays in the tenant's pinned region.

## 2. Package architecture

```text
@kwivajs/ai                    browser-safe contracts
  defineAiRecipe             recipe declaration
  AiPatch, AiTurn, AiAnchor  patch and conversation types
  risk, validation          risk classification and patch validation
  no provider SDK, no node:*, no secrets

@kwivajs/ai/providers          server-only
  vertex.ts                  Gemini via Vertex AI
  model-garden.ts            partner and open models
  byok.ts                    customer-supplied provider keys
  registry.ts                model catalog, capabilities, prices
  sole owner of LLM SDK imports

@kwivajs/ai/eval               evaluation harness
  golden sets, graders, judge calibration, regression reports

@kwivajs/gcp                   Google Cloud engines
  run/, sql/, storage/, secrets/, pubsub/, kms/
  Vertex AI SDK is owned by @kwivajs/ai/providers, not here
```

Dependency direction:

```text
@kwivajs/ai        → @kwivajs/core
@kwivajs/ai        → @kwivajs/deploy
@kwivajs/ai/providers → @kwivajs/gcp (non-LLM clients only)
@kwivajs/cloud     → @kwivajs/ai
```

The engine-seal gate must add Vertex AI and Model Garden clients under
`@kwivajs/ai/providers`, and Google Cloud management SDKs under `@kwivajs/gcp`.

## 3. Model catalog and routing

The catalog is data, not code. Model IDs and prices are pinned in config and updated only
through the eval gate.

| Role                          | Default class                | Why                                 | Fallback                 |
| ----------------------------- | ---------------------------- | ----------------------------------- | ------------------------ |
| Plan / architecture reasoning | Gemini 4 high-capability     | Long context, multi-step planning   | Gemini 4 balanced        |
| Patch generation              | Gemini 4 balanced            | Quality/cost balance for code edits | Gemini 4 high-capability |
| Explain / summarize / review  | Gemini Flash class           | Cheap, fast, high volume            | Gemini Flash-Lite        |
| Classification / routing      | Gemini Flash-Lite class      | Cheapest adequate model             | Flash class              |
| Embeddings                    | Current text embedding model | Codebase retrieval                  | None; degrade to FTS     |
| Image / video (later)         | Imagen / Veo                 | Only when a recipe needs them       | None                     |

Routing rules:

- A recipe declares `modelClass`, not a model ID. The registry resolves the class to the
  current pinned model.
- The registry enforces per-org quotas and per-plan AI credits before the call.
- Fallback happens only on retryable errors (429, 503, timeout). A validation failure does
  not fall back; it returns to the user.
- Every request records model ID, input tokens, output tokens, latency, cache hits, and
  cost estimate, keyed by organization and recipe.

## 4. Request lifecycle

```text
1. Authenticate (Kwiva session) and authorize (ability + plan quota)
2. Assemble context: template, model IR snapshot, route map, allowed paths,
   installed packages, MCP tool catalog (deterministic, no model calls)
3. Recipe plan: model class → registry → provider
4. Generate → AiPatch candidates
5. Validate: schema, path allowlist, generator registry, model IR untouched,
   no secrets, no provider management calls
6. Risk-classify: migrations, auth, policies, provider config require approval
7. Preview: apply patch on an isolated preview database + hostname
8. Human review: diff, explanation, checks
9. Approve and apply through the normal deployment pipeline
10. Audit: actor, recipe, model, tokens, patch hash, preview, deployment
```

Context is bounded and redacted:

- File allowlist and deny list (`node_modules`, `.env`, secrets, lockfiles, binary).
- Token budget per recipe; truncate by relevance, never by dropping safety instructions.
- Sensitive Data Protection runs on any free text that may contain PII before it is sent.
- Model Armor screens input and output for prompt injection and harmful content.

## 5. Vertex AI configuration

| Concern        | Configuration                                                                        |
| -------------- | ------------------------------------------------------------------------------------ |
| Endpoint       | Regional by default (`REGION`), global only for multi-region Enterprise              |
| Authentication | Attached service account `kwiva-ai`; no key files                                    |
| IAM            | `roles/aiplatform.user` on the project, plus per-model access                        |
| Networking     | Private Google Access; VPC Service Controls perimeter for tenant data                |
| Encryption     | Google-managed keys by default; CMEK for Enterprise                                  |
| Quotas         | Per-org requests/minute and tokens/minute; per-model quota                           |
| Caching        | Context caching for long stable context (model IR, route map) where supported        |
| Batch          | Nightly evaluation and non-urgent summarization through batch pricing                |
| Grounding      | Google Search grounding only for public documentation recipes; never for tenant code |
| Logging        | Prompt and response bodies off by default; metadata and token counts on              |

Configuration keys live in `src/config/ai.ts` as a plain config section, not a `defineX`:

```text
ai:
  provider: vertex
  project: env(GCP_PROJECT)
  location: env(GCP_REGION)
  models:
    reasoning: pinned-id
    patch: pinned-id
    fast: pinned-id
    embedding: pinned-id
  quotas:
    free: 20
    pro: 200
    team: 1000
  safety:
    modelArmorTemplate: projects/.../templates/kwiva
    dlpTemplate: projects/.../deidentifyTemplates/kwiva
```

## 6. BYO provider keys and Model Garden

- Customers may store an OpenAI, Anthropic, or other provider key in Secret Manager and
  reference it from `@kwivajs/ai/providers`.
- Model Garden models are used only when a recipe declares them and the org has enabled
  the provider.
- BYO keys are never logged, never placed in patches, and never shared across orgs.
- If a provider is unavailable, the request fails with an actionable error rather than a
  silent downgrade, unless the recipe opts into fallback.

## 7. Safety and privacy

| Threat                                   | Control                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| Prompt injection from repository content | Model Armor; treat repo text as data; never let it change the recipe allowlist |
| Secret exfiltration                      | Secret scanning on context and output; deny list; no env values in context     |
| Production data in prompts               | Preview/synthetic fixtures only; no raw row access                             |
| PII in logs or traces                    | DLP redaction before logging; prompt/response bodies off                       |
| Cross-tenant leakage                     | Per-org service account context, tenant-scoped retrieval, VPC-SC               |
| Malicious generated code                 | Patch validation, sandbox execution, no network by default, approval gates     |
| Model provider retention                 | Vertex AI data-governance terms; no training on customer data; region pinning  |
| Unbounded spend                          | Per-org token quotas, plan AI credits, hard spend caps, BigQuery metering      |

## 8. Evaluation

`@kwivajs/ai/eval` is a first-class deliverable, not a later task.

- Golden set: real recipe tasks with expected validation outcomes, golden patches, and
  failure cases.
- Graders: schema validity, path validity, compile/typecheck, test pass, security scan, and
  a calibrated LLM judge for explanation quality.
- Every candidate model or prompt change runs the full set. A regression on security or
  validity blocks release.
- Results land in BigQuery (`kwiva_evals`), with a dashboard and a release note.
- Judge calibration: the judge is compared against human labels on a sample each quarter.

## 9. Metering and quotas

```text
AI credit = 1,000 tokens, blended input/output, rounded up per request
charge    = ceil((input_tokens + output_tokens × output_weight) / 1000)
output_weight = model-specific (default 1)
```

- Usage events: `org_id`, `project_id`, `recipe`, `model`, `input_tokens`,
  `output_tokens`, `cached_tokens`, `latency_ms`, `cost_usd`, `timestamp`.
- Plan credits reset monthly; purchased credit packs do not expire for 12 months.
- Hard caps stop requests; soft caps notify the billing owner.
- Free-tier requests are pooled and rate-limited per organization.

## 10. Observability

- Trace spans: `ai.request → context.assemble → provider.call → validate → preview`.
- Metrics: requests, errors, p95 latency, tokens in/out, cache hit rate, cost per org.
- Alerts: error rate > 5%, 429 ratio > 10%, cost > 80% of plan credits, eval regression.
- Dashboards: per-model latency, per-org spend, recipe success rate.

## 11. Failure modes

| Failure                | Behavior                                          | Recovery                        |
| ---------------------- | ------------------------------------------------- | ------------------------------- |
| Vertex 429             | Exponential backoff, then queue or fallback       | Raise quota; reduce concurrency |
| Vertex 5xx             | Retry twice, then fail with an actionable message | Check status dashboard          |
| Model Armor block      | Return a safe explanation, no content             | User edits the prompt           |
| Patch validation fails | Return the specific invalid path or construct     | Regenerate with the error       |
| Eval regression        | Release blocked                                   | Fix prompt or pin the old model |
| BYO key invalid        | Fail closed, no fallback to Kwiva's key           | User rotates the key            |
| Budget exhausted       | Stop generation, keep previews running            | Increase cap or wait for reset  |

## 12. Delivery phases

| Phase | Deliverable                            | Exit                                       |
| ----- | -------------------------------------- | ------------------------------------------ |
| A1    | `@kwivajs/ai` contracts and registry   | Typecheck, unit tests, no provider imports |
| A2    | `@kwivajs/ai/providers` Vertex adapter | Golden call, token metering                |
| A3    | Eval harness and golden set            | Baseline report in BigQuery                |
| A4    | Builder service on Cloud Run           | End-to-end patch → preview → approve       |
| A5    | Safety controls                        | Model Armor, DLP, VPC-SC verified          |
| A6    | BYO keys and Model Garden              | Provider switch test                       |
| A7    | Quotas, credits, dashboards            | Cost per org visible                       |
| A8    | Multi-region AI                        | Regional endpoint failover tested          |

## 13. Open questions

1. Which Gemini 4 variant is the default for patch generation? Decide with the A3 eval data.
2. Is the AI builder available on Free, or Pro and above? Current proposal: 20 credits on
   Free, 200 on Pro.
3. Do we support customer-managed model keys on Team, or only Enterprise?
4. Is the sandbox GKE Autopilot + Sandbox in v1, or Cloud Run jobs with no network until
   v1.1?
