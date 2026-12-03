const ENGINE_PROFILES = {
  // 6 Cars — professional filtered exhaust noise + warm cylinder pulse
  jeep:        { base: 42, span: 48, harm: 2.0, lfo: 10, lfoSpan: 16, formant: 240, noiseGain: 0.045, toneGain: 0.045, idle: 0.008, drive: 1.8 },
  monster:     { base: 28, span: 36, harm: 1.5, lfo: 8,  lfoSpan: 13, formant: 185, noiseGain: 0.055, toneGain: 0.055, idle: 0.010, drive: 2.4 },
  rally:       { base: 54, span: 68, harm: 2.0, lfo: 14, lfoSpan: 22, formant: 340, noiseGain: 0.048, toneGain: 0.042, idle: 0.008, drive: 2.0 },
  superdiesel: { base: 32, span: 38, harm: 2.0, lfo: 7,  lfoSpan: 12, formant: 195, noiseGain: 0.050, toneGain: 0.050, idle: 0.010, drive: 2.2 },
  racecar:     { base: 68, span: 94, harm: 2.0, lfo: 18, lfoSpan: 28, formant: 460, noiseGain: 0.040, toneGain: 0.045, idle: 0.007, drive: 1.6 },
  hotrod:      { base: 34, span: 46, harm: 1.5, lfo: 9,  lfoSpan: 16, formant: 220, noiseGain: 0.052, toneGain: 0.052, idle: 0.010, drive: 2.5 },

  // 6 Bikes
  motocross:   { base: 60, span: 78, harm: 2.0, lfo: 15, lfoSpan: 24, formant: 360, noiseGain: 0.045, toneGain: 0.040, idle: 0.007, drive: 1.9 },
  minibike:    { base: 76, span: 84, harm: 2.0, lfo: 17, lfoSpan: 24, formant: 400, noiseGain: 0.036, toneGain: 0.038, idle: 0.006, drive: 1.5 },
  quadbike:    { base: 46, span: 58, harm: 2.0, lfo: 12, lfoSpan: 18, formant: 270, noiseGain: 0.046, toneGain: 0.044, idle: 0.008, drive: 1.9 },
  dirtbike:    { base: 56, span: 72, harm: 2.0, lfo: 14, lfoSpan: 21, formant: 330, noiseGain: 0.044, toneGain: 0.040, idle: 0.007, drive: 1.8 },
  chopper:     { base: 31, span: 40, harm: 1.5, lfo: 6,  lfoSpan: 13, formant: 200, noiseGain: 0.048, toneGain: 0.052, idle: 0.009, drive: 2.3 },
  superbike:   { base: 72, span: 96, harm: 2.0, lfo: 18, lfoSpan: 28, formant: 470, noiseGain: 0.042, toneGain: 0.044, idle: 0.007, drive: 1.7 },
};

function makeWarmCurve(amount) {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * amount);
  }
  return curve;
}

class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.8;
    this.masterGain = null;
    this.engineOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.engineSubOsc = null;
    this.engineFilter = null;
    this.currentVehicleId = 'jeep';
    this.engineRunning = false;
    this.lastLowFuelBeep = 0;

    // Menu background music state
    this.menuMusicTimer = null;
    this.menuStep = 0;
    this.menuMusicActive = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    this.masterGain.connect(this.ctx.destination);
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
    if (muted) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      this.stopMenuMusic();
    }
  }

  startMenuMusic() {
    this.init();
    if (this.muted || this.menuMusicActive) return;
    if (!this.ctx) return;
    this.stopEngine();
    this.menuMusicActive = true;

    const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
    const leadNotes = [440, 0, 523.25, 587.33, 659.25, 0, 587.33, 523.25];

    const playStep = () => {
      if (!this.menuMusicActive || this.muted || !this.ctx) return;
      if (this.ctx.state === 'suspended') return;
      const now = this.ctx.currentTime;
      const idx = this.menuStep % bassNotes.length;
      this.menuStep++;

      // Bouncy bass
      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = 'triangle';
      bOsc.frequency.setValueAtTime(bassNotes[idx], now);
      bGain.gain.setValueAtTime(0.14, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      bOsc.connect(bGain);
      bGain.connect((this.masterGain || this.ctx.destination));
      bOsc.start(now);
      bOsc.stop(now + 0.2);

      // Light melody
      const lead = leadNotes[idx];
      if (lead > 0) {
        const lOsc = this.ctx.createOscillator();
        const lGain = this.ctx.createGain();
        lOsc.type = 'sine';
        lOsc.frequency.setValueAtTime(lead, now);
        lGain.gain.setValueAtTime(0.08, now);
        lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        lOsc.connect(lGain);
        lGain.connect((this.masterGain || this.ctx.destination));
        lOsc.start(now);
        lOsc.stop(now + 0.17);
      }
    };

    playStep();
    this.menuMusicTimer = setInterval(playStep, 230);
  }

  stopMenuMusic() {
    this.menuMusicActive = false;
    if (this.menuMusicTimer) {
      clearInterval(this.menuMusicTimer);
      this.menuMusicTimer = null;
    }
  }

  startEngine(vehicleId = this.currentVehicleId) {
    this.stopMenuMusic();
    this.init();
    if (vehicleId) this.currentVehicleId = vehicleId;
    if (!this.ctx || this.engineRunning) return;
    const p = ENGINE_PROFILES[this.currentVehicleId] || ENGINE_PROFILES.jeep;
    const now = this.ctx.currentTime;

    // 1. Warm brown/pink exhaust noise buffer (makes engine sound natural, never like a raw beep)
    const bufSize = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 3.2;
    }
    this.noiseSrc = this.ctx.createBufferSource();
    this.noiseSrc.buffer = noiseBuf;
    this.noiseSrc.loop = true;

    this.noiseFilter = this.ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.setValueAtTime(p.formant, now);
    this.noiseFilter.Q.setValueAtTime(1.4, now);

    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.setValueAtTime(0, now);

    this.noiseSrc.connect(this.noiseFilter);
    this.noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect((this.masterGain || this.ctx.destination));

    // 2. Warm saturated cylinder thump
    this.engineOsc = this.ctx.createOscillator();
    this.engineSubOsc = this.ctx.createOscillator();
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = makeWarmCurve(p.drive);

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.setValueAtTime(p.formant * 1.1, now);

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.setValueAtTime(0, now);

    this.engineLfo = this.ctx.createOscillator();
    this.engineLfoGain = this.ctx.createGain();
    this.engineLfo.type = 'sine';
    this.engineLfo.frequency.setValueAtTime(p.lfo, now);
    this.engineLfoGain.gain.setValueAtTime(p.toneGain * 0.25, now);

    this.engineOsc.type = 'sine';
    this.engineOsc.frequency.setValueAtTime(p.base, now);
    this.engineSubOsc.type = 'sine';
    this.engineSubOsc.frequency.setValueAtTime(p.base * p.harm, now);

    const harmGain = this.ctx.createGain();
    harmGain.gain.setValueAtTime(0.35, now);

    this.engineOsc.connect(shaper);
    this.engineSubOsc.connect(harmGain);
    harmGain.connect(shaper);
    shaper.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineLfo.connect(this.engineLfoGain);
    this.engineLfoGain.connect(this.engineGain.gain);
    this.engineGain.connect((this.masterGain || this.ctx.destination));

    this.noiseSrc.start();
    this.engineOsc.start();
    this.engineSubOsc.start();
    this.engineLfo.start();
    this.engineRunning = true;
  }

  updateEngine(rpmRatio, throttleActive) {
    if (!this.ctx || !this.engineRunning || !this.engineGain) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const now = this.ctx.currentTime;
    if (this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.noiseGain) this.noiseGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    const p = ENGINE_PROFILES[this.currentVehicleId] || ENGINE_PROFILES.jeep;
    const freq = p.base + rpmRatio * p.span;
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
    this.engineSubOsc.frequency.setTargetAtTime(freq * p.harm, now, 0.05);
    if (this.engineLfo) {
      this.engineLfo.frequency.setTargetAtTime(p.lfo + rpmRatio * p.lfoSpan, now, 0.05);
    }
    const cutoff = p.formant * (0.8 + rpmRatio * 0.85);
    if (this.engineFilter) this.engineFilter.frequency.setTargetAtTime(cutoff * 1.1, now, 0.06);
    if (this.noiseFilter) this.noiseFilter.frequency.setTargetAtTime(cutoff, now, 0.06);

    const toneVol = throttleActive ? p.idle + (p.toneGain - p.idle) * (0.4 + rpmRatio * 0.6) : p.idle;
    const noiseVol = throttleActive ? p.idle + (p.noiseGain - p.idle) * (0.45 + rpmRatio * 0.55) : p.idle * 0.6;
    this.engineGain.gain.setTargetAtTime(toneVol, now, 0.08);
    if (this.noiseGain) this.noiseGain.gain.setTargetAtTime(noiseVol, now, 0.08);
  }

  stopEngine() {
    if (!this.engineRunning) return;
    try {
      this.noiseSrc?.stop();
      this.engineOsc.stop();
      this.engineSubOsc.stop();
      this.engineLfo?.stop();
      this.noiseSrc?.disconnect();
      this.noiseFilter?.disconnect();
      this.noiseGain?.disconnect();
      this.engineOsc.disconnect();
      this.engineSubOsc.disconnect();
      this.engineLfo?.disconnect();
      this.engineLfoGain?.disconnect();
      this.engineGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    this.noiseSrc = null;
    this.noiseFilter = null;
    this.noiseGain = null;
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineLfo = null;
    this.engineLfoGain = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.engineRunning = false;
  }

  playTone(freq, duration, type = 'sine', volume = 0.24, slideTo = null) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect((this.masterGain || this.ctx.destination));
    osc.start(now);
    osc.stop(now + duration);
  }

  playCoin(value = 5) {
    const base = value >= 500 ? 1150 : value >= 100 ? 980 : 840;
    this.playTone(base, 0.09, 'sine', 0.12, base * 1.35);
  }

  playGem() {
    this.playTone(1046, 0.1, 'triangle', 0.14);
    setTimeout(() => this.playTone(1396, 0.14, 'triangle', 0.14), 55);
  }

  playNitro() {
    this.playTone(220, 0.25, 'sawtooth', 0.14, 680);
    setTimeout(() => this.playTone(520, 0.35, 'triangle', 0.12, 920), 90);
  }

  playFuel() {
    this.playTone(320, 0.12, 'triangle', 0.16, 620);
    setTimeout(() => this.playTone(540, 0.16, 'sine', 0.14, 880), 90);
  }

  playTrick(big = false) {
    this.playTone(523, 0.09, 'square', 0.08);
    setTimeout(() => this.playTone(big ? 784 : 659, 0.14, 'square', 0.09), 75);
  }

  playLevelUp() {
    [523, 659, 784, 1046].forEach((f, idx) => {
      setTimeout(() => this.playTone(f, 0.15, 'triangle', 0.12), idx * 70);
    });
  }

  playLowFuelBeep(timeSec) {
    if (timeSec - this.lastLowFuelBeep < 0.75) return;
    this.lastLowFuelBeep = timeSec;
    this.playTone(440, 0.11, 'square', 0.06);
  }

  playCrash() {
    this.stopEngine();
    this.playTone(150, 0.28, 'sawtooth', 0.22, 42);
    setTimeout(() => this.playTone(95, 0.22, 'triangle', 0.16, 32), 60);
  }

  playClick() {
    this.playTone(620, 0.05, 'triangle', 0.18, 420);
  }
}

export const sound = new SoundManager();
