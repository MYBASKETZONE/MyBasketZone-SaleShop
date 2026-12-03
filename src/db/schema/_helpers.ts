import { timestamp } from "drizzle-orm/pg-core";

/** Colonne `timestamptz` : on stocke en UTC, on affiche en Africa/Porto-Novo. */
export const tstz = (name: string) => timestamp(name, { withTimezone: true });

export const createdAt = () => tstz("created_at").notNull().defaultNow();
export const updatedAt = () =>
  tstz("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
