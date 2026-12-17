import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";

const NAME_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;
const SKIP = new Set([
  "node_modules",
  ".next",
  ".turbo",
  "next-env.d.ts",
  "tsconfig.tsbuildinfo",
  "coverage",
]);
const TEXT_FILES = /\.(json|mjs|ts|tsx|md|mdx|css|txt|yml|yaml)$|Dockerfile$/;

export function toTitle(name) {
  return name
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

function walk(dir, visit) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, visit);
    else visit(full);
  }
}

/** First free dev port at or above 3200, skipping ports used by existing apps. */
function nextPort(root) {
  const used = new Set([3000, 3001, 3100]);
  const appsDir = join(root, "apps");
  for (const app of readdirSync(appsDir)) {
    const pkg = join(appsDir, app, "package.json");
    if (!existsSync(pkg)) continue;
    for (const m of readFileSync(pkg, "utf8").matchAll(/--port (\d+)/g)) used.add(Number(m[1]));
  }
  let port = 3200;
  while (used.has(port)) port += 1;
  return port;
}

/**
 * Clone apps/web into apps/<name> as a new product and write products/<name>.env.example.
 * Shared packages stay shared. Returns the created paths and the Terraform edits to make.
 */
export function createSaas({ root, name, port }) {
  if (!NAME_PATTERN.test(name)) {
    throw new Error(
      "Name must be lowercase letters, digits and dashes, start with a letter, 2 to 31 chars.",
    );
  }
  if (["web", "admin", "mcp-server"].includes(name)) throw new Error(`"${name}" is reserved.`);
  const source = join(root, "apps", "web");
  const target = join(root, "apps", name);
  if (!existsSync(source)) throw new Error(`Template app not found at ${source}`);
  if (existsSync(target)) throw new Error(`apps/${name} already exists.`);

  const chosenPort = port ?? nextPort(root);
  const title = toTitle(name);
  const tfName = name.replace(/-/g, "_");

  cpSync(source, target, { recursive: true, filter: (src) => !SKIP.has(basename(src)) });

  const replacements = [
    [/@agilesaas\/web/g, `@agilesaas/${name}`],
    [/apps\/web/g, `apps/${name}`],
    [/--port 3000/g, `--port ${chosenPort}`],
    [/PORT=3000/g, `PORT=${chosenPort}`],
    [/EXPOSE 3000/g, `EXPOSE ${chosenPort}`],
    [/127\.0\.0\.1:3000/g, `127.0.0.1:${chosenPort}`],
    [/localhost:3000/g, `localhost:${chosenPort}`],
  ];
  walk(target, (file) => {
    if (!TEXT_FILES.test(file)) return;
    const before = readFileSync(file, "utf8");
    let text = before;
    for (const [from, to] of replacements) text = text.replace(from, to);
    if (file.endsWith(join("src", "lib", "site.ts"))) {
      text = text
        .replace(/name: "AgileSaaS"/, `name: "${title}"`)
        .replace(/@agilesaas"/, `@${name.replace(/-/g, "")}"`);
    }
    if (text !== before) writeFileSync(file, text);
  });

  const productsDir = join(root, "products");
  mkdirSync(productsDir, { recursive: true });
  const envFile = join(productsDir, `${name}.env.example`);
  const baseEnv = readFileSync(join(root, ".env.example"), "utf8")
    .replace(/localhost:3000/g, `localhost:${chosenPort}`)
    .replace(/^SERVICE_NAME=.*$/m, `SERVICE_NAME=${name}`)
    .replace(/\/agilesaas$/m, `/${tfName}`);
  writeFileSync(envFile, `# Environment for ${title}. Copy to .env for this product.\n${baseEnv}`);

  const terraform = [
    "infra/terraform/envs/<env>/main.tf:",
    `  1. Add to local.apps: ${tfName} = { port = ${chosenPort}, health_path = "/api/health", host = var.${tfName}_domain, priority = 130 }`,
    `  2. Add variable "${tfName}_domain" in variables.tf and a value in terraform.tfvars.`,
    `  3. Copy module "svc_web" to module "svc_${tfName}". Change name, image (module.ecr["${tfName}"]), port and host.`,
    "  4. Add its security group to the database and redis allowed_security_group_ids.",
    `  5. Add { name: ${name}, dockerfile: apps/${name}/Dockerfile } to the matrix in .github/workflows/deploy.yml.`,
  ].join("\n");

  return { appDir: target, envFile, port: chosenPort, terraform };
}
