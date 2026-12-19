# Starting a new product

A product is an app cloned from `apps/web` that reuses the shared packages. You keep one repository, one database cluster and one deploy pipeline, and you add one app per product.

## 1. Scaffold

```bash
pnpm new-saas acme-crm            # optional: --port 3200
pnpm install
```

The tool:

- copies `apps/web` to `apps/acme-crm` without build output,
- renames the package to `@agilesaas/acme-crm` and updates the Dockerfile paths,
- picks the next free dev port from 3200 (or the one you pass),
- sets the site name in `src/lib/site.ts` to "Acme Crm",
- writes `products/acme-crm.env.example` with the new port, `SERVICE_NAME` and database name,
- prints the Terraform and workflow edits for deployment.

Names are lowercase letters, digits and dashes. `web`, `admin` and `mcp-server` are reserved.

## 2. Brand it

- Site identity: `apps/acme-crm/src/lib/site.ts` (name, tagline, description, contact email, social handle).
- Copy and pricing: `apps/acme-crm/src/lib/marketing.ts`. Plans here drive the pricing page, the order route and Product JSON-LD.
- Content: `apps/acme-crm/content/blog` and `content/docs`. Delete the AgileSaaS samples.
- Theme: CSS variables in `packages/ui/src/styles.css`, or override them in the app's own stylesheet to keep other products unchanged.
- Logo and icons: `apps/acme-crm/public`.

## 3. Database

Products share the schema in `packages/db`. Add tables there with `pnpm db:generate`. To isolate a product, give it its own database: set `DATABASE_URL` to a new database name and run `pnpm db:migrate` against it.

## 4. Run it

```bash
cp products/acme-crm.env.example .env
set -a; . ./.env; set +a
docker compose up -d postgres redis
pnpm db:migrate
pnpm --filter @agilesaas/acme-crm dev
```

## 5. Deploy it

Make the edits the scaffolder printed:

1. In `infra/terraform/envs/<env>/main.tf`, add the app to `local.apps` (port, health path, host, listener priority). Use an unused priority, for example 130.
2. Add a `<name>_domain` variable and set it in `terraform.tfvars`.
3. Copy the `svc_web` module block to `svc_acme_crm` and change the name, image, port and host.
4. Add the new service's security group to the allowed lists of the `database` and `redis` modules, and to the `monitoring` services map.
5. Add `{ name: acme-crm, dockerfile: apps/acme-crm/Dockerfile }` to the `build` matrix and its name to the `roll` matrix in `.github/workflows/deploy.yml`.
6. Run `scripts/tf-validate.sh`, then `terraform plan` and `apply` in the environment.
7. Create DNS records pointing the new domain at the ALB (`alb_dns_name` output).

The ECR repository is created by the `for_each` over `local.apps`. The deploy role already allows `agilesaas/*` repositories.

## 6. Document it

Add the product to the README module table and to `docs/status.md`, marking any scaffolded piece honestly.

## Limits

The scaffolder copies the web app only. It does not create a separate admin app, MCP server or Terraform changes for you. Terraform edits stay manual so a human reviews every infrastructure change.
