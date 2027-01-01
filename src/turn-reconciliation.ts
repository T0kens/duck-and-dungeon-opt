import type { ActiveTurn } from "./constants";

export function shouldClearTurn(
  observed: ActiveTurn | null,
  latest: ActiveTurn | null,
  tokenExists: boolean
): boolean {
  return !!observed && !!latest &&
    observed.tokenId === latest.tokenId &&
    observed.updatedAt === latest.updatedAt &&
    observed.updatedBy === latest.updatedBy &&
    !tokenExists;
}

/** Invalidates asynchronous work whenever a newer request arrives. */
export class RevisionGate {
  private revision = 0;
  next(): number { return ++this.revision; }
  current(revision: number): boolean { return revision === this.revision; }
}
