#!/usr/bin/env node
// Read-only helper for the RC6.20 -> RC6.19 rollback path.
// Prints the current authoritative invite list in the exact format that
// ACCOUNT_PILOT_EMAILS expects. It never prints credentials.
import pg from "pg";

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("SUPABASE_DB_URL is required.");
  process.exit(2);
}

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
try {
  await client.connect();
  const result = await client.query("select email from fp_account.invited_emails order by created_at, email");
  const emails = result.rows.map((row) => row.email);
  console.error(`# ${emails.length} invited emails at ${new Date().toISOString()}`);
  console.log(emails.join(","));
} finally {
  await client.end();
}
