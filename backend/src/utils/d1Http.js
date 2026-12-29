const D1_API_BASE = "https://api.cloudflare.com/client/v4";
const DEFAULT_TIMEOUT_MS = 10000;

function normalizeParams(params) {
  return params.map((p) => (p === undefined ? null : p));
}

/**
 * Lightweight Cloudflare D1 HTTP REST adapter matching the Worker D1 binding API.
 * Lets server.node.js persist all data directly to remote D1 instead of local SQLite.
 */
export function createD1HttpClient({
  accountId,
  databaseId,
  apiToken,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  if (!accountId || !databaseId || !apiToken) {
    throw new Error(
      "CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, and CLOUDFLARE_API_TOKEN are required for D1 mode"
    );
  }

  const endpoint = `${D1_API_BASE}/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;

  async function executeQuery(sql, params = []) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(
        params.length > 0 ? { sql, params } : { sql }
      ),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      const detail =
        json?.errors?.map((e) => e?.message).filter(Boolean).join("; ") ||
        `HTTP ${res.status}`;
      throw new Error(`D1_HTTP_ERROR: ${detail}`);
    }

    const firstResult = Array.isArray(json.result) ? json.result[0] : json.result;
    if (!firstResult || firstResult.success === false) {
      throw new Error("D1_HTTP_ERROR: Query execution failed");
    }

    return {
      success: true,
      results: Array.isArray(firstResult.results) ? firstResult.results : [],
      meta: firstResult.meta || {},
    };
  }

  function createBoundStatement(sql, params) {
    const bound = normalizeParams(params);
    return {
      _sql: sql,
      _bound: bound,
      bind(...nextParams) {
        return createBoundStatement(sql, nextParams);
      },
      async first(colName) {
        const res = await executeQuery(sql, bound);
        const row = res.results[0] ?? null;
        if (row && colName) return row[colName] ?? null;
        return row;
      },
      async all() {
        return await executeQuery(sql, bound);
      },
      async run() {
        return await executeQuery(sql, bound);
      },
    };
  }

  return {
    prepare(sql) {
      return createBoundStatement(sql, []);
    },
    // Note: D1 REST /query accepts one parameterized statement per HTTP request.
    async batch(statements) {
      const results = [];
      for (const s of statements) {
        results.push(await executeQuery(s._sql, s._bound));
      }
      return results;
    },
    async exec(sql) {
      return await executeQuery(sql, []);
    },
  };
}
