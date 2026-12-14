import "server-only";

import { MongoServerError, ObjectId, type Db } from "mongodb";
import { getDb } from "./db";
import { normalizeStatsStyle, resolveMatchedStatsStyle, type NormalizedStatsStyle } from "./statsStyleShared";

export {
  DEFAULT_STATS_STYLE,
  getBackgroundStyleCss,
  getStatsFontFamily,
  normalizeStatsStyle,
  type StatsBackgroundMode,
  type StatsBackgroundStyle,
  type StatsFontStyle,
  type StatsGradientDirection,
  type StatsImageFit,
  type StatsNavItemStyle,
  type StatsWheelLayout,
} from "./statsStyleShared";

export type StatsStyleInput = Partial<NormalizedStatsStyle>;

type StatsStyleVersion = {
  id: ObjectId;
  savedAt: Date;
  style: NormalizedStatsStyle;
};

type StatsStyleDoc = StatsStyleInput & {
  uploaderId: string;
  versionId?: ObjectId;
  history?: StatsStyleVersion[];
  createdAt: Date;
  updatedAt: Date;
};

export type StatsStyleChange =
  | { style: StatsStyleInput; merge: boolean }
  | { restoreVersionId: ObjectId };

export type StatsStyleVersionSummary = {
  id: string;
  savedAt: string;
};

// The active style occupies one of the 30 slots.
const HISTORY_LIMIT = 29;

function versionSummaries(history: Pick<StatsStyleVersion, "id" | "savedAt">[] = []): StatsStyleVersionSummary[] {
  return history.map(({ id, savedAt }) => ({ id: id.toHexString(), savedAt: savedAt.toISOString() }));
}

/** The style to render public pages with. Editors need the saved one from getStatsStyleWithHistory. */
export async function getStatsStyleForUploader(uploaderId: string, db?: Db): Promise<NormalizedStatsStyle> {
  const database = db ?? (await getDb());
  const styles = database.collection<StatsStyleDoc>("stats_styles");
  const row = await styles.findOne({ uploaderId }, { projection: { history: 0 } });
  return resolveMatchedStatsStyle(normalizeStatsStyle(row));
}

export async function getStatsStyleWithHistory(uploaderId: string, db: Db) {
  const styles = db.collection<StatsStyleDoc>("stats_styles");
  const row = await styles.findOne({ uploaderId }, { projection: { "history.style": 0 } });
  return { style: normalizeStatsStyle(row), versions: versionSummaries(row?.history) };
}

export async function saveStatsStyle(uploaderId: string, change: StatsStyleChange, db: Db) {
  const styles = db.collection<StatsStyleDoc>("stats_styles");
  const isRestoring = "restoreVersionId" in change;

  // Retry against the latest document when another editor saves the same user's style.
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const row = await styles.findOne({ uploaderId }, { projection: isRestoring ? undefined : { "history.style": 0 } });
    const currentStyle = normalizeStatsStyle(row);
    let style: NormalizedStatsStyle;

    if (isRestoring) {
      const { restoreVersionId } = change;
      const version = row?.history?.find(({ id }) => id.equals(restoreVersionId));
      if (!version) return { ok: false as const, status: 404, error: "This style version is no longer available." };
      style = normalizeStatsStyle(version.style);
    } else {
      style = normalizeStatsStyle(change.merge ? { ...currentStyle, ...change.style } : change.style);
    }

    const updatedAt = new Date();
    const versionId = new ObjectId();
    if (!row) {
      try {
        await styles.insertOne({ ...style, uploaderId, versionId, createdAt: updatedAt, updatedAt });
        return { ok: true as const, style, versions: [] };
      } catch (error) {
        if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
        continue;
      }
    }

    const previous = {
      id: row.versionId ?? row._id,
      savedAt: row.updatedAt ?? row.createdAt ?? row._id.getTimestamp(),
      style: currentStyle,
    };
    const result = await styles.updateOne(
      { _id: row._id, uploaderId, versionId: row.versionId ?? { $exists: false } },
      {
        $set: { ...style, updatedAt, versionId },
        $push: { history: { $each: [previous], $position: 0, $slice: HISTORY_LIMIT } },
      },
    );
    if (result.matchedCount) {
      const history = [previous, ...(row.history ?? [])].slice(0, HISTORY_LIMIT);
      return { ok: true as const, style, versions: versionSummaries(history) };
    }
  }

  return { ok: false as const, status: 409, error: "The style changed during your request. Try again." };
}
