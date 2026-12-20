import crypto from 'node:crypto';
import {
  calculateHeroStats,
  getHeroDef,
  isElementCounter,
  TUTIEN_HERO_IDS,
  TUTIEN_HERO_LIST,
} from '../../shared/tutienHeroes.js';

const MAX_ROUNDS = 25;

function randFloat() {
  return crypto.randomInt(0, 10000) / 10000;
}

function buildCombatUnit(side, slotIndex, heroId, heroState, customName = null, powerScale = 1) {
  const def = getHeroDef(heroId) || getHeroDef('kiem_tien');
  const st = calculateHeroStats(def, heroState);
  const maxHp = Math.max(120, Math.round(st.maxHp * powerScale));
  const atk = Math.max(25, Math.round(st.atk * powerScale));
  const defStat = Math.max(10, Math.round(st.def * powerScale));

  return {
    uid: `${side}_${slotIndex}_${def.id}`,
    side, // 'player' | 'enemy'
    slotIndex,
    heroId: def.id,
    name: customName || def.name,
    rarity: def.rarity,
    element: def.element,
    role: def.role,
    icon: def.icon,
    sheet: def.sheet,
    col: def.col,
    row: def.row,
    colorHex: def.colorHex,
    cardGradient: def.cardGradient,
    level: st.level,
    stars: st.stars,
    skillLevel: st.skillLevel,
    skill: def.skill,
    skillMult: st.skillMult,
    maxHp,
    hp: maxHp,
    atk,
    def: defStat,
    spd: st.spd,
    crit: st.crit,
    rage: 20, // Khởi đầu 20 Nộ để nhịp trận nhanh, kịch tính
    shield: 0,
    stunTurns: 0,
    atkBuffTurns: 0,
    atkBuffPct: 0,
    atkDownTurns: 0,
    atkDownPct: 0,
    defDownTurns: 0,
    defDownPct: 0,
    poisonTurns: 0,
    poisonDmg: 0,
    reflectTurns: 0,
    reflectPct: 0,
    alive: true,
  };
}

function snapshotUnit(u) {
  return {
    uid: u.uid,
    side: u.side,
    slotIndex: u.slotIndex,
    heroId: u.heroId,
    name: u.name,
    rarity: u.rarity,
    element: u.element,
    role: u.role,
    icon: u.icon,
    sheet: u.sheet,
    col: u.col,
    row: u.row,
    colorHex: u.colorHex,
    cardGradient: u.cardGradient,
    level: u.level,
    stars: u.stars,
    skillLevel: u.skillLevel,
    skillName: u.skill.name,
    maxHp: u.maxHp,
    hp: u.hp,
    shield: u.shield,
    rage: u.rage,
    spd: u.spd,
    alive: u.alive,
  };
}

function computeDamage(attacker, defender, mult = 1, bonusCrit = 0, armorPierce = 0) {
  const atkMult =
    (attacker.atkBuffTurns > 0 ? 1 + attacker.atkBuffPct : 1) *
    (attacker.atkDownTurns > 0 ? Math.max(0.5, 1 - attacker.atkDownPct) : 1);
  const effectiveAtk = attacker.atk * atkMult;

  const pierceFactor = Math.max(0.2, 1 - (armorPierce || 0));
  const effectiveDef = Math.max(
    5,
    defender.def * (defender.defDownTurns > 0 ? 1 - defender.defDownPct : 1) * pierceFactor
  );
  // Công thức giảm sát thương mượt theo Thủ (DEF / (DEF + 180))
  const defMitigation = 180 / (180 + effectiveDef);
  const isCounter = isElementCounter(attacker.element, defender.element);
  const isCrit = randFloat() < Math.min(0.95, attacker.crit + bonusCrit);
  const variance = 0.94 + randFloat() * 0.12;

  let raw = effectiveAtk * mult * defMitigation * variance;
  if (isCounter) raw *= 1.2; // Khắc hệ Ngũ Hành +20%
  if (isCrit) raw *= 1.5; // Bạo kích x1.5

  return {
    damage: Math.max(12, Math.round(raw)),
    isCounter,
    isCrit,
  };
}

function applyDamageToTarget(attacker, target, damage) {
  let remaining = damage;
  let absorbed = 0;

  if (target.shield > 0) {
    absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }

  target.hp = Math.max(0, target.hp - remaining);
  const died = target.hp <= 0;
  if (died) {
    target.alive = false;
    target.shield = 0;
    target.stunTurns = 0;
    target.poisonTurns = 0;
  } else {
    target.rage = Math.min(100, target.rage + 20);
  }

  // Phản đòn Bát Quái Kim Chung (nếu mục tiêu đang có khiên phản đòn & còn sống)
  let reflectedDmg = 0;
  if (target.reflectTurns > 0 && attacker && attacker.alive && remaining > 0) {
    reflectedDmg = Math.max(8, Math.round(remaining * (target.reflectPct || 0.25)));
    attacker.hp = Math.max(1, attacker.hp - reflectedDmg);
  }

  return { hpDamage: remaining, absorbed, died, reflectedDmg };
}

function decayEndOfTurnStatus(u) {
  if (u.atkBuffTurns > 0) u.atkBuffTurns -= 1;
  if (u.atkDownTurns > 0) u.atkDownTurns -= 1;
  if (u.defDownTurns > 0) u.defDownTurns -= 1;
  if (u.reflectTurns > 0) u.reflectTurns -= 1;
}

/**
 * Mô phỏng trận đấu Thẻ Bài 3v3 theo lượt dựa trên tốc độ (tối đa 25 hiệp).
 * Hỗ trợ đầy đủ 16 Tiên Tướng (Gây độc, Đốt cháy, Tăng Nộ đồng đội, Giải choáng/độc, Giảm Công địch, Xuyên Giáp...).
 */
export function simulateTuTienBattle(playerSpecs = [], enemySpecs = []) {
  const playerTeam = playerSpecs.slice(0, 3).map((s, idx) =>
    buildCombatUnit('player', idx, s.heroId, s.state || {}, s.customName || null, s.powerScale || 1)
  );
  const enemyTeam = enemySpecs.slice(0, 3).map((s, idx) =>
    buildCombatUnit('enemy', idx, s.heroId, s.state || {}, s.customName || null, s.powerScale || 1)
  );

  const initialState = {
    playerTeam: playerTeam.map(snapshotUnit),
    enemyTeam: enemyTeam.map(snapshotUnit),
  };

  const events = [];
  let winner = null;
  let roundsPlayed = 0;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    roundsPlayed = round;
    const allUnits = [...playerTeam, ...enemyTeam]
      .filter((u) => u.alive)
      .sort((a, b) => b.spd - a.spd || (a.side === 'player' ? -1 : 1));

    for (const actor of allUnits) {
      if (!actor.alive) continue;
      const allies = (actor.side === 'player' ? playerTeam : enemyTeam).filter((u) => u.alive);
      const foes = (actor.side === 'player' ? enemyTeam : playerTeam).filter((u) => u.alive);
      if (foes.length === 0) {
        winner = actor.side;
        break;
      }

      // Kiểm tra sát thương Độc / Thiêu đốt ở đầu lượt
      if (actor.poisonTurns > 0 && actor.poisonDmg > 0) {
        actor.poisonTurns -= 1;
        const dot = Math.max(10, Math.round(actor.poisonDmg));
        const dotRes = applyDamageToTarget(null, actor, dot);
        events.push({
          round,
          type: 'poison_tick',
          actorUid: actor.uid,
          actorName: actor.name,
          actorSide: actor.side,
          text: `☠️ ${actor.name} chịu ${dot} sát thương Độc/Lửa!`,
          effects: [
            {
              targetUid: actor.uid,
              targetName: actor.name,
              damage: dot,
              hpDamage: dotRes.hpDamage,
              absorbed: dotRes.absorbed,
              isPoisonTick: true,
              died: dotRes.died,
              targetHp: actor.hp,
              targetShield: actor.shield,
              targetRage: actor.rage,
            },
          ],
        });
        if (!actor.alive) {
          const enemiesAliveAfterDot = enemyTeam.some((u) => u.alive);
          const playersAliveAfterDot = playerTeam.some((u) => u.alive);
          if (!enemiesAliveAfterDot) {
            winner = 'player';
            break;
          }
          if (!playersAliveAfterDot) {
            winner = 'enemy';
            break;
          }
          continue;
        }
      }

      // Kiểm tra bị Choáng
      if (actor.stunTurns > 0) {
        actor.stunTurns -= 1;
        events.push({
          round,
          type: 'stunned',
          actorUid: actor.uid,
          actorName: actor.name,
          actorSide: actor.side,
          text: `${actor.name} đang bị Choáng, mất lượt!`,
        });
        decayEndOfTurnStatus(actor);
        continue;
      }

      const useUltimate = actor.rage >= 100;

      if (!useUltimate) {
        // Đòn đánh thường vào mục tiêu sống đầu tiên (ưu tiên hàng trước)
        const target = foes[0];
        const { damage, isCounter, isCrit } = computeDamage(actor, target, 1.0, 0);
        actor.rage = Math.min(100, actor.rage + 35);
        const res = applyDamageToTarget(actor, target, damage);

        events.push({
          round,
          type: 'attack',
          actorUid: actor.uid,
          actorName: actor.name,
          actorSide: actor.side,
          actorHp: actor.hp,
          actorRage: actor.rage,
          effects: [
            {
              targetUid: target.uid,
              targetName: target.name,
              damage,
              hpDamage: res.hpDamage,
              absorbed: res.absorbed,
              isCrit,
              isCounter,
              reflectedDmg: res.reflectedDmg,
              died: res.died,
              targetHp: target.hp,
              targetShield: target.shield,
              targetRage: target.rage,
            },
          ],
        });
      } else {
        // KÍCH HOẠT TUYỆT KỸ CHỦ ĐỘNG (tiêu hao 100 Nộ)
        actor.rage = 0;
        const sk = actor.skill;
        const mult = actor.skillMult;
        const effects = [];

        if (sk.type === 'team_heal_buff') {
          const healBase = Math.round(actor.atk * mult);
          for (const ally of allies) {
            const before = ally.hp;
            ally.hp = Math.min(ally.maxHp, ally.hp + healBase);
            ally.atkBuffTurns = Math.max(ally.atkBuffTurns, sk.buffTurns || 2);
            ally.atkBuffPct = sk.atkBuffPct || 0.2;
            effects.push({
              targetUid: ally.uid,
              targetName: ally.name,
              heal: ally.hp - before,
              buffLabel: '+20% Công',
              targetHp: ally.hp,
              targetShield: ally.shield,
              targetRage: ally.rage,
            });
          }
        } else if (sk.type === 'team_heal_rage') {
          const healBase = Math.round(actor.atk * mult);
          const rGain = sk.rageGain || 30;
          for (const ally of allies) {
            const before = ally.hp;
            ally.hp = Math.min(ally.maxHp, ally.hp + healBase);
            ally.rage = Math.min(100, ally.rage + rGain);
            effects.push({
              targetUid: ally.uid,
              targetName: ally.name,
              heal: ally.hp - before,
              rageGained: rGain,
              buffLabel: `+${rGain} Nộ`,
              targetHp: ally.hp,
              targetShield: ally.shield,
              targetRage: ally.rage,
            });
          }
        } else if (sk.type === 'team_cleanse_heal_rage') {
          const healBase = Math.round(actor.atk * mult);
          const shieldAmt = Math.round(actor.maxHp * (sk.shieldPct || 0.14));
          const rGain = sk.rageGain || 25;
          for (const ally of allies) {
            const hadDebuff = ally.stunTurns > 0 || ally.poisonTurns > 0 || ally.atkDownTurns > 0 || ally.defDownTurns > 0;
            ally.stunTurns = 0;
            ally.poisonTurns = 0;
            ally.poisonDmg = 0;
            ally.atkDownTurns = 0;
            ally.defDownTurns = 0;
            const before = ally.hp;
            ally.hp = Math.min(ally.maxHp, ally.hp + healBase);
            ally.shield += shieldAmt;
            ally.rage = Math.min(100, ally.rage + rGain);
            effects.push({
              targetUid: ally.uid,
              targetName: ally.name,
              heal: ally.hp - before,
              shieldGain: shieldAmt,
              rageGained: rGain,
              cleansed: hadDebuff,
              buffLabel: hadDebuff ? `Giải Hiệu Ứng +${rGain} Nộ` : `Khiên +${rGain} Nộ`,
              targetHp: ally.hp,
              targetShield: ally.shield,
              targetRage: ally.rage,
            });
          }
        } else if (sk.type === 'team_shield_reflect') {
          const shieldAmt = Math.round(actor.maxHp * mult);
          for (const ally of allies) {
            ally.shield += shieldAmt;
            ally.reflectTurns = 2;
            ally.reflectPct = sk.reflectPct || 0.25;
            effects.push({
              targetUid: ally.uid,
              targetName: ally.name,
              shieldGain: shieldAmt,
              buffLabel: 'Khiên + Phản Đòn',
              targetHp: ally.hp,
              targetShield: ally.shield,
              targetRage: ally.rage,
            });
          }
        } else if (
          sk.type === 'aoe_damage' ||
          sk.type === 'aoe_lifesteal' ||
          sk.type === 'aoe_rage_drain' ||
          sk.type === 'aoe_atk_down' ||
          sk.type === 'aoe_poison_atk_down' ||
          sk.type === 'aoe_atk_down_team_shield'
        ) {
          let totalDealt = 0;
          for (const foe of foes) {
            const { damage, isCounter, isCrit } = computeDamage(actor, foe, mult, 0);
            const res = applyDamageToTarget(actor, foe, damage);
            totalDealt += res.hpDamage;
            let rageDrained = 0;
            let poisonApplied = false;
            let atkDownApplied = false;

            if (foe.alive) {
              if (sk.type === 'aoe_rage_drain') {
                rageDrained = Math.min(foe.rage, sk.rageDrain || 30);
                foe.rage = Math.max(0, foe.rage - rageDrained);
              }
              if (
                sk.type === 'aoe_atk_down' ||
                sk.type === 'aoe_poison_atk_down' ||
                sk.type === 'aoe_atk_down_team_shield'
              ) {
                foe.atkDownTurns = Math.max(foe.atkDownTurns, sk.debuffTurns || 2);
                foe.atkDownPct = Math.max(foe.atkDownPct || 0, sk.atkDownPct || 0.2);
                atkDownApplied = true;
              }
              if (sk.type === 'aoe_poison_atk_down') {
                foe.poisonTurns = Math.max(foe.poisonTurns, sk.poisonTurns || 2);
                foe.poisonDmg = Math.max(foe.poisonDmg || 0, Math.round(actor.atk * (sk.poisonAtkPct || 0.35)));
                poisonApplied = true;
              }
            }

            effects.push({
              targetUid: foe.uid,
              targetName: foe.name,
              damage,
              hpDamage: res.hpDamage,
              absorbed: res.absorbed,
              isCrit,
              isCounter,
              rageDrained,
              poisonApplied,
              atkDownApplied,
              reflectedDmg: res.reflectedDmg,
              died: res.died,
              targetHp: foe.hp,
              targetShield: foe.shield,
              targetRage: foe.rage,
            });
          }

          if (sk.type === 'aoe_lifesteal' && actor.alive && totalDealt > 0) {
            const healSelf = Math.round(totalDealt * (sk.lifestealPct || 0.35));
            const before = actor.hp;
            actor.hp = Math.min(actor.maxHp, actor.hp + healSelf);
            effects.push({
              targetUid: actor.uid,
              targetName: actor.name,
              heal: actor.hp - before,
              buffLabel: 'Hút Máu',
              targetHp: actor.hp,
              targetShield: actor.shield,
              targetRage: actor.rage,
            });
          }

          if (sk.type === 'aoe_atk_down_team_shield') {
            const shieldAmt = Math.round(actor.maxHp * (sk.shieldHpPct || 0.22));
            for (const ally of allies) {
              ally.shield += shieldAmt;
              effects.push({
                targetUid: ally.uid,
                targetName: ally.name,
                shieldGain: shieldAmt,
                buffLabel: 'Long Khiên',
                targetHp: ally.hp,
                targetShield: ally.shield,
                targetRage: ally.rage,
              });
            }
          }
        } else if (sk.type === 'single_nuke_stun') {
          const target = foes.reduce((best, cur) => (cur.atk > best.atk ? cur : best), foes[0]);
          const { damage, isCounter, isCrit } = computeDamage(actor, target, mult, 0.1);
          const res = applyDamageToTarget(actor, target, damage);
          let stunApplied = false;
          if (target.alive) {
            target.stunTurns = Math.max(target.stunTurns, sk.stunTurns || 1);
            stunApplied = true;
          }
          effects.push({
            targetUid: target.uid,
            targetName: target.name,
            damage,
            hpDamage: res.hpDamage,
            absorbed: res.absorbed,
            isCrit,
            isCounter,
            stunApplied,
            reflectedDmg: res.reflectedDmg,
            died: res.died,
            targetHp: target.hp,
            targetShield: target.shield,
            targetRage: target.rage,
          });
        } else if (sk.type === 'front_smash_def_down') {
          const target = foes[0];
          const { damage, isCounter, isCrit } = computeDamage(actor, target, mult, 0);
          const res = applyDamageToTarget(actor, target, damage);
          if (target.alive) {
            target.defDownTurns = 2;
            target.defDownPct = sk.defDownPct || 0.25;
          }
          effects.push({
            targetUid: target.uid,
            targetName: target.name,
            damage,
            hpDamage: res.hpDamage,
            absorbed: res.absorbed,
            isCrit,
            isCounter,
            buffLabel: target.alive ? '-25% Thủ' : null,
            reflectedDmg: res.reflectedDmg,
            died: res.died,
            targetHp: target.hp,
            targetShield: target.shield,
            targetRage: target.rage,
          });
        } else if (sk.type === 'single_poison' || sk.type === 'front_poison_self_buff') {
          const target =
            sk.type === 'single_poison'
              ? foes.reduce((low, cur) => (cur.hp / cur.maxHp < low.hp / low.maxHp ? cur : low), foes[0])
              : foes[0];
          const { damage, isCounter, isCrit } = computeDamage(actor, target, mult, 0.12);
          const res = applyDamageToTarget(actor, target, damage);
          let poisonApplied = false;
          if (target.alive) {
            target.poisonTurns = Math.max(target.poisonTurns, sk.poisonTurns || 2);
            target.poisonDmg = Math.max(
              target.poisonDmg || 0,
              Math.round(actor.atk * (sk.poisonAtkPct || 0.45))
            );
            poisonApplied = true;
          }
          effects.push({
            targetUid: target.uid,
            targetName: target.name,
            damage,
            hpDamage: res.hpDamage,
            absorbed: res.absorbed,
            isCrit,
            isCounter,
            poisonApplied,
            reflectedDmg: res.reflectedDmg,
            died: res.died,
            targetHp: target.hp,
            targetShield: target.shield,
            targetRage: target.rage,
          });

          if (sk.type === 'front_poison_self_buff' && actor.alive) {
            actor.atkBuffTurns = Math.max(actor.atkBuffTurns, sk.buffTurns || 2);
            actor.atkBuffPct = Math.max(actor.atkBuffPct || 0, sk.atkBuffPct || 0.25);
            effects.push({
              targetUid: actor.uid,
              targetName: actor.name,
              buffLabel: '+25% Công',
              targetHp: actor.hp,
              targetShield: actor.shield,
              targetRage: actor.rage,
            });
          }
        } else if (sk.type === 'pierce_nuke_atk_buff') {
          const target = foes[0];
          const { damage, isCounter, isCrit } = computeDamage(
            actor,
            target,
            mult,
            0.15,
            sk.armorPierce || 0.4
          );
          const res = applyDamageToTarget(actor, target, damage);
          effects.push({
            targetUid: target.uid,
            targetName: target.name,
            damage,
            hpDamage: res.hpDamage,
            absorbed: res.absorbed,
            isCrit,
            isCounter,
            buffLabel: 'Xuyên Giáp',
            reflectedDmg: res.reflectedDmg,
            died: res.died,
            targetHp: target.hp,
            targetShield: target.shield,
            targetRage: target.rage,
          });
          if (actor.alive) {
            actor.atkBuffTurns = Math.max(actor.atkBuffTurns, sk.buffTurns || 2);
            actor.atkBuffPct = Math.max(actor.atkBuffPct || 0, sk.atkBuffPct || 0.3);
            effects.push({
              targetUid: actor.uid,
              targetName: actor.name,
              buffLabel: '+30% Công',
              targetHp: actor.hp,
              targetShield: actor.shield,
              targetRage: actor.rage,
            });
          }
        } else if (sk.type === 'execute_lowest') {
          const target = foes.reduce(
            (low, cur) => (cur.hp / cur.maxHp < low.hp / low.maxHp ? cur : low),
            foes[0]
          );
          const { damage, isCounter, isCrit } = computeDamage(actor, target, mult, sk.bonusCrit || 0.35);
          const res = applyDamageToTarget(actor, target, damage);
          effects.push({
            targetUid: target.uid,
            targetName: target.name,
            damage,
            hpDamage: res.hpDamage,
            absorbed: res.absorbed,
            isCrit,
            isCounter,
            reflectedDmg: res.reflectedDmg,
            died: res.died,
            targetHp: target.hp,
            targetShield: target.shield,
            targetRage: target.rage,
          });
        }

        events.push({
          round,
          type: 'ultimate',
          actorUid: actor.uid,
          actorHeroId: actor.heroId,
          actorName: actor.name,
          actorSide: actor.side,
          actorColor: actor.colorHex,
          actorHp: actor.hp,
          actorRage: actor.rage,
          skillName: sk.name,
          skillDesc: sk.desc,
          effects,
        });
      }

      decayEndOfTurnStatus(actor);

      const enemiesAlive = enemyTeam.some((u) => u.alive);
      const playersAlive = playerTeam.some((u) => u.alive);
      if (!enemiesAlive) {
        winner = 'player';
        break;
      }
      if (!playersAlive) {
        winner = 'enemy';
        break;
      }
    }

    if (winner) break;
  }

  // Nếu đánh hết 25 hiệp chưa ai chết hết -> so sánh tổng % HP còn lại
  if (!winner) {
    const pRatio = playerTeam.reduce((s, u) => s + u.hp / u.maxHp, 0);
    const eRatio = enemyTeam.reduce((s, u) => s + u.hp / u.maxHp, 0);
    winner = pRatio >= eRatio ? 'player' : 'enemy';
  }

  return {
    winner,
    roundsPlayed,
    initialState,
    events,
  };
}

/**
 * Sinh đội hình 3 tướng địch cho Tháp Luyện Tiên theo tầng `floor` (dùng trọn bộ 16 Tiên Tướng, tầng chia hết cho 5 là Ải Boss SSR).
 */
export function generateTowerEnemyTeam(floor = 1) {
  const f = Math.max(1, Number(floor) || 1);
  const isBoss = f % 5 === 0;
  const enemyLevel = Math.min(50, Math.max(1, Math.round(f * 1.35)));
  const enemyStars = Math.min(5, 1 + Math.floor((f - 1) / 8));
  const enemySkillLv = Math.min(5, 1 + Math.floor((f - 1) / 10));
  const powerScale = f === 1 ? 0.72 : f === 2 ? 0.84 : isBoss ? 1.12 : 0.94;

  const ssrIds = TUTIEN_HERO_LIST.filter((h) => h.rarity === 'SSR').map((h) => h.id);
  const pool = isBoss ? ssrIds : TUTIEN_HERO_IDS;

  const picked = [];
  for (let i = 0; i < 3; i++) {
    const idx = (f * 3 + i * 5) % pool.length;
    let candidate = pool[idx];
    while (picked.includes(candidate)) {
      candidate = TUTIEN_HERO_IDS[(TUTIEN_HERO_IDS.indexOf(candidate) + 1) % TUTIEN_HERO_IDS.length];
    }
    picked.push(candidate);
  }

  return {
    isBoss,
    opponentName: isBoss ? `👹 Ải Boss Tầng ${f} • Ma Vương Trấn Tháp` : `⚔️ Hộ Tháp Nhân Tầng ${f}`,
    specs: picked.map((heroId, idx) => ({
      heroId,
      customName: isBoss && idx === 0 ? `Boss ${getHeroDef(heroId)?.name}` : null,
      powerScale: isBoss && idx === 0 ? powerScale * 1.14 : powerScale,
      state: { level: enemyLevel, stars: enemyStars, skillLevel: enemySkillLv },
    })),
  };
}

/**
 * Sinh Cao Thủ AI Luận Kiếm tương đương thực lực khi chưa đủ người chơi PvP trên server (dùng trọn bộ 16 tướng).
 */
export function generateAiArenaOpponent(playerArenaPoints = 1000, avgLevel = 3) {
  const aiNames = [
    'Kiếm Thánh Vô Danh',
    'Thanh Liên Đạo Tôn',
    'Bắc Đẩu Kiếm Quân',
    'Huyền Thiên Chân Nhân',
    'Tử Vi Đan Đế',
    'Cửu U Ma Quân',
  ];
  const aiName = aiNames[crypto.randomInt(0, aiNames.length)];
  const shuffled = [...TUTIEN_HERO_IDS].sort(() => randFloat() - 0.5).slice(0, 3);
  const lv = Math.max(1, Math.min(50, Math.round(avgLevel + (randFloat() - 0.45) * 2)));
  const stars = Math.min(5, Math.max(1, 1 + Math.floor((playerArenaPoints - 950) / 180)));

  return {
    opponentName: `🤖 ${aiName}`,
    opponentPoints: Math.max(850, playerArenaPoints + crypto.randomInt(-35, 45)),
    specs: shuffled.map((heroId) => ({
      heroId,
      powerScale: 0.96,
      state: { level: lv, stars, skillLevel: Math.min(5, Math.max(1, stars)) },
    })),
  };
}
