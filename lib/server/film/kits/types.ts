// The exemplar bank (design-final §1.8): one hand-checked gold short per picture kit.
// Each exemplar is off-domain on purpose (no 9강 numbers): the writer copies its structure, never its words, ids or numbers.
// scripts/kits-lint.mjs checks every exemplar against the v2 notation (§1.3, §1.4, §3.2) and the variety rules (§1.7).

/** The picture kits that have a gold exemplar tonight (§1.2). */
export type KitName = "saw" | "curve" | "step" | "eq" | "chart" | "tree" | "send";
/** How a short walks to its point (§1.7 R4). */
export type Arc = "picture" | "derive" | "worked" | "duel" | "compare";
/** How the stage is split (§1.7 R5). */
export type Lay = "full" | "split-eq" | "split-table" | "stack2";

export interface Kit {
  kit: KitName;
  /** When the routing table sends an idea to this kit (one line, shown above the exemplar in the prompt). */
  when: string;
  arc: Arc;
  lay: Lay;
  /** The brief as the writer receives it: the SHORT line of the Map and the ledger lines it covers. */
  brief: string;
  /** The writer's whole answer: header, STEP lines, scenes, END, "=== STUDY", study lines. */
  script: string;
}
