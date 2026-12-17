export interface Feature {
  title: string;
  description: string;
}

export const features: Feature[] = [
  {
    title: "Authentication",
    description:
      "Email and password, social login, organizations, optional MFA and passkeys, powered by Better Auth.",
  },
  {
    title: "Billing",
    description:
      "Razorpay orders and subscriptions with verified webhooks behind a provider interface.",
  },
  {
    title: "AI agents",
    description:
      "A provider-agnostic agent kit on the Vercel AI SDK with a shared tool registry and streaming chat.",
  },
  {
    title: "Integrations",
    description: "Connect third-party apps for your users through Composio.",
  },
  {
    title: "CRM",
    description: "A built-in, organization-scoped CRM for contacts and deals.",
  },
  {
    title: "Admin console",
    description:
      "A standalone admin app with role guard, IP allowlist and MFA enforcement for operating your product.",
  },
  {
    title: "Security by default",
    description: "CSP and security headers, rate limiting, input sanitization and audit logging.",
  },
  {
    title: "SEO and AEO",
    description:
      "Sitemap, robots, llms.txt, JSON-LD and RSS so search engines and AI answer engines can read you.",
  },
];

export interface Plan {
  id: string;
  name: string;
  description: string;
  /** Price in the smallest currency unit (paise). Authoritative on the server. */
  amountMinor: number;
  currency: "INR";
  interval: "month";
  highlights: string[];
}

export const plans: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    description: "For solo founders validating an idea.",
    amountMinor: 99900,
    currency: "INR",
    interval: "month",
    highlights: ["1 organization", "Core auth and billing", "Community support"],
  },
  {
    id: "growth",
    name: "Growth",
    description: "For teams with paying customers.",
    amountMinor: 299900,
    currency: "INR",
    interval: "month",
    highlights: ["Unlimited organizations", "AI agents and integrations", "Email support"],
  },
  {
    id: "scale",
    name: "Scale",
    description: "For businesses that need control.",
    amountMinor: 999900,
    currency: "INR",
    interval: "month",
    highlights: ["Admin console", "SSO-ready auth", "Priority support"],
  },
];

export function formatPrice(plan: Pick<Plan, "amountMinor" | "currency">): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: plan.currency,
    maximumFractionDigits: 0,
  }).format(plan.amountMinor / 100);
}

export interface Faq {
  question: string;
  answer: string;
}

export const faqs: Faq[] = [
  {
    question: "What is AgileSaaS?",
    answer:
      "AgileSaaS is a TypeScript monorepo framework that gives you authentication, billing, AI agents, a CRM, an admin app and infrastructure code as a starting point for a SaaS product.",
  },
  {
    question: "Which payment provider is supported?",
    answer:
      "Razorpay is built in. Payments sit behind a PaymentProvider interface so another gateway can be added.",
  },
  {
    question: "Can I use my own AI model provider?",
    answer:
      "Yes. The AI package is provider-agnostic and defaults to Amazon Bedrock. Register another provider with registerModelProvider.",
  },
  {
    question: "Is the admin app part of the public site?",
    answer:
      "No. The admin app is a separate Next.js application with its own authentication, deployment and domain.",
  },
];
