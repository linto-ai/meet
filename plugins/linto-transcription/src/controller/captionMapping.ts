import type { NormalizedCaption } from '../hostTypes'

// Pure mapping from the studio-api socket wire payload to the host's
// source-agnostic `NormalizedCaption`. Kept dependency-free so it is unit-tested
// in isolation (no host, no socket, no react-query).

/** The tolerant subset of a studio-api transcription payload we depend on. */
export interface WireCaption {
  text?: string
  locutor?: string
  speaker?: string
}

/**
 * The caption's owner. LinTO carries a string `locutor` (diarization label) and
 * NO LiveKit participant — so it becomes both the bus grouping `key` and the
 * display `name`. Falls back to '?' when the payload omits it.
 */
export const locutorOf = (tx: WireCaption): string =>
  tx.locutor ?? tx.speaker ?? '?'

/** Map one wire payload to a `NormalizedCaption` with a caller-owned id. */
export const toNormalizedCaption = (
  tx: WireCaption,
  id: string,
  final: boolean,
  firstReceivedTime: number,
  lastReceivedTime: number
): NormalizedCaption => {
  const locutor = locutorOf(tx)
  return {
    id,
    speaker: { key: locutor, name: locutor },
    text: tx.text ?? '',
    final,
    firstReceivedTime,
    lastReceivedTime,
  }
}

/**
 * Turns the stream of `partial`/`final` socket events into `NormalizedCaption`s
 * with STABLE ids so the caption bus upgrades a partial in place with its final
 * (same id, `final:true`) and starts a fresh id for the locutor's next turn.
 *
 * One in-flight turn per locutor: the partial and the final it resolves to share
 * `linto:<locutor>:<seq>`; on final the locutor's seq advances. `firstReceivedTime`
 * is pinned at the turn's first partial so the overlay keeps stable ordering.
 */
export class LintoBusFeeder {
  private readonly seq = new Map<string, number>()
  private readonly firstTime = new Map<string, number>()

  constructor(
    private readonly emit: (caps: NormalizedCaption[]) => void,
    private readonly now: () => number = Date.now
  ) {}

  private idFor(locutor: string): string {
    return `linto:${locutor}:${this.seq.get(locutor) ?? 0}`
  }

  onPartial(tx: WireCaption): void {
    const locutor = locutorOf(tx)
    const at = this.now()
    if (!this.firstTime.has(locutor)) this.firstTime.set(locutor, at)
    const first = this.firstTime.get(locutor) ?? at
    this.emit([toNormalizedCaption(tx, this.idFor(locutor), false, first, at)])
  }

  onFinal(tx: WireCaption): void {
    const locutor = locutorOf(tx)
    const at = this.now()
    const first = this.firstTime.get(locutor) ?? at
    this.emit([toNormalizedCaption(tx, this.idFor(locutor), true, first, at)])
    this.seq.set(locutor, (this.seq.get(locutor) ?? 0) + 1)
    this.firstTime.delete(locutor)
  }
}
