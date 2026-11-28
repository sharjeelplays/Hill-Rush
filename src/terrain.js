export const PIXELS_PER_METER = 24;

export class Terrain {
  constructor(stage) {
    this.stage = stage;
    this.seed = this.hashString(stage.id);
    this.collectibles = [];
    this.generatedUpToMeter = 0;
    this.nextFuelMeter = 85;
    this.bridges = [];
    this.nextBridgeMeter = stage.bridgeFrequency > 0 ? 105 : Infinity;
    this.lavaPits = [];
    this.nextLavaMeter = stage.lava ? 42 : Infinity;
  }

  hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % 10000;
  }

  getBridgeAt(meter) {
    for (const b of this.bridges) {
      if (meter >= b.startMeter && meter <= b.endMeter) {
        return b;
      }
    }
    return null;
  }

  getLavaAt(meter) {
    for (const l of this.lavaPits) {
      if (meter >= l.startMeter && meter <= l.endMeter) {
        return l;
      }
    }
    return null;
  }

  // Returns ground Y in world pixels (larger Y = lower on screen)
  getBaseHeight(x) {
    const m = Math.max(0, x / PIXELS_PER_METER);
    if (m < 14) {
      return 420;
    }
    const fade = Math.min(1, (m - 14) / 22);
    const diff = (1 + Math.min(2.1, m / 780)) * this.stage.amplitudeScale;
    const s = this.seed * 0.13;

    const h =
      Math.sin(m * 0.055 + s) * 44 +
      Math.sin(m * 0.125 + s * 1.7) * 26 +
      Math.cos(m * 0.023 + s * 0.6) * 58 +
      Math.sin(m * 0.24 + s * 2.3) * 11;

    return 420 + h * fade * diff;
  }

  getHeight(x, wheelLoadFactor = 0) {
    const m = x / PIXELS_PER_METER;
    const bridge = this.getBridgeAt(m);
    if (bridge) {
      const t = (m - bridge.startMeter) / (bridge.endMeter - bridge.startMeter);
      const startY = this.getBaseHeight(bridge.startMeter * PIXELS_PER_METER);
      const endY = this.getBaseHeight(bridge.endMeter * PIXELS_PER_METER);
      const linearY = startY + (endY - startY) * t;
      const sag = Math.sin(t * Math.PI) * (14 + wheelLoadFactor * 8);
      return linearY + sag;
    }
    return this.getBaseHeight(x);
  }

  getSlopeAngle(x) {
    const dx = 6;
    const y1 = this.getHeight(x - dx);
    const y2 = this.getHeight(x + dx);
    return Math.atan2(y2 - y1, dx * 2);
  }

  ensureGeneratedUpTo(targetMeter) {
    while (this.generatedUpToMeter < targetMeter) {
      const chunkStart = this.generatedUpToMeter;
      const chunkEnd = chunkStart + 40;

      // Spawn bridge if due
      if (chunkStart >= this.nextBridgeMeter) {
        const width = 20 + ((chunkStart * 7) % 6);
        this.bridges.push({
          startMeter: chunkStart,
          endMeter: chunkStart + width,
        });
        // Coins over the bridge
        this.spawnCoinArc(chunkStart + 2, chunkStart + width - 2, -55, [100, 25, 25, 5, 5, 5]);
        this.nextBridgeMeter = chunkStart + this.stage.bridgeFrequency + ((chunkStart * 13) % 45);
      }

      // Spawn lava pit in arena
      if (this.stage.lava && chunkStart >= this.nextLavaMeter) {
        this.lavaPits.push({
          startMeter: chunkStart,
          endMeter: chunkStart + 18,
        });
        this.nextLavaMeter = chunkStart + 95 + ((chunkStart * 11) % 35);
      }

      // Spawn fuel can
      if (this.nextFuelMeter >= chunkStart && this.nextFuelMeter < chunkEnd) {
        const fx = this.nextFuelMeter * PIXELS_PER_METER;
        const fy = this.getHeight(fx) - 24;
        this.collectibles.push({
          id: `fuel_${this.nextFuelMeter}`,
          type: 'fuel',
          x: fx,
          y: fy,
          collected: false,
        });
        this.nextFuelMeter += 88 + ((this.nextFuelMeter * 3) % 18);
      }

      // Spawn coin arcs with comfortable spacing (~120m apart) so track feels clean
      const arcStart = chunkStart + 10;
      const arcEnd = chunkStart + 26;
      if (chunkStart > 0 && chunkStart % 120 === 0 && !this.getBridgeAt(arcStart)) {
        const values =
          chunkStart > 400
            ? [500, 100, 100, 25, 25, 5]
            : chunkStart > 150
            ? [100, 100, 25, 25, 5]
            : [100, 25, 25, 5, 5];
        this.spawnCoinArc(arcStart, arcEnd, -36, values);
      }

      if (chunkStart > 20 && chunkStart % 80 === 0) {
        const gx = (chunkStart + 30) * PIXELS_PER_METER;
        const gy = this.getHeight(gx) - 52;
        this.collectibles.push({
          id: `gem_${chunkStart}`,
          type: 'gem',
          x: gx,
          y: gy,
          collected: false,
        });
      }

      this.generatedUpToMeter = chunkEnd;
    }
  }

  spawnCoinArc(startMeter, endMeter, heightOffset, values) {
    const count = values.length;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const m = startMeter + (endMeter - startMeter) * t;
      const x = m * PIXELS_PER_METER;
      const arcLift = Math.sin(t * Math.PI) * Math.abs(heightOffset);
      const y = this.getHeight(x) - 26 - arcLift;
      this.collectibles.push({
        id: `coin_${Math.round(m * 10)}_${i}`,
        type: 'coin',
        value: values[i],
        x,
        y,
        collected: false,
      });
    }
  }
}
