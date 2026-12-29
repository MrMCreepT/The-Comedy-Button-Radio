/**
 * Studio-Grade Web Audio API Mastering Engine
 * Provides:
 *  - Voice Boost (vocal clarity EQ + rumble cut)
 *  - Volume Leveling (broadcast loudness compressor + makeup gain for quiet 2011 archive episodes)
 *  - Real-time RMS dB metering via AnalyserNode to drive Trim Silence
 */

class AudioEffectsEngine {
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private highpassFilter: BiquadFilterNode | null = null;
  private vocalBoostFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private gainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timeDomainBuffer: Float32Array<ArrayBuffer> | null = null;
  private attachedElement: HTMLAudioElement | null = null;
  private voiceBoostEnabled: boolean = false;
  private loudnessLevelingEnabled: boolean = false;
  private isInitialized: boolean = false;

  constructor() {
    try {
      this.voiceBoostEnabled = localStorage.getItem('cb_voice_boost') === 'true';
      this.loudnessLevelingEnabled = localStorage.getItem('cb_loudness_leveling') === 'true';
    } catch {}
  }

  public getVoiceBoost(): boolean {
    return this.voiceBoostEnabled;
  }

  public setVoiceBoost(enabled: boolean) {
    this.voiceBoostEnabled = enabled;
    try {
      localStorage.setItem('cb_voice_boost', String(enabled));
    } catch {}
    this.applyNodeParameters();
  }

  public toggleVoiceBoost(): boolean {
    this.setVoiceBoost(!this.voiceBoostEnabled);
    return this.voiceBoostEnabled;
  }

  public getLoudnessLeveling(): boolean {
    return this.loudnessLevelingEnabled;
  }

  public setLoudnessLeveling(enabled: boolean) {
    this.loudnessLevelingEnabled = enabled;
    try {
      localStorage.setItem('cb_loudness_leveling', String(enabled));
    } catch {}
    this.applyNodeParameters();
  }

  public isAttached(): boolean {
    return this.isInitialized && Boolean(this.analyser);
  }

  public init(audioElement: HTMLAudioElement) {
    if (this.attachedElement === audioElement && this.isInitialized) {
      this.applyNodeParameters();
      return;
    }

    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) return;

      if (!this.audioCtx) {
        this.audioCtx = new AudioCtxClass();
      }

      // If audioElement changed (e.g. promoted warm element), reset nodes for the new element
      if (this.attachedElement && this.attachedElement !== audioElement) {
        try {
          this.sourceNode?.disconnect();
          this.highpassFilter?.disconnect();
          this.vocalBoostFilter?.disconnect();
          this.compressor?.disconnect();
          this.gainNode?.disconnect();
          this.analyser?.disconnect();
        } catch {}
        this.sourceNode = null;
        this.isInitialized = false;
      }

      this.attachedElement = audioElement;

      if (!this.sourceNode) {
        try {
          this.sourceNode = this.audioCtx.createMediaElementSource(audioElement);
        } catch (sourceErr) {
          console.warn('MediaElementSource initialization note:', sourceErr);
          return;
        }
      }

      // 1. Highpass filter to eliminate sub-bass mic rumble
      this.highpassFilter = this.audioCtx.createBiquadFilter();
      this.highpassFilter.type = 'highpass';

      // 2. Peaking filter centered around vocal intelligibility range (2.6 kHz)
      this.vocalBoostFilter = this.audioCtx.createBiquadFilter();
      this.vocalBoostFilter.type = 'peaking';
      this.vocalBoostFilter.frequency.value = 2600;
      this.vocalBoostFilter.Q.value = 1.25;

      // 3. Broadcast dynamic range compressor / volume leveler
      this.compressor = this.audioCtx.createDynamicsCompressor();
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.2;
      this.compressor.knee.value = 24;

      // 4. Makeup gain node
      this.gainNode = this.audioCtx.createGain();

      // 5. Real-time RMS AnalyserNode for Trim Silence detection
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.35;
      this.timeDomainBuffer = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

      // Connect DSP chain: Source -> Highpass -> Vocal EQ -> Compressor -> Makeup Gain -> Analyser -> Speakers
      this.sourceNode.connect(this.highpassFilter);
      this.highpassFilter.connect(this.vocalBoostFilter);
      this.vocalBoostFilter.connect(this.compressor);
      this.compressor.connect(this.gainNode);
      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);

      this.isInitialized = true;
      this.applyNodeParameters();
    } catch (err) {
      console.warn('Web Audio initialization bypassed:', err);
    }
  }

  public resume() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  /**
   * Sample current real-time audio loudness in dBFS (approx -100 to 0).
   * Returns null if Web Audio isn't attached or audio context isn't running.
   */
  public getCurrentDbLevel(): number | null {
    if (!this.isInitialized || !this.analyser || !this.timeDomainBuffer || !this.audioCtx) {
      return null;
    }
    if (this.audioCtx.state !== 'running') {
      return null;
    }
    try {
      this.analyser.getFloatTimeDomainData(this.timeDomainBuffer);
      let sumSquares = 0;
      const len = this.timeDomainBuffer.length;
      for (let i = 0; i < len; i++) {
        const s = this.timeDomainBuffer[i];
        sumSquares += s * s;
      }
      const rms = Math.sqrt(sumSquares / len);
      if (rms <= 0.00001) return -100;
      return 20 * Math.log10(rms);
    } catch {
      return null;
    }
  }

  private applyNodeParameters() {
    if (!this.audioCtx || !this.isInitialized) return;

    try {
      const now = this.audioCtx.currentTime;
      const vb = this.voiceBoostEnabled;
      const lvl = this.loudnessLevelingEnabled;

      if (vb && lvl) {
        // Full Studio Mastering: Voice Clarity + Broadcast Volume Leveling
        this.highpassFilter?.frequency.setTargetAtTime(85, now, 0.05);
        this.vocalBoostFilter?.gain.setTargetAtTime(4.5, now, 0.05);
        this.compressor?.threshold.setTargetAtTime(-28, now, 0.05);
        this.compressor?.ratio.setTargetAtTime(6.5, now, 0.05);
        this.gainNode?.gain.setTargetAtTime(1.5, now, 0.05);
      } else if (lvl) {
        // Broadcast Volume Leveling: pulls quiet 2011 archive mics up to modern LUFS without altering vocal tone
        this.highpassFilter?.frequency.setTargetAtTime(60, now, 0.05);
        this.vocalBoostFilter?.gain.setTargetAtTime(1.0, now, 0.05);
        this.compressor?.threshold.setTargetAtTime(-27, now, 0.05);
        this.compressor?.ratio.setTargetAtTime(6.0, now, 0.05);
        this.gainNode?.gain.setTargetAtTime(1.42, now, 0.05);
      } else if (vb) {
        // Voice Boost: dialogue clarity over car/road noise
        this.highpassFilter?.frequency.setTargetAtTime(85, now, 0.05);
        this.vocalBoostFilter?.gain.setTargetAtTime(4.5, now, 0.05);
        this.compressor?.threshold.setTargetAtTime(-22, now, 0.05);
        this.compressor?.ratio.setTargetAtTime(4.5, now, 0.05);
        this.gainNode?.gain.setTargetAtTime(1.22, now, 0.05);
      } else {
        // Transparent flat response (bypassed)
        this.highpassFilter?.frequency.setTargetAtTime(15, now, 0.05);
        this.vocalBoostFilter?.gain.setTargetAtTime(0, now, 0.05);
        this.compressor?.threshold.setTargetAtTime(-3, now, 0.05);
        this.compressor?.ratio.setTargetAtTime(1.0, now, 0.05);
        this.gainNode?.gain.setTargetAtTime(1.0, now, 0.05);
      }
    } catch (e) {
      console.warn('Error adjusting audio nodes:', e);
    }
  }
}

export const audioEffects = new AudioEffectsEngine();
