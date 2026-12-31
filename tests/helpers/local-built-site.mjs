import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
export async function localBuiltSite(directory) {
  directory = resolve(directory);
  const worker = (await import(pathToFileURL(resolve(directory, "_worker.js")))).default;
  const files = new Map();
  for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) if (entry.isFile()) { const path = resolve(entry.parentPath, entry.name); files.set(path, await readFile(path)); }
  const mime = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" };
  const server = createServer(async (request, response) => {
    try {
      const init = { method: request.method, headers: request.headers };
      if (!["GET", "HEAD"].includes(request.method)) {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        init.body = Buffer.concat(chunks);
      }
      const incoming = new Request(new URL(request.url, `http://${request.headers.host}`), init);
      const result = await worker.fetch(incoming, { ASSETS: { fetch: asset => {
        const pathname = new URL(asset.url).pathname, file = resolve(directory, "." + (pathname.endsWith("/") ? pathname + "index.html" : pathname));
        const bytes = files.get(file); return bytes ? new Response(bytes, { headers: { "Content-Type": mime[extname(file)] || "application/octet-stream" } }) : new Response(null, { status: 404 });
      } } });
      const bytes = Buffer.from(await result.arrayBuffer()); response.writeHead(result.status, { ...Object.fromEntries(result.headers), "Content-Length": bytes.length }); response.end(bytes);
    } catch { response.writeHead(500).end(); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}
