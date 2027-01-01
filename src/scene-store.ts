import type { Item } from "@owlbear-rodeo/sdk";

export interface SceneVersion {
  generation: number;
  revision: number;
}

/** Owns detached snapshots for one ready scene at a time. */
export class SceneStore {
  private generation = 0;
  private revision = 0;
  private ready = false;
  private items = new Map<string, Item>();

  begin(): number {
    this.generation++;
    this.revision = 0;
    this.ready = true;
    this.items.clear();
    return this.generation;
  }

  end(): void {
    this.generation++;
    this.ready = false;
    this.items.clear();
  }

  replace(items: Item[]): SceneVersion | null {
    if (!this.ready) return null;
    const snapshot = JSON.parse(JSON.stringify(items)) as Item[];
    this.items = new Map(snapshot.map(item => [item.id, item]));
    return { generation: this.generation, revision: ++this.revision };
  }

  get(id: string): Item | undefined { return this.items.get(id); }
  isCurrent(generation: number): boolean {
    return this.ready && generation === this.generation;
  }
  get currentGeneration(): number { return this.generation; }
}
