import { NextRequest } from "next/server";
import { auth } from "@/auth";

// Only allow valid SQL identifier characters to prevent injection
const SAFE_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.userId) {
    return Response.json({ error: "Unauthorised" }, { status: 401 });
  }

  const refTable = new URL(request.url).searchParams.get("ref_table") ?? "";
  const parts = refTable.split(".");

  if (parts.length !== 2 || !SAFE_IDENT.test(parts[0]) || !SAFE_IDENT.test(parts[1])) {
    return Response.json(
      { error: "Invalid ref_table; expected schema.table_name (e.g. common.invoice_t)" },
      { status: 400 }
    );
  }

  const [tableSchema, tableName] = parts;

  const gqlUrl = process.env.GQL_URL;
  const gqlPwd = process.env.GQL_PWD;

  if (!gqlUrl) {
    return Response.json({ error: "Server configuration error: GQL_URL not set" }, { status: 500 });
  }

  // Derive Hasura v1/query endpoint from the v1/graphql URL.
  // /v1/query run_sql does NOT require a data source name — works on all Hasura versions.
  const runSqlUrl = gqlUrl.replace(/\/v1\/graphql.*$/, "/v1/query");

  try {
    const resp = await fetch(runSqlUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(gqlPwd ? { "x-hasura-admin-secret": gqlPwd } : {}),
      },
      body: JSON.stringify({
        type: "run_sql",
        args: {
          // tableSchema and tableName are validated against SAFE_IDENT above
          sql: `SELECT column_name, data_type
                FROM information_schema.columns
                WHERE table_schema = '${tableSchema}'
                  AND table_name   = '${tableName}'
                ORDER BY ordinal_position`,
          cascade: false,
          read_only: true,
        },
      }),
    });

    type HasuraRunSqlResult = {
      result_type?: string;
      result?: string[][];
      error?: string;
    };

    const data = (await resp.json()) as HasuraRunSqlResult;

    if (!resp.ok || data.result_type !== "TuplesOk" || !data.result) {
      return Response.json({ error: "Failed to query columns", detail: data }, { status: 502 });
    }

    // Hasura returns [["column_name","data_type"], ...rows] — first row is headers
    const [, ...rows] = data.result;
    const columns = rows.map((r) => ({ column_name: r[0], data_type: r[1] }));

    return Response.json({ columns });
  } catch (err: unknown) {
    return Response.json({ error: "Request failed", detail: String(err) }, { status: 500 });
  }
}
