import { NextRequest } from "next/server";
import { listProviders, removeProvider, score, setEnabled } from "@/lib/providers";

// Lista de proveedores con su estado, para la pantalla de configuracion.

export async function GET() {
  try {
    const providers = await listProviders();
    const now = Date.now();

    const items = providers
      .map((p) => {
        const attempts = p.okCount + p.failCount;

        return {
          ...p,
          attempts,
          successRate: attempts > 0 ? p.okCount / attempts : null,
          score: Math.round(score(p, now)),
        };
      })
      .sort((a, b) => b.score - a.score);

    return Response.json(
      { success: true, items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("providers list error", e);
    return Response.json({ success: false, items: [] }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ success: false, error: "body invalido" }, { status: 400 });
  }

  const name = String(body.name || "").trim();
  if (!name) {
    return Response.json({ success: false, error: "falta name" }, { status: 400 });
  }

  try {
    await setEnabled(name, body.enabled !== false);
    return Response.json({ success: true });
  } catch (e) {
    console.error("providers patch error", e);
    return Response.json({ success: false }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("name");
  if (!name) {
    return Response.json({ success: false, error: "falta name" }, { status: 400 });
  }

  try {
    await removeProvider(name);
    return Response.json({ success: true });
  } catch (e) {
    console.error("providers delete error", e);
    return Response.json({ success: false }, { status: 500 });
  }
}
