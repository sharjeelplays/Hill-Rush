class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.8;
    this.masterGain = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.engineSubOsc = null;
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

  startEngine() {
    this.stopMenuMusic();
    this.init();
    if (!this.ctx || this.engineRunning) return;
    const now = this.ctx.currentTime;
    this.engineOsc = this.ctx.createOscillator();
    this.engineSubOsc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    this.engineGain = this.ctx.createGain();

    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.setValueAtTime(55, now);

    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.setValueAtTime(28, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    this.engineGain.gain.setValueAtTime(0, now);

    this.engineOsc.connect(filter);
    this.engineSubOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect((this.masterGain || this.ctx.destination));

    this.engineOsc.start();
    this.engineSubOsc.start();
    this.engineRunning = true;
  }

  updateEngine(rpmRatio, throttleActive) {
    if (!this.ctx || !this.engineRunning || !this.engineGain) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const now = this.ctx.currentTime;
    if (this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    const baseFreq = 42 + rpmRatio * 95;
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
    const targetGain = throttleActive ? 0.16 + rpmRatio * 0.09 : 0.07 + rpmRatio * 0.04;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
  }

  stopEngine() {
    if (!this.engineRunning) return;
    try {
      this.engineOsc.stop();
      this.engineSubOsc.stop();
      this.engineOsc.disconnect();
      this.engineSubOsc.disconnect();
      this.engineGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    this.engineOsc = null;
    this.engineSubOsc = null;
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
