import { NextResponse } from "next/server";
import { requireUserRequest } from "@/lib/auth";
import { ensureGameCollections, getDb } from "@/lib/db";
import { ingestMarblesGames, parseMarblesUploadBody } from "@/lib/marblesIngest";
import { ingestMarblesLiveRaces, takeMarblesLiveRaces } from "@/lib/marblesLive";

/**
 * SimpleMarbles upload endpoint used by the SimpleStats plugin.
 *
 * Body is the archive array from SimpleMarbles' GetArchiveIPC, one summary
 * row per game, sent in chunks. A row may carry the game's full detail under
 * `detail`, which is stored and turned into per-player results. Unknown fields are ignored; rows that do not look like a
 * marbles game are skipped and counted rather than failing the whole upload.
 *
 * Body can also be a single race, as SimpleMarbles' RaceEnded event reports
 * it the moment it finishes. A race fills in its game until the archive has
 * the game's final figures (see lib/marblesLive.ts).
 *
 * Error bodies stay short because the plugin shows them to the dealer
 * verbatim in a toast.
 */
export async function POST(req: Request) {
  await ensureGameCollections();

  const gate = await requireUserRequest(req);
  if (!gate.ok) return gate.res;

  let body: unknown;

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "Expected an array of marbles games" }, { status: 400 });
  }

  const rows: unknown[] = Array.isArray(body) ? body : [body];
  const { races, rest } = takeMarblesLiveRaces(rows, Math.trunc(Date.now() / 1000));
  const { games, skipped } = parseMarblesUploadBody(rest);

  if (games.length === 0 && races.length === 0) {
    const error = rows.length === 0 ? "Nothing to import" : "No valid marbles games in payload";
    return NextResponse.json({ ok: false, error, skipped }, { status: 400 });
  }

  const db = await getDb();
  const uploaderId = gate.auth.id;

  // Archive rows first, so a race in the same upload lands on a game that
  // already knows whether it has finished.
  const archive = await ingestMarblesGames({ db, uploaderId, games });
  const live = await ingestMarblesLiveRaces({ db, uploaderId, races });

  return NextResponse.json({
    ok: true,
    imported: archive.inserted + live.inserted,
    updated: archive.updated + live.updated,
    players: archive.players + live.players,
    races: live.races,
    skipped,
    count: rows.length,
  });
}
