class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.45;

  public configure(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.min(1, Math.max(0, volume));
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Autoplay blocked until direct user interaction
      });
    }
    return this.ctx;
  }

  private playTone(freq: number, durationSec: number, type: OscillatorType, gainScale = 0.2, delaySec = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const start = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      const peak = Math.max(0.001, this.volume * gainScale);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.02);
    } catch {
      // Ignore audio errors cleanly
    }
  }

  public click(): void {
    this.playTone(540, 0.045, 'sine', 0.14);
  }

  public success(): void {
    this.playTone(523.25, 0.11, 'triangle', 0.2, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.2, 0.08);
    this.playTone(783.99, 0.18, 'triangle', 0.22, 0.16);
  }

  public error(): void {
    this.playTone(260, 0.14, 'sawtooth', 0.14, 0);
    this.playTone(195, 0.22, 'sawtooth', 0.15, 0.12);
  }

  public notification(): void {
    this.playTone(698.46, 0.1, 'sine', 0.16, 0);
    this.playTone(880, 0.14, 'sine', 0.16, 0.09);
  }
}

export const soundEngine = new SoundEngine();
