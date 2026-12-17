import { headers } from "next/headers";
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@agilesaas/ui";
import { ConnectForm } from "@/components/connect-form";
import { getIntegrations, getSession } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connections" };

export default async function ConnectionsPage() {
  const provider = getIntegrations();
  const session = await getSession(await headers());
  const connections =
    provider && session ? await provider.listConnections(session.user.id).catch(() => null) : [];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Connections</h1>
      {!provider ? (
        <p className="text-sm text-muted-foreground">
          Set COMPOSIO_API_KEY to let users connect third-party apps.
        </p>
      ) : (
        <>
          <ConnectForm />
          {connections === null ? (
            <p role="alert">Could not load connections.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>App</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {connections.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{c.app}</TableCell>
                    <TableCell>
                      <Badge>{c.status}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </>
      )}
    </div>
  );
}
