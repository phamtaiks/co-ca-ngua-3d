/**
 * shared/robotCyber.js — Re-export tương thích từ `shared/robotCampaign.js`
 * để mọi module cũ & mới dùng chung 1 nguồn dữ liệu chuẩn 6 Map × 10 Ải = 60 Ải.
 */
export {
  MAX_ROBOT_MECHA_LEVEL as MAX_CYBER_MECHA_LEVEL,
  MAX_ROBOT_MODULE_LEVEL as MAX_CYBER_MODULE_LEVEL,
  MAX_AFK_HOURS,
  MAX_ROBOT_ENERGY,
  ENERGY_REGEN_MINUTES,
  SWEEP_ENERGY_COST,
  DAILY_BOSS_SWEEP_LIMIT,
  STAGES_PER_MAP,
  TOTAL_CAMPAIGN_STAGES,
  UR_ASCENSION_COST,
  CYBER_MECHAS,
  CYBER_MECHA_LIST,
  CYBER_MECHA_IDS,
  CYBER_MODULES,
  CYBER_MODULE_LIST,
  CYBER_MODULE_IDS,
  CYBER_TACTICAL_SKILLS,
  ROBOT_MAPS,
  ROBOT_MAPS as CYBER_ZONES,
  ROBOT_MAP_BY_ID,
  getRobotStageConfig,
  getCyberMechaUpgradeCost,
  getCyberModuleUpgradeCost,
  computeCyberMechaStats,
  computeCyberSquadSummary,
  summarizeCampaignProgress,
} from './robotCampaign.js';
