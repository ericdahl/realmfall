/** Other fights share two gain controls, one before the compressor and one before the hall.
 * Keep the hall return alone so a warning already ringing out never dips. */
export class CombatMix {
  readonly dry: GainNode;
  readonly send: GainNode;
  private pending: number[] = [];

  constructor(c: BaseAudioContext, bus: AudioNode, hall: ConvolverNode) {
    this.dry = c.createGain();
    this.send = c.createGain();
    this.dry.connect(bus);
    this.send.connect(hall);
  }

  /** A later shot can arrive first. Keep the next few contacts in audio time, and
   * replace just the automation from the new contact onwards. Each attack glides
   * from the current gain towards the same floor, even during another recovery. */
  contact(at: number) {
    const now = this.dry.context.currentTime;
    this.pending = this.pending.filter(t => t >= now);
    if (this.pending.some(t => Math.abs(t - at) < 0.01)) return;
    this.pending.push(at);
    this.pending.sort((a, b) => a - b);
    this.pending.length = Math.min(this.pending.length, 16);
    for (const t of this.pending) {
      if (t < at) continue;
      for (const { gain } of [this.dry, this.send]) {
        gain.cancelScheduledValues(t);
        gain.setTargetAtTime(0.76, t, 0.004);
        gain.setTargetAtTime(1, t + 0.12, 0.032);
        gain.setValueAtTime(1, t + 0.32);
      }
    }
  }

  reset() {
    this.pending.length = 0;
    for (const { gain } of [this.dry, this.send]) {
      gain.cancelScheduledValues(0);
      gain.setValueAtTime(1, this.dry.context.currentTime);
    }
  }
}
