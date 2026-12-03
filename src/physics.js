import { PIXELS_PER_METER, Terrain } from './terrain.js';

export class GameSimulation {
  constructor(stage, vehicle, upgradeLevels, personalBest = 0, boostersAvailable = 0, accumulatedStageTime = 0) {
    this.stage = stage;
    this.vehicle = vehicle;
    this.upgrades = upgradeLevels;
    this.terrain = new Terrain(stage);
    this.terrain.ensureGeneratedUpTo(180);

    // Effective vehicle stats from upgrades
    const engLvl = upgradeLevels.engine || 1;
    const suspLvl = upgradeLevels.suspension || 1;
    const tireLvl = upgradeLevels.tires || 1;
    const awdLvl = upgradeLevels.awd || 1;

    this.torquePower = vehicle.baseTorque * (1 + (engLvl - 1) * 0.085);
    this.maxSpeedPx = (vehicle.maxSpeed + (engLvl - 1) * 1.5) * PIXELS_PER_METER;
    // Suspension upgrades increase shock travel & progressive rebound damping (plush absorption, zero unwanted jumps)
    this.suspLvl = suspLvl;
    this.springK = (140 + (suspLvl - 1) * 6.5) * vehicle.baseSuspension;
    this.damperC = 20 + (suspLvl - 1) * 2.1;
    this.tireGrip = vehicle.baseGrip * (1 + (tireLvl - 1) * 0.065) * stage.grip;
    this.awdFactor = Math.min(1, vehicle.baseAwd + (awdLvl - 1) * 0.05);

    this.restLen = 16 + Math.min(9, (suspLvl - 1) * 0.68);
    const gravityPx = this.stage.gravity * PIXELS_PER_METER * 1.95;
    // Exact static equilibrium compression so vehicle spawns resting calmly without bouncing
    const eqComp = Math.min(
      this.restLen * 0.72,
      Math.max(2.0, (vehicle.mass * gravityPx) / (2 * this.springK * 14))
    );

    this.x = 4 * PIXELS_PER_METER;
    const spawnSlope = this.terrain.getSlopeAngle(this.x);
    const mountY = vehicle.chassisHeight * 0.48;
    const groundY = this.terrain.getHeight(this.x);

    this.angle = spawnSlope;
    this.y = groundY - vehicle.wheelRadius - mountY - (this.restLen - eqComp);
    this.vx = 0;
    this.vy = 0;
    this.omega = 0;

    // Wheel states initialized at equilibrium
    const mounts = this.getWheelMounts();
    const rearWorld = this.localToWorld(mounts.rear.lx, mounts.rear.ly);
    const frontWorld = this.localToWorld(mounts.front.lx, mounts.front.ly);

    this.rearWheel = {
      rot: 0,
      comp: eqComp,
      prevComp: eqComp,
      grounded: true,
      worldX: rearWorld.x,
      worldY:
        this.terrain.getHeight(rearWorld.x) -
        vehicle.wheelRadius * (vehicle.rearWheelScale || 1),
    };
    this.frontWheel = {
      rot: 0,
      comp: eqComp,
      prevComp: eqComp,
      grounded: true,
      worldX: frontWorld.x,
      worldY: this.terrain.getHeight(frontWorld.x) - vehicle.wheelRadius,
    };

    // Run progression & HUD state
    this.time = 0;
    this.totalStageTime = accumulatedStageTime;
    this.finishLineX = null;
    this.stageCompleted = false;
    this.onStageComplete = null;
    this.fuel = 100;
    this.rpm = 0.12;
    this.boost = 0;
    this.boostersAvailable = boostersAvailable;
    this.nitroTimer = 0;
    this.onNitro = null;
    this.coinsCollected = 0;
    this.gemsCollected = 0;
    this.distanceMeters = 0;
    this.maxDistanceMeters = 0;
    this.personalBest = personalBest;
    this.newRecordShown = false;

    // Level goals
    this.level = 1;
    this.levelGoal = stage.goalStart;
    this.levelTargets = [200, 450, 700, 800, 1000, 1250, 1500, 1800, 2200, 2600, 3000];

    // Trick tracking
    this.airTime = 0;
    this.airAngleAccum = 0;
    this.airTimeCount = 0;
    this.backFlipCount = 0;
    this.frontFlipCount = 0;
    this.neckFlipCount = 0;

    // Popups & Particles
    this.popups = [];
    this.banner = { text: `LEVEL ${stage.levelNumber || 1}: ${stage.name}`, timer: 2.6 };
    this.particles = [];

    // Game over state
    this.gameOver = false;
    this.gameOverReason = '';
    this.outOfFuelIdleTimer = 0;
    this.driverHeadBounced = 0;

    // Event callbacks
    this.onCoin = null;
    this.onGem = null;
    this.onFuel = null;
    this.onTrick = null;
    this.onLevelComplete = null;
    this.onGameOver = null;
  }

  activateNitro() {
    if (this.gameOver || this.nitroTimer > 0 || this.boostersAvailable <= 0 || this.fuel <= 0) {
      return false;
    }
    this.boostersAvailable -= 1;
    this.nitroTimer = 3.0;
    this.addPopup('NITRO BOOST!', 'MAX POWER', '#38bdf8');
    if (this.onNitro) this.onNitro();
    return true;
  }

  addPopup(title, subtitle, color = '#ffffff') {
    this.popups.push({
      title,
      subtitle,
      color,
      life: 1.45,
      maxLife: 1.45,
      offsetY: 0,
    });
  }

  emitParticle(x, y, vx, vy, color, size, life) {
    if (this.particles.length > 140) return;
    this.particles.push({ x, y, vx, vy, color, size, life, maxLife: life });
  }

  getWheelMounts() {
    const halfBase = this.vehicle.wheelBase * 0.5;
    const mountY = this.vehicle.chassisHeight * 0.48;
    return {
      rear: { lx: -halfBase, ly: mountY },
      front: { lx: halfBase, ly: mountY },
    };
  }

  localToWorld(lx, ly) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return {
      x: this.x + lx * c - ly * s,
      y: this.y + lx * s + ly * c,
    };
  }

  step(dt, input) {
    if (this.gameOver) {
      this.updateParticles(dt);
      return;
    }

    const clampedDt = Math.min(dt, 0.033);
    this.time += clampedDt;
    this.totalStageTime += clampedDt;
    if (this.finishLineX === null && this.totalStageTime >= this.stage.requiredPlayTimeSec) {
      this.finishLineX = this.x + 28 * PIXELS_PER_METER;
      this.banner = { text: 'FINISH LINE AHEAD!', timer: 3.2 };
      this.addPopup('FINISH LINE!', 'CROSS TO UNLOCK NEXT LEVEL', '#4ade80');
    }

    const currentMeter = Math.max(0, Math.floor(this.x / PIXELS_PER_METER));
    this.terrain.ensureGeneratedUpTo(currentMeter + 120);

    const gas = input.gas && this.fuel > 0;
    const brake = input.brake && this.fuel > 0;

    // Fuel consumption
    if (this.fuel > 0) {
      const drain = (3.2 + (gas || brake ? 4.0 : 0)) * this.vehicle.fuelRate * clampedDt;
      this.fuel = Math.max(0, this.fuel - drain);
    }

    // RPM & Boost gauges
    const targetRpm = gas ? 0.92 : brake ? 0.52 : 0.14;
    this.rpm += (targetRpm - this.rpm) * Math.min(1, clampedDt * 8);
    const speedRatio = Math.min(1, Math.abs(this.vx) / this.maxSpeedPx);
    if (this.nitroTimer > 0) {
      this.nitroTimer = Math.max(0, this.nitroTimer - clampedDt);
    }
    const targetBoost = this.nitroTimer > 0 ? 1.0 : gas ? speedRatio : 0;
    this.boost += (targetBoost - this.boost) * Math.min(1, clampedDt * 6);

    // 4x physics sub-stepping for smooth suspension travel, hill launches, and balanced braking
    const subSteps = 4;
    const subDt = clampedDt / subSteps;
    const gravityPx = this.stage.gravity * PIXELS_PER_METER * 1.95;
    const mounts = this.getWheelMounts();
    const rearRadius = this.vehicle.wheelRadius * (this.vehicle.rearWheelScale || 1);
    const frontRadius = this.vehicle.wheelRadius;

    let anyGrounded = false;
    let bothGrounded = false;

    for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
      let fx = 0;
      let fy = this.vehicle.mass * gravityPx;
      let torque = 0;

      const wheels = [
        {
          key: 'rear',
          state: this.rearWheel,
          mount: mounts.rear,
          radius: rearRadius,
          driveShare: 1.0,
        },
        {
          key: 'front',
          state: this.frontWheel,
          mount: mounts.front,
          radius: frontRadius,
          driveShare: this.awdFactor,
        },
      ];

      let groundedCount = 0;
      const wheelForces = { rear: 0, front: 0 };

      for (const w of wheels) {
        const worldMount = this.localToWorld(w.mount.lx, w.mount.ly);
        const downX = -Math.sin(this.angle);
        const downY = Math.cos(this.angle);

        const maxWheelX = worldMount.x + downX * this.restLen;
        const maxWheelY = worldMount.y + downY * this.restLen;
        const groundY = this.terrain.getHeight(maxWheelX, 0.35);
        const penetration = maxWheelY + w.radius - groundY;

        if (penetration > 0) {
          groundedCount++;
          anyGrounded = true;
          w.state.grounded = true;
          w.state.prevComp = w.state.comp;
          const comp = Math.min(this.restLen + 10, penetration);
          const compVel = Math.max(-220, Math.min(220, (comp - w.state.prevComp) / subDt));
          w.state.comp = comp;

          w.state.worldX = maxWheelX;
          w.state.worldY = groundY - w.radius;

          // Asymmetric shock absorber: softer on compression (smooth dip), firmer on rebound (absorbs without kicking/jumping)
          const dampMul = compVel >= 0 ? 0.14 : 0.24 + (this.suspLvl - 1) * 0.008;
          const normalForce = Math.max(0, this.springK * comp + this.damperC * compVel * dampMul);
          wheelForces[w.key] = normalForce;

          const slope = this.terrain.getSlopeAngle(maxWheelX);
          const nx = Math.sin(slope);
          const ny = -Math.cos(slope);

          fx += nx * normalForce * 14;
          fy += ny * normalForce * 14;

          // Tangential drive / smooth brake force
          const tx = Math.cos(slope);
          const ty = Math.sin(slope);
          const vTangent = this.vx * tx + this.vy * ty;

          if (gas) {
            const speedLimitFactor = Math.max(0.08, 1 - vTangent / this.maxSpeedPx);
            const driveForce =
              this.torquePower * w.driveShare * this.tireGrip * 82 * speedLimitFactor;
            fx += tx * driveForce;
            fy += ty * driveForce;
            w.state.rot += (vTangent / w.radius + 10) * subDt;

            if (stepIdx === 0 && Math.random() < 0.55) {
              this.emitParticle(
                w.state.worldX - tx * 8,
                groundY - 2,
                -tx * (55 + Math.random() * 75),
                -25 - Math.random() * 55,
                this.stage.dirtSpotColor,
                3 + Math.random() * 3.5,
                0.42
              );
            }
          } else if (brake) {
            const brakeForce = this.torquePower * w.driveShare * this.tireGrip * 56;
            if (vTangent > 12) {
              const decel = Math.min(brakeForce * 1.15, vTangent * 9.5);
              fx -= tx * decel;
              fy -= ty * decel;
            } else {
              const revLimit = Math.max(0.1, 1 + vTangent / (this.maxSpeedPx * 0.45));
              fx -= tx * brakeForce * 0.55 * revLimit;
              fy -= ty * brakeForce * 0.55 * revLimit;
            }
            w.state.rot += (vTangent / w.radius) * subDt;
          } else {
            fx -= tx * vTangent * 0.45;
            fy -= ty * vTangent * 0.45;
            w.state.rot += (vTangent / w.radius) * subDt;
          }

          // Bottom-out stop without killing upward launch velocity
          if (penetration > this.restLen + 7) {
            this.y -= (penetration - (this.restLen + 7)) * 0.55;
            if (this.vy > 0) this.vy *= 0.65;
          }
        } else {
          w.state.grounded = false;
          w.state.prevComp = w.state.comp;
          w.state.comp *= 0.85;
          w.state.worldX = maxWheelX;
          w.state.worldY = maxWheelY;
          if (gas) w.state.rot += 12 * subDt;
        }
      }

      bothGrounded = groundedCount === 2;

      // Dynamic pitch balancing on ground + crisp front-wheel drop-back
      if (groundedCount > 0) {
        // Suspension differential creates natural up/down chassis bounce over bumps
        const diffTorque = (wheelForces.rear - wheelForces.front) * 0.016;
        torque += diffTorque;

        const avgSlope = this.terrain.getSlopeAngle(this.x);
        // Subtle weight transfer: slight squat on gas, slight dive on brake, never flipping
        const targetPitchOffset = gas ? -0.07 : brake ? 0.07 : 0;
        const desiredAngle = avgSlope + targetPitchOffset;
        let angleDiff = desiredAngle - this.angle;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

        if (bothGrounded) {
          torque += angleDiff * 15 - this.omega * 4.4;
        } else if (this.rearWheel.grounded && !this.frontWheel.grounded) {
          // Front wheel lifted! Pull nose back down crisply so it doesn't float in the air
          const dropStrength = gas ? 18 : 30;
          torque += angleDiff * dropStrength - this.omega * 3.8;
        } else {
          // Front wheel grounded, rear lifted
          torque += angleDiff * 24 - this.omega * 3.8;
        }
      } else {
        // Mid-air pitch control (full flip capability!)
        if (gas) {
          torque -= this.vehicle.airTorque * 1.15;
        } else if (brake) {
          torque += this.vehicle.airTorque * 1.15;
        } else {
          torque -= this.omega * 0.9;
        }
      }

      // Active Nitro Booster thrust & exhaust flames
      if (this.nitroTimer > 0 && this.fuel > 0) {
        const nitroThrust = this.vehicle.mass * 1250;
        fx += Math.cos(this.angle) * nitroThrust;
        fy += Math.sin(this.angle) * nitroThrust * 0.35;
        if (stepIdx === 0) {
          const tail = this.localToWorld(-this.vehicle.chassisWidth * 0.52, 2);
          this.emitParticle(
            tail.x,
            tail.y,
            -Math.cos(this.angle) * (160 + Math.random() * 120),
            -Math.sin(this.angle) * 60 + (Math.random() - 0.5) * 45,
            Math.random() < 0.5 ? '#38bdf8' : '#facc15',
            4.5 + Math.random() * 4,
            0.28
          );
        }
      }

      // Integrate velocity & position
      this.vx += (fx / this.vehicle.mass) * subDt;
      this.vy += (fy / this.vehicle.mass) * subDt;

      this.vx *= 1 - 0.12 * subDt;
      this.vy *= 1 - 0.05 * subDt;

      this.x += this.vx * subDt;
      this.y += this.vy * subDt;

      if (this.x < 48) {
        this.x = 48;
        if (this.vx < 0) this.vx = 0;
      }

      this.omega += torque * subDt;
      this.omega = Math.max(-9.5, Math.min(9.5, this.omega));
      this.omega *= bothGrounded ? 0.93 : anyGrounded ? 0.955 : 0.988;
      this.angle += this.omega * subDt;
    }

    // Air time & flip tracking
    if (!anyGrounded) {
      this.airTime += clampedDt;
      this.airAngleAccum += this.omega * clampedDt;
    } else {
      if (this.airTime >= 0.55) {
        const bonus = Math.min(300, Math.round((this.airTime * 100) / 25) * 25);
        this.coinsCollected += bonus;
        this.airTimeCount += 1;
        const isBig = this.airTime >= 1.3;
        this.addPopup(
          isBig ? 'BIG AIR TIME' : 'AIR TIME',
          `+${bonus}`,
          isBig ? '#fde047' : '#ffffff'
        );
        if (this.onTrick) this.onTrick(isBig);
      }

      const flips = Math.floor(Math.abs(this.airAngleAccum) / (Math.PI * 1.72));
      if (flips >= 1) {
        const isBack = this.airAngleAccum < 0;
        for (let f = 0; f < flips; f++) {
          this.coinsCollected += 1000;
          if (isBack) this.backFlipCount += 1;
          else this.frontFlipCount += 1;
        }
        this.addPopup(isBack ? 'BACK FLIP' : 'FLIP', `+${flips * 1000}`, '#facc15');
        if (this.onTrick) this.onTrick(true);
      }

      this.airTime = 0;
      this.airAngleAccum = 0;
    }

    // Driver head bob & collision check
    const targetBob = Math.max(-8, Math.min(8, this.vy * 0.015));
    this.driverHeadBounced += (targetBob - this.driverHeadBounced) * Math.min(1, clampedDt * 12);

    const headWorld = this.localToWorld(-6, -this.vehicle.chassisHeight * 0.82);
    const headGroundY = this.terrain.getHeight(headWorld.x);
    if (headWorld.y + 8 >= headGroundY && Math.cos(this.angle) < 0.2) {
      this.triggerGameOver('DRIVER DOWN');
      return;
    }

    // Lava hazard check
    const mNow = this.x / PIXELS_PER_METER;
    const lava = this.terrain.getLavaAt(mNow);
    if (lava && this.y > this.terrain.getBaseHeight(this.x) - 18) {
      this.triggerGameOver('DRIVER DOWN');
      return;
    }

    // Out of fuel check
    if (this.fuel <= 0 && Math.abs(this.vx) < 22) {
      this.outOfFuelIdleTimer += clampedDt;
      if (this.outOfFuelIdleTimer >= 0.75) {
        this.triggerGameOver('OUT OF FUEL');
        return;
      }
    } else {
      this.outOfFuelIdleTimer = 0;
    }

    // Distance & level progression
    this.distanceMeters = Math.max(0, Math.floor(this.x / PIXELS_PER_METER) - 4);
    if (this.distanceMeters > this.maxDistanceMeters) {
      this.maxDistanceMeters = this.distanceMeters;
    }

    if (this.personalBest > 0 && !this.newRecordShown && this.maxDistanceMeters > this.personalBest) {
      this.newRecordShown = true;
      this.addPopup('NEW RECORD!', `${this.maxDistanceMeters}m`, '#4ade80');
    }

    if (this.finishLineX !== null && !this.stageCompleted && this.x >= this.finishLineX) {
      this.stageCompleted = true;
      const prize = this.stage.prize;
      this.coinsCollected += prize.coins;
      this.gemsCollected += prize.gems;
      if (this.onStageComplete) this.onStageComplete(prize);
      this.triggerGameOver(`LEVEL ${this.stage.levelNumber || 1} COMPLETE!`);
      return;
    }

    // Level info is only shown at level start and level completion

    // Collectibles pickup check
    const pickupRadius = 42;
    for (const item of this.terrain.collectibles) {
      if (item.collected) continue;
      const dx = item.x - this.x;
      if (Math.abs(dx) > 90) continue;
      const dy = item.y - this.y;
      if (dx * dx + dy * dy <= pickupRadius * pickupRadius) {
        item.collected = true;
        if (item.type === 'coin') {
          this.coinsCollected += item.value;
          if (this.onCoin) this.onCoin(item.value);
        } else if (item.type === 'gem') {
          this.gemsCollected += 1;
          if (this.onGem) this.onGem();
        } else if (item.type === 'fuel') {
          this.fuel = 100;
          if (this.onFuel) this.onFuel();
        }
      }
    }

    // Update popups & banner
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= clampedDt;
      p.offsetY -= 28 * clampedDt;
      if (p.life <= 0) this.popups.splice(i, 1);
    }
    if (this.banner && this.banner.timer > 0) {
      this.banner.timer -= clampedDt;
    }

    this.updateParticles(clampedDt);
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  triggerGameOver(reason) {
    if (this.gameOver) return;
    this.gameOver = true;
    this.gameOverReason = reason;
    if (this.onGameOver) this.onGameOver(reason);
  }
}
