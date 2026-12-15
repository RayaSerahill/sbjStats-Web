import { MongoClient, type MongoClientOptions } from "mongodb";
import { attachDatabasePool } from "@vercel/functions";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("Missing MONGODB_URI in ..env.local");

const options: MongoClientOptions = {
    appName: process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "nextjs-app",
    maxIdleTimeMS: 5000,
};

// Cached on globalThis so dev hot reloads reuse one client instead of opening a new pool each time.
const globalForMongo = globalThis as unknown as {
    _mongoClient?: MongoClient;
    _mongoClientPromise?: Promise<MongoClient>;
};

const client = (globalForMongo._mongoClient ??= new MongoClient(uri, options));
attachDatabasePool(client);

/**
 * Resolves to the connected client. A failed connect (e.g. a server selection
 * timeout during a network blip) is not cached: the next call tries again,
 * instead of every request replaying the same rejected promise until restart.
 */
export function getMongoClient(): Promise<MongoClient> {
    if (!globalForMongo._mongoClientPromise) {
        const attempt = client.connect();
        globalForMongo._mongoClientPromise = attempt;
        attempt.catch(() => {
            if (globalForMongo._mongoClientPromise === attempt) {
                globalForMongo._mongoClientPromise = undefined;
            }
        });
    }
    return globalForMongo._mongoClientPromise;
}

export default getMongoClient;
