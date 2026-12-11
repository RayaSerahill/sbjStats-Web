import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ingestMarblesGames, parseMarblesUploadBody } from "@/lib/marblesIngest";
import {
  ingestMarblesLiveRaces,
  isMarblesLiveRacePayload,
  marblesLiveDetail,
  mergeMarblesLiveRaces,
  normalizeMarblesLiveRace,
  summarizeMarblesLiveRaces,
  takeMarblesLiveRaces,
} from "@/lib/marblesLive";
import { extractMarblesPlayers } from "@/lib/marblesPlayers";
import { calculateMarblesStats, type MarblesStatsGameRow } from "@/lib/marblesStats";
import { FakeDb } from "@/tests/helpers/fakeDb";

const tournamentDetail = JSON.parse(
  readFileSync(new URL("./fixtures/marblesTournamentDetail.json", import.meta.url), "utf8")
);

const RACE_ENDED_AT = 1795000000;
const RECEIVED_AT = 1795000999;

// What SimpleMarbles' RaceEnded serializes (IPCManager.EmitRaceEnded), plus
// the two fields the SimpleStats plugin adds before posting.
const race = (overrides: Record<string, unknown> = {}) => ({
  game_id: "a46498",
  race_number: 1,
  track: "Show and sweet",
  pot: 9000,
  winner: { name: "Asuna", world: "", marble_id: 2, label: "Asuna" },
  entries: [
    { name: "Asuna", world: "", marbles: 2 },
    { name: "Lilly", world: "", marbles: 1 },
    { name: "Raya' Serahill", world: "Alpha", marbles: 1 },
  ],
  archived_at: RACE_ENDED_AT,
  dealer: "Raya' Serahill",
  ...overrides,
});

// The archive's row for the same game, while it runs and once it is over.
const runningRow = {
  game_id: "a46498",
  theme: "Espi",
  created_at: "2026-11-18T18:00:07.572105",
  final_status: "active",
  total_races: 0,
  total_players: 0,
  total_taken: 0,
  total_payouts: 0,
  total_venue_cut: 0,
  total_boost: 0,
  tournament: false,
  tournament_format: null,
  creator_name: "Raya' Serahill",
  creator_world: "Alpha",
  mine: true,
  track_theme_name: "Espi",
  ended_at: null,
};

const finishedRow = {
  ...runningRow,
  final_status: "completed",
  ended_at: "2026-11-18T18:30:00",
  total_races: 2,
  total_players: 3,
  total_taken: 8000,
  total_payouts: 7000,
};

// The finished game's detail, with the places and prices a live race never has.
const finishedDetail = {
  game_id: "a46498",
  tournament: false,
  players: [
    { name: "Asuna", world: "", marbles: 3, spent: 3000, winnings: 9000 },
    { name: "Lilly", world: "", marbles: 2, spent: 2000, winnings: 0 },
    { name: "Raya' Serahill", world: "Alpha", marbles: 1, spent: 1000, winnings: 0 },
  ],
  races: [
    {
      race_number: 1,
      results: [
        { place: 1, name: "Asuna", world: "", marble_id: 2 },
        { place: 2, name: "Lilly", world: "", marble_id: 1 },
        { place: 3, name: "Raya' Serahill", world: "Alpha", marble_id: 0 },
      ],
    },
  ],
};

const START = Math.trunc(Date.UTC(2026, 10, 18, 18, 0, 7) / 1000);

describe("marbles live race parsing", () => {
  it("recognises the plugin's RaceEnded upload", () => {
    assert.equal(isMarblesLiveRacePayload(race()), true);
    // SimpleMarbles sends these as they come: no winner, no track, nobody entered.
    assert.equal(isMarblesLiveRacePayload(race({ winner: null, track: null, entries: [] })), true);
    // Before the plugin adds its own fields.
    assert.equal(isMarblesLiveRacePayload({ game_id: "a46498", race_number: 3 }), true);
  });

  it("leaves archive rows and junk alone", () => {
    assert.equal(isMarblesLiveRacePayload(runningRow), false);
    assert.equal(isMarblesLiveRacePayload({ ...race(), created_at: "2026-11-18T18:00:07" }), false);
    assert.equal(isMarblesLiveRacePayload(race({ game_id: "" })), false);
    assert.equal(isMarblesLiveRacePayload(race({ race_number: undefined })), false);
    assert.equal(isMarblesLiveRacePayload(race({ race_number: "soon" })), false);
    assert.equal(isMarblesLiveRacePayload(race({ race_number: -1 })), false);
    assert.equal(isMarblesLiveRacePayload(race({ pot: "lots" })), false);
    assert.equal(isMarblesLiveRacePayload(race({ winner: "Asuna" })), false);
    assert.equal(isMarblesLiveRacePayload(race({ entries: "everyone" })), false);
    assert.equal(isMarblesLiveRacePayload(null), false);
    assert.equal(isMarblesLiveRacePayload([race()]), false);
  });

  it("normalizes a race, leaving absent optionals out instead of null or empty", () => {
    assert.deepEqual(normalizeMarblesLiveRace(race() as any, RECEIVED_AT), {
      gameId: "a46498",
      raceNumber: 1,
      track: "Show and sweet",
      pot: 9000,
      winner: { name: "Asuna", marbleId: 2, label: "Asuna" },
      entries: [
        { name: "Asuna", marbles: 2 },
        { name: "Lilly", marbles: 1 },
        { name: "Raya' Serahill", world: "Alpha", marbles: 1 },
      ],
      endedAt: RACE_ENDED_AT,
      dealer: "Raya' Serahill",
    });

    assert.deepEqual(
      normalizeMarblesLiveRace(
        { game_id: 77, race_number: "2", winner: null, entries: [{ name: " ", marbles: 4 }, null as any] },
        RECEIVED_AT
      ),
      { gameId: "77", raceNumber: 2, pot: 0, entries: [], endedAt: RECEIVED_AT }
    );
  });

  it("keeps a timestamp of the plugin's over the time of arrival", () => {
    const sent = normalizeMarblesLiveRace(race({ archived_at: "2026-11-18T18:10:00" }) as any, RECEIVED_AT);
    assert.equal(sent.endedAt, Date.UTC(2026, 10, 18, 18, 10, 0) / 1000);
  });

  it("splits an upload into races and whatever is left for the archive parser", () => {
    const { races, rest } = takeMarblesLiveRaces([runningRow, race(), { nonsense: true }, race({ race_number: 2 })], RECEIVED_AT);
    assert.deepEqual(races.map((r) => r.raceNumber), [1, 2]);
    assert.deepEqual(rest, [runningRow, { nonsense: true }]);

    const parsed = parseMarblesUploadBody(rest);
    assert.equal(parsed.games.length, 1);
    assert.equal(parsed.skipped, 1);
  });
});

describe("marbles live race figures", () => {
  const normalized = (overrides: Record<string, unknown> = {}) => {
    const { gameId: _gameId, ...stored } = normalizeMarblesLiveRace(race(overrides) as any, RECEIVED_AT);
    return stored;
  };

  it("a race sent twice replaces itself, and races stay in order", () => {
    const second = normalized({ race_number: 2 });
    const first = normalized();
    const again = normalized({ pot: 1 });

    const merged = mergeMarblesLiveRaces(mergeMarblesLiveRaces([second], first), again);
    assert.deepEqual(merged.map((r) => [r.raceNumber, r.pot]), [[1, 1], [2, 9000]]);
  });

  it("counts distinct players, and races by the highest number seen", () => {
    assert.deepEqual(summarizeMarblesLiveRaces([]), { totalRaces: 0, totalPlayers: 0 });
    assert.deepEqual(summarizeMarblesLiveRaces([normalized(), normalized({ race_number: 2 })]), {
      totalRaces: 2,
      totalPlayers: 3,
    });
    // A tournament only reports its final: the two legs before it still happened.
    assert.deepEqual(summarizeMarblesLiveRaces([normalized({ race_number: 3 })]), { totalRaces: 3, totalPlayers: 3 });
    // A winner SimpleMarbles named without listing any entries is still a player.
    assert.deepEqual(summarizeMarblesLiveRaces([normalized({ entries: [] })]), { totalRaces: 1, totalPlayers: 1 });
  });

  it("gives the winner the race and the pot, and everyone their marbles", () => {
    const players = extractMarblesPlayers(
      marblesLiveDetail([normalized(), normalized({ race_number: 2, pot: 500, winner: { name: "Lilly", world: "" } })], {
        tournament: false,
      })
    );
    const by = (name: string) => players.find((p) => p.playerName === name)!;

    assert.equal(players.length, 3);
    assert.deepEqual(
      [by("Asuna").marbles, by("Asuna").racesEntered, by("Asuna").racesWon, by("Asuna").winnings, by("Asuna").bestPlace],
      [4, 2, 1, 9000, 1]
    );
    assert.deepEqual([by("Lilly").racesWon, by("Lilly").winnings], [1, 500]);
    assert.deepEqual([by("Raya' Serahill").racesEntered, by("Raya' Serahill").racesWon], [2, 0]);
    assert.equal(by("Raya' Serahill").playerWorld, "Alpha");
    // What a marble cost is not in a race.
    assert.equal(by("Asuna").spent, 0);
    assert.equal(by("Asuna").tournament, false);
  });

  it("in a known tournament the winner takes the tournament, not a race", () => {
    const [asuna] = extractMarblesPlayers(marblesLiveDetail([normalized({ race_number: 3 })], { tournament: true })).filter(
      (p) => p.playerName === "Asuna"
    );
    assert.equal(asuna.tournament, true);
    assert.equal(asuna.tournamentPlace, 1);
    assert.equal(asuna.winnings, 9000);
    assert.equal(asuna.racesWon, 0);
    assert.equal(asuna.racesEntered, 1);
  });

  it("a race nobody won pays nobody", () => {
    const players = extractMarblesPlayers(marblesLiveDetail([normalized({ winner: null })], { tournament: false }));
    assert.equal(players.length, 3);
    assert.equal(players.reduce((sum, p) => sum + p.winnings + p.racesWon, 0), 0);
  });
});

describe("ingestMarblesLiveRaces (local, fake db)", () => {
  // Strict: an update naming one field under two operators fails here as it would in MongoDB.
  const newDb = () => new FakeDb({ strict: true });
  const live = (db: FakeDb, body: unknown, uploaderId = "u") =>
    ingestMarblesLiveRaces({
      db: db as any,
      uploaderId,
      races: takeMarblesLiveRaces(Array.isArray(body) ? body : [body], RECEIVED_AT).races,
    });
  const archive = (db: FakeDb, body: unknown, uploaderId = "u") =>
    ingestMarblesGames({ db: db as any, uploaderId, games: parseMarblesUploadBody(body).games });
  const game = (db: FakeDb, gameId = "a46498") => db.col("marbles_games").docs.find((d) => d.gameId === gameId)!;
  const player = (db: FakeDb, key: string) => db.col("marbles_players").docs.find((d) => d.playerKey === key)!;

  it("a first race opens its game as running, live and the uploader's own", async () => {
    const db = newDb();
    const result = await live(db, race());
    assert.deepEqual(result, { ok: true, inserted: 1, updated: 0, players: 3, races: 1 });

    const doc = game(db);
    assert.equal(doc.uploaderId, "u");
    assert.equal(doc.status, "active");
    assert.equal(doc.live, true);
    assert.equal(doc.mine, true);
    assert.equal(doc.mineGuessed, true);
    assert.equal(doc.startedAt, RACE_ENDED_AT);
    assert.equal(doc.creatorName, "Raya' Serahill");
    assert.equal("creatorWorld" in doc, false);
    assert.deepEqual([doc.totalRaces, doc.totalPlayers, doc.totalTaken, doc.totalPayouts], [1, 3, 0, 0]);
    assert.equal(doc.tournament, false);
    assert.equal(doc.liveRaces.length, 1);
    assert.equal("gameId" in doc.liveRaces[0], false);
    assert.ok(doc.createdAt instanceof Date);

    assert.equal(db.col("marbles_players").docs.length, 3);
    assert.deepEqual([player(db, "asuna@").winnings, player(db, "asuna@").racesWon], [9000, 1]);
    assert.equal(player(db, "asuna@").startedAt, RACE_ENDED_AT);
  });

  it("later races add up on the same game", async () => {
    const db = newDb();
    await live(db, race());
    const result = await live(
      db,
      race({
        race_number: 2,
        pot: 4000,
        archived_at: RACE_ENDED_AT + 300,
        winner: { name: "Mira", world: "Omega", marble_id: 0, label: "Mira" },
        entries: [
          { name: "Asuna", world: "", marbles: 1 },
          { name: "Mira", world: "Omega", marbles: 1 },
        ],
      })
    );
    assert.deepEqual(result, { ok: true, inserted: 0, updated: 1, players: 4, races: 1 });

    const doc = game(db);
    assert.equal(db.col("marbles_games").docs.length, 1);
    assert.deepEqual([doc.totalRaces, doc.totalPlayers, doc.liveRaces.length], [2, 4, 2]);
    // The game started with its first race, not its latest.
    assert.equal(doc.startedAt, RACE_ENDED_AT);
    assert.deepEqual([player(db, "asuna@").racesEntered, player(db, "asuna@").marbles], [2, 3]);
    assert.deepEqual([player(db, "mira@omega").racesWon, player(db, "mira@omega").winnings], [1, 4000]);
  });

  it("the same race sent again changes nothing", async () => {
    const db = newDb();
    await live(db, race());
    await live(db, race());

    assert.equal(db.col("marbles_games").docs.length, 1);
    assert.deepEqual([game(db).totalRaces, game(db).liveRaces.length], [1, 1]);
    assert.equal(db.col("marbles_players").docs.length, 3);
    assert.deepEqual([player(db, "asuna@").winnings, player(db, "asuna@").racesWon, player(db, "asuna@").marbles], [9000, 1, 2]);
  });

  it("several races in one upload are filed in order", async () => {
    const db = newDb();
    const result = await live(db, [race({ race_number: 2 }), race()]);
    assert.deepEqual([result.inserted, result.updated, result.races], [1, 1, 2]);
    assert.deepEqual(game(db).liveRaces.map((r: any) => r.raceNumber), [1, 2]);
  });

  it("keeps the same game separate per uploader", async () => {
    const db = newDb();
    await live(db, race(), "u");
    await live(db, race(), "other");
    assert.equal(db.col("marbles_games").docs.length, 2);
    assert.equal(db.col("marbles_players").docs.length, 6);
  });

  it("borrows the host's world from her archived games when they agree on one", async () => {
    const db = newDb();
    await archive(db, [{ ...finishedRow, game_id: "older1" }]);
    await live(db, race());
    assert.equal(game(db).creatorWorld, "Alpha");

    // Same name on two worlds: no telling which one is hosting tonight.
    await archive(db, [{ ...finishedRow, game_id: "older2", creator_world: "Lich" }]);
    await live(db, race({ game_id: "next1" }));
    assert.equal("creatorWorld" in game(db, "next1"), false);
  });

  it("counts towards the stats while the game is still running", async () => {
    const db = newDb();
    await live(db, race());

    const stats = calculateMarblesStats(
      db.col("marbles_games").docs as MarblesStatsGameRow[],
      db.col("marbles_players").docs as any
    );
    assert.deepEqual([stats.totals.games, stats.totals.races, stats.totals.won, stats.totals.uniquePlayers], [1, 1, 9000, 3]);
    assert.equal(stats.players[0].playerName, "Asuna");
  });

  it("an archive snapshot taken mid-game keeps what the races added up", async () => {
    const db = newDb();
    await live(db, race());
    await archive(db, [runningRow]);

    const doc = game(db);
    assert.equal(db.col("marbles_games").docs.length, 1);
    assert.deepEqual([doc.status, doc.live, doc.totalRaces, doc.totalPlayers], ["active", true, 1, 3]);
    // The archive does know when the game really started, and where its host lives.
    assert.equal(doc.startedAt, START);
    assert.equal(doc.creatorWorld, "Alpha");
    assert.equal(db.col("marbles_players").docs.length, 3);

    // The next race carries on from there, with the real start time.
    await live(db, race({ race_number: 2 }));
    assert.deepEqual([game(db).totalRaces, game(db).startedAt], [2, START]);
    assert.equal(player(db, "asuna@").startedAt, START);
  });

  it("a running game the archive listed first is filled in by its races", async () => {
    const db = newDb();
    await archive(db, [runningRow]);
    const result = await live(db, race());
    assert.deepEqual([result.inserted, result.updated], [0, 1]);

    const doc = game(db);
    assert.deepEqual([doc.live, doc.totalRaces, doc.totalPlayers, doc.startedAt], [true, 1, 3, START]);
    assert.equal(doc.creatorWorld, "Alpha");
    assert.equal("mineGuessed" in doc, false);
  });

  it("the finished game's archive replaces the live figures", async () => {
    const db = newDb();
    await live(db, race());
    await archive(db, [{ ...finishedRow, detail: finishedDetail }]);

    const doc = game(db);
    assert.equal(doc.status, "completed");
    assert.equal("live" in doc, false);
    assert.equal("mineGuessed" in doc, false);
    assert.deepEqual([doc.totalRaces, doc.totalPlayers, doc.totalTaken, doc.totalPayouts], [2, 3, 8000, 7000]);
    // Still on file.
    assert.equal(doc.liveRaces.length, 1);

    assert.equal(db.col("marbles_players").docs.length, 3);
    assert.deepEqual([player(db, "asuna@").spent, player(db, "asuna@").marbles], [3000, 3]);
    assert.equal(player(db, "lilly@").bestPlace, 2);
    assert.equal(player(db, "asuna@").startedAt, START);
  });

  it("a race arriving after the archive finished the game is only filed", async () => {
    const db = newDb();
    await archive(db, [{ ...finishedRow, detail: finishedDetail }]);
    const result = await live(db, race({ pot: 123456 }));
    assert.deepEqual(result, { ok: true, inserted: 0, updated: 1, players: 0, races: 1 });

    const doc = game(db);
    assert.equal("live" in doc, false);
    assert.deepEqual([doc.totalRaces, doc.totalTaken, doc.liveRaces.length], [2, 8000, 1]);
    assert.equal(player(db, "asuna@").winnings, 9000);
    assert.equal(player(db, "asuna@").spent, 3000);
  });

  it("a finished game without its detail keeps the live player rows", async () => {
    const db = newDb();
    await live(db, race());
    await archive(db, [finishedRow]);

    assert.equal("live" in game(db), false);
    assert.equal(game(db).totalTaken, 8000);
    assert.equal(db.col("marbles_players").docs.length, 3);
    assert.equal(player(db, "asuna@").winnings, 9000);
  });

  it("a race in somebody else's game does not claim it", async () => {
    const db = newDb();
    await archive(db, [{ ...runningRow, creator_name: "Lini Espi", mine: false }]);
    await live(db, race());

    assert.equal(game(db).mine, false);
    assert.equal(game(db).creatorName, "Lini Espi");
    const stats = calculateMarblesStats(db.col("marbles_games").docs as MarblesStatsGameRow[], db.col("marbles_players").docs as any);
    assert.equal(stats.totals.games, 0);
  });

  it("a guessed claim is dropped when the archive names another creator", async () => {
    const db = newDb();
    await live(db, race());
    assert.equal(game(db).mine, true);

    await archive(db, [{ ...finishedRow, creator_name: "Lini Espi", mine: false }]);
    assert.equal(game(db).mine, false);
    assert.equal(game(db).creatorName, "Lini Espi");
    assert.equal("mineGuessed" in game(db), false);
  });

  it("a guessed claim survives an alt uploading the archive", async () => {
    const db = newDb();
    await live(db, race());

    // From the alt the main's game reads mine: false, but its creator is the character that ran the race.
    await archive(db, [{ ...finishedRow, mine: false }]);
    assert.equal(game(db).mine, true);
    assert.equal("mineGuessed" in game(db), false);
  });

  it("a claim the archive made itself is never dropped", async () => {
    const db = newDb();
    await archive(db, [runningRow]);
    await archive(db, [{ ...finishedRow, creator_name: "Somebody Else", mine: false }]);
    assert.equal(game(db).mine, true);
  });

  it("the final of a tournament the archive already knows crowns its winner", async () => {
    const db = newDb();
    await archive(db, [{ ...runningRow, tournament: true, tournament_format: "points" }]);
    await live(db, race({ race_number: 3, pot: 5000 }));

    assert.deepEqual([game(db).totalRaces, game(db).tournament], [3, true]);
    const asuna = player(db, "asuna@");
    assert.deepEqual([asuna.tournament, asuna.tournamentPlace, asuna.winnings, asuna.racesWon], [true, 1, 5000, 0]);
  });

  it("works on a game the real archive then finishes with its real detail", async () => {
    const db = newDb();
    await live(db, race({ game_id: "4d5861", race_number: 3, pot: 5000 }));
    assert.equal(db.col("marbles_players").docs.length, 3);

    await archive(db, [
      {
        ...finishedRow,
        game_id: "4d5861",
        created_at: "2026-11-18T17:38:37.837693",
        total_races: 3,
        total_players: 5,
        tournament: true,
        tournament_format: "points",
        detail: tournamentDetail,
      },
    ]);

    assert.equal(db.col("marbles_players").docs.length, 5);
    const asuna = player(db, "asuna@");
    assert.deepEqual([asuna.tournament, asuna.tournamentPlace, asuna.winnings, asuna.spent], [true, 1, 5000, 1000]);
    assert.equal(game(db, "4d5861").tournament, true);
  });
});
