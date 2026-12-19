export const MAX_SKILL_LEVEL = 5;
export const SKILL_SLOT_2_UNLOCK_LEVEL = 5;

export const SKILLS_BY_FACTION = {
  tutien: [
    {
      id: 'van_kiem',
      factionId: 'tutien',
      slot: 1,
      name: 'Vạn Kiếm Quy Tông',
      icon: '⚔️',
      rageCost: 100,
      unlockLevel: 1,
      requiresTarget: true,
      targetType: 'enemy_track',
      cardImage: '/cards/skill_tutien.png',
      shortDesc: 'Khóa chân địch 1 lượt & đẩy lùi mạnh theo cấp.',
      scaling: {
        pushBack: [3, 4, 5, 6, 7],
        lockTurns: [1, 1, 1, 1, 1],
      },
      statLines(level) {
        const idx = clampIdx(level);
        return [
          { label: 'Khóa chân', value: `${this.scaling.lockTurns[idx]} lượt` },
          { label: 'Đẩy lùi', value: `${this.scaling.pushBack[idx]} ô` },
        ];
      },
    },
    {
      id: 'bat_quai',
      factionId: 'tutien',
      slot: 2,
      name: 'Bát Quái Hộ Thể',
      icon: '☯️',
      rageCost: 75,
      unlockLevel: SKILL_SLOT_2_UNLOCK_LEVEL,
      requiresTarget: true,
      targetType: 'own_track',
      cardImage: '/cards/skill2_tutien.png',
      shortDesc: 'Bọc khiên phản đòn cho quân mình: chặn đá & hất lùi kẻ lao vào.',
      scaling: {
        shieldTurns: [1, 1, 2, 2, 2],
        counterPush: [2, 3, 4, 5, 6],
      },
      statLines(level) {
        const idx = clampIdx(level);
        return [
          { label: 'Thời gian khiên', value: `${this.scaling.shieldTurns[idx]} lượt` },
          { label: 'Phản đòn hất lùi', value: `${this.scaling.counterPush[idx]} ô` },
        ];
      },
    },
  ],
  suthi: [
    {
      id: 'thien_thach',
      factionId: 'suthi',
      slot: 1,
      name: 'Thiên Thạch Phần Thiên',
      icon: '☄️',
      rageCost: 100,
      unlockLevel: 1,
      requiresTarget: true,
      targetType: 'enemy_track',
      cardImage: '/cards/skill_suthi.png',
      shortDesc:
        'Giáng thiên thạch đẩy lùi mục tiêu chính cực mạnh (hất về chuồng nếu ở 10 ô đầu) + sóng nổ bán kính 2 ô.',
      scaling: {
        mainPush: [5, 6, 7, 8, 9],
        executeThreshold: [10, 10, 10, 10, 10],
        aoePush: [1, 2, 2, 3, 4],
        aoeRadius: [2, 2, 2, 2, 2],
      },
      statLines(level) {
        const idx = clampIdx(level);
        return [
          { label: 'Đẩy lùi mục tiêu chính', value: `${this.scaling.mainPush[idx]} ô (≤10 ô: về chuồng)` },
          { label: 'Sóng nổ (bán kính 2 ô)', value: `Đẩy lùi ${this.scaling.aoePush[idx]} ô` },
        ];
      },
    },
    {
      id: 'dia_liet',
      factionId: 'suthi',
      slot: 2,
      name: 'Địa Liệt Dung Nham',
      icon: '🌋',
      rageCost: 75,
      unlockLevel: SKILL_SLOT_2_UNLOCK_LEVEL,
      requiresTarget: true,
      targetType: 'track_tile',
      cardImage: '/cards/skill2_suthi.png',
      shortDesc: 'Đặt bẫy dung nham 3 vòng trên đường chính: nổ đẩy lùi & đốt Nộ địch.',
      scaling: {
        trapPush: [2, 3, 4, 5, 6],
        rageDrain: [10, 15, 20, 25, 30],
        durationRounds: [3, 3, 3, 3, 3],
      },
      statLines(level) {
        const idx = clampIdx(level);
        return [
          { label: 'Đẩy lùi khi nổ', value: `${this.scaling.trapPush[idx]} ô` },
          { label: 'Đốt Nộ địch', value: `-${this.scaling.rageDrain[idx]} Nộ` },
        ];
      },
    },
  ],
  robot: [
    {
      id: 'xung_plasma',
      factionId: 'robot',
      slot: 1,
      name: 'Xung Điện Plasma',
      icon: '⚡',
      rageCost: 100,
      unlockLevel: 1,
      requiresTarget: true,
      targetType: 'own_track',
      cardImage: '/cards/skill_robot.png',
      shortDesc: 'Phóng thẳng quân mình vượt vật cản, đáp trúng địch là đá về chuồng.',
      scaling: {
        dashSteps: [3, 4, 5, 6, 7],
      },
      statLines(level) {
        const idx = clampIdx(level);
        return [{ label: 'Tầm phóng vượt cản', value: `+${this.scaling.dashSteps[idx]} ô` }];
      },
    },
    {
      id: 'xung_emp',
      factionId: 'robot',
      slot: 2,
      name: 'Xung Nhiễu EMP',
      icon: '📡',
      rageCost: 75,
      unlockLevel: SKILL_SLOT_2_UNLOCK_LEVEL,
      requiresTarget: true,
      targetType: 'enemy_player_or_piece',
      cardImage: '/cards/skill2_robot.png',
      shortDesc: 'Rút Nộ đối thủ, khóa kỹ năng 1 lượt & giật lùi quân dẫn đầu của đối thủ.',
      scaling: {
        rageDrain: [20, 25, 30, 35, 45],
        silenceTurns: [1, 1, 1, 1, 1],
        leaderPush: [1, 1, 2, 2, 3],
      },
      statLines(level) {
        const idx = clampIdx(level);
        return [
          { label: 'Rút Nộ địch', value: `-${this.scaling.rageDrain[idx]} Nộ` },
          { label: 'Câm lặng + Giật lùi', value: `${this.scaling.silenceTurns[idx]} lượt • -${this.scaling.leaderPush[idx]} ô` },
        ];
      },
    },
  ],
  vutru: [
    {
      id: 'ho_den',
      factionId: 'vutru',
      slot: 1,
      name: 'Hố Đen Tinh Hà',
      icon: '🌌',
      rageCost: 100,
      unlockLevel: 1,
      requiresTarget: false,
      targetType: 'auto_leader_enemy',
      cardImage: '/cards/skill_vutru.png',
      shortDesc: 'Tự hút quân địch dẫn đầu gần cửa chuồng nhất lùi lại & cướp Nộ.',
      scaling: {
        pullBack: [3, 4, 5, 6, 7],
        rageSteal: [15, 20, 25, 30, 35],
      },
      statLines(level) {
        const idx = clampIdx(level);
        return [
          { label: 'Hút lùi quân đầu', value: `${this.scaling.pullBack[idx]} ô` },
          { label: 'Cướp Nộ', value: `${this.scaling.rageSteal[idx]} Nộ` },
        ];
      },
    },
    {
      id: 'cong_khong_gian',
      factionId: 'vutru',
      slot: 2,
      name: 'Cổng Không Gian',
      icon: '🌀',
      rageCost: 75,
      unlockLevel: SKILL_SLOT_2_UNLOCK_LEVEL,
      requiresTarget: true,
      targetType: 'own_track',
      cardImage: '/cards/skill2_vutru.png',
      shortDesc: 'Dịch chuyển quân mình xuyên vật cản, bỏ qua bẫy dung nham (đáp trúng vẫn đá địch).',
      scaling: {
        teleportSteps: [2, 2, 3, 4, 4],
      },
      statLines(level) {
        const idx = clampIdx(level);
        return [{ label: 'Tầm dịch chuyển', value: `+${this.scaling.teleportSteps[idx]} ô` }];
      },
    },
  ],
};

function clampIdx(level) {
  return Math.max(0, Math.min(MAX_SKILL_LEVEL - 1, (Number(level) || 1) - 1));
}

export const ALL_SKILLS = Object.values(SKILLS_BY_FACTION).flat();

export function getFactionSkills(factionId) {
  return SKILLS_BY_FACTION[factionId] || [];
}

export function getSkillDef(factionId, slot = 1) {
  const list = SKILLS_BY_FACTION[factionId] || [];
  return list.find((s) => s.slot === Number(slot)) || list[0] || null;
}

export function getSkillById(skillId) {
  return ALL_SKILLS.find((s) => s.id === skillId) || null;
}

export function getSkillValue(skillDef, key, level = 1) {
  const arr = skillDef?.scaling?.[key];
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  return arr[clampIdx(level)];
}

export function createDefaultSkillLevels() {
  const map = {};
  for (const factionId of Object.keys(SKILLS_BY_FACTION)) {
    map[factionId] = { 1: 1, 2: 1 };
  }
  return map;
}

export function getExpForNextFactionLevel(level = 1) {
  const lv = Math.max(1, Number(level) || 1);
  return 80 + (lv - 1) * 40;
}

export function createDefaultFactionMastery() {
  const map = {};
  for (const factionId of Object.keys(SKILLS_BY_FACTION)) {
    map[factionId] = {
      faction: factionId,
      level: 1,
      exp: 0,
      nextLevelExp: getExpForNextFactionLevel(1),
      skillPoints: 0,
      matches: 0,
      wins: 0,
      kicks: 0,
    };
  }
  return map;
}
