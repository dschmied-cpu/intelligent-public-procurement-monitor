const OFFICIAL_BASE = "https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Range, If-Range, Content-Type",
  "Access-Control-Expose-Headers": "Content-Disposition, Content-Length, Content-Range, Last-Modified, ETag",
  "X-Content-Type-Options": "nosniff"
};

function latestPublishedMonth() {
  const now = new Date();
  const offset = now.getUTCDate() >= 7 ? 1 : 2;
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
  return date.getUTCFullYear() + "-" + String(date.getUTCMonth() + 1).padStart(2, "0");
}

function errorResponse(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "GET" && req.method !== "HEAD") return errorResponse("Method not allowed", 405);

  const requestUrl = new URL(req.url);
  const month = requestUrl.searchParams.get("month") || latestPublishedMonth();
  const parts = month.split("-");
  if (parts.length !== 2 || parts[0].length !== 4 || !/^[0-9]{4}$/.test(parts[0]) ||
      !/^(0[1-9]|1[0-2])$/.test(parts[1])) {
    return errorResponse("Month must use YYYY-MM format", 400);
  }

  const year = Number(parts[0]);
  const monthNumber = Number(parts[1]);
  const now = new Date();
  const requestedDate = new Date(Date.UTC(year, monthNumber - 1, 1));
  const earliestAllowed = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
  const latestAllowed = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  if (requestedDate < earliestAllowed || requestedDate > latestAllowed) {
    return errorResponse("Proxy accepts only the latest three monthly archives", 400);
  }

  const fileName = "VZ-" + parts[1] + "-" + parts[0] + ".zip";
  const sourceUrl = OFFICIAL_BASE + fileName;
  const upstreamHeaders = new Headers();
  const incomingRange = req.headers.get("range");
  if (incomingRange && /^bytes=[0-9]+-[0-9]*$/.test(incomingRange)) {
    upstreamHeaders.set("Range", incomingRange);
  }
  const incomingIfRange = req.headers.get("if-range");
  if (incomingIfRange && incomingIfRange.length <= 256 && !/[\\r\\n]/.test(incomingIfRange)) {
    upstreamHeaders.set("If-Range", incomingIfRange);
  }

  try {
    const upstream = await fetch(sourceUrl, {
      method: req.method,
      headers: upstreamHeaders,
      signal: AbortSignal.timeout(120000)
    });

    if (!upstream.ok && upstream.status !== 206) {
      return errorResponse(
        upstream.status === 404
          ? "Měsíční archiv zatím není zveřejněn. Ověřte dostupný měsíc na oficiálním portálu ISVZ."
          : "Oficiální ISVZ vrátil HTTP " + upstream.status,
        upstream.status
      );
    }
    const upstreamType = (upstream.headers.get("content-type") || "").toLowerCase();
    if (!upstreamType.includes("application/zip")) {
      return errorResponse("Oficiální server nevrátil ZIP archiv.", 502);
    }

    const headers = new Headers(CORS);
    headers.set("Content-Type", upstream.headers.get("content-type") || "application/zip");
    headers.set("Content-Disposition", 'attachment; filename="' + fileName + '"');
    headers.set("Cache-Control", upstream.status === 206 ? "no-store" : "public, max-age=3600");
    headers.set("Vary", "Range");
    for (const name of ["content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }

    return new Response(req.method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers
    });
  } catch (error) {
    return errorResponse("ISVZ se nepodařilo načíst: " + String(error), 502);
  }
});