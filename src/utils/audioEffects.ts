/**
 * Studio-Grade Web Audio API Mastering Engine
 * Provides:
 *  - Voice Boost (vocal clarity EQ + rumble cut)
 *  - Volume Leveling (broadcast loudness compressor + makeup gain for quiet archive episodes)
 *  - Real-time RMS dB metering via AnalyserNode to drive Trim Silence
 */

class AudioEffectsEngine {
  private audioCtx: AudioContext | null = null;
  private sourceNodes = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();
  private activeSourceNode: MediaElementAudioSourceNode | null = null;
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

  /**
   * Returns true if this <audio> element has EVER been bound to a MediaElementAudioSourceNode.
   * Per the Web Audio API specification, bound elements cannot play non-CORS cross-origin audio
   * without outputting silence, so callers should swap to a fresh <audio> element when
   * returning to direct non-CORS CDN streaming.
   */
  public isElementBound(audioElement: HTMLAudioElement | null | undefined): boolean {
    if (!audioElement) return false;
    return this.sourceNodes.has(audioElement);
  }

  /**
   * Returns true if the audio element's source can safely feed Web Audio without CORS zero-tainting.
   */
  public canProcessElement(audioElement: HTMLAudioElement): boolean {
    const src = audioElement.getAttribute('src') || audioElement.src || audioElement.currentSrc || '';
    if (!src) return audioElement.crossOrigin === 'anonymous';
    if (src.startsWith('blob:') || src.startsWith('data:')) return true;
    try {
      const parsed = new URL(src, window.location.href);
      if (parsed.origin === window.location.origin) return true;
    } catch {}
    return audioElement.crossOrigin === 'anonymous';
  }

  /**
   * Must be called synchronously inside a user click/tap gesture so iOS Safari / Chrome
   * create and unlock the AudioContext immediately without suspending output.
   */
  public unlockContext(): boolean {
    try {
      const AudioCtxClass =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxClass) return false;

      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtxClass();
        this.highpassFilter = null;
        this.vocalBoostFilter = null;
        this.compressor = null;
        this.gainNode = null;
        this.analyser = null;
        this.activeSourceNode = null;
        this.attachedElement = null;
        this.isInitialized = false;
      }

      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return true;
    } catch (err) {
      console.warn('Web Audio unlock bypassed:', err);
      return false;
    }
  }

  private ensureProcessingGraph(): boolean {
    if (!this.audioCtx) return false;
    if (
      this.highpassFilter &&
      this.vocalBoostFilter &&
      this.compressor &&
      this.gainNode &&
      this.analyser
    ) {
      return true;
    }

    // 1. Highpass filter to eliminate sub-bass mic rumble
    this.highpassFilter = this.audioCtx.createBiquadFilter();
    this.highpassFilter.type = 'highpass';
    this.highpassFilter.frequency.value = 15;

    // 2. Peaking filter centered around vocal intelligibility range (2.6 kHz)
    this.vocalBoostFilter = this.audioCtx.createBiquadFilter();
    this.vocalBoostFilter.type = 'peaking';
    this.vocalBoostFilter.frequency.value = 2600;
    this.vocalBoostFilter.Q.value = 1.25;
    this.vocalBoostFilter.gain.value = 0;

    // 3. Broadcast dynamic range compressor / volume leveler
    this.compressor = this.audioCtx.createDynamicsCompressor();
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.2;
    this.compressor.knee.value = 24;
    this.compressor.threshold.value = -3;
    this.compressor.ratio.value = 1;

    // 4. Makeup gain node
    this.gainNode = this.audioCtx.createGain();
    this.gainNode.gain.value = 1;

    // 5. Real-time RMS AnalyserNode for Trim Silence detection
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.35;
    this.timeDomainBuffer = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

    // Wire DSP chain: Highpass -> Vocal EQ -> Compressor -> Makeup Gain -> Analyser -> Speakers
    this.highpassFilter.connect(this.vocalBoostFilter);
    this.vocalBoostFilter.connect(this.compressor);
    this.compressor.connect(this.gainNode);
    this.gainNode.connect(this.analyser);
    this.analyser.connect(this.audioCtx.destination);

    return true;
  }

  public init(audioElement: HTMLAudioElement): boolean {
    if (!audioElement) return false;
    if (!this.canProcessElement(audioElement)) {
      return false;
    }

    if (this.attachedElement === audioElement && this.isInitialized && this.audioCtx && this.audioCtx.state !== 'closed') {
      this.applyNodeParameters();
      this.resume();
      return true;
    }

    try {
      if (!this.unlockContext() || !this.audioCtx) return false;
      if (!this.ensureProcessingGraph() || !this.highpassFilter) return false;

      // Disconnect previously active source node if switching elements
      if (this.activeSourceNode && this.attachedElement !== audioElement) {
        try {
          this.activeSourceNode.disconnect();
        } catch {}
      }

      // Reuse existing MediaElementAudioSourceNode for this element if already created
      let sourceNode = this.sourceNodes.get(audioElement);
      if (!sourceNode) {
        sourceNode = this.audioCtx.createMediaElementSource(audioElement);
        this.sourceNodes.set(audioElement, sourceNode);
      }

      try {
        sourceNode.disconnect();
      } catch {}
      sourceNode.connect(this.highpassFilter);

      this.activeSourceNode = sourceNode;
      this.attachedElement = audioElement;
      this.isInitialized = true;
      this.applyNodeParameters();
      this.resume();
      return true;
    } catch (err) {
      console.warn('Web Audio initialization bypassed:', err);
      return false;
    }
  }

  public detachCurrentElement() {
    try {
      this.activeSourceNode?.disconnect();
    } catch {}
    this.activeSourceNode = null;
    this.attachedElement = null;
    this.isInitialized = false;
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

  /**
   * Populate a pre-allocated Uint8Array with live FFT frequency magnitudes (0-255)
   * for 60fps audio-reactive visualizations. Returns false if Web Audio is not attached.
   */
  public getFrequencySamples(out: Uint8Array<ArrayBuffer>): boolean {
    if (!this.isInitialized || !this.analyser || !this.audioCtx || this.audioCtx.state !== 'running') {
      return false;
    }
    try {
      this.analyser.getByteFrequencyData(out);
      return true;
    } catch {
      return false;
    }
  }

  private applyNodeParameters() {
    if (!this.audioCtx || !this.isInitialized || this.audioCtx.state === 'closed') return;

    try {
      const now = Math.max(0, this.audioCtx.currentTime);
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
        // Transparent flat response (bypassed cleanly with zero playback interruption)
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
