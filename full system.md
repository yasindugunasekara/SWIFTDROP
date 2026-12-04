# SwiftDrop — full system and Kubernetes handover

Review date: 30 November 2026. This document covers the courier system, its deployment, completed fixes, verification, and remaining acceptance tasks. Existing page layouts, navigation, styling and role workspaces are retained.

## 1. Sources and current result

- Local submission index: `13_Nexio (2).pdf`. This is a two-page submission index with repository, demo and document references, rather than a detailed requirements specification.
- [Shared design folder](https://drive.google.com/drive/folders/1hfCRM5Ok5RUscPK_Zwjz0p2SoB94BId9).
- [SwiftDrop Design Documentation.pdf](https://drive.google.com/file/d/1XUfuDoywHpmATlVJiWFGnxmDf-OdZU1m/view): actors, entities, architecture, integration patterns and sequences.
- Actual application source, migrations and tests. Where the design describes a target that differs from the implementation, the implementation and measured results below take precedence over older completion labels in `docs/requirement-status.json`.

The code and deployment configuration have been repaired, but a fully working live Kubernetes deployment has **not** been demonstrated in this review. Docker Desktop's Linux daemon is stopped. The configured default Kubernetes context references an existing AWS EKS cluster; no resources were changed there. The configured PostgreSQL endpoint is reachable but rejects the existing password with PostgreSQL error `28P01`. That prevents a successful live quote/booking and dependency readiness check until a valid credential is configured.

## 2. Runtime architecture

```text
Browser -> Ingress -> Next.js web :3000 -> embedded Express /api/v1
Mobile / partner clients -> Ingress -> Express API :5000
Browser live tracking -> API /ws/tracking
Web and API -> the same Supabase PostgreSQL database + Supabase Auth
Web and API -> shared persistent proof-photo directory
Database parcel changes -> parcel_event_outbox -> RabbitMQ
Worker -> notification consumer + webhook consumer/retries + outbox relay
Redis -> supporting cache/integration functionality
```

The system is a modular monolith with independently deployed web, API and worker processes. The web HTTP API embeds the backend; it does not simply forward every HTTP request to the standalone API. Consequently **both web and API pods require backend secrets and access to the same database and upload files**. The standalone API also hosts the tracking WebSocket.

Supabase Auth and PostgreSQL are external to the supplied Kubernetes workloads. The removed plain PostgreSQL manifest could not supply Supabase Auth, its `auth` schema, session checks or managed identities. `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_ANON_KEY` must all belong to the same Supabase project.

## 3. Functional areas and acceptance tasks

| Area | Actual implementation / entry points | Acceptance task |
|---|---|---|
| Identity and access | Supabase signup, email confirmation, login, password reset, refresh/logout, active-session checks, role guards | Register and confirm a customer; sign in/out; prove expired/revoked sessions fail; test Google login with provider configured |
| Account approvals | Courier/business applications; staff approval and rejection; admin user directory | Pending accounts remain on approval screen; approved account receives only its permitted role |
| Booking and pricing | Database-backed quotes and bookings; volumetric weight; LKR fees; configurable rates and zones; server recalculates fare | Quote, book, reload history and track the saved parcel; alter rates and verify the next quote changes |
| Tracking and receipts | Safe public tracking projection, authenticated history/detail/receipt and WebSocket updates | Anonymous tracking exposes no private contact fields; private history requires ownership; receipt matches persisted fare |
| Courier operations | Assigned jobs, guarded state changes, photo proof, failed delivery and notes | Reject another courier's update; upload photo; refuse delivered state without proof; retrieve proof with permitted identity |
| Dispatch | Persistent unassigned queue, courier workloads, capacity checked assignment, bulk assignment, rate/zone configuration | Assign a booked parcel; verify courier workload, status history and notification event; reject capacity overflow |
| Merchant portal/API | Merchant approval, API key management, orders/bulk operations and idempotency logic | Approved merchant creates an order with a scoped key; replay the same idempotency key; inspect persisted order |
| Notifications | Persisted inbox/preferences, read state, confirmed publication, deduplication, retries and mock SMS mailbox | Status event reaches intended recipients once; preferences apply; failed broker publication remains recoverable |
| Webhooks | Merchant endpoints, HMAC signing, target restrictions, persisted attempts/retries and replay | Receive and verify signature; force failure; restart worker; observe durable retry and replay |
| Analytics | Staff-only database summaries, delivery volumes and operational reports | Compare dashboard totals with known delivered/failed parcels; deny customer access |
| Support | Exceptions, resolution flows and protected evidence access | Open/resolve an exception; verify staff permissions and private proof ownership |
| Mobile | Expo customer/courier authentication, booking, tracking, tasks, camera proof and notifications | Build/install native client; verify a real camera capture and upload, foreground refresh, logout and network errors |

Code tests cover important parts of these flows. This table is also a live acceptance checklist; its presence does not mean the live/provider/device checks were completed.

### Design targets that must not be mistaken for measured implementation

- Tracking currently polls database change signatures and pushes snapshots through WebSockets. It does not implement the design document's Redis pub/sub GPS gateway. The current socket cap is 500 connections per API process; 10,000 concurrent sessions and sub-100 ms delivery have not been load tested.
- Pricing/address inputs are validated, but a production geocoding/address verification service is not demonstrated. Omitted distance currently defaults to 10 km.
- Native offline action queues, full GPS/geotag/signature capture and line-haul workflows require separate implementation/acceptance evidence beyond the current photo/status flow.
- Notification SMS uses a durable mock mailbox. A mock record is not proof that a real phone received a message. Real email/push delivery needs configured providers and its own acceptance evidence.
- RabbitMQ and Redis here are single-instance persistent workloads, not highly available broker/cache clusters. Their restarts preserve the mounted data, but node/storage failure still requires recovery.
- Database outbox delivery is at least once; notification/webhook consumers must retain event deduplication. Multiple worker replicas can relay the same pending event.
- Rate limiting in several HTTP modules uses per-process memory. The design's shared Redis rate-limit enforcement and its behavior across replicas need a dedicated implementation/load verification step.

## 4. Fixes completed in this review

| Problem | Change |
|---|---|
| Web pods had no backend credentials | Added `swiftdrop-secrets` to the web workload, with explicit web `PORT=3000` |
| Example credentials were automatically applied | Removed example Secret from Kustomize resources; real credentials are created separately |
| Misleading standalone PostgreSQL deployment | Removed it from the deployment and repository; require a Supabase-compatible project |
| Uploaded proof files disappeared on restart or differed between pods | Added shared upload PVC; mounted it in API and web; both upload and private download handlers honor `UPLOAD_DIR` |
| Upload settings were ignored and file validation was loose | Honor `MAX_FILE_SIZE_MB`, anchor extension/MIME checks, return 413 for oversized files, and remove uploaded files if proof persistence is rejected |
| Broker/cache storage was ephemeral | Added persistent volumes, Redis append-only persistence, stable RabbitMQ node identity and recreate updates for single-instance stateful workloads |
| No meaningful dependency readiness | Added `/ready` and `/api/v1/ready` checking Auth configuration and persisted pricing data, with a bounded response and no secret/error leakage |
| Worker health could not be observed | Added private worker health/readiness HTTP endpoint on port 5001; readiness checks both consumers and database connectivity; startup failure exits unsuccessfully |
| Missing workload lifecycle/resource settings | Added startup/readiness/liveness probes, resource requests/limits, graceful shutdown windows and non-root application security contexts |
| HTTPS URLs pointed to an ingress without TLS | Added TLS reference, ingress class, WebSocket timeouts and proof-upload body limit; local overlay explicitly uses HTTP |
| No local/production distinction | Added single-node RWO local overlay and RWX production overlay with API/web autoscaling and disruption budgets |
| Compiled migration runner lacked SQL in server image | Copy canonical migration SQL into the runtime image |
| Dispatch selection caused repeated dashboard fetching | Stabilized fetch dependencies using functional selection updates; abort obsolete zone requests |
| Private image could show previous parcel's proof while loading | Associate object URL with its source path; only render when source matches; revoke old object URLs |
| Existing frontend lint errors and stale price assertion | Repaired asynchronous data callbacks/error types and test the persisted LKR quote contract instead of a legacy hardcoded fee |
| Known Next.js security release was missing | Upgrade Next.js and matching ESLint configuration from 16.4.3 to patched 16.4.6; retain the existing UI architecture |
| Vulnerable production dependency chain | Upgrade bcrypt to 6.0.0 in web/backend, Zod to 4.6.7, and replace the UUID package with Node's `randomUUID`; preserve historical PostgreSQL GUID validation using `z.guid()` |

## 5. Kubernetes files

| Path | Purpose |
|---|---|
| `k8s/base/` | Shared namespace, ConfigMap, web/API/worker Deployments, Services, persistent broker/cache/upload storage and TLS ingress |
| `k8s/base/secrets.example.yaml` | Reference only; not applied by Kustomize |
| `k8s/overlays/local/` | Single-node Docker Desktop/minikube; RWO shared uploads; HTTP local hostnames |
| `k8s/overlays/production/` | RWX upload storage; TLS; API/web CPU HPA with 2–6 replicas and disruption budgets |
| `scripts/validate-k8s.cjs` | Offline render and relationship checks across all three configurations |
| `scripts/deploy-k8s.ps1` | Explicit-context deployment with credential checks, optional Docker Desktop image builds, failure checks and rollout waits |

The offline validator requires installed `web` dependencies (`js-yaml` is available through the existing ESLint dependency tree) and `kubectl`. It validates rendering and resource contracts, not server admission, storage provisioning, image startup or provider connectivity.

## 6. Prerequisites and configuration

Install Node.js 22+ and dependencies with `npm ci --prefix server` and `npm ci --prefix web`. Install/start Docker Desktop with Linux containers. For the local Kubernetes path enable its single-node cluster. Install `kubectl`, an NGINX ingress controller and a default dynamic StorageClass. Production also needs a RWX-capable StorageClass (for example EFS/NFS), metrics-server for HPA, reachable registry images, DNS and a certificate covering both configured hosts.

The deployment does not install the cluster, ingress controller, CSI storage driver or Supabase provider. These are infrastructure prerequisites.

### Private secret environment file

Create `k8s/secrets.env` locally. `.env` files are ignored by Git. Supply real values, without surrounding quotes, and do not include the template angle brackets:

```dotenv
DATABASE_URL=postgresql://<database-user>:<url-encoded-password>@<Supabase-session-pooler>:5432/postgres
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<project-public-key>
RABBITMQ_USER=swiftdrop
RABBITMQ_PASSWORD=<random-password>
RABBITMQ_URL=amqp://swiftdrop:<url-encoded-random-password>@rabbitmq-service:5672
JWT_ACCESS_SECRET=<private-random-secret>
JWT_REFRESH_SECRET=<different-private-random-secret>
WEBHOOK_HMAC_SECRET=<private-random-secret-at-least-32-characters>
```

Optional `DATABASE_SSL_CA` contains the provider CA with literal `\n` separators. Keep the raw RabbitMQ password in `RABBITMQ_PASSWORD`, and URL-encode it only inside `RABBITMQ_URL`. Changing the Kubernetes Secret alone does not rotate an already initialized RabbitMQ account; rotate it through RabbitMQ first and update clients consistently. Secret changes require restarting the application Deployments.

Use the normal PostgreSQL driver for the cluster. The optional development SQL-over-HTTPS bridge does not provide full multi-statement transactions.

### Supabase preparation

Use the same project for Auth and PostgreSQL. Apply canonical SQL from `server/src/database/migrations/` in ascending filename order to a **fresh dedicated** database; for existing databases apply only outstanding files. The migration runner does not maintain an applied-migration ledger. Historical seed migrations contain demonstration records, so review them before initializing a production dataset. Do not replay the whole directory on a populated database.

For a specific outstanding migration, the server image now supports:

```powershell
kubectl --context <target-context> -n swiftdrop exec deployment/swiftdrop-api-deployment -- node dist/database/migrate.js --only <exact-outstanding-file.sql>
```

Prefer an administrative one-off migration process before first rollout if there are no ready API pods yet. Take a database backup before schema upgrades. The application and compiled migration runner have separate connection setup; if provider TLS configuration requires additional handling, use the Supabase SQL editor rather than disabling certificate validation.

Configure Supabase Site URL and allowed callbacks for the actual web origin, `/auth/callback`, `/reset-password`, and native `swiftdrop://auth/callback`. Enable Google and the existing-account creation hook if using that login flow. Enable email confirmation and configure SMTP for real mail delivery. Seed the first admin through the existing `server` tooling with private credentials; do not expose administrator signup publicly.

## 7. Local Kubernetes deployment

All commands below run from the repository root. They deliberately name the target context and never switch your default context.

```powershell
node scripts/validate-k8s.cjs
node scripts/check-worker-health.mjs
kubectl --context docker-desktop get nodes
docker info
powershell -ExecutionPolicy Bypass -File scripts/deploy-k8s.ps1 -Context docker-desktop -Overlay local
```

The last command validates only. After Docker is running, a dedicated Supabase database is prepared and `k8s/secrets.env` contains working values:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/deploy-k8s.ps1 -Context docker-desktop -Overlay local -SecretEnvFile k8s/secrets.env -BuildImages -Apply
```

Add `swiftdrop.local` and `api.swiftdrop.local` to the hosts file using the actual local ingress address. Open `http://swiftdrop.local`. The local overlay is for exactly one node so the web and API can mount the same RWO volume. Do not use that overlay on a multi-node cluster. Rebuilding a reused local image tag requires `kubectl --context docker-desktop -n swiftdrop rollout restart deployment/swiftdrop-api-deployment deployment/swiftdrop-web-deployment deployment/swiftdrop-worker-deployment` so existing pods use the rebuilt images.

For minikube, build/load the images into its runtime explicitly and pass its context; the helper's automatic Docker image build is intentionally restricted to Docker Desktop because a host Docker image is not automatically present in every cluster.

## 8. Production deployment

Use `k8s/overlays/production` as the starting point. Before applying:

1. Build and push server/web images with an immutable release tag. Set both image names/tags in the production Kustomization using its `images` field. Add `imagePullSecrets` if the registry is private.
2. Replace the two example domains consistently in ingress rules/TLS hosts and `APP_URL`, `CORS_ORIGIN`, `TRACKING_WS_URL`. Match Supabase redirect allowlists to the final URLs.
3. Set `storageClassName` on the upload PVC to the installed RWX StorageClass; set suitable RWO storage classes for broker/cache claims if the default is unsuitable. Verify filesystem ownership for application UID/GID 1000.
4. Create `swiftdrop-tls` in namespace `swiftdrop` with the real certificate/key, or configure your certificate controller to manage it. Never commit private keys.
5. Verify database connectivity, migrations, backups and broker account consistency. Ensure metrics-server is available for CPU autoscaling.
6. Render and review the target manifests. Use server-side dry-run against the explicitly selected cluster before applying.

```powershell
kubectl --context <target-context> apply --dry-run=server -k k8s/overlays/production
powershell -ExecutionPolicy Bypass -File scripts/deploy-k8s.ps1 -Context <target-context> -Overlay production -SecretEnvFile k8s/secrets.env -Apply
```

The base `swiftdrop/*:latest` image names are local placeholders, not a claim that published public images exist. Production must replace them with images that were actually built and pushed.

## 9. Health, acceptance and recovery

| Endpoint | Meaning |
|---|---|
| Web `/api/v1/health`, API `/health` | Process serves HTTP; independent of transient broker/database failures |
| Web `/api/v1/ready`, API `/ready` | Auth public configuration exists and the pricing database record is readable; bounded failure returns 503 |
| Worker private `:5001/health` | Worker process is alive and not shutting down |
| Worker private `:5001/ready` | Notification and webhook consumers running and database responds |

Readiness does not perform a full Google login or prove provider delivery. Liveness deliberately does not restart a healthy API merely because PostgreSQL or RabbitMQ is unavailable. The worker's health port is not publicly exposed.

After rollout, capture evidence for all of the following:

- Pods Ready; upload/broker/cache PVCs Bound; no warning events; ingress routes correctly with valid TLS.
- Anonymous login page and health load; private APIs reject unauthenticated access; quote succeeds with persisted LKR rates.
- Dedicated test customer signs in, books, sees history after reload and tracks the same parcel through another API replica.
- Dispatcher assigns; assigned courier updates legal states, uploads a photo, marks delivered; customer retrieves private photo; unrelated user is denied.
- Notification and merchant webhook arrive; a duplicate event does not duplicate intended effects; simulated failure survives worker restart and retries.
- Restart API/web pods and verify photo still loads. Restart RabbitMQ/Redis and verify mounted data is retained. Check storage backup/restore separately.
- Test mobile on a device, provider OAuth/email, certificate renewal and expected workload under realistic load.

Useful diagnostics:

```powershell
kubectl --context <target-context> -n swiftdrop get pods,pvc,svc,ingress,hpa
kubectl --context <target-context> -n swiftdrop get events --sort-by=.lastTimestamp
kubectl --context <target-context> -n swiftdrop logs deployment/swiftdrop-api-deployment --tail=100
kubectl --context <target-context> -n swiftdrop logs deployment/swiftdrop-worker-deployment --tail=100
kubectl --context <target-context> -n swiftdrop describe pod <pod-name>
```

`Pending` PVC: check StorageClass/access mode and provisioner. `ImagePullBackOff`: verify registry image/tag/credentials. `503` readiness with `28P01`: correct database user/password without changing public keys. Worker not ready: inspect broker credentials, consumer reconnect logs and schema. Missing photos: check shared claim/mount/path/ownership and use authenticated proof endpoint. WebSocket failures: verify `/ws/tracking`, `ws`/`wss`, DNS, ingress timeouts and certificate.

For an application rollback use `kubectl --context <target-context> -n swiftdrop rollout undo deployment/<deployment-name>` and wait for readiness. Image rollback does not reverse database migrations. Do not delete PVCs or the namespace as a routine troubleshooting step. Back up Supabase PostgreSQL and proof storage; exercise restore before relying on either.

## 10. Verification commands and evidence

```powershell
npm.cmd run build --prefix server
npm.cmd run test:audit --prefix server -- --exclude-ai
node --test web/tests/auth-session.test.mjs web/tests/notification-helpers.test.mjs web/tests/tracking.test.mjs mobile/tests/*.test.mjs
npm.cmd run lint --prefix web
npm.cmd run build --prefix web
node scripts/validate-k8s.cjs
```

For HTTP regression, first start a production web server in a separate terminal with `npm.cmd run start --prefix web -- -p 3101`, then run `node --test web/tests/same-origin-api.test.mjs`. It requires a configured reachable database and real pricing record. An unavailable database must fail the quote test rather than be counted as a successful booking system.

Measured results and final blockers are recorded in `docs/test-reports/system-verification.json`. Detailed backend tests/coverage are in `system-backend.txt` and `system-backend.json`; Kubernetes offline checks are in `kubernetes-validation.json`. Coverage percentages cover the selected backend files only, not the whole repository.

Final measured checks: 164/164 non-assistant backend tests, 71/71 web/mobile client tests, successful backend and Next.js 16.4.6 production builds, zero web lint errors (18 warnings), successful isolated worker health check and all three Kubernetes render/contract checks. Both production dependency audits report zero vulnerabilities. Live web HTTP checks pass 9/10; the quote check fails because the configured database password is rejected. These outcomes do not establish live cluster readiness or complete provider/device acceptance.

## 11. Remaining release tasks

- Supply a valid PostgreSQL credential for the configured Supabase project and rerun quote/booking/readiness checks. Existing credential fails with `28P01`; no password is copied into this document or reports.
- Start Docker and the intended cluster; build images, provision ingress/storage/secrets and complete live rollouts. No Kubernetes runtime result is claimed from offline validation.
- Complete provider/device/cross-replica/restart/load acceptance above; preserve evidence with dates and deployment image tags.
- Resolve remaining non-blocking frontend lint warnings as maintenance work; layouts and image presentation are intentionally retained.
- Reconcile the design targets listed in section 3 before claiming those capabilities or performance targets in a demo/report.
- Supply actual team contribution names/responsibilities and live demonstration evidence; do not fabricate signed contributions or presentation results.

## References

- [Kubernetes probe behavior](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)
- [Kubernetes persistent volume access modes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)
- [Next.js November 2026 security release](https://nextjs.org/blog/november-2026-security-release)
- [Supabase changelog](https://supabase.com/changelog)
- Existing `README.md` provides native development, Docker Compose and Supabase setup details.
