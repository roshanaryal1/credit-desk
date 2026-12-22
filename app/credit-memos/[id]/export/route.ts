import { eq } from "drizzle-orm";

import {
  contentDigest,
  isRouterRequest,
  recordExport,
  routerRequestResponse,
} from "@/lib/audit/export";
import { draftMemoFromSyntheticClient } from "@/lib/credit/memo-demo";
import { clientEvidenceRequirements } from "@/lib/credit/evidence-checklist";
import { DEMO_TODAY } from "@/lib/demo";
import { renderSyntheticMemoMarkdown } from "@/lib/credit/memo-export";
import { getDb } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { fundsInUseByClient } from "@/lib/queries/book";
import { currentAnalyst } from "@/lib/session";

export async function GET(
  request: Request,
  { params }: RouteContext<"/credit-memos/[id]/export">,
) {
  if (isRouterRequest(request)) return routerRequestResponse();
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    return new Response("Not found", { status: 404 });
  }
  const analyst = await currentAnalyst();
  if (!analyst) return new Response("Sign in required", { status: 401 });
  const db = await getDb();
  const [client] = await db
    .select()
    .from(t.clients)
    .where(eq(t.clients.id, id))
    .limit(1);
  if (!client) return new Response("Not found", { status: 404 });
  const funds = await fundsInUseByClient();
  const memo = draftMemoFromSyntheticClient({
    id,
    name: client.name,
    facilityLimitCents: client.facilityLimitCents,
    fundsInUseCents: funds.get(id) ?? 0,
  });
  const checklist = await clientEvidenceRequirements(db, id, DEMO_TODAY);
  const markdown = renderSyntheticMemoMarkdown(memo, checklist);
  const digest = contentDigest(markdown);
  await recordExport(
    db,
    analyst,
    { kind: "credit_memo", asOf: DEMO_TODAY, clientId: id },
    digest,
  );
  return new Response(markdown, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="credit-memo-' + id + '-DRAFT.md"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Memo-Digest": digest,
    },
  });
}
