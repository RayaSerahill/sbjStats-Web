import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { requireAdminRequest } from "@/lib/auth";
import { ensureGameCollections, getDb } from "@/lib/db";
import { getStatsStyleWithHistory, saveStatsStyle, type StatsStyleChange, type StatsStyleInput } from "@/lib/statsStyle";

export async function GET(req: Request) {
  const gate = await requireAdminRequest(req);
  if (!gate.ok) return gate.res;

  await ensureGameCollections();
  const db = await getDb();
  const state = await getStatsStyleWithHistory(gate.auth.id, db);
  return NextResponse.json({ ok: true, ...state });
}

async function writeStyle(req: Request, method: "PUT" | "PATCH" | "POST") {
  const gate = await requireAdminRequest(req);
  if (!gate.ok) return gate.res;

  let body: StatsStyleInput & { versionId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Expected an object" }, { status: 400 });
  }

  let change: StatsStyleChange;
  if (method === "POST") {
    const { versionId } = body;
    if (typeof versionId !== "string" || !ObjectId.isValid(versionId)) {
      return NextResponse.json({ error: "Invalid style version" }, { status: 400 });
    }
    change = { restoreVersionId: new ObjectId(versionId) };
  } else {
    change = { style: body, merge: method === "PATCH" };
  }

  await ensureGameCollections();
  const db = await getDb();
  const result = await saveStatsStyle(gate.auth.id, change, db);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}

export function PUT(req: Request) {
  return writeStyle(req, "PUT");
}

// The live editor saves one group without resending the remaining fields.
export function PATCH(req: Request) {
  return writeStyle(req, "PATCH");
}

export function POST(req: Request) {
  return writeStyle(req, "POST");
}
