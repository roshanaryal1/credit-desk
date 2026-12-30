import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Loading, PageHeader } from "@/components/page";
import { money, bpsToPercent } from "@/lib/format";
import { listClients } from "@/lib/queries/book";

export const metadata = { title: "Client relationships" };

export default function ClientsPage() {
  return (
    <>
      <PageHeader
        title="Clients"
        description="Open a client to trace exposure, ageing and source records."
      />
      <Suspense fallback={<Loading label="Loading clients..." />}>
        <ClientDirectory />
      </Suspense>
    </>
  );
}

async function ClientDirectory() {
  await connection();
  const clients = await listClients();
  return (
    <section aria-label="Client directory" className="surface overflow-x-auto">
      {clients.length === 0 ? (
        <p className="text-muted-foreground p-8 text-sm">No client records.</p>
      ) : (
        <table className="w-full min-w-[640px] text-sm">
          <caption className="sr-only">
            Client relationships and facility exposure
          </caption>
          <thead className="text-muted-foreground border-b text-left text-xs">
            <tr>
              <th scope="col" className="px-5 py-4 font-medium">
                Client
              </th>
              <th scope="col" className="px-5 py-4 text-right font-medium">
                Facility
              </th>
              <th scope="col" className="px-5 py-4 text-right font-medium">
                Funds in use
              </th>
              <th scope="col" className="px-5 py-4 text-right font-medium">
                Advance rate
              </th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {clients.map((c) => (
              <tr key={c.id} className="hover:bg-muted/60 relative">
                <td className="px-5 py-4">
                  <Link
                    className="focus-visible:after:ring-ring font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset"
                    href={`/clients/${encodeURIComponent(c.id)}`}
                  >
                    {c.name}
                  </Link>
                  <p className="text-muted-foreground mt-1 text-xs capitalize">
                    {c.industry}
                  </p>
                </td>
                <td className="num px-5 py-4 text-right">
                  {money(c.facilityLimitCents)}
                </td>
                <td className="num px-5 py-4 text-right">
                  {money(c.fundsInUseCents)}
                </td>
                <td className="num px-5 py-4 text-right">
                  {bpsToPercent(c.advanceRateBps)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
