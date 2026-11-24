// Uptime checks and the e2e tests call this to see that the app is running.
export function GET() {
  return Response.json({ ok: true });
}
