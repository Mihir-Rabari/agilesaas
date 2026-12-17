import { getAuth } from "@/lib/server";

export const dynamic = "force-dynamic";

const handler = (req: Request) => getAuth().handler(req);

export { handler as GET, handler as POST };
