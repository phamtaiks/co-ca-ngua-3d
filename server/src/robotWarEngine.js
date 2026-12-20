import crypto from 'node:crypto';
import {
  calculateMechaStats,
  getDefaultTechLevels,
} from '../../shared/robotWar.js';

const MAX_ROUNDS = 25;

function randFloat() {
  return crypto.randomInt(0, 10000) / 10000;
}

function buildMechaUnit(side, slotIndex, mechaSlot, techLevels, powerScale = 1) {
  const calc = calculateMechaStats(mechaSlot, techLevels);
  const maxHp = Math.max(200, Math.round(calc.maxHp * powerScale));
  const atk = Math.max(30, Math.round(calc.atk * powerScale));
  const armor = Math.max(15, Math.round(calc.armor * powerScale));

  return {
    uid: `${side}_${slotIndex}_${calc.chassis.id}`,
    side, // 'player' | 'defender'
    slotIndex,
    chassisId: calc.chassis.id,
    name: calc.chassis.name,
    role: calc.chassis.role,
    icon: calc.chassis.icon,
    colorHex: calc.chassis.colorHex,
    gradient: calc.chassis.gradient,
    weapon: calc.weapon,
    level: calc.level,
    maxHp,
    hp: maxHp,
    atk,
    armor,
    spd: calc.spd,
    crit: calc.crit,
    droneChance: calc.droneChance,
    empChance: calc.empChance,
    armorPierce: calc.armorPierce,
    energy: 30, // Năng lượng vũ khí (100 = kích hoạt Module Vũ Khí hiện đại)
    shield: 0,
    reflectTurns: 0,
    reflectPct: 0,
    empTurns: 0, // Bị nhiễu EMP: -30% sát thương
    weaponLocked: false, // Bị khóa vũ khí 1 lượt
    alive: true,
  };
}

function snapshotMecha(u) {
  return {
    uid: u.uid,
    side: u.side,
    slotIndex: u.slotIndex,
    chassisId: u.chassisId,
    name: u.name,
    role: u.role,
    icon: u.icon,
    colorHex: u.colorHex,
    gradient: u.gradient,
    weaponId: u.weapon.id,
    weaponName: u.weapon.name,
    weaponIcon: u.weapon.icon,
    level: u.level,
    maxHp: u.maxHp,
    hp: u.hp,
    shield: u.shield,
    energy: u.energy,
    spd: u.spd,
    alive: u.alive,
  };
}

function calcMechaDamage(attacker, defender, mult = 1, bonusCrit = 0, extraPierce = 0) {
  const empPenalty = attacker.empTurns > 0 ? 0.7 : 1.0;
  const pierce = Math.min(0.85, attacker.armorPierce + extraPierce);
  const effArmor = Math.max(5, defender.armor * (1 - pierce));
  const mitigation = 200 / (200 + effArmor);
  const isCrit = randFloat() < Math.min(0.95, attacker.crit + bonusCrit);
  const variance = 0.94 + randFloat() * 0.12;

  let dmg = attacker.atk * mult * empPenalty * mitigation * variance;
  if (isCrit) dmg *= 1.5;
  return { damage: Math.max(15, Math.round(dmg)), isCrit };
}

function applyMechaHit(attacker, target, damage) {
  let rem = damage;
  let absorbed = 0;
  if (target.shield > 0) {
    absorbed = Math.min(target.shield, rem);
    target.shield -= absorbed;
    rem -= absorbed;
  }
  target.hp = Math.max(0, target.hp - rem);
  const died = target.hp <= 0;
  if (died) {
    target.alive = false;
    target.shield = 0;
  } else {
    target.energy = Math.min(100, target.energy + 20);
  }

  let reflectedDmg = 0;
  if (target.reflectTurns > 0 && attacker.alive && rem > 0) {
    reflectedDmg = Math.max(8, Math.round(rem * (target.reflectPct || 0.22)));
    attacker.hp = Math.max(1, attacker.hp - reflectedDmg);
  }

  return { hpDamage: rem, absorbed, died, reflectedDmg };
}

/**
 * Mô phỏng trận chiến Mecha 3v3 (Laser, Railgun, Tên Lửa Hành Trình, Khiên Aegis, Bầy Drone & Xung EMP).
 */
export function simulateRobotWarBattle(
  playerBay = [],
  playerTech = getDefaultTechLevels(),
  defenderBay = [],
  defenderTech = getDefaultTechLevels(),
  defenderScale = 1
) {
  const playerTeam = playerBay
    .slice(0, 3)
    .map((slot, idx) => buildMechaUnit('player', idx, slot, playerTech, 1));
  const defenderTeam = defenderBay
    .slice(0, 3)
    .map((slot, idx) => buildMechaUnit('defender', idx, slot, defenderTech, defenderScale));

  const initialState = {
    playerTeam: playerTeam.map(snapshotMecha),
    defenderTeam: defenderTeam.map(snapshotMecha),
  };

  const events = [];
  let winner = null;
  let roundsPlayed = 0;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    roundsPlayed = round;
    const order = [...playerTeam, ...defenderTeam]
      .filter((u) => u.alive)
      .sort((a, b) => b.spd - a.spd || (a.side === 'player' ? -1 : 1));

    for (const actor of order) {
      if (!actor.alive) continue;
      const allies = (actor.side === 'player' ? playerTeam : defenderTeam).filter((u) => u.alive);
      const foes = (actor.side === 'player' ? defenderTeam : playerTeam).filter((u) => u.alive);
      if (foes.length === 0) {
        winner = actor.side;
        break;
      }

      // Kiểm tra bị EMP khóa vũ khí lượt này
      if (actor.weaponLocked) {
        actor.weaponLocked = false;
        events.push({
          round,
          type: 'emp_locked',
          actorUid: actor.uid,
          actorName: actor.name,
          actorSide: actor.side,
          text: `📡 ${actor.name} bị Xung EMP khóa hệ thống vũ khí 1 lượt!`,
        });
        if (actor.empTurns > 0) actor.empTurns -= 1;
        if (actor.reflectTurns > 0) actor.reflectTurns -= 1;
        continue;
      }

      const fireSpecial = actor.energy >= 100;
      const effects = [];
      let vfxKind = 'laser';
      let actionLabel = `${actor.name} khai hỏa Laser`;

      if (!fireSpecial) {
        const target = foes[0];
        const { damage, isCrit } = calcMechaDamage(actor, target, 1.0, 0, 0);
        actor.energy = Math.min(100, actor.energy + 35);
        const res = applyMechaHit(actor, target, damage);

        let droneDmg = 0;
        if (target.alive && randFloat() < actor.droneChance) {
          droneDmg = Math.max(12, Math.round(damage * 0.45));
          const dRes = applyMechaHit(actor, target, droneDmg);
          if (dRes.died) res.died = true;
        }

        let empApplied = false;
        let empLockedApplied = false;
        if (target.alive && randFloat() < actor.empChance) {
          empApplied = true;
          target.empTurns = 1;
          if (randFloat() < 0.35) {
            target.weaponLocked = true;
            empLockedApplied = true;
          }
        }

        effects.push({
          targetUid: target.uid,
          targetName: target.name,
          damage,
          droneDmg,
          isCrit,
          empApplied,
          empLockedApplied,
          reflectedDmg: res.reflectedDmg,
          died: res.died,
          targetHp: target.hp,
          targetShield: target.shield,
          targetEnergy: target.energy,
        });
      } else {
        actor.energy = 0;
        const wp = actor.weapon;
        actionLabel = `${wp.icon} ${wp.name}`;

        if (wp.type === 'aegis_team_shield') {
          vfxKind = 'shield';
          const shieldAmt = Math.round(actor.maxHp * (wp.shieldHpPct || 0.28));
          for (const ally of allies) {
            ally.shield += shieldAmt;
            ally.reflectTurns = 2;
            ally.reflectPct = wp.reflectPct || 0.22;
            effects.push({
              targetUid: ally.uid,
              targetName: ally.name,
              shieldGain: shieldAmt,
              targetHp: ally.hp,
              targetShield: ally.shield,
              targetEnergy: ally.energy,
            });
          }
        } else if (wp.type === 'missile_aoe') {
          vfxKind = 'missile';
          for (const foe of foes) {
            const { damage, isCrit } = calcMechaDamage(actor, foe, wp.mult || 1.18, 0, 0);
            const res = applyMechaHit(actor, foe, damage);
            let droneDmg = 0;
            if (foe.alive && randFloat() < actor.droneChance * 0.7) {
              droneDmg = Math.max(10, Math.round(damage * 0.45));
              const dRes = applyMechaHit(actor, foe, droneDmg);
              if (dRes.died) res.died = true;
            }
            let empApplied = false;
            if (foe.alive && randFloat() < actor.empChance) {
              empApplied = true;
              foe.empTurns = 1;
            }
            effects.push({
              targetUid: foe.uid,
              targetName: foe.name,
              damage,
              droneDmg,
              isCrit,
              empApplied,
              reflectedDmg: res.reflectedDmg,
              died: res.died,
              targetHp: foe.hp,
              targetShield: foe.shield,
              targetEnergy: foe.energy,
            });
          }
        } else if (wp.type === 'orbital_laser' || wp.type === 'laser_crit') {
          vfxKind = 'orbital_laser';
          const target = foes.reduce((best, cur) => (cur.atk > best.atk ? cur : best), foes[0]);
          const { damage, isCrit } = calcMechaDamage(
            actor,
            target,
            wp.mult || 1.65,
            wp.critBonus || 0.3,
            0.1
          );
          const burnDmg = Math.round(damage * (wp.burnPct || 0.22));
          const total = damage + burnDmg;
          const res = applyMechaHit(actor, target, total);
          effects.push({
            targetUid: target.uid,
            targetName: target.name,
            damage: total,
            burnDmg,
            isCrit,
            reflectedDmg: res.reflectedDmg,
            died: res.died,
            targetHp: target.hp,
            targetShield: target.shield,
            targetEnergy: target.energy,
          });
        } else {
          // railgun xuyên giáp đơn mục tiêu
          vfxKind = 'railgun';
          const target = foes[0];
          const { damage, isCrit } = calcMechaDamage(
            actor,
            target,
            wp.mult || 1.85,
            0.1,
            wp.armorPierceBonus || 0.25
          );
          const res = applyMechaHit(actor, target, damage);
          let empApplied = false;
          let empLockedApplied = false;
          if (target.alive && randFloat() < actor.empChance + 0.15) {
            empApplied = true;
            target.empTurns = 1;
            if (randFloat() < 0.45) {
              target.weaponLocked = true;
              empLockedApplied = true;
            }
          }
          effects.push({
            targetUid: target.uid,
            targetName: target.name,
            damage,
            isCrit,
            empApplied,
            empLockedApplied,
            reflectedDmg: res.reflectedDmg,
            died: res.died,
            targetHp: target.hp,
            targetShield: target.shield,
            targetEnergy: target.energy,
          });
        }
      }

      events.push({
        round,
        type: fireSpecial ? 'weapon_special' : 'basic_fire',
        vfxKind,
        actionLabel,
        actorUid: actor.uid,
        actorName: actor.name,
        actorSide: actor.side,
        actorColor: actor.colorHex,
        actorHp: actor.hp,
        actorEnergy: actor.energy,
        effects,
      });

      if (actor.empTurns > 0) actor.empTurns -= 1;
      if (actor.reflectTurns > 0) actor.reflectTurns -= 1;

      if (!defenderTeam.some((u) => u.alive)) {
        winner = 'player';
        break;
      }
      if (!playerTeam.some((u) => u.alive)) {
        winner = 'defender';
        break;
      }
    }

    if (winner) break;
  }

  if (!winner) {
    const pRatio = playerTeam.reduce((s, u) => s + u.hp / u.maxHp, 0);
    const dRatio = defenderTeam.reduce((s, u) => s + u.hp / u.maxHp, 0);
    winner = pRatio >= dRatio ? 'player' : 'defender';
  }

  return {
    winner,
    roundsPlayed,
    initialState,
    events,
  };
}

/**
 * Sinh đội hình 3 Chiến Cơ AI phòng thủ cho 1 Quốc Gia chưa có người chơi chiếm.
 */
export function generateAiGarrisonForTerritory(territoryDef) {
  const aiLv = Math.max(1, Number(territoryDef?.aiLevel) || 1);
  const isCap = Boolean(territoryDef?.isCapital);
  const techLv = Math.min(8, 1 + Math.floor(aiLv / 3));
  const tech = {
    armor_titan: techLv,
    laser_plasma: techLv,
    drone_swarm: Math.max(1, techLv - 1),
    emp_missile: Math.max(1, techLv - 1),
    quantum_reactor: Math.max(1, techLv - 1),
  };

  const bay = isCap
    ? [
        { slotIndex: 0, chassisId: 'titan_omega', weaponId: 'aegis_shield', level: aiLv },
        { slotIndex: 1, chassisId: 'phantom_emp', weaponId: 'railgun', level: aiLv },
        { slotIndex: 2, chassisId: 'valkyrie_x', weaponId: 'cruise_missile', level: aiLv },
      ]
    : aiLv >= 8
      ? [
          { slotIndex: 0, chassisId: 'aegis_01', weaponId: 'aegis_shield', level: aiLv },
          { slotIndex: 1, chassisId: 'phantom_emp', weaponId: 'orbital_laser', level: aiLv },
          { slotIndex: 2, chassisId: 'valkyrie_x', weaponId: 'cruise_missile', level: aiLv },
        ]
      : [
          { slotIndex: 0, chassisId: 'aegis_01', weaponId: 'railgun', level: aiLv },
          { slotIndex: 1, chassisId: 'valkyrie_x', weaponId: 'orbital_laser', level: aiLv },
          { slotIndex: 2, chassisId: 'aegis_01', weaponId: 'cruise_missile', level: aiLv },
        ];

  const scale = aiLv <= 2 ? 0.78 : aiLv <= 5 ? 0.88 : 0.96;
  return { bay, tech, scale };
}
