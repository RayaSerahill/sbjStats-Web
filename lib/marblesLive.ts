import type { Db } from "mongodb";
import {
  MARBLES_STATUS_ACTIVE,
  parseMarblesTimestamp,
  type MarblesGameDoc,
  type MarblesLiveRace,
} from "@/lib/marblesIngest";
import { marblesPlayerKey, syncMarblesGamePlayers } from "@/lib/marblesPlayers";

/**
 * SimpleMarbles live upload.
 *
 * SimpleMarbles fires its RaceEnded event when a race finishes, and the
 * SimpleStats plugin posts the payload as one JSON object, adding
 * `archived_at` (unix seconds, when it saw the race end) and `dealer` (the
 * name of the character logged in, without a world).
 *
 * What a race says: the game it belongs to, its number in that game, the
 * track, who entered with how many marbles, who won, and `pot`, which is
 * what the winner gets (boost included, venue cut already out).
 *
 * What it does not say: when the game started, what a marble cost, how much
 * gil was taken, where anyone but the winner finished, whether the game is a
 * tournament, or who created it. A tournament also only reports its final,
 * with the tournament's winner and prize standing in for the race's.
 *
 * So live races are a stand-in. They are kept on their game, and while the
 * game is still running they supply its race and player counts and its
 * per-player rows, with gil spent unknown and left at zero. Once the archive
 * says the game has finished, or brings the game's detail, the archive's
 * figures replace them (lib/marblesIngest.ts) and later races are only filed.
 */
export type MarblesLiveRacePayload = {
  game_id: string | number;
  race_number: number | string;
  track?: string | null;
  pot?: number | string | null;
  winner?: {
    name?: string | null;
    world?: string | null;
    marble_id?: number | null;
    label?: string | null;
  } | null;
  entries?: Array<{ name?: string | null; world?: string | null; marbles?: number | null }> | null;
  /** Added by the plugin. Unix seconds. */
  archived_at?: string | number | null;
  /** Added by the plugin. */
  dealer?: string | null;
};

export type NormalizedMarblesLiveRace = MarblesLiveRace & { gameId: string };

type Obj = Record<string, unknown>;

function asObject(value: unknown): Obj | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Obj) : undefined;
}

function isNullish(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

function toNumber(value: unknown): number | undefined {
  const num = typeof value === "string" && value.trim() !== "" ? Number(value.trim()) : value;
  return typeof num === "number" && Number.isFinite(num) ? num : undefined;
}

function toAmount(value: unknown): number {
  return Math.max(0, Math.trunc(toNumber(value) ?? 0));
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toRaceNumber(value: unknown): number | undefined {
  const num = toNumber(value);
  return num !== undefined && Number.isInteger(num) && num >= 0 ? num : undefined;
}

/**
 * Loose shape check, like the archive's: a game id and a race number are
 * mandatory, the rest is coerced. A row with `created_at` is an archive row,
 * never a race.
 */
export function isMarblesLiveRacePayload(value: unknown): value is MarblesLiveRacePayload {
  const v = asObject(value);
  if (!v) return false;

  const hasId =
    (typeof v.game_id === "string" && v.game_id.trim().length > 0) ||
    (typeof v.game_id === "number" && Number.isFinite(v.game_id));

  return (
    hasId &&
    isNullish(v.created_at) &&
    toRaceNumber(v.race_number) !== undefined &&
    (isNullish(v.pot) || toNumber(v.pot) !== undefined) &&
    (isNullish(v.winner) || asObject(v.winner) !== undefined) &&
    (isNullish(v.entries) || Array.isArray(v.entries))
  );
}

/** `receivedAt` (unix seconds) dates the race when the plugin did not. */
export function normalizeMarblesLiveRace(value: MarblesLiveRacePayload, receivedAt: number): NormalizedMarblesLiveRace {
  const track = text(value.track);
  const dealer = text(value.dealer);

  const winnerRow = asObject(value.winner);
  const winnerName = text(winnerRow?.name);
  const winnerWorld = text(winnerRow?.world);
  const winnerMarble = toNumber(winnerRow?.marble_id);
  const winnerLabel = text(winnerRow?.label);

  const entries = (Array.isArray(value.entries) ? value.entries : [])
    .map(asObject)
    .filter((entry): entry is Obj => entry !== undefined && text(entry.name) !== "")
    .map((entry) => {
      const world = text(entry.world);
      return { name: text(entry.name), ...(world ? { world } : {}), marbles: toAmount(entry.marbles) };
    });

  return {
    gameId: String(value.game_id).trim(),
    raceNumber: toRaceNumber(value.race_number) ?? 0,
    ...(track ? { track } : {}),
    pot: toAmount(value.pot),
    ...(winnerName
      ? {
          winner: {
            name: winnerName,
            ...(winnerWorld ? { world: winnerWorld } : {}),
            ...(winnerMarble !== undefined ? { marbleId: Math.trunc(winnerMarble) } : {}),
            ...(winnerLabel ? { label: winnerLabel } : {}),
          },
        }
      : {}),
    entries,
    endedAt: parseMarblesTimestamp(value.archived_at) ?? receivedAt,
    ...(dealer ? { dealer } : {}),
  };
}

/**
 * Picks the live races out of an upload's rows. Everything else is handed
 * back untouched for the archive parser, which decides what is a game and
 * what gets skipped.
 */
export function takeMarblesLiveRaces(
  rows: unknown[],
  receivedAt: number
): { races: NormalizedMarblesLiveRace[]; rest: unknown[] } {
  const races: NormalizedMarblesLiveRace[] = [];
  const rest: unknown[] = [];

  for (const row of rows) {
    if (isMarblesLiveRacePayload(row)) races.push(normalizeMarblesLiveRace(row, receivedAt));
    else rest.push(row);
  }

  return { races, rest };
}

/** The game's live races with this one added, in race order. A race sent twice replaces itself. */
export function mergeMarblesLiveRaces(existing: MarblesLiveRace[], race: MarblesLiveRace): MarblesLiveRace[] {
  return [...existing.filter((other) => other.raceNumber !== race.raceNumber), race].sort(
    (a, b) => a.raceNumber - b.raceNumber
  );
}

/**
 * Counts for a game known only from its live races. Races are numbered from
 * one within their game, so the highest number seen also covers the races
 * nobody reported: a tournament's legs, or races run before the plugin loaded.
 */
export function summarizeMarblesLiveRaces(races: MarblesLiveRace[]): { totalRaces: number; totalPlayers: number } {
  const players = new Set<string>();
  let highest = 0;

  for (const race of races) {
    highest = Math.max(highest, race.raceNumber);
    for (const entry of race.entries) players.add(marblesPlayerKey(entry.name, entry.world));
    if (race.winner) players.add(marblesPlayerKey(race.winner.name, race.winner.world));
  }
  players.delete("");

  return { totalRaces: Math.max(races.length, highest), totalPlayers: players.size };
}

/**
 * The live races in the shape of a game detail, as far as they go, so player
 * rows come out of the same code as the archive's (extractMarblesPlayers).
 *
 * Every entry becomes an unplaced result, the winner a first place, and the
 * pot the winner's winnings. In a known tournament the winner is the
 * tournament's, not the race's, so she gets the standings' first place
 * instead of a race win.
 */
export function marblesLiveDetail(races: MarblesLiveRace[], opts: { tournament: boolean }): Obj {
  type PlayerRow = { name: string; world: string; marbles: number; spent: number; winnings: number };
  const players = new Map<string, PlayerRow>();

  const playerFor = (name: string, world: string | undefined) => {
    const key = marblesPlayerKey(name, world);
    if (!key) return undefined;

    let row = players.get(key);
    if (!row) {
      row = { name, world: world ?? "", marbles: 0, spent: 0, winnings: 0 };
      players.set(key, row);
    }
    return row;
  };

  const places: Obj[] = [];
  const detailRaces = races.map((race) => {
    const results: Obj[] = [];

    for (const entry of race.entries) {
      const row = playerFor(entry.name, entry.world);
      if (!row) continue;
      row.marbles += entry.marbles;
      results.push({ name: entry.name, world: entry.world ?? "" });
    }

    if (race.winner) {
      const row = playerFor(race.winner.name, race.winner.world);
      if (row) {
        row.winnings += race.pot;
        const who = { name: race.winner.name, world: race.winner.world ?? "", place: 1 };
        if (opts.tournament) places.push({ ...who, amount: race.pot });
        else results.push({ ...who, marble_id: race.winner.marbleId ?? null });
      }
    }

    return { race_number: race.raceNumber, results };
  });

  return {
    tournament: opts.tournament,
    players: Array.from(players.values()),
    races: detailRaces,
    ...(opts.tournament ? { bracket: { places } } : {}),
  };
}

/**
 * The host of a game first seen live. The plugin sends the character's name
 * only, so the world is borrowed from the dealer's own archived games when
 * they all agree on one. That keeps a host under a single "Name@World" in the
 * marbles settings instead of adding a world-less twin.
 */
async function resolveLiveHost(db: Db, uploaderId: string, dealer: string | undefined) {
  const [name = "", sentWorld = ""] = (dealer ?? "").split("@").map((part) => part.trim());
  if (!name) return {};
  if (sentWorld) return { creatorName: name, creatorWorld: sentWorld };

  const own = await db
    .collection<MarblesGameDoc>("marbles_games")
    .find({ uploaderId, mine: true, creatorName: name }, { projection: { _id: 0, creatorWorld: 1 } })
    .toArray();
  const worlds = new Set(own.map((game) => text(game.creatorWorld)).filter(Boolean));

  return { creatorName: name, ...(worlds.size === 1 ? { creatorWorld: Array.from(worlds)[0] } : {}) };
}

export async function ingestMarblesLiveRaces(opts: {
  db: Db;
  uploaderId: string;
  races: NormalizedMarblesLiveRace[];
  now?: Date;
}) {
  const marblesGames = opts.db.collection<MarblesGameDoc>("marbles_games");
  const now = opts.now ?? new Date();

  let inserted = 0;
  let updated = 0;
  let players = 0;

  // One at a time and in order: a later race of the same game has to see the
  // earlier one already filed.
  for (const { gameId, ...race } of opts.races) {
    const scope = { uploaderId: opts.uploaderId, gameId };
    const [existing] = await marblesGames.find(scope, { projection: { detail: 0 } }).toArray();
    const liveRaces = mergeMarblesLiveRaces(existing?.liveRaces ?? [], race);

    // The archive already has this game's final figures: file the race, change nothing else.
    if (existing && (existing.status !== MARBLES_STATUS_ACTIVE || existing.detailUpdatedAt != null)) {
      await marblesGames.updateOne(scope, { $set: { liveRaces, updatedAt: now } });
      updated += 1;
      continue;
    }

    const summary = summarizeMarblesLiveRaces(liveRaces);
    const startedAt = existing?.startedAt ?? race.endedAt;
    const host = existing ? {} : await resolveLiveHost(opts.db, opts.uploaderId, race.dealer);

    const result = await marblesGames.updateOne(
      scope,
      {
        $set: {
          liveRaces,
          live: true,
          // While a game runs its counts only go up, whichever source is ahead.
          totalRaces: Math.max(Number(existing?.totalRaces) || 0, summary.totalRaces),
          totalPlayers: Math.max(Number(existing?.totalPlayers) || 0, summary.totalPlayers),
          updatedAt: now,
        },
        // Only for a game nobody has uploaded yet. The first race stands in
        // for the start time, and the game is taken to be the uploader's own
        // until the archive says who created it.
        $setOnInsert: {
          ...scope,
          status: MARBLES_STATUS_ACTIVE,
          startedAt,
          totalTaken: 0,
          totalPayouts: 0,
          totalVenueCut: 0,
          totalBoost: 0,
          tournament: false,
          mine: true,
          mineGuessed: true,
          ...host,
          createdAt: now,
        },
      },
      { upsert: true }
    );

    if (result.upsertedCount > 0) inserted += 1;
    else updated += 1;

    const synced = await syncMarblesGamePlayers({
      db: opts.db,
      uploaderId: opts.uploaderId,
      gameId,
      startedAt,
      detail: marblesLiveDetail(liveRaces, { tournament: existing?.tournament === true }),
      now,
    });
    players += synced.players;
  }

  return { ok: true as const, inserted, updated, players, races: opts.races.length };
}
