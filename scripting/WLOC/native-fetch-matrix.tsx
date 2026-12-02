import { fetch, Script } from "scripting";

type Result = { host: string; status?: number; ok?: boolean; finalUrl?: string; error?: string };

async function run(): Promise<Result[]> {
  const targets = [
    { host: "gs-loc.apple.com", url: "https://gs-loc.apple.com/wloc-settings/save?action=query" },
    { host: "gs-loc-cn.apple.com", url: "https://gs-loc-cn.apple.com/wloc-settings/save?action=query" },
    { host: "www.apple.com", url: "https://www.apple.com/" },
    { host: "example.com", url: "https://example.com/" },
  ];
  const results: Result[] = [];
  for (const target of targets) {
    try {
      const response = await fetch(target.url, {
        method: "GET",
        timeout: 15,
        headers: { "Cache-Control": "no-cache, no-store", Pragma: "no-cache" },
        handleRedirect: async () => null,
        debugLabel: `WLOC TLS matrix ${target.host}`,
      });
      // Deliberately do not read the response body; the query endpoint can contain saved coordinates.
      results.push({ host: target.host, status: response.status, ok: response.ok, finalUrl: response.url });
    } catch (error) {
      results.push({ host: target.host, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
    }
  }
  return results;
}

run().then(result => Script.exit(result)).catch(error => Script.exit({ fatal: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }));
