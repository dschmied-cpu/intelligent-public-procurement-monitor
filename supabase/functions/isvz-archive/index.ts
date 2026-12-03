const OFFICIAL_BASE = "https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/";
const OFFICIAL_ANNUAL_YEARS = new Set(["2025"]);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Range, If-Range, Content-Type",
  "Access-Control-Expose-Headers": "Content-Disposition, Content-Length, Content-Range, Last-Modified, ETag, X-Archive-Name",
  "X-Content-Type-Options": "nosniff"
};

function archiveMonthCandidates() {
  const now = new Date();
  const offset = now.getUTCDate() >= 7 ? 1 : 2;
  const latest = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
  return [0, 1, 2].map(delta => {
    const date = new Date(Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth() - delta, 1));
    return date.getUTCFullYear() + "-" + String(date.getUTCMonth() + 1).padStart(2, "0");
  });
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
  const requestedMonth = requestUrl.searchParams.get("month");
  const requestedAnnualYear = requestUrl.searchParams.get("annualYear");
  if (requestedMonth && requestedAnnualYear) {
    return errorResponse("Choose either a monthly archive or an annual archive, not both.", 400);
  }

  const candidates = archiveMonthCandidates();
  let archives: Array<{ name: string; month?: string }> = candidates.map(month => {
    const [year, monthNumber] = month.split("-");
    return { name: "VZ-" + monthNumber + "-" + year + ".zip", month };
  });

  if (requestedAnnualYear) {
    if (!/^\d{4}$/.test(requestedAnnualYear) || !OFFICIAL_ANNUAL_YEARS.has(requestedAnnualYear)) {
      return errorResponse("Proxy accepts only officially catalogued annual VZ archives.", 400);
    }
    archives = [{ name: "VZ-" + requestedAnnualYear + "_rocni.zip" }];
  } else if (requestedMonth) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) || !candidates.includes(requestedMonth)) {
      return errorResponse("Proxy accepts only the latest three available monthly archives", 400);
    }
    archives = archives.filter(archive => archive.month === requestedMonth);
  }

  const upstreamHeaders = new Headers();
  const incomingRange = req.headers.get("range");
  if (req.method === "HEAD") {
    // The official ISVZ host may stall on HEAD. Probe only one byte with GET,
    // then cancel the body and return metadata as a normal HEAD response.
    upstreamHeaders.set("Range", "bytes=0-0");
  } else if (incomingRange && /^bytes=[0-9]+-[0-9]*$/.test(incomingRange)) {
    upstreamHeaders.set("Range", incomingRange);
  }
  const incomingIfRange = req.headers.get("if-range");
  if (incomingIfRange && incomingIfRange.length <= 256 && !/[\r\n]/.test(incomingIfRange)) {
    upstreamHeaders.set("If-Range", incomingIfRange);
  }

  try {
    let upstream: Response | null = null;
    let selectedArchiveName = "";
    let lastNotFound: Response | null = null;
    for (const archive of archives) {
      const sourceUrl = OFFICIAL_BASE + archive.name;
      const upstreamController = new AbortController();
      let upstreamTimedOut = false;
      const upstreamTimeout = setTimeout(() => {
        upstreamTimedOut = true;
        upstreamController.abort();
      }, 20000);
      let candidate: Response;
      try {
        candidate = await fetch(sourceUrl, {
          method: req.method === "HEAD" ? "GET" : req.method,
          headers: upstreamHeaders,
          signal: upstreamController.signal
        });
      } catch (error) {
        if (upstreamTimedOut) throw new Error("Oficiální ISVZ neodpověděl do 20 sekund.");
        throw error;
      } finally {
        clearTimeout(upstreamTimeout);
      }
      if (candidate.status === 404 && !requestedAnnualYear && !requestedMonth) {
        lastNotFound = candidate;
        continue;
      }
      upstream = candidate;
      selectedArchiveName = archive.name;
      break;
    }
    if (!upstream) {
      return errorResponse(
        "V posledních třech očekávaných měsících nebyl archiv ISVZ nalezen. Zkuste import později nebo použijte oficiální portál.",
        lastNotFound?.status || 404
      );
    }
    if (!upstream.ok && upstream.status !== 206) {
      return errorResponse("Oficiální ISVZ vrátil HTTP " + upstream.status, upstream.status);
    }
    const upstreamType = (upstream.headers.get("content-type") || "").toLowerCase();
    if (!upstreamType.includes("application/zip")) {
      return errorResponse("Oficiální server nevrátil ZIP archiv.", 502);
    }

    const headers = new Headers(CORS);
    headers.set("Content-Type", upstream.headers.get("content-type") || "application/zip");
    headers.set("Content-Disposition", 'attachment; filename="' + selectedArchiveName + '"');
    headers.set("X-Archive-Name", selectedArchiveName);
    headers.set("Cache-Control", upstream.status === 206 ? "no-store" : "public, max-age=3600");
    headers.set("Vary", "Range");
    for (const name of ["content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }

    if (req.method === "HEAD") {
      const contentRange = upstream.headers.get("content-range") || "";
      const totalMatch = /^bytes 0-0\/(\d+)$/.exec(contentRange);
      if (totalMatch) headers.set("Content-Length", totalMatch[1]);
      headers.delete("Content-Range");
      try {
        await upstream.body?.cancel();
      } catch {
        // The metadata response is still valid if the upstream already closed.
      }
      return new Response(null, { status: 200, headers });
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers
    });
  } catch (error) {
    return errorResponse("ISVZ se nepodařilo načíst: " + String(error), 502);
  }
});
