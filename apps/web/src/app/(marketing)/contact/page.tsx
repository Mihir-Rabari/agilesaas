import { ContactForm } from "@/components/contact-form";
import { buildMetadata } from "@/lib/seo";

export const metadata = buildMetadata({
  title: "Contact",
  description: "Get in touch with the team.",
  path: "/contact",
});

export default function ContactPage() {
  return (
    <div className="container max-w-xl py-16">
      <h1 className="mb-6 text-4xl font-bold">Contact us</h1>
      <ContactForm />
    </div>
  );
}
