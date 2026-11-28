import { PIXELS_PER_METER } from './terrain.js';

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cameraX = 0;
    this.cameraY = 0;
  }

  render(sim, width, height) {
    const ctx = this.ctx;
    const stage = sim.stage;

    // Smooth camera follow (vehicle sits ~26% from left)
    const targetCamX = sim.x - width * 0.27;
    const targetCamY = sim.y - height * 0.56;
    if (this.cameraX === 0 && this.cameraY === 0) {
      this.cameraX = targetCamX;
      this.cameraY = targetCamY;
    } else {
      this.cameraX += (targetCamX - this.cameraX) * 0.16;
      this.cameraY += (targetCamY - this.cameraY) * 0.12;
    }

    // Sky background
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, stage.skyTop);
    skyGrad.addColorStop(1, stage.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // Stars for Moon / Night
    if (stage.stars) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 45; i++) {
        const sx = ((i * 197 - this.cameraX * 0.05) % width + width) % width;
        const sy = (i * 89) % (height * 0.65);
        ctx.fillRect(sx, sy, (i % 2) + 1.2, (i % 2) + 1.2);
      }
    }

    // Stadium backdrop for Arena
    if (stage.stadium) {
      this.drawStadiumBackdrop(ctx, width, height);
    } else {
      // Parallax distant mountains
      this.drawParallaxMountains(ctx, width, height, stage.mountainColor);
    }

    ctx.save();
    ctx.translate(-this.cameraX, -this.cameraY);

    // Draw environment props & terrain & bridges
    this.drawEnvironmentProps(ctx, sim, width);
    this.drawTerrain(ctx, sim, width, height);
    if (sim.finishLineX !== null) {
      this.drawFinishLine(ctx, sim);
    }

    // Draw collectibles
    this.drawCollectibles(ctx, sim, width);

    // Draw particles
    for (const p of sim.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Draw vehicle & driver
    this.drawVehicle(ctx, sim);

    // Draw world popups (AIR TIME, BACK FLIP, etc.)
    this.drawPopups(ctx, sim);

    ctx.restore();

    // Night headlight mask
    if (stage.dark) {
      this.drawNightHeadlight(ctx, sim, width, height);
    }

    // Center level banner
    if (sim.banner && sim.banner.timer > 0) {
      ctx.save();
      const alpha = Math.min(1, sim.banner.timer * 1.5);
      ctx.globalAlpha = alpha;
      ctx.font = '900 32px Impact, Arial Black, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#111827';
      ctx.strokeText(sim.banner.text, width * 0.5, height * 0.34);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(sim.banner.text, width * 0.5, height * 0.34);
      ctx.restore();
    }

    // Low fuel warning overlay
    if (sim.fuel > 0 && sim.fuel < 25 && !sim.gameOver) {
      const pulse = 0.55 + 0.45 * Math.sin(sim.time * 10);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.font = '900 28px Impact, Arial Black, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#450a0a';
      ctx.strokeText('FUEL LOW', width * 0.5, height * 0.54);
      ctx.fillStyle = '#ef4444';
      ctx.fillText('FUEL LOW', width * 0.5, height * 0.54);
      ctx.restore();
    }
  }

  drawParallaxMountains(ctx, width, height, color) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.38;
    ctx.beginPath();
    ctx.moveTo(0, height);
    const step = 90;
    for (let sx = 0; sx <= width + step; sx += step) {
      const wx = sx + this.cameraX * 0.18;
      const mh = Math.sin(wx * 0.0035) * 65 + Math.cos(wx * 0.007) * 35;
      ctx.lineTo(sx, height * 0.62 + mh);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawStadiumBackdrop(ctx, width, height) {
    ctx.fillStyle = 'rgba(20, 30, 48, 0.55)';
    ctx.fillRect(0, height * 0.25, width, height * 0.5);
    // Bleacher rows
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let y = height * 0.3; y < height * 0.68; y += 18) {
      ctx.fillRect(0, y, width, 4);
    }
    // Spotlights
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#fef9c3';
    for (let i = 0; i < 3; i++) {
      const lx = ((i * 420 - this.cameraX * 0.25) % (width + 200) + width + 200) % (width + 200) - 100;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx - 90, height * 0.75);
      ctx.lineTo(lx + 90, height * 0.75);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }


  drawEnvironmentProps(ctx, sim, width) {
    const prop = sim.stage.propType || 'trees';
    const step = 220;
    const startX = Math.floor((this.cameraX - 100) / step) * step;
    const endX = this.cameraX + width + 140;

    for (let px = startX; px <= endX; px += step) {
      const m = px / PIXELS_PER_METER;
      if (m < 8 || sim.terrain.getBridgeAt(m)) continue;
      const py = sim.terrain.getBaseHeight(px);

      ctx.save();
      ctx.translate(px, py);
      if (prop === 'trees' || prop === 'snow') {
        ctx.fillStyle = '#5c3a21';
        ctx.fillRect(-5, -28, 10, 30);
        ctx.fillStyle = prop === 'snow' ? '#e2e8f0' : '#2d7a2b';
        ctx.beginPath();
        ctx.moveTo(0, -82);
        ctx.lineTo(-26, -24);
        ctx.lineTo(26, -24);
        ctx.closePath();
        ctx.fill();
      } else if (prop === 'cacti') {
        ctx.fillStyle = '#15803d';
        ctx.fillRect(-6, -54, 12, 56);
        ctx.fillRect(-20, -40, 14, 8);
        ctx.fillRect(-20, -52, 8, 16);
        ctx.fillRect(6, -34, 14, 8);
        ctx.fillRect(12, -48, 8, 18);
      } else if (prop === 'palm') {
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(10, -40, -6, -78);
        ctx.stroke();
        ctx.fillStyle = '#16a34a';
        for (let a = -2; a <= 2; a++) {
          ctx.beginPath();
          ctx.ellipse(-6 + a * 12, -78 + Math.abs(a) * 4, 16, 5, a * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (prop === 'crystals') {
        ctx.fillStyle = 'rgba(129, 140, 248, 0.78)';
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(-4, -56);
        ctx.lineTo(8, -42);
        ctx.lineTo(14, 0);
        ctx.closePath();
        ctx.fill();
      } else if (prop === 'lamps' || prop === 'neon') {
        ctx.fillStyle = '#334155';
        ctx.fillRect(-3, -72, 6, 74);
        ctx.fillStyle = prop === 'neon' ? '#22d3ee' : '#fef08a';
        ctx.beginPath();
        ctx.arc(0, -75, 8, 0, Math.PI * 2);
        ctx.fill();
      } else if (prop === 'ruins') {
        ctx.fillStyle = '#57534e';
        ctx.fillRect(-14, -46, 10, 48);
        ctx.fillRect(6, -34, 10, 36);
      } else if (prop === 'craters') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
        ctx.beginPath();
        ctx.ellipse(0, 8, 28, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawFinishLine(ctx, sim) {
    const fx = sim.finishLineX;
    const fy = sim.terrain.getHeight(fx);
    ctx.save();
    // Poles
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(fx - 6, fy - 140, 12, 142);
    // Checkered banner
    const bw = 72;
    const bh = 34;
    const cols = 6;
    const rows = 3;
    const cw = bw / cols;
    const ch = bh / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0f172a';
        ctx.fillRect(fx - bw / 2 + c * cw, fy - 140 + r * ch, cw, ch);
      }
    }
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.strokeRect(fx - bw / 2, fy - 140, bw, bh);
    ctx.restore();
  }

  drawTerrain(ctx, sim, width, height) {
    const startX = Math.floor(this.cameraX / 16) * 16 - 32;
    const endX = startX + width + 96;
    const bottomY = this.cameraY + height + 180;
    const terrain = sim.terrain;
    const stage = sim.stage;

    // Draw bridges underneath/over chasms
    for (const b of terrain.bridges) {
      const bx1 = b.startMeter * PIXELS_PER_METER;
      const bx2 = b.endMeter * PIXELS_PER_METER;
      if (bx2 < startX || bx1 > endX) continue;

      // Chasm water/void
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.fillRect(bx1, terrain.getBaseHeight(bx1) + 18, bx2 - bx1, 350);

      // Rope & wooden planks
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 6;
      ctx.beginPath();
      const segs = 18;
      for (let i = 0; i <= segs; i++) {
        const px = bx1 + ((bx2 - bx1) * i) / segs;
        const py = terrain.getHeight(px, 0.2);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.fillStyle = '#b45309';
      for (let i = 0; i < segs; i++) {
        const px = bx1 + ((bx2 - bx1) * i) / segs;
        const py = terrain.getHeight(px, 0.2);
        ctx.fillRect(px, py - 3, (bx2 - bx1) / segs - 3, 7);
      }
    }

    // Draw lava pits in Arena
    for (const l of terrain.lavaPits) {
      const lx1 = l.startMeter * PIXELS_PER_METER;
      const lx2 = l.endMeter * PIXELS_PER_METER;
      if (lx2 < startX || lx1 > endX) continue;
      const ly = terrain.getBaseHeight((lx1 + lx2) * 0.5) - 10;
      const lavaGrad = ctx.createLinearGradient(0, ly, 0, ly + 80);
      lavaGrad.addColorStop(0, '#fef08a');
      lavaGrad.addColorStop(0.35, '#f97316');
      lavaGrad.addColorStop(1, '#dc2626');
      ctx.fillStyle = lavaGrad;
      ctx.fillRect(lx1, ly, lx2 - lx1, 140);
    }

    // Solid ground segments (skip chasm gaps under bridges)
    ctx.fillStyle = stage.dirtColor;
    ctx.beginPath();
    ctx.moveTo(startX, bottomY);
    for (let x = startX; x <= endX; x += 14) {
      const m = x / PIXELS_PER_METER;
      const b = terrain.getBridgeAt(m);
      const y = b ? terrain.getBaseHeight(x) + 190 : terrain.getBaseHeight(x);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(endX, bottomY);
    ctx.closePath();
    ctx.fill();

    // Dirt texture circles
    ctx.fillStyle = stage.dirtSpotColor;
    const spotStep = 64;
    const firstSpotX = Math.floor(startX / spotStep) * spotStep;
    for (let sx = firstSpotX; sx <= endX; sx += spotStep) {
      const m = sx / PIXELS_PER_METER;
      if (terrain.getBridgeAt(m)) continue;
      const base = terrain.getBaseHeight(sx);
      for (let row = 0; row < 3; row++) {
        const ox = sx + ((row * 29 + sx * 3) % 36);
        const oy = base + 38 + row * 48 + ((sx * 7) % 24);
        const r = 8 + ((sx + row * 13) % 9);
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Grass / Top crust
    ctx.strokeStyle = stage.grassColor;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let drawing = false;
    for (let x = startX; x <= endX; x += 14) {
      const m = x / PIXELS_PER_METER;
      if (terrain.getBridgeAt(m)) {
        drawing = false;
        continue;
      }
      const y = terrain.getBaseHeight(x) + 4;
      if (!drawing) {
        ctx.moveTo(x, y);
        drawing = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();

    // Grass top highlight
    ctx.strokeStyle = stage.grassHighlight;
    ctx.lineWidth = 4;
    ctx.beginPath();
    drawing = false;
    for (let x = startX; x <= endX; x += 14) {
      const m = x / PIXELS_PER_METER;
      if (terrain.getBridgeAt(m)) {
        drawing = false;
        continue;
      }
      const y = terrain.getBaseHeight(x);
      if (!drawing) {
        ctx.moveTo(x, y);
        drawing = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }

  drawCollectibles(ctx, sim, width) {
    const minX = this.cameraX - 60;
    const maxX = this.cameraX + width + 60;

    for (const item of sim.terrain.collectibles) {
      if (item.collected || item.x < minX || item.x > maxX) continue;

      if (item.type === 'coin') {
        const r = item.value >= 500 ? 17 : item.value >= 100 ? 15.5 : 14;
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(item.x, item.y, r - 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#92400e';
        ctx.font = 'bold 11px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(item.value), item.x, item.y + 0.5);
      } else if (item.type === 'gem') {
        ctx.save();
        ctx.translate(item.x, item.y + Math.sin(sim.time * 4 + item.x) * 3);
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#0369a1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-10, -8);
        ctx.lineTo(10, -8);
        ctx.lineTo(14, 0);
        ctx.lineTo(0, 14);
        ctx.lineTo(-14, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.moveTo(-5, -6);
        ctx.lineTo(5, -6);
        ctx.lineTo(0, 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (item.type === 'fuel') {
        ctx.save();
        ctx.translate(item.x, item.y);
        // Red jerrycan
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-13, -15, 26, 30, 4);
        ctx.fill();
        ctx.stroke();
        // Nozzle
        ctx.fillStyle = '#eab308';
        ctx.fillRect(6, -21, 6, 7);
        // Handle cutout
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(-8, -11, 10, 4);
        // White X
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-7, -2);
        ctx.lineTo(7, 9);
        ctx.moveTo(7, -2);
        ctx.lineTo(-7, 9);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  drawVehicle(ctx, sim) {
    const v = sim.vehicle;

    // Suspension struts
    const mounts = sim.getWheelMounts();
    const rearMount = sim.localToWorld(mounts.rear.lx, mounts.rear.ly);
    const frontMount = sim.localToWorld(mounts.front.lx, mounts.front.ly);

    ctx.strokeStyle = '#4b5563';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(rearMount.x, rearMount.y);
    ctx.lineTo(sim.rearWheel.worldX, sim.rearWheel.worldY);
    ctx.moveTo(frontMount.x, frontMount.y);
    ctx.lineTo(sim.frontWheel.worldX, sim.frontWheel.worldY);
    ctx.stroke();

    // Chassis + driver
    ctx.save();
    ctx.translate(sim.x, sim.y);
    ctx.rotate(sim.angle);
    this.drawVehicleBody(ctx, v, sim.driverHeadBounced);
    ctx.restore();

    // Wheels
    const rearRadius = v.wheelRadius * (v.rearWheelScale || 1);
    this.drawWheel(ctx, sim.rearWheel.worldX, sim.rearWheel.worldY, rearRadius, sim.rearWheel.rot);
    this.drawWheel(ctx, sim.frontWheel.worldX, sim.frontWheel.worldY, v.wheelRadius, sim.frontWheel.rot);
  }

  drawVehicleBody(ctx, v, headBob = 0) {
    const w = v.chassisWidth;
    const h = v.chassisHeight;

    // Driver (Bill)
    ctx.save();
    ctx.translate(-6, -h * 0.42 + headBob * 0.35);
    // Torso
    ctx.fillStyle = '#334155';
    ctx.fillRect(-7, -14, 14, 18);
    // Head
    ctx.fillStyle = '#f4c7a1';
    ctx.beginPath();
    ctx.arc(0, -21, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Red cap
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(-1, -24, 9.5, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-10, -26, 22, 4);
    ctx.restore();

    // Vehicle body
    ctx.fillStyle = v.color;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.5;

    if (v.category === 'bike') {
      if (v.id === 'chopper') {
        // Chopper long fork & cruiser tank
        ctx.strokeStyle = v.accentColor;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(w * 0.12, -h * 0.55);
        ctx.lineTo(w * 0.46, h * 0.35);
        ctx.stroke();
        ctx.fillStyle = v.color;
        ctx.beginPath();
        ctx.roundRect(-w * 0.44, -h * 0.35, w * 0.62, h * 0.5, 6);
        ctx.fill();
        ctx.stroke();
      } else if (v.id === 'quadbike') {
        // Quad ATV boxy fenders
        ctx.beginPath();
        ctx.roundRect(-w * 0.46, -h * 0.45, w * 0.92, h * 0.6, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = v.accentColor;
        ctx.fillRect(-w * 0.2, -h * 0.55, w * 0.4, 6);
      } else if (v.id === 'superbike') {
        // Aerodynamic sport fairing
        ctx.beginPath();
        ctx.moveTo(-w * 0.46, 2);
        ctx.lineTo(-w * 0.28, -h * 0.6);
        ctx.lineTo(w * 0.25, -h * 0.55);
        ctx.lineTo(w * 0.48, -h * 0.15);
        ctx.lineTo(w * 0.38, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Motocross / Dirt Bike / Minibike
        ctx.beginPath();
        ctx.moveTo(-w * 0.45, 4);
        ctx.lineTo(-w * 0.2, -h * 0.55);
        ctx.lineTo(w * 0.28, -h * 0.48);
        ctx.lineTo(w * 0.46, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (v.id === 'racecar') {
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, 8);
      ctx.lineTo(-w * 0.42, -h * 0.65);
      ctx.lineTo(w * 0.12, -h * 0.5);
      ctx.lineTo(w * 0.5, 4);
      ctx.lineTo(w * 0.5, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Rear spoiler
      ctx.fillStyle = v.accentColor;
      ctx.fillRect(-w * 0.52, -h * 1.15, 14, 6);
    } else {
      // Classic Jeep / Truck / Tractor / Moonlander body
      ctx.beginPath();
      ctx.roundRect(-w * 0.48, -h * 0.3, w * 0.96, h * 0.72, 7);
      ctx.fill();
      ctx.stroke();

      // Hood & windshield / rollbar
      ctx.fillStyle = v.accentColor;
      ctx.fillRect(w * 0.14, -h * 0.25, w * 0.3, 6);

      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      // Windshield
      ctx.moveTo(w * 0.12, -h * 0.3);
      ctx.lineTo(w * 0.04, -h * 0.92);
      // Rollbar / Antenna
      ctx.moveTo(-w * 0.35, -h * 0.3);
      ctx.lineTo(-w * 0.42, -h * 1.1);
      ctx.stroke();

      // Headlight
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(w * 0.46, -2, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawWheel(ctx, x, y, radius, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    // Tire
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#030712';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Rim
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // Spokes to show rotation clearly
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * radius * 0.48, Math.sin(a) * radius * 0.48);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawPopups(ctx, sim) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const p of sim.popups) {
      const alpha = Math.min(1, p.life / (p.maxLife * 0.4));
      ctx.globalAlpha = alpha;
      const px = sim.x + 15;
      const py = sim.y - 80 + p.offsetY;

      ctx.font = '900 22px Impact, Arial Black, sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(p.title, px, py);
      ctx.fillStyle = p.color;
      ctx.fillText(p.title, px, py);

      if (p.subtitle) {
        ctx.font = '900 20px Impact, Arial Black, sans-serif';
        ctx.strokeText(p.subtitle, px, py + 23);
        ctx.fillStyle = '#fde047';
        ctx.fillText(p.subtitle, px, py + 23);
      }
    }
    ctx.restore();
  }

  drawNightHeadlight(ctx, sim, width, height) {
    const screenX = sim.x - this.cameraX;
    const screenY = sim.y - this.cameraY;
    ctx.save();
    ctx.fillStyle = 'rgba(2, 4, 12, 0.86)';
    ctx.beginPath();
    ctx.rect(0, 0, width, height);

    // Cutout cone ahead of car
    const a = sim.angle;
    const coneLen = 420;
    const spread = 0.36;
    ctx.moveTo(screenX + Math.cos(a) * 30, screenY + Math.sin(a) * 30);
    ctx.lineTo(
      screenX + Math.cos(a - spread) * coneLen,
      screenY + Math.sin(a - spread) * coneLen
    );
    ctx.lineTo(
      screenX + Math.cos(a + spread) * coneLen,
      screenY + Math.sin(a + spread) * coneLen
    );
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.restore();
  }
}

export function drawVehicleThumbnail(canvas, vehicle) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Subtle ground line
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, h - 18, w, 18);
  ctx.fillStyle = '#58b92c';
  ctx.fillRect(0, h - 22, w, 5);

  ctx.save();
  ctx.translate(w * 0.5, h * 0.56);
  const scale = Math.min(w / 150, h / 95);
  ctx.scale(scale, scale);

  const renderer = new GameRenderer(canvas);
  renderer.drawVehicleBody(ctx, vehicle, 0);
  const halfBase = vehicle.wheelBase * 0.5;
  const mountY = vehicle.chassisHeight * 0.55;
  const rearRadius = vehicle.wheelRadius * (vehicle.rearWheelScale || 1);
  renderer.drawWheel(ctx, -halfBase, mountY, rearRadius, 0.3);
  renderer.drawWheel(ctx, halfBase, mountY, vehicle.wheelRadius, 0.3);
  ctx.restore();
}
