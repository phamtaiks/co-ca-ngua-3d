import { FACTIONS } from '../../../../shared/factions.js';
import { getTrackCoord } from '../../../../shared/boardLayout.js';
import { createVanKiemVFX } from './VanKiemVFX.js';
import { createThienThachVFX } from './ThienThachVFX.js';
import { createPlasmaVFX } from './PlasmaVFX.js';
import { createHoDenVFX } from './HoDenVFX.js';
import { createImpactShockwaveVFX } from './ImpactShockwaveVFX.js';

export class VfxManager {
  constructor(scene, particleScale = 1) {
    this.scene = scene;
    this.particleScale = particleScale;
    /** @type {Array<{update: Function, isDone: Function, dispose: Function}>} */
    this.effects = [];
  }

  setParticleScale(scale) {
    this.particleScale = scale ?? 1;
  }

  playSkillVFX(skillEvent) {
    const impactCoord =
      typeof skillEvent.impactTrackIndex === 'number'
        ? getTrackCoord(skillEvent.impactTrackIndex)
        : { x: 0, y: 0, z: 0 };

    const faction = FACTIONS[skillEvent.casterFactionId];
    const color = faction ? faction.color : 0xf5d061;
    const accentColor = faction ? faction.accentColor : 0xffffff;

    let fx = null;
    let shockDelay = 0.22;

    if (skillEvent.skillId === 'van_kiem') {
      fx = createVanKiemVFX(this.scene, { targetPos: impactCoord }, this.particleScale);
      shockDelay = 0.28;
    } else if (skillEvent.skillId === 'thien_thach') {
      fx = createThienThachVFX(this.scene, { targetPos: impactCoord }, this.particleScale);
      shockDelay = 0.42;
    } else if (skillEvent.skillId === 'xung_plasma') {
      const fromCoord =
        typeof skillEvent.fromTrackIndex === 'number'
          ? getTrackCoord(skillEvent.fromTrackIndex)
          : impactCoord;
      const toCoord =
        typeof skillEvent.toTrackIndex === 'number'
          ? getTrackCoord(skillEvent.toTrackIndex)
          : impactCoord;
      fx = createPlasmaVFX(
        this.scene,
        { fromPos: fromCoord, toPos: toCoord },
        this.particleScale
      );
      shockDelay = 0.12;
    } else if (skillEvent.skillId === 'ho_den') {
      fx = createHoDenVFX(this.scene, { targetPos: impactCoord }, this.particleScale);
      shockDelay = 0.25;
    }

    if (fx) {
      this.effects.push(fx);
    }

    // Luôn bổ sung vòng sóng xung kích sát mặt bàn + chớp sáng va chạm cho cả 4 tuyệt kỹ
    const shockwave = createImpactShockwaveVFX(
      this.scene,
      { targetPos: impactCoord, color, accentColor, delay: shockDelay },
      this.particleScale
    );
    this.effects.push(shockwave);

    return impactCoord;
  }

  update(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.update(dt);
      if (fx.isDone()) {
        fx.dispose();
        this.effects.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const fx of this.effects) fx.dispose();
    this.effects = [];
  }
}
