import { neon, neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle as drizzleHttp } from "drizzle-orm/neon-http";
import { drizzle as drizzleServerless } from "drizzle-orm/neon-serverless";
import ws from "ws";

import * as schema from "./schema";

function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL est manquant (voir .env.example).");
  return url;
}

/**
 * Client HTTP : une requête = un aller-retour, SANS transaction.
 * À utiliser pour les lectures (catalogue, listes) et pour Better Auth.
 */
export function getDb() {
  return drizzleHttp(neon(databaseUrl()), { schema });
}

export type Db = ReturnType<typeof getDb>;

neonConfig.webSocketConstructor = ws;

/**
 * Transaction interactive via WebSocket (Pool).
 * OBLIGATOIRE pour tout ce qui réserve, paie, annule, échange ou touche au stock.
 * Un Pool est créé et fermé à chaque appel : adapté au serverless.
 */
export async function withTransaction<T>(
  fn: (tx: TxClient) => Promise<T>,
): Promise<T> {
  const pool = new Pool({ connectionString: databaseUrl() });
  try {
    const db = drizzleServerless(pool, { schema });
    return await db.transaction(fn);
  } finally {
    await pool.end();
  }
}

type ServerlessDb = ReturnType<typeof drizzleServerless<typeof schema>>;
export type TxClient = Parameters<Parameters<ServerlessDb["transaction"]>[0]>[0];
