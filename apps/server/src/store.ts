import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DATA_LIMITS,
  UndoManager,
  caseRecordSchema,
  type CaseRecord,
  type UndoRecord,
  type UndoState,
} from "@1930-tez/shared";

export interface StoredState {
  case: CaseRecord | null;
  undo: UndoRecord<CaseRecord | null> | null;
}

export interface UndoOutcome {
  readonly restored: boolean;
  readonly case: CaseRecord | null;
}

/**
 * Outcome of a serialized mutation.
 * `next` omitted => the mutation made no change; nothing is written and no
 * undo snapshot is consumed or captured.
 */
export interface MutationOutcome<T> {
  result: T;
  next?: CaseRecord | null;
  captureUndo?: boolean;
}

export interface StoreOptions {
  readonly dataDir: string;
  readonly clock: () => Date;
  readonly undoWindowMs?: number;
  readonly onWarning?: (message: string) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function emptyState(): StoredState {
  return { case: null, undo: null };
}

function parseCase(value: unknown): CaseRecord | null {
  const parsed = caseRecordSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function parseState(value: unknown): StoredState {
  if (!isRecord(value)) return emptyState();

  const caseValue = value.case === null || value.case === undefined ? null : parseCase(value.case);

  let undo: UndoRecord<CaseRecord | null> | null = null;
  const rawUndo = value.undo;
  if (isRecord(rawUndo)) {
    const createdAt = typeof rawUndo.created_at === "string" ? rawUndo.created_at : null;
    const expiresAt = typeof rawUndo.expires_at === "string" ? rawUndo.expires_at : null;
    if (createdAt !== null && expiresAt !== null) {
      const undoCase =
        rawUndo.value === null || rawUndo.value === undefined ? null : parseCase(rawUndo.value);
      // Only trust a snapshot whose value parsed cleanly (or was explicitly null).
      const valueIsValid = rawUndo.value === null || undoCase !== null;
      if (valueIsValid) {
        undo = { value: undoCase, created_at: createdAt, expires_at: expiresAt };
      }
    }
  }

  return { case: caseValue, undo };
}

/**
 * Single-case JSON store with serialized, atomic writes.
 *
 * - Mutations run through a promise queue so concurrent requests cannot
 *   interleave read-modify-write cycles.
 * - Writes go to state.json.tmp and are renamed into place.
 * - Reads are tolerant: missing/corrupt files produce an empty state.
 */
export class CaseStore {
  private readonly statePath: string;
  private readonly undoWindowMs: number;
  private readonly clock: () => Date;
  private readonly onWarning: (message: string) => void;
  private state: StoredState = emptyState();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(options: StoreOptions) {
    this.statePath = path.join(options.dataDir, "state.json");
    this.undoWindowMs = options.undoWindowMs ?? DATA_LIMITS.undoWindowMs;
    this.clock = options.clock;
    this.onWarning = options.onWarning ?? (() => undefined);
  }

  /** Load persisted state once at startup. Never throws on bad data. */
  async init(): Promise<void> {
    await this.enqueue(async () => {
      try {
        const raw = await readFile(this.statePath, "utf8");
        this.state = parseState(JSON.parse(raw) as unknown);
      } catch (error) {
        const code = isRecord(error) && typeof error.code === "string" ? error.code : "";
        this.state = emptyState();
        if (code !== "ENOENT") {
          // Corrupt or unreadable state must not take the server down.
          this.onWarning("state.json could not be read; starting with an empty case.");
        }
      }
    });
  }

  async getCase(): Promise<CaseRecord | null> {
    return this.enqueue(async () => cloneCase(this.state.case));
  }

  async getUndoState(): Promise<UndoState> {
    return this.enqueue(async () => this.computeUndoState());
  }

  /**
   * Run a read-modify-write cycle under the store queue.
   * The callback receives the current case and the injectable clock's now.
   */
  async mutate<T>(
    fn: (current: CaseRecord | null, now: Date) => MutationOutcome<T> | Promise<MutationOutcome<T>>,
  ): Promise<T> {
    return this.enqueue(async () => {
      const now = this.clock();
      const current = this.state.case;
      const outcome = await fn(current, now);
      if (outcome.next !== undefined) {
        if (outcome.captureUndo !== false) {
          this.state.undo = this.captureUndoRecord(current);
        }
        this.state.case = outcome.next;
        await this.persist();
      }
      return outcome.result;
    });
  }

  /**
   * Restore the captured snapshot exactly once, within the 10 second window.
   * Returns restored=false without touching the case when absent or expired.
   */
  async undo(): Promise<UndoOutcome> {
    return this.enqueue(async () => {
      const record = this.state.undo;
      if (!record) return { restored: false, case: cloneCase(this.state.case) };

      const manager = new UndoManager<CaseRecord | null>(
        this.undoWindowMs,
        this.clock,
        record,
      );
      if (!manager.state().available) {
        this.state.undo = null;
        return { restored: false, case: cloneCase(this.state.case) };
      }

      this.state.case = cloneCase(record.value);
      this.state.undo = null;
      await this.persist();
      return { restored: true, case: cloneCase(this.state.case) };
    });
  }

  /** Test-only visibility into the raw file path. */
  get stateFilePath(): string {
    return this.statePath;
  }

  private computeUndoState(): UndoState {
    const manager = new UndoManager<CaseRecord | null>(
      this.undoWindowMs,
      this.clock,
      this.state.undo,
    );
    const state = manager.state();
    if (!state.available && this.state.undo !== null) {
      // Expired snapshots are dropped lazily; no write needed on a read.
      this.state.undo = null;
    }
    return state;
  }

  private captureUndoRecord(value: CaseRecord | null): UndoRecord<CaseRecord | null> | null {
    const manager = new UndoManager<CaseRecord | null>(this.undoWindowMs, this.clock);
    manager.capture(cloneCase(value));
    return manager.getRecord();
  }

  private async persist(): Promise<void> {
    const dir = path.dirname(this.statePath);
    await mkdir(dir, { recursive: true });
    const tempPath = `${this.statePath}.tmp`;
    const serialized = JSON.stringify(this.state, null, 2);
    await writeFile(tempPath, serialized, "utf8");
    await renameWithRetry(tempPath, this.statePath);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  // Windows antivirus/indexers can hold a freshly written file very briefly.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = isRecord(error) && typeof error.code === "string" ? error.code : "";
      if (attempt === 2 || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) {
        throw error;
      }
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 25 * (attempt + 1));
      });
    }
  }
}

function cloneCase(value: CaseRecord | null): CaseRecord | null {
  return value === null ? null : structuredClone(value);
}
