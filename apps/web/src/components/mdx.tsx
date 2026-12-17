import { MDXRemote } from "next-mdx-remote/rsc";

/** Renders trusted, repo-controlled MDX from /content. Do not pass user input here. */
export function Mdx({ source }: { source: string }) {
  return (
    <div className="prose-content space-y-4 leading-7 [&_a]:text-primary [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h2]:mt-8 [&_h2]:text-2xl [&_h2]:font-semibold [&_li]:ml-6 [&_ol]:list-decimal [&_ul]:list-disc">
      <MDXRemote source={source} />
    </div>
  );
}
