import { FACTIONS, FACTION_IDS } from './factions.js';

export const TRACK_LENGTH = 56;
export const HOME_STEPS = 6;
export const PIECES_PER_FACTION = 4;
export const HOME_STEP_HEIGHT = 0.14;
export const CENTER_DAIS_HEIGHT = 0.92;

/**
 * 56 ô đường đi vòng ngoài hình chữ thập theo chiều kim đồng hồ (index 0 -> 55).
 * Mỗi bước cách nhau đúng 1.0 đơn vị trên lưới 15x15 (-7..+7), hoàn toàn đối xứng 4 phía.
 */
const RAW_TRACK_COORDS = [
  // Nhánh Tây (mép Bắc, đi về Đông): index 0..5 (0 = ô xuất quân Tu Tiên)
  [-7, -1], [-6, -1], [-5, -1], [-4, -1], [-3, -1], [-2, -1],
  // Góc khuỷu Tây-Bắc: index 6
  [-1, -1],
  // Nhánh Bắc (mép Tây, đi lên Bắc): index 7..12
  [-1, -2], [-1, -3], [-1, -4], [-1, -5], [-1, -6], [-1, -7],
  // Đỉnh Bắc: index 13 (cửa chuồng Hỏa Ngục)
  [0, -7],
  // Nhánh Bắc (mép Đông, đi xuống Nam): index 14..19 (14 = ô xuất quân Hỏa Ngục)
  [1, -7], [1, -6], [1, -5], [1, -4], [1, -3], [1, -2],
  // Góc khuỷu Đông-Bắc: index 20
  [1, -1],
  // Nhánh Đông (mép Bắc, đi về Đông): index 21..26
  [2, -1], [3, -1], [4, -1], [5, -1], [6, -1], [7, -1],
  // Đỉnh Đông: index 27 (cửa chuồng Chiến Cơ)
  [7, 0],
  // Nhánh Đông (mép Nam, đi về Tây): index 28..33 (28 = ô xuất quân Chiến Cơ)
  [7, 1], [6, 1], [5, 1], [4, 1], [3, 1], [2, 1],
  // Góc khuỷu Đông-Nam: index 34
  [1, 1],
  // Nhánh Nam (mép Đông, đi xuống Nam): index 35..40
  [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7],
  // Đỉnh Nam: index 41 (cửa chuồng Tinh Hà)
  [0, 7],
  // Nhánh Nam (mép Tây, đi lên Bắc): index 42..47 (42 = ô xuất quân Tinh Hà)
  [-1, 7], [-1, 6], [-1, 5], [-1, 4], [-1, 3], [-1, 2],
  // Góc khuỷu Tây-Nam: index 48
  [-1, 1],
  // Nhánh Tây (mép Nam, đi về Tây): index 49..54
  [-2, 1], [-3, 1], [-4, 1], [-5, 1], [-6, 1], [-7, 1],
  // Đỉnh Tây: index 55 (cửa chuồng Tu Tiên)
  [-7, 0],
];

export const FACTION_TRACK_CONFIG = {
  tutien: {
    factionId: 'tutien',
    startIndex: 0,
    homeEntryIndex: 55,
    homeSteps: [1, 2, 3, 4, 5, 6].map((step) => ({
      step,
      x: -7 + step,
      y: Number((step * HOME_STEP_HEIGHT).toFixed(3)),
      z: 0,
    })),
    stableSlots: FACTIONS.tutien.stableSlots.map((s, slotIndex) => ({
      slotIndex,
      x: s.x,
      y: 0,
      z: s.z,
    })),
  },
  suthi: {
    factionId: 'suthi',
    startIndex: 14,
    homeEntryIndex: 13,
    homeSteps: [1, 2, 3, 4, 5, 6].map((step) => ({
      step,
      x: 0,
      y: Number((step * HOME_STEP_HEIGHT).toFixed(3)),
      z: -7 + step,
    })),
    stableSlots: FACTIONS.suthi.stableSlots.map((s, slotIndex) => ({
      slotIndex,
      x: s.x,
      y: 0,
      z: s.z,
    })),
  },
  robot: {
    factionId: 'robot',
    startIndex: 28,
    homeEntryIndex: 27,
    homeSteps: [1, 2, 3, 4, 5, 6].map((step) => ({
      step,
      x: 7 - step,
      y: Number((step * HOME_STEP_HEIGHT).toFixed(3)),
      z: 0,
    })),
    stableSlots: FACTIONS.robot.stableSlots.map((s, slotIndex) => ({
      slotIndex,
      x: s.x,
      y: 0,
      z: s.z,
    })),
  },
  vutru: {
    factionId: 'vutru',
    startIndex: 42,
    homeEntryIndex: 41,
    homeSteps: [1, 2, 3, 4, 5, 6].map((step) => ({
      step,
      x: 0,
      y: Number((step * HOME_STEP_HEIGHT).toFixed(3)),
      z: 7 - step,
    })),
    stableSlots: FACTIONS.vutru.stableSlots.map((s, slotIndex) => ({
      slotIndex,
      x: s.x,
      y: 0,
      z: s.z,
    })),
  },
};

const START_INDEX_TO_FACTION = new Map(
  FACTION_IDS.map((id) => [FACTION_TRACK_CONFIG[id].startIndex, id])
);
const ENTRY_INDEX_TO_FACTION = new Map(
  FACTION_IDS.map((id) => [FACTION_TRACK_CONFIG[id].homeEntryIndex, id])
);
const ELBOW_INDICES = new Set([6, 20, 34, 48]);

export const OUTER_TRACK = RAW_TRACK_COORDS.map(([x, z], index) => ({
  index,
  x,
  y: 0,
  z,
  startFactionId: START_INDEX_TO_FACTION.get(index) || null,
  homeEntryFactionId: ENTRY_INDEX_TO_FACTION.get(index) || null,
  isElbow: ELBOW_INDICES.has(index),
}));

export function getTrackCoord(trackIndex) {
  const normalized = ((trackIndex % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  return OUTER_TRACK[normalized];
}

export function getHomeStepCoord(factionId, step) {
  const cfg = FACTION_TRACK_CONFIG[factionId];
  if (!cfg || step < 1 || step > HOME_STEPS) return null;
  return cfg.homeSteps[step - 1];
}

export function getStableCoord(factionId, slotIndex) {
  const cfg = FACTION_TRACK_CONFIG[factionId];
  if (!cfg) return { x: 0, y: 0, z: 0 };
  return cfg.stableSlots[slotIndex] || cfg.stableSlots[0];
}

export function getPieceWorldPosition(piece) {
  if (piece.state === 'track' && typeof piece.trackIndex === 'number') {
    const c = getTrackCoord(piece.trackIndex);
    return { x: c.x, y: c.y, z: c.z };
  }
  if (piece.state === 'home' && piece.homeStep >= 1) {
    const c = getHomeStepCoord(piece.factionId, piece.homeStep);
    if (c) return { x: c.x, y: c.y, z: c.z };
  }
  const s = getStableCoord(piece.factionId, piece.pieceIndex);
  return { x: s.x, y: s.y, z: s.z };
}

export function getStepWorldPosition(stepNode, factionId) {
  if (stepNode.type === 'track') {
    const c = getTrackCoord(stepNode.index);
    return { x: c.x, y: c.y, z: c.z };
  }
  if (stepNode.type === 'home') {
    const c = getHomeStepCoord(factionId, stepNode.step);
    return { x: c.x, y: c.y, z: c.z };
  }
  if (stepNode.type === 'stable') {
    const s = getStableCoord(factionId, stepNode.slotIndex);
    return { x: s.x, y: s.y, z: s.z };
  }
  return { x: 0, y: 0, z: 0 };
}
