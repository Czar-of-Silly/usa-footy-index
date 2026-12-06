// Keep this legacy endpoint closed while the mailing list is paused.
export function onRequest() {
  return new Response(JSON.stringify({ error: "Newsletter signups are paused." }), {
    status: 503,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
