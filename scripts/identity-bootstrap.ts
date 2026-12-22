/**
 * Establish the initial administrator pair from a trusted operator shell.
 *
 *   npx tsx --env-file-if-exists=.env.local scripts/identity-bootstrap.ts \
 *     --email admin@bank.example --name "Ops Admin" --roles ADMIN
 */
import { parseArgs } from "node:util";

import { closeDb, getDb } from "@/lib/db/client";
import { bootstrapAdministrator, NewUserInput } from "@/lib/identity/admin";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    roles: { type: "string", default: "ADMIN" },
    clients: { type: "string", default: "" },
  },
});

async function main() {
  const tenantId = process.env.CREDIT_DESK_TENANT_ID;
  if (!tenantId) throw new Error("CREDIT_DESK_TENANT_ID is required");
  const input = NewUserInput.parse({
    email: values.email,
    displayName: values.name,
    roles: values.roles!.split(",").filter(Boolean),
    clientIds: values.clients!.split(",").filter(Boolean),
  });
  if (
    input.roles.length !== 1 ||
    input.roles[0] !== "ADMIN" ||
    input.clientIds.length
  )
    throw new Error(
      "Bootstrap only provisions an ADMIN account with no client grants.",
    );
  const result = await bootstrapAdministrator(
    await getDb(),
    tenantId,
    input,
  ).finally(closeDb);
  if (!result.ok) {
    console.error(result.message);
    process.exitCode = 1;
    return;
  }
  console.log(
    JSON.stringify({
      event: "user_provisioned",
      userId: result.userId,
      roles: input.roles,
    }),
  );
}

void main();
