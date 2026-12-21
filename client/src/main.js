import './ui/styles.css';
import { FACTIONS, FACTION_IDS } from '../../shared/factions.js';
import { getBackgroundById } from '../../shared/backgrounds.js';
import {
  createDefaultFactionMastery,
  createDefaultSkillLevels,
  getSkillDef,
} from '../../shared/skills.js';
import { getAnimeSticker, parseStickerToken, parseVoiceToken } from '../../shared/social.js';
import { SceneManager } from './scene/SceneManager.js';
import { socketClient } from './network/socketClient.js';
import { authClient } from './network/authClient.js';
import { voiceManager } from './network/voiceManager.js';
import { audioManager } from './core/audioManager.js';
import { LobbyUI } from './ui/LobbyUI.js';
import { HudUI } from './ui/HudUI.js';
import { SkillCutIn } from './ui/SkillCutIn.js';
import { AuthUI } from './ui/AuthUI.js';
import { ProfileUI } from './ui/ProfileUI.js';
import { SkillUpgradeUI } from './ui/SkillUpgradeUI.js';
import { MissionUI } from './ui/MissionUI.js';
import { WorldChatUI } from './ui/WorldChatUI.js';
import { SocialUI } from './ui/SocialUI.js';
import { MatchEmoteUI } from './ui/MatchEmoteUI.js';
import { ShopUI } from './ui/ShopUI.js';
import { LeaderboardUI } from './ui/LeaderboardUI.js';
import { ProfileModalUI } from './ui/ProfileModalUI.js';
import { CheckinUI } from './ui/CheckinUI.js';
import { RewardsUI } from './ui/RewardsUI.js';
import { FeedbackUI } from './ui/FeedbackUI.js';
import { TournamentUI } from './ui/TournamentUI.js';
import { MultiverseHubUI } from './ui/MultiverseHubUI.js';
import { RealmViewUI } from './ui/RealmViewUI.js';
import { WormholeCutscene } from './scene/WormholeCutscene.js';
import { PreloaderUI } from './ui/PreloaderUI.js';
import { formatVnd } from '../../shared/rewards.js';
import { createDefaultMultiverseProfile, getRealmById } from '../../shared/multiverse.js';

const preloaderUI = new PreloaderUI();
preloaderUI.setProgress(22, 'Đang dựng bàn cờ & 4 Thế Giới 3D...');

const canvasContainer = document.getElementById('canvas-container');
const toastStageEl = document.getElementById('toast-stage');
const lobbyOverlayEl = document.getElementById('lobby-overlay');
const arenaHudEl = document.getElementById('arena-hud');

const sceneManager = new SceneManager(canvasContainer);
preloaderUI.setProgress(58, 'Đang điêu khắc 16 Tượng Chiến Mã 3D...');
const skillCutIn = new SkillCutIn();
const wormholeCutscene = new WormholeCutscene();

let currentRoom = null;
let currentProfile = null;
let currentSkillLevels = createDefaultSkillLevels();
let currentFactions = createDefaultFactionMastery();
let currentMissions = null;
let currentWorldWormhole = null;
let currentMvProfile = createDefaultMultiverseProfile();
let currentOwnedItems = ['classic', 'none'];
let currentItemExpiries = {};
let targetingSlot = null; // null | 1 | 2
let isSpectatorMode = false;
let wasDisconnectedMidMatch = false;

function showLevelUpCelebration({
  prevLevel,
  newLevel,
  levelsGained = 1,
  newlyUnlockedTiers = [],
  newlyUnlockedBackgrounds = [],
}) {
  const existing = document.getElementById('levelup-celebration-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'levelup-celebration-modal';
  modal.className = 'levelup-celebration-modal';

  const latestTier = newlyUnlockedTiers[newlyUnlockedTiers.length - 1] || null;
  const rows = [
    `<div>✦ Điểm Kỹ Năng thưởng: <strong style="color:#7dd3fc;">+${levelsGained} ĐKN</strong></div>`,
  ];

  for (const tier of newlyUnlockedTiers) {
    rows.push(
      `<div>${tier.icon} Mở khóa Khung Avatar mới: <strong style="color:${tier.accentHex};">${tier.frameName}</strong> & Danh hiệu <strong>"${tier.title}"</strong></div>`
    );
  }
  for (const bg of newlyUnlockedBackgrounds) {
    rows.push(
      `<div>${bg.icon} Mở khóa Background 3D: <strong style="color:#fde047;">${bg.name}</strong></div>`
    );
  }

  modal.innerHTML = `
    <div class="glass levelup-celebration-box">
      <div style="font-size:44px;">🎉</div>
      <h2 style="font-size:22px; color:#fde047; font-weight:900;">CHÚC MỪNG THĂNG CẤP!</h2>
      <div style="font-size:18px; font-weight:800; color:#f8fafc;">
        Lv.${prevLevel} <span style="color:#f59e0b;">→</span> <span style="color:#fde047;">Lv.${newLevel}</span>
      </div>
      ${
        latestTier
          ? `<div class="avatar-frame ${latestTier.cssClass}" style="width:62px; height:62px;"><span class="avatar-frame-icon" style="font-size:30px;">${latestTier.icon}</span></div>`
          : ''
      }
      <div class="levelup-reward-list">${rows.join('')}</div>
      <button id="btn-close-levelup" type="button" class="btn btn-gold" style="width:100%;">
        ✨ Tuyệt vời!
      </button>
    </div>
  `;

  document.body.appendChild(modal);
  audioManager.play('victory');
  modal.querySelector('#btn-close-levelup').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
}

function applyGraphicsChange(level) {
  const preset = sceneManager.setGraphicsLevel(level);
  lobbyUI.syncGraphicsButtons(preset.id);
  hudUI.syncGraphicsButtons(preset.id);
  hudUI.appendLog(`Đồ họa chuyển sang mức: ${preset.label}`);
}

function applyProfileState(profile, skillLevels = null, factions = null) {
  currentProfile = profile || null;
  if (skillLevels) {
    currentSkillLevels = skillLevels;
  } else if (!currentProfile) {
    currentSkillLevels = createDefaultSkillLevels();
  }
  if (factions) {
    currentFactions = factions;
  } else if (!currentProfile) {
    currentFactions = createDefaultFactionMastery();
  }
  const bgId = currentProfile ? currentProfile.selectedBg : authClient.getGuestBackground();
  sceneManager.setBackground(bgId);
  profileUI.setProfile(currentProfile, bgId);
  lobbyUI.setFactionMastery(currentFactions);
  skillUpgradeUI.setState({
    profile: currentProfile,
    skillLevels: currentSkillLevels,
    factions: currentFactions,
  });
  tournamentUI.setContext({
    isLoggedIn: Boolean(currentProfile),
    selectedFactionId: lobbyUI.selectedFactionId,
  });
  if (!currentProfile) {
    currentMvProfile = createDefaultMultiverseProfile();
  }
  syncMultiverseViews();
  worldChatUI.setProfile(currentProfile);
  socialUI.setContext({ profile: currentProfile });
  matchEmoteUI.setAccountLevel(currentProfile?.level || 1);
  profileModalUI.setLoggedIn(Boolean(currentProfile));
  feedbackUI.setContext({
    isLoggedIn: Boolean(currentProfile),
    playerName: currentProfile?.displayName || 'Khách',
  });
  if (!currentProfile) {
    profileUI.setCheckinAvailable(false);
    profileUI.setStreakRewardAvailable(false);
    checkinUI.setState({ isLoggedIn: false, status: null });
    rewardsUI.setState({ isLoggedIn: false, overview: null });
  }
  shopUI.setState({
    isLoggedIn: Boolean(currentProfile),
    level: currentProfile?.level || 1,
    gold: currentProfile?.gold ?? 0,
    rewardPoints: currentProfile?.rewardPoints ?? 0,
    streakFreezes: currentProfile?.streakFreezes ?? 0,
    equippedDice: currentProfile?.equippedDice || 'classic',
    equippedTrail: currentProfile?.equippedTrail || 'none',
    ownedItems: currentProfile ? currentOwnedItems : ['classic', 'none'],
    itemExpiries: currentProfile ? currentItemExpiries : {},
  });
  if (!currentRoom || currentRoom.status !== 'playing') {
    sceneManager.setDiceSkin(currentProfile?.equippedDice || 'classic');
  }
  if (currentProfile?.displayName) {
    lobbyUI.setDefaultPlayerName(currentProfile.displayName);
  }
}

async function refreshShopState() {
  if (!authClient.getToken()) {
    currentOwnedItems = ['classic', 'none'];
    currentItemExpiries = {};
    shopUI.setState({ isLoggedIn: false });
    return;
  }
  const res = await authClient.fetchShop();
  if (res.ok) {
    currentOwnedItems = res.ownedItems || ['classic', 'none'];
    currentItemExpiries = res.itemExpiries || {};
    if (res.profile) {
      applyProfileState(res.profile);
    } else {
      shopUI.setState({
        isLoggedIn: true,
        level: currentProfile?.level || 1,
        gold: res.gold,
        rewardPoints: res.rewardPoints ?? currentProfile?.rewardPoints ?? 0,
        streakFreezes: res.streakFreezes,
        equippedDice: res.equippedDice,
        equippedTrail: res.equippedTrail,
        ownedItems: currentOwnedItems,
        itemExpiries: currentItemExpiries,
      });
    }
  }
}

async function refreshPublicRooms() {
  if (!socketClient.connected) return;
  const res = await socketClient.fetchPublicRooms();
  if (res.ok) {
    lobbyUI.setPublicRooms(res.rooms || []);
  }
}

async function refreshCheckinState() {
  if (!authClient.getToken()) {
    profileUI.setCheckinAvailable(false);
    checkinUI.setState({ isLoggedIn: false, status: null });
    return;
  }
  const res = await authClient.fetchCheckinStatus();
  if (res.ok) {
    profileUI.setCheckinAvailable(Boolean(res.canClaimToday));
    checkinUI.setState({ isLoggedIn: true, status: res });
  }
}

async function refreshRewardsOverview() {
  if (!authClient.getToken()) {
    profileUI.setStreakRewardAvailable(false);
    rewardsUI.setState({ isLoggedIn: false, overview: null });
    return;
  }
  const res = await authClient.fetchRewardsOverview();
  if (res.ok) {
    profileUI.setStreakRewardAvailable(Boolean(res.streak?.canClaim));
    rewardsUI.setState({ isLoggedIn: true, overview: res });
  }
}

function syncMultiverseViews() {
  const isLoggedIn = Boolean(currentProfile);
  lobbyUI.setWormholeState(currentWorldWormhole, currentMvProfile);
  multiverseHubUI.setState({
    isLoggedIn,
    worldWormhole: currentWorldWormhole,
    mvProfile: currentMvProfile,
  });
  realmViewUI.setState({
    isLoggedIn,
    myPlayerId: currentProfile?.id || null,
    myDisplayName: currentProfile?.displayName || 'Chiến Binh',
    worldWormhole: currentWorldWormhole,
    mvProfile: currentMvProfile,
  });
}

async function refreshMultiverseState() {
  const [res, outerRes] = await Promise.all([
    authClient.fetchMultiverseState(),
    authClient.fetchOuterRealmStatus().catch(() => null),
  ]);
  if (res?.ok) {
    if (res.worldWormhole) currentWorldWormhole = res.worldWormhole;
    currentMvProfile = res.profile || createDefaultMultiverseProfile();
    syncMultiverseViews();
  }
  if (outerRes?.ok) {
    lobbyUI.setOuterRealmStatus(outerRes);
  }
}

function enterRealmWithCutscene(realmId) {
  const realm = getRealmById(realmId);
  if (!realm) return;
  worldChatUI.setVisible(false);
  lobbyUI.setVfxPaused?.(true);
  wormholeCutscene.play({
    title: realm.name.toUpperCase(),
    era: `${realm.era} • ${realm.genre}`,
    colorHex: realm.colorHex,
    colorInt: realm.colorInt,
    particleScale: sceneManager.preset?.particleScale ?? 0.7,
    onMidFlash: () => {
      realmViewUI.enter(realm.id);
    },
  });
}

function returnToArenaWithCutscene() {
  wormholeCutscene.play({
    title: 'CỜ CÁ NGỰA 3D: TỨ GIỚI',
    era: 'Đấu Trường Trung Tâm Đa Vũ Trụ',
    colorHex: '#facc15',
    colorInt: 0xfacc15,
    particleScale: sceneManager.preset?.particleScale ?? 0.7,
    onMidFlash: () => {
      realmViewUI.exit();
      const showLobby = !currentRoom || currentRoom.status === 'waiting';
      worldChatUI.setVisible(showLobby);
      lobbyUI.setVfxPaused?.(!showLobby);
      authClient.fetchOuterRealmStatus().then((r) => {
        if (r?.ok) lobbyUI.setOuterRealmStatus(r);
      }).catch(() => {});
    },
  });
}

async function handleDevAddTimeShards() {
  if (!authClient.getToken()) {
    hudUI.showFloatingToast('⚠️ Hãy đăng nhập để test +50 Mảnh Thời Không!');
    return { ok: false, error: 'Chưa đăng nhập.' };
  }
  const res = await authClient.devAddTimeShards(50);
  if (res?.ok) {
    if (res.profile) currentMvProfile = res.profile;
    if (res.worldWormhole) currentWorldWormhole = res.worldWormhole;
    syncMultiverseViews();
    audioManager.play('event');
    hudUI.showFloatingToast('🌀 [DEV] Đã cộng +50 Mảnh Thời Không!', { extraClass: 'skill-toast' });
  }
  return res;
}

async function handleDevForceWormhole(realmId = null) {
  const target = realmId || lobbyUI.selectedFactionId || 'tutien';
  const res = await authClient.devForceOpenWormhole(target, 10);
  if (res?.ok && res.worldWormhole) {
    currentWorldWormhole = res.worldWormhole;
    syncMultiverseViews();
    audioManager.play('event');
    hudUI.showFloatingToast(
      `🌀 [DEV] Đã ép mở Lỗ Giun Thế Giới tới ${getRealmById(target)?.name || target}!`,
      { extraClass: 'skill-toast' }
    );
  }
  return res;
}

async function spectateRoomByCode(roomCode) {
  const viewerName = currentProfile?.displayName || '';
  const res = await socketClient.spectateRoom({ roomCode, viewerName });
  if (!res.ok) {
    hudUI.showFloatingToast(res.error || 'Không thể vào xem trận đấu này.');
    return;
  }
  isSpectatorMode = true;
  targetingSlot = null;
  lobbyUI.setReconnectSession(null);
  audioManager.play('notify');
  hudUI.appendLog(`👁️ Bạn đang theo dõi trận đấu phòng ${res.room.code} ở chế độ Khán giả.`);
  hudUI.showFloatingToast(`👁️ Đang xem trận phòng ${res.room.code}!`);
  sceneManager.resetCamera();
  syncAllUI(res.room);
}

async function reconnectToMatch(session) {
  const res = await socketClient.reconnectRoom({
    roomCode: session?.roomCode || null,
    reconnectToken: session?.reconnectToken || socketClient.reconnectToken,
  });
  if (!res.ok) {
    lobbyUI.setReconnectSession(null);
    socketClient.saveActiveRoom(null);
    hudUI.showFloatingToast(res.error || 'Trận đấu đã kết thúc.');
    return;
  }
  isSpectatorMode = false;
  wasDisconnectedMidMatch = false;
  lobbyUI.setReconnectSession(null);
  audioManager.play('notify');
  hudUI.appendLog(`⚡ Đã kết nối lại trận đấu phòng ${res.room.code}!`, 'win');
  hudUI.showFloatingToast(`⚡ Đã quay lại trận phòng ${res.room.code}!`, {
    extraClass: 'skill-toast',
  });
  syncAllUI(res.room);
}

async function handleDevAddGoldRank() {
  if (!authClient.getToken()) {
    hudUI.showFloatingToast('⚠️ Hãy đăng nhập tài khoản trước để test +1000 Vàng & +250 Rank!');
    return;
  }
  const res = await authClient.devAddGoldRank(1000, 250);
  if (!res.ok) {
    hudUI.showFloatingToast(res.error || 'Lỗi cộng Vàng & Rank test.');
    return;
  }
  applyProfileState(res.profile);
  audioManager.play('event');
  hudUI.showFloatingToast(
    `💰 [DEV] +${res.addedGold} Vàng & +${res.addedRankPoints} Điểm Rank (${res.profile.rankTier?.icon || ''} ${res.profile.rankTier?.name || ''})!`,
    { extraClass: 'skill-toast' }
  );
}

async function refreshSocialOverview() {
  if (!authClient.getToken()) {
    socialUI.setOverview(null);
    profileUI.setSocialBadgeCount(0);
    return;
  }
  const res = await authClient.fetchFriends();
  if (res.ok) {
    socialUI.setOverview(res);
    profileUI.setSocialBadgeCount(res.badgeCount || 0);
  }
}

async function loadWorldChat() {
  const res = await authClient.fetchWorldChat();
  if (res.ok) {
    worldChatUI.setMessages(res.messages || []);
  }
}

async function joinRoomFromInvite(roomCode) {
  const name = currentProfile?.displayName || '';
  const preferred = lobbyUI.selectedFactionId || FACTION_IDS[0];
  const tryOrder = [preferred, ...FACTION_IDS.filter((id) => id !== preferred)];

  for (const factionId of tryOrder) {
    const res = await socketClient.joinRoom({ roomCode, playerName: name, factionId });
    if (res.ok) {
      socialUI.close();
      hudUI.showFloatingToast(`🎮 Đã vào phòng ${res.room.code}!`);
      syncAllUI(res.room);
      return;
    }
    if (!String(res.error || '').includes('đã có người chọn')) {
      hudUI.showFloatingToast(res.error || 'Không thể vào phòng.');
      return;
    }
  }
  hudUI.showFloatingToast('Phòng đã đầy hoặc không còn chỗ trống.');
}

async function refreshSkillLevels() {
  if (!authClient.getToken()) return;
  const res = await authClient.fetchSkills();
  if (res.ok) {
    applyProfileState(res.profile || currentProfile, res.skillLevels, res.factions || null);
  }
}

async function refreshMissions() {
  if (!authClient.getToken()) {
    currentMissions = null;
    profileUI.setUnclaimedMissions(0);
    missionUI.setState({ isLoggedIn: false, missions: null });
    return;
  }
  const res = await authClient.fetchMissions();
  if (res.ok) {
    currentMissions = {
      daily: res.daily,
      achievements: res.achievements,
      unclaimedCount: res.unclaimedCount,
    };
    profileUI.setUnclaimedMissions(res.unclaimedCount);
    missionUI.setState({ isLoggedIn: true, missions: currentMissions });
    if (res.profile) {
      applyProfileState(res.profile);
    }
  }
}

async function handleDevSetLevel(targetLevel) {
  if (!authClient.getToken()) {
    hudUI.showFloatingToast('⚠️ Hãy đăng nhập tài khoản trước để test mốc Level!');
    return;
  }
  const res = await authClient.devSetLevel(targetLevel);
  if (!res.ok) {
    hudUI.showFloatingToast(res.error || 'Không thể đặt cấp độ test.');
    return;
  }
  applyProfileState(res.profile, res.skillLevels);
  if (res.missions) {
    currentMissions = res.missions;
    profileUI.setUnclaimedMissions(res.missions.unclaimedCount);
    missionUI.setState({ isLoggedIn: true, missions: currentMissions });
  }
  if (res.levelUp) {
    showLevelUpCelebration(res);
  } else {
    hudUI.showFloatingToast(`⚡ [DEV] Đã chuyển tài khoản sang Lv.${res.newLevel}!`, {
      extraClass: 'skill-toast',
    });
  }
}

async function submitMove(pieceId) {
  if (!currentRoom || currentRoom.status !== 'playing') return;
  if (currentRoom.currentTurnPlayerId !== socketClient.id) return;
  if (currentRoom.turnPhase !== 'waiting_move') return;

  sceneManager.setValidMoves([]);
  const res = await socketClient.movePiece(pieceId);
  if (!res.ok) {
    hudUI.showFloatingToast(res.error);
    if (currentRoom) syncAllUI(currentRoom);
  }
}

async function submitSkillCast({
  skillSlot = 1,
  targetPieceId = null,
  targetTrackIndex = null,
  targetPlayerId = null,
} = {}) {
  targetingSlot = null;
  sceneManager.setSkillTargets([]);
  sceneManager.setTileTargets([]);
  if (!currentRoom) return;

  const res = await socketClient.castSkill({
    skillSlot,
    targetPieceId,
    targetTrackIndex,
    targetPlayerId,
  });
  if (!res.ok) {
    hudUI.showFloatingToast(res.error);
    if (currentRoom) syncAllUI(currentRoom);
  }
}

function cancelSkillTargeting() {
  if (!targetingSlot) return;
  targetingSlot = null;
  sceneManager.setSkillTargets([]);
  sceneManager.setTileTargets([]);
  if (currentRoom) syncAllUI(currentRoom);
}

function handleClickSkillCard(slot) {
  if (!currentRoom || currentRoom.status !== 'playing') return;
  if (currentRoom.currentTurnPlayerId !== socketClient.id) return;
  if (currentRoom.turnPhase !== 'waiting_roll') return;

  if (targetingSlot === slot) {
    cancelSkillTargeting();
    return;
  }

  const me = currentRoom.players.find((p) => p.id === socketClient.id);
  if (!me) return;
  const skillDef = getSkillDef(me.factionId, slot);
  if (!skillDef) return;

  if (slot === 2 && !me.skill2Unlocked) {
    hudUI.showFloatingToast(`🔒 Cần đạt Lv.5 để mở khóa ${skillDef.name}!`);
    return;
  }
  if ((me.silencedTurns || 0) > 0) {
    hudUI.showFloatingToast('📡 Bạn đang bị Xung Nhiễu EMP khóa kỹ năng lượt này!');
    return;
  }
  if ((me.rage || 0) < skillDef.rageCost) return;

  if (!skillDef.requiresTarget) {
    submitSkillCast({ skillSlot: slot });
    return;
  }

  const targets = currentRoom.skillTargetsBySlot?.[slot] || [];
  if (targets.length === 0) {
    hudUI.showFloatingToast('Hiện chưa có mục tiêu hợp lệ trên bàn cờ.');
    return;
  }

  targetingSlot = slot;
  syncAllUI(currentRoom);
}

function handleToggleAudio() {
  const muted = audioManager.toggleMute();
  hudUI.syncAudioButton(muted, audioManager.getBgmVolume(), audioManager.getSfxVolume());
  lobbyUI.syncAudioButton(muted);
  hudUI.showFloatingToast(muted ? '🔇 Đã tắt âm thanh' : '🔊 Đã bật âm thanh');
}

const lobbyUI = new LobbyUI(lobbyOverlayEl, {
  initialGraphicsLevel: sceneManager.graphicsLevel,
  onChangeGraphics: applyGraphicsChange,
  onToggleAudio: handleToggleAudio,
  onSelectFaction: (factionId) => {
    tournamentUI.setContext({ selectedFactionId: factionId });
    if (!currentRoom || currentRoom.status === 'waiting') {
      sceneManager.setPlayerPerspective(factionId, { instant: false });
    }
  },
  onOpenMultiverseHub: () => multiverseHubUI.open(),
  onQuickEnterRealm: (realmId) => enterRealmWithCutscene(realmId),
  onEnterRealmDirect: (realmId) => enterRealmWithCutscene(realmId),
  onFetchOuterRealmStatus: () => authClient.fetchOuterRealmStatus(),
  onRequireLogin: () => authUI.open('login'),
  onOuterRealmUnlockedClick: () => {
    audioManager.play('event');
    hudUI.showFloatingToast('🌌 Đã Phá Phong Ấn — Khu Vực Ngoại Giới Sắp Khai Mở!', {
      extraClass: 'skill-toast',
    });
  },
  onToggleVoiceChat: async () => {
    const res = await voiceManager.toggleRoomVoice();
    if (!res?.ok) {
      hudUI.showFloatingToast(res?.error || 'Không thể kết nối Voice Chat.');
      return;
    }
    audioManager.play('notify');
    if (res.left) {
      hudUI.showFloatingToast('🔇 Đã rời kênh Voice Chat.');
    } else {
      hudUI.showFloatingToast('🎙️ Đã bật Voice Chat trực tiếp trong trận!', {
        extraClass: 'skill-toast',
      });
    }
  },
  onCreateRoom: async ({ playerName, factionId, balancedMode, isPublic = true, isRanked = false }) => {
    const finalName = playerName?.trim() || currentProfile?.displayName || '';
    const res = await socketClient.createRoom({
      playerName: finalName,
      factionId,
      balancedMode,
      isPublic,
      isRanked,
    });
    if (!res.ok) {
      lobbyUI.setError(res.error);
      return;
    }
    hudUI.appendLog(
      `Đã tạo phòng ${res.room.code}${
        res.room.isRanked ? ' [Đấu Hạng]' : res.room.balancedMode ? ' [Chế độ Cân Bằng]' : ''
      }`
    );
    syncAllUI(res.room);
  },
  onJoinRoom: async ({ roomCode, playerName, factionId, autoPickFaction = false }) => {
    const finalName = playerName?.trim() || currentProfile?.displayName || '';
    const res = await socketClient.joinRoom({
      roomCode,
      playerName: finalName,
      factionId,
      autoPickFaction,
    });
    if (!res.ok) {
      lobbyUI.setError(res.error);
      return;
    }
    hudUI.appendLog(`Đã vào phòng ${res.room.code}`);
    syncAllUI(res.room);
  },
  onJoinMatchmaking: async ({ mode, playerName, factionId }) => {
    const finalName = playerName?.trim() || currentProfile?.displayName || '';
    const res = await socketClient.joinMatchmaking({
      mode,
      playerName: finalName,
      factionId,
    });
    if (!res.ok) {
      lobbyUI.setError(res.error || 'Không thể vào hàng chờ ghép trận.');
      return;
    }
    if (res.inQueue) {
      lobbyUI.setMatchmakingStatus(res);
    }
  },
  onCancelMatchmaking: async () => {
    await socketClient.cancelMatchmaking();
    lobbyUI.setMatchmakingStatus({ inQueue: false });
  },
  onRefreshPublicRooms: () => refreshPublicRooms(),
  onSpectateRoom: (roomCode) => spectateRoomByCode(roomCode),
  onReconnectMatch: (session) => reconnectToMatch(session),
  onCopyCode: async () => {
    if (!currentRoom) return;
    try {
      await navigator.clipboard.writeText(currentRoom.code);
      hudUI.showFloatingToast(`📋 Đã sao chép mã phòng: ${currentRoom.code}`);
    } catch {
      hudUI.showFloatingToast(`Mã phòng: ${currentRoom.code}`);
    }
  },
  onLeaveRoom: async () => {
    targetingSlot = null;
    isSpectatorMode = false;
    wasDisconnectedMidMatch = false;
    voiceManager.leaveRoomVoice();
    socketClient.saveActiveRoom(null);
    await socketClient.leaveRoom();
    hudUI.appendLog('Bạn đã rời phòng.');
    syncAllUI(null);
  },
  onFillBots: async () => {
    const res = await socketClient.fillBots();
    if (!res.ok) {
      lobbyUI.setError(res.error);
      return;
    }
    syncAllUI(res.room);
  },
  onStartGame: async () => {
    const res = await socketClient.startGame();
    if (!res.ok) {
      lobbyUI.setError(res.error);
    }
  },
});

const authUI = new AuthUI({
  getPendingRefCode: () => authClient.getPendingRefCode(),
  onLogin: async ({ username, password }) => {
    const res = await authClient.login({ username, password });
    if (res.ok && res.profile) {
      applyProfileState(res.profile);
      await Promise.all([
        refreshSkillLevels(),
        refreshMissions(),
        refreshSocialOverview(),
        refreshShopState(),
        refreshCheckinState(),
        refreshRewardsOverview(),
        refreshMultiverseState(),
      ]);
      await socketClient.syncAuth(authClient.getToken());
      hudUI.showFloatingToast(`👋 Chào mừng trở lại, ${res.profile.displayName}!`);
    }
    return res;
  },
  onRegister: async ({ username, password, displayName, referralCode }) => {
    const res = await authClient.register({ username, password, displayName, referralCode });
    if (res.ok && res.profile) {
      applyProfileState(res.profile, createDefaultSkillLevels());
      await Promise.all([
        refreshMissions(),
        refreshSocialOverview(),
        refreshShopState(),
        refreshCheckinState(),
        refreshRewardsOverview(),
        refreshMultiverseState(),
      ]);
      await socketClient.syncAuth(authClient.getToken());
      hudUI.showFloatingToast(`🎉 Đăng ký thành công! Chào ${res.profile.displayName}!`);
    }
    return res;
  },
});

async function handleDevGrantProgress() {
  if (!authClient.getToken()) {
    hudUI.showFloatingToast('⚠️ Hãy đăng nhập tài khoản trước để test +500 EXP & +10 Điểm KN!');
    return;
  }
  const res = await authClient.devGrantProgress();
  if (!res.ok) {
    hudUI.showFloatingToast(res.error || 'Lỗi cộng EXP/Điểm KN.');
    return;
  }
  applyProfileState(res.profile, res.skillLevels, res.factions || null);
  audioManager.play('event');
  hudUI.showFloatingToast(
    `⚡ [DEV] +500 EXP & ĐKN cho Tài Khoản + 4 Giới → Lv.${res.level}!`,
    { extraClass: 'skill-toast' }
  );
}

const skillUpgradeUI = new SkillUpgradeUI({
  onUpgradeSkill: async (faction, skillSlot) => {
    const res = await authClient.upgradeSkill(faction, skillSlot);
    if (res.ok) {
      applyProfileState(res.profile, res.skillLevels, res.factions || null);
      audioManager.play('event');
      hudUI.showFloatingToast(
        `⬆️ Đã nâng cấp kỹ năng lên Lv.${res.upgraded.newLevel}!`,
        { extraClass: 'skill-toast' }
      );
    }
    return res;
  },
  onDevGrantProgress: handleDevGrantProgress,
  onDevSetLevel: handleDevSetLevel,
  onDevAddGoldRank: handleDevAddGoldRank,
  onDevAddTimeShards: handleDevAddTimeShards,
  onDevForceWormhole: () => handleDevForceWormhole(),
});

const missionUI = new MissionUI({
  onClaimOne: async (missionKey) => {
    const res = await authClient.claimMission(missionKey);
    if (res.ok) {
      applyProfileState(res.profile);
      currentMissions = res.missions;
      profileUI.setUnclaimedMissions(res.missions.unclaimedCount);
      missionUI.setState({ isLoggedIn: true, missions: currentMissions });
      audioManager.play('event');
      hudUI.showFloatingToast(
        `🎁 Nhận thưởng: +${res.totalRewardExp} EXP, +${res.totalRewardSkillPoints} ĐKN${
          res.totalRewardGold ? `, +${res.totalRewardGold} 💰` : ''
        }${res.totalRewardPoints ? `, +${formatVnd(res.totalRewardPoints)} 💵` : ''}!`,
        { extraClass: 'skill-toast' }
      );
      if (res.totalRewardPoints) refreshRewardsOverview();
      if (res.levelUp) showLevelUpCelebration(res);
    }
    return res;
  },
  onClaimAll: async () => {
    const res = await authClient.claimAllMissions();
    if (res.ok) {
      applyProfileState(res.profile);
      currentMissions = res.missions;
      profileUI.setUnclaimedMissions(res.missions.unclaimedCount);
      missionUI.setState({ isLoggedIn: true, missions: currentMissions });
      audioManager.play('event');
      hudUI.showFloatingToast(
        `🎁 Nhận ${res.claimedCount} nhiệm vụ: +${res.totalRewardExp} EXP, +${res.totalRewardSkillPoints} ĐKN${
          res.totalRewardGold ? `, +${res.totalRewardGold} 💰` : ''
        }${res.totalRewardPoints ? `, +${formatVnd(res.totalRewardPoints)} 💵` : ''}!`,
        { extraClass: 'skill-toast' }
      );
      if (res.totalRewardPoints) refreshRewardsOverview();
      if (res.levelUp) showLevelUpCelebration(res);
    }
    return res;
  },
});

const worldChatUI = new WorldChatUI({
  onSendMessage: (content) => socketClient.sendWorldMessage(content),
  onInspectProfile: (playerId) => profileModalUI.openPlayer(playerId),
  onQuickAddFriend: async (targetPlayerId) => {
    const res = await authClient.sendFriendRequest(targetPlayerId);
    if (res.ok) {
      hudUI.showFloatingToast('🤝 Đã gửi lời mời kết bạn!');
      await refreshSocialOverview();
    } else {
      hudUI.showFloatingToast(res.error || 'Không gửi được lời mời kết bạn.');
    }
  },
});

const socialUI = new SocialUI({
  onSearchPlayers: (q) => authClient.searchPlayers(q),
  onSendFriendRequest: async (targetPlayerId) => {
    const res = await authClient.sendFriendRequest(targetPlayerId);
    if (res.ok) {
      socialUI.setOverview(res);
      profileUI.setSocialBadgeCount(res.badgeCount || 0);
      hudUI.showFloatingToast('🤝 Đã gửi lời mời kết bạn!');
    }
    return res;
  },
  onRespondRequest: async (friendshipId, action) => {
    const res = await authClient.respondFriendRequest(friendshipId, action);
    if (res.ok) {
      socialUI.setOverview(res);
      profileUI.setSocialBadgeCount(res.badgeCount || 0);
      hudUI.showFloatingToast(
        action === 'accept' ? '🎉 Đã kết bạn thành công!' : 'Đã từ chối lời mời.'
      );
    }
    return res;
  },
  onRemoveFriend: async (id) => {
    const res = await authClient.removeFriend(id);
    if (res.ok) {
      socialUI.setOverview(res);
      profileUI.setSocialBadgeCount(res.badgeCount || 0);
      hudUI.showFloatingToast('Đã hủy kết bạn.');
    }
    return res;
  },
  onLoadDm: async (friendId) => {
    const res = await authClient.fetchDirectMessages(friendId);
    if (res.ok) {
      profileUI.setSocialBadgeCount(socialUI.getBadgeCount());
    }
    return res;
  },
  onSendDm: (receiverId, content) => socketClient.sendDirectMessage(receiverId, content),
  onInviteFriend: async (targetPlayerId, roomId) => {
    const res = await socketClient.inviteFriendToRoom(targetPlayerId, roomId);
    if (res.ok) {
      hudUI.showFloatingToast('📨 Đã gửi lời mời vào phòng!');
    } else {
      hudUI.showFloatingToast(res.error || 'Không gửi được lời mời.');
    }
  },
  onAcceptRoomInvite: (roomCode) => joinRoomFromInvite(roomCode),
  onInspectProfile: (playerId) => profileModalUI.openPlayer(playerId),
  onSpectateRoom: (roomCode) => spectateRoomByCode(roomCode),
  onDevAddStreak: async (friendId, days) => {
    const res = await authClient.devAddStreak(friendId, days);
    if (res.ok) {
      hudUI.showFloatingToast(`🔥 [DEV] Đã tăng chuỗi lên ${res.streakCount} ngày!`);
    } else {
      hudUI.showFloatingToast(res.error || 'Lỗi cộng chuỗi test.');
    }
  },
});

const shopUI = new ShopUI({
  onRefresh: () => refreshShopState(),
  onRequireLogin: () => authUI.open('login'),
  onBuy: async (itemKey) => {
    const res = await authClient.buyShopItem(itemKey);
    if (res.ok) {
      currentOwnedItems = res.ownedItems || currentOwnedItems;
      currentItemExpiries = res.itemExpiries || currentItemExpiries;
      if (res.profile) applyProfileState(res.profile);
      audioManager.play('event');
    }
    return res;
  },
  onRentDice: async (itemKey, days) => {
    const res = await authClient.rentDice(itemKey, days);
    if (res.ok) {
      currentOwnedItems = res.ownedItems || currentOwnedItems;
      currentItemExpiries = res.itemExpiries || currentItemExpiries;
      if (res.profile) applyProfileState(res.profile);
      sceneManager.setDiceSkin(itemKey);
      refreshRewardsOverview();
      audioManager.play('victory');
    }
    return res;
  },
  onEquip: async (category, itemKey) => {
    const res = await authClient.equipShopItem(category, itemKey);
    if (res.ok) {
      if (res.profile) applyProfileState(res.profile);
      if (category === 'dice') {
        sceneManager.setDiceSkin(itemKey);
      }
      audioManager.play('notify');
    }
    return res;
  },
});

const leaderboardUI = new LeaderboardUI({
  onFetch: (type) => authClient.fetchLeaderboard(type),
  onInspectProfile: (playerId) => profileModalUI.openPlayer(playerId),
  onDevSettleSeason: async () => {
    const res = await authClient.devSettleRankedSeason();
    if (res?.ok && res.settled?.settled) {
      audioManager.play('victory');
      hudUI.showFloatingToast(
        `🏆 [DEV] Đã chốt Mùa #${res.settled.settledSeasonNumber} & trao thưởng Top 3!`,
        { extraClass: 'skill-toast' }
      );
      refreshRewardsOverview();
    } else {
      hudUI.showFloatingToast(res?.error || 'Không thể chốt mùa test.');
    }
  },
});

const tournamentUI = new TournamentUI({
  onRefresh: async () => {
    const res = await authClient.fetchTournament();
    if (res?.ok) tournamentUI.setData(res.tournament);
  },
  onRequireLogin: () => authUI.open('login'),
  onRegister: async (faction) => {
    const res = await authClient.registerTournament(faction);
    if (res?.ok) {
      audioManager.play('event');
      hudUI.showFloatingToast(res.message || '🏟️ Đăng ký Giải Đấu thành công!');
    }
    return res;
  },
  onUnregister: () => authClient.unregisterTournament(),
  onDevStart: (faction) => authClient.devStartTournament(faction),
  onSpectateRoom: (roomCode) => spectateRoomByCode(roomCode),
  onRejoinMatch: (roomCode) => reconnectToMatch({ roomCode }),
});

const multiverseHubUI = new MultiverseHubUI({
  onRefresh: () => refreshMultiverseState(),
  onRequireLogin: () => authUI.open('login'),
  onEnterRealm: (realmId) => enterRealmWithCutscene(realmId),
  onOpenPersonal: async (realmId) => {
    const res = await authClient.openPersonalWormhole(realmId);
    if (res?.ok) {
      if (res.profile) currentMvProfile = res.profile;
      if (res.worldWormhole) currentWorldWormhole = res.worldWormhole;
      syncMultiverseViews();
      audioManager.play('event');
    }
    return res;
  },
  onDevAddShards: () => handleDevAddTimeShards(),
  onDevForceOpen: (realmId) => handleDevForceWormhole(realmId),
});

const realmViewUI = new RealmViewUI({
  onRequireLogin: () => authUI.open('login'),
  onReturnToArena: () => returnToArenaWithCutscene(),
  onHarvest: async (realmId) => {
    const res = await authClient.harvestRealm(realmId);
    if (res?.ok) {
      if (res.profile) currentMvProfile = res.profile;
      if (res.worldWormhole) currentWorldWormhole = res.worldWormhole;
      syncMultiverseViews();
    }
    return res;
  },
  onOpenPersonal: async (realmId) => {
    const res = await authClient.openPersonalWormhole(realmId);
    if (res?.ok) {
      if (res.profile) currentMvProfile = res.profile;
      if (res.worldWormhole) currentWorldWormhole = res.worldWormhole;
      syncMultiverseViews();
    }
    return res;
  },
  onFetchTuTienState: async () => {
    const res = await authClient.fetchTuTienState();
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onSummonTuTien: async (count) => {
    const res = await authClient.summonTuTienHeroes(count);
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onUpgradeTuTienHero: async (heroId, action) => {
    const res = await authClient.upgradeTuTienHero(heroId, action);
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onSaveTuTienFormation: (slots) => authClient.saveTuTienFormation(slots),
  onStartTuTienBattle: async (mode, devBypass) => {
    const res = await authClient.startTuTienBattle(mode, devBypass);
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onFetchTuTienLeaderboard: (type) => authClient.fetchTuTienLeaderboard(type),
  onDevAddTuTienStones: async (amount) => {
    const res = await authClient.devAddTuTienStones(amount);
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onFetchRobotState: async () => {
    const res = await authClient.fetchRobotState();
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onResearchRobotTech: async (techId) => {
    const res = await authClient.researchRobotTech(techId);
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onManageRobotMecha: async (payload) => {
    const res = await authClient.manageRobotMecha(payload);
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onAttackRobotTerritory: async (tid, devBypass) => {
    const res = await authClient.attackRobotTerritory(tid, devBypass);
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onClaimRobotIncome: async () => {
    const res = await authClient.claimRobotIncome();
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onFetchRobotLeaderboard: () => authClient.fetchRobotLeaderboard(),
  onDevAddRobotCores: async (amount) => {
    const res = await authClient.devAddRobotCores(amount);
    if (res?.ok && res.mvProfile) {
      currentMvProfile = res.mvProfile;
      syncMultiverseViews();
    }
    return res;
  },
  onEnterSuthiRaid: () => {
    sceneManager.setPaused(true);
    socketClient.joinSuthiRaid(currentProfile?.displayName || '');
  },
  onMoveSuthiPlayer: (x, y) => {
    socketClient.moveSuthiPlayer(x, y);
  },
  onSuthiPlayerMove3D: (pkt) => {
    socketClient.emitSuthiPlayerMove3D(pkt);
  },
  onSuthiPerfectDodge3D: (aoeId) => socketClient.reportSuthiPerfectDodge(aoeId),
  onSuthiAoeStun3D: (aoeId) => socketClient.reportSuthiAoeStun(aoeId),
  onLeaveSuthiRaid: () => {
    socketClient.leaveSuthiRaid();
    sceneManager.setPaused(false);
  },
  onFetchSuthiState: async () => {
    const res = await authClient.fetchSuthiState();
    if (res?.ok && res.multiverse) {
      currentMvProfile = res.multiverse;
      syncMultiverseViews();
    }
    return res;
  },
  onSelectSuthiClass: (classId) => authClient.selectSuthiClass(classId),
  onUpgradeSuthiGear: async (upgradeKey) => {
    const res = await authClient.upgradeSuthiGear(upgradeKey);
    if (res?.ok && res.multiverse) {
      currentMvProfile = res.multiverse;
      syncMultiverseViews();
    }
    return res;
  },
  onSuthiAction: async (type, devBypass = false) => {
    const res = await authClient.performSuthiAction(type, devBypass);
    if (res?.ok && res.multiverse) {
      currentMvProfile = res.multiverse;
      syncMultiverseViews();
    }
    return res;
  },
  onClaimSuthiMilestone: async (milestoneId) => {
    const res = await authClient.claimSuthiMilestone(milestoneId);
    if (res?.ok) {
      if (res.multiverse) {
        currentMvProfile = res.multiverse;
        syncMultiverseViews();
      }
      if (typeof res.gold === 'number' && currentProfile) {
        currentProfile.gold = res.gold;
        applyProfileState(currentProfile);
      }
    }
    return res;
  },
  onFetchSuthiLeaderboard: () => authClient.fetchSuthiLeaderboard(),
  onDevAddSuthiSouls: async (amount) => {
    const res = await authClient.devAddSuthiSouls(amount);
    if (res?.ok && res.multiverse) {
      currentMvProfile = res.multiverse;
      syncMultiverseViews();
    }
    return res;
  },
  onDevTriggerSuthiEnrage: () => authClient.devTriggerSuthiEnrage(),
  onFetchVutruState: async () => {
    const res = await authClient.fetchVutruState();
    if (res?.ok && res.multiverse) {
      currentMvProfile = res.multiverse;
      syncMultiverseViews();
    }
    return res;
  },
  onManageVutruShip: async (payload) => {
    const res = await authClient.manageVutruShip(payload);
    if (res?.ok && res.multiverse) {
      currentMvProfile = res.multiverse;
      syncMultiverseViews();
    }
    return res;
  },
  onStartVutruExpedition: (devBypass) => authClient.startVutruExpedition(devBypass),
  onChooseVutruNode: (payload) => authClient.chooseVutruNode(payload),
  onExtractVutruExpedition: async () => {
    const res = await authClient.extractVutruExpedition();
    if (res?.ok) {
      if (res.multiverse) {
        currentMvProfile = res.multiverse;
        syncMultiverseViews();
      }
      if (typeof res.gold === 'number' && currentProfile) {
        currentProfile.gold = res.gold;
        applyProfileState(currentProfile);
      }
    }
    return res;
  },
  onFetchVutruLeaderboard: () => authClient.fetchVutruLeaderboard(),
  onDevAddVutruCrystals: async (amount) => {
    const res = await authClient.devAddVutruCrystals(amount);
    if (res?.ok && res.multiverse) {
      currentMvProfile = res.multiverse;
      syncMultiverseViews();
    }
    return res;
  },
});

const profileModalUI = new ProfileModalUI({
  onFetchProfile: (playerId) => authClient.fetchPublicProfile(playerId),
  onSendFriendRequest: async (targetPlayerId) => {
    const res = await authClient.sendFriendRequest(targetPlayerId);
    if (res.ok) {
      socialUI.setOverview(res);
      profileUI.setSocialBadgeCount(res.badgeCount || 0);
      hudUI.showFloatingToast('🤝 Đã gửi lời mời kết bạn!');
    } else {
      hudUI.showFloatingToast(res.error || 'Không gửi được lời mời kết bạn.');
    }
    return res;
  },
});

const checkinUI = new CheckinUI({
  onRefresh: () => refreshCheckinState(),
  onRequireLogin: () => authUI.open('login'),
  onClaim: async () => {
    const res = await authClient.claimDailyCheckin();
    if (res.ok) {
      if (res.profile) applyProfileState(res.profile);
      if (res.status) {
        profileUI.setCheckinAvailable(Boolean(res.status.canClaimToday));
        checkinUI.setState({ isLoggedIn: true, status: res.status });
      }
      audioManager.play('event');
      if (res.levelUp) showLevelUpCelebration(res);
    }
    return res;
  },
  onDevReset: async () => {
    const res = await authClient.devResetCheckin();
    if (res.ok && res.status) {
      profileUI.setCheckinAvailable(Boolean(res.status.canClaimToday));
      checkinUI.setState({ isLoggedIn: true, status: res.status });
    }
    return res;
  },
});

const rewardsUI = new RewardsUI({
  onRefresh: () => refreshRewardsOverview(),
  onRequireLogin: () => authUI.open('login'),
  onClaimStreak: async () => {
    const res = await authClient.claimStreakReward();
    if (res.ok) {
      if (res.profile) applyProfileState(res.profile);
      if (res.overview) {
        profileUI.setStreakRewardAvailable(Boolean(res.overview.streak?.canClaim));
        rewardsUI.setState({ isLoggedIn: true, overview: res.overview });
      }
      audioManager.play('event');
    }
    return res;
  },
  onUnlockAdMatch: async () => {
    const res = await authClient.unlockAdMatchSlot();
    if (res.ok) {
      if (res.profile) applyProfileState(res.profile);
      audioManager.play('event');
      hudUI.showFloatingToast(res.message || '📺 Đã cộng +1 lượt chơi nhận thưởng!', {
        extraClass: 'skill-toast',
      });
      refreshRewardsOverview();
    } else if (res?.error) {
      hudUI.showFloatingToast(res.error);
    }
    return res;
  },
  onSubmitRedemption: async (payload) => {
    const res = await authClient.submitRedemption(payload);
    if (res.ok) {
      if (res.profile) applyProfileState(res.profile);
      if (res.overview) {
        rewardsUI.setState({ isLoggedIn: true, overview: res.overview });
      }
      audioManager.play('victory');
    }
    return res;
  },
  onDevAddRewardPoints: async (amount) => {
    const res = await authClient.devAddRewardPoints(amount);
    if (res.ok) {
      if (res.profile) applyProfileState(res.profile);
      if (res.overview) {
        rewardsUI.setState({ isLoggedIn: true, overview: res.overview });
      }
      audioManager.play('event');
    }
    return res;
  },
});

const feedbackUI = new FeedbackUI({
  onSubmit: (payload) => authClient.submitFeedback(payload),
  onFetchMine: () => authClient.fetchMyFeedback(),
});

const profileUI = new ProfileUI(lobbyUI.getProfileSlot(), {
  onOpenAuth: (mode) => authUI.open(mode),
  onInspectProfile: (playerId) => profileModalUI.openPlayer(playerId),
  onOpenCheckin: () => checkinUI.open(),
  onOpenRewards: (tab = 'streak') => rewardsUI.open(tab),
  onOpenWatchAd: () => rewardsUI.openWatchAdModal(),
  onOpenFeedback: () => feedbackUI.open(),
  onOpenShop: () => shopUI.open(),
  onOpenLeaderboard: () => leaderboardUI.open('rank'),
  onOpenTournament: () => tournamentUI.open(),
  onOpenSocial: async () => {
    await refreshSocialOverview();
    socialUI.open('friends');
  },
  onOpenMissions: async () => {
    await refreshMissions();
    missionUI.open();
  },
  onOpenSkills: async () => {
    await refreshSkillLevels();
    skillUpgradeUI.open();
  },
  onDevSetLevel: handleDevSetLevel,
  onDevAddGoldRank: handleDevAddGoldRank,
  onLogout: async () => {
    authClient.clearToken();
    currentOwnedItems = ['classic', 'none'];
    currentItemExpiries = {};
    applyProfileState(null);
    profileUI.setUnclaimedMissions(0);
    profileUI.setSocialBadgeCount(0);
    missionUI.setState({ isLoggedIn: false, missions: null });
    socialUI.setOverview(null);
    await socketClient.syncAuth('');
    hudUI.showFloatingToast('🚪 Đã đăng xuất (chuyển về Chế độ Khách).');
  },
  onSelectBackground: async (bgId) => {
    const bg = getBackgroundById(bgId);
    if (currentProfile) {
      const res = await authClient.updateBackground(bgId);
      if (!res.ok) return res;
      applyProfileState(res.profile);
      hudUI.showFloatingToast(`${bg.icon} Đã chuyển không gian: ${bg.name}`);
      return res;
    }

    authClient.setGuestBackground(bgId);
    sceneManager.setBackground(bgId);
    profileUI.setSelectedBackground(bgId);
    hudUI.showFloatingToast(`${bg.icon} Đã chuyển không gian: ${bg.name}`);
    return { ok: true };
  },
});

const hudUI = new HudUI(arenaHudEl, toastStageEl, {
  initialGraphicsLevel: sceneManager.graphicsLevel,
  initialMuted: audioManager.isMuted(),
  initialSkillVideoEnabled: skillCutIn.isVideoEnabled(),
  onChangeGraphics: applyGraphicsChange,
  onToggleAudio: handleToggleAudio,
  onToggleVoiceChat: async () => {
    const res = await voiceManager.toggleRoomVoice();
    if (!res?.ok) {
      hudUI.showFloatingToast(res?.error || 'Không thể kết nối Voice Chat.');
      return;
    }
    audioManager.play('notify');
    if (res.left) {
      hudUI.showFloatingToast('🔇 Đã rời kênh Voice Chat.');
    } else {
      hudUI.showFloatingToast('🎙️ Đã bật Voice Chat trực tiếp trong trận!', {
        extraClass: 'skill-toast',
      });
    }
  },
  onToggleSkillVideo: (enabled) => {
    const state = skillCutIn.setVideoEnabled(enabled);
    hudUI.showFloatingToast(
      state ? '🎞️ Đã bật Video Hoạt Ảnh Tuyệt Kỹ' : '🃏 Đã chuyển về Cut-in Thẻ Bài nhanh'
    );
  },
  onChangeBgmVolume: (vol) => {
    audioManager.setBgmVolume(vol);
  },
  onChangeSfxVolume: (vol) => {
    audioManager.setSfxVolume(vol);
    audioManager.play('click');
  },
  onResetCamera: () => {
    sceneManager.resetCamera();
    hudUI.showFloatingToast('🎥 Đã đặt lại góc nhìn chuẩn');
  },
  onToggleCameraMode: () => {
    const mode = sceneManager.toggleCameraViewMode();
    hudUI.syncCameraControls(mode, sceneManager.isActionCamEnabled());
    hudUI.showFloatingToast(
      mode === '2.5d' ? '🗺️ Đã chuyển sang góc nhìn 2.5D Chiến Thuật' : '🎥 Đã chuyển sang góc nhìn 3D Điện Ảnh'
    );
  },
  onToggleActionCam: (enabled) => {
    const state = sceneManager.setActionCamEnabled(enabled);
    hudUI.syncCameraControls(sceneManager.getCameraViewMode(), state);
    hudUI.showFloatingToast(
      state ? '🎬 Đã bật Camera Điện Ảnh (Rung/Lia)' : '🎬 Đã tắt Camera Điện Ảnh (tốc độ nhanh)'
    );
  },
  onTestFillRage: async () => {
    const res = await socketClient.devFillRage();
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
      return;
    }
    audioManager.play('event');
    hudUI.showFloatingToast('⚡ [TEST] Đã nạp đầy 100% Nộ!', { extraClass: 'skill-toast' });
    if (res.room) syncAllUI(res.room);
  },
  onDevGrantProgress: handleDevGrantProgress,
  onDevSetLevel: handleDevSetLevel,
  onDevAddGoldRank: handleDevAddGoldRank,
  onDevAddTimeShards: handleDevAddTimeShards,
  onDevForceWormhole: () => handleDevForceWormhole(),
  onLeaveRoom: async () => {
    targetingSlot = null;
    isSpectatorMode = false;
    wasDisconnectedMidMatch = false;
    voiceManager.leaveRoomVoice();
    socketClient.saveActiveRoom(null);
    hudUI.setProgressionSummary(null);
    await socketClient.leaveRoom();
    hudUI.appendLog('Bạn đã rời trận.');
    syncAllUI(null);
  },
  onRematch: async () => {
    hudUI.setProgressionSummary(null);
    const res = await socketClient.startGame();
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
    }
  },
  onRollDice: async () => {
    cancelSkillTargeting();
    const res = await socketClient.rollDice();
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
    }
  },
  onClickSkillCard: (slot) => handleClickSkillCard(slot),
  onSelectSkillTarget: (targetPayload) => {
    if (!targetingSlot) return;
    submitSkillCast({ skillSlot: targetingSlot, ...targetPayload });
  },
  onCancelSkillTarget: cancelSkillTargeting,
  onSelectMove: (pieceId) => submitMove(pieceId),
  onSendEmoji: async (emoji) => {
    const res = await socketClient.sendEmoji(emoji);
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
    }
  },
});

const matchEmoteUI = new MatchEmoteUI(
  hudUI.getRightRailEl(),
  hudUI.getMatchEmoteTriggerBtn(),
  {
    onOpen: () => hudUI.closeRightPopovers(),
    onSendMatchEmote: async ({ kind, value }) => {
      if (!currentRoom) return;
      const res = await socketClient.sendMatchEmote({
        roomId: currentRoom.code,
        kind,
        value,
      });
      if (!res.ok) {
        hudUI.showFloatingToast(res.error || 'Chờ chút trước khi gửi tiếp!');
      }
    },
  }
);

voiceManager.onStateChange = (state) => {
  hudUI.syncVoiceButton(state);
};
voiceManager.onPeerSpeaking = (playerId, speaking) => {
  hudUI.setPlayerSpeaking(playerId, speaking);
};

sceneManager.setMoveSelectionHandler((move) => submitMove(move.pieceId));
sceneManager.setSkillTargetHandler((pieceId) => {
  if (!targetingSlot) return;
  submitSkillCast({ skillSlot: targetingSlot, targetPieceId: pieceId });
});
sceneManager.setTileTargetHandler((trackIndex) => {
  if (!targetingSlot) return;
  submitSkillCast({ skillSlot: targetingSlot, targetTrackIndex: trackIndex });
});

function syncAllUI(room) {
  if (
    room &&
    currentRoom &&
    room.code === currentRoom.code &&
    typeof room.stateVersion === 'number' &&
    typeof currentRoom.stateVersion === 'number' &&
    room.stateVersion < currentRoom.stateVersion
  ) {
    return;
  }

  currentRoom = room;
  const myId = socketClient.id;
  const amPlayerInRoom = Boolean(room && room.players.some((p) => p.id === myId));
  const isSpectator = Boolean(room && (isSpectatorMode || !amPlayerInRoom));
  if (amPlayerInRoom) {
    isSpectatorMode = false;
    const meInRoom = room.players.find((p) => p.id === myId);
    if (meInRoom?.factionId) {
      skillCutIn.preloadFaction(meInRoom.factionId);
      // Tự xoay góc nhìn bàn cờ 3D & khay xúc xắc sao cho phe mình chọn luôn ở phía dưới!
      if (room.status === 'playing') {
        sceneManager.setPlayerPerspective(meInRoom.factionId, { instant: false });
      }
    }
  }

  if (room && room.status === 'playing' && !isSpectator) {
    socketClient.saveActiveRoom(room.code);
  } else if (!room || room.status === 'finished') {
    socketClient.saveActiveRoom(null);
  }

  if (
    isSpectator ||
    !room ||
    room.status !== 'playing' ||
    room.currentTurnPlayerId !== myId ||
    room.turnPhase !== 'waiting_roll'
  ) {
    targetingSlot = null;
  }

  lobbyUI.update(room, myId);
  hudUI.update(room, myId, { targetingSlot, isSpectator });
  socialUI.setContext({ currentRoom: room });
  worldChatUI.setVisible(!room || room.status === 'waiting');
  audioManager.setBgmMode(room && room.status === 'playing' ? 'match' : 'lobby');

  if (!room || room.status === 'waiting') {
    sceneManager.cleanupMatchTransientResources();
    sceneManager.setActiveFaction(null);
    sceneManager.syncPieces([], false, false);
    return;
  }

  const shieldActive = room.activeEvent?.id === 'sanctuary_shield';
  sceneManager.setFactionTrails(room.players || []);
  sceneManager.syncPieces(room.pieces, true, shieldActive);
  sceneManager.syncBoardTraps(room.boardTraps || []);
  sceneManager.setActiveFaction(room.status === 'playing' ? room.currentTurnFactionId : null);

  if (isSpectator) {
    sceneManager.setValidMoves([]);
    sceneManager.setSkillTargets([]);
    sceneManager.setTileTargets([]);
    return;
  }

  if (targetingSlot) {
    const me = room.players.find((p) => p.id === myId);
    const skillDef = me ? getSkillDef(me.factionId, targetingSlot) : null;
    const targets = room.skillTargetsBySlot?.[targetingSlot] || [];
    sceneManager.setValidMoves([]);

    if (skillDef?.targetType === 'track_tile') {
      sceneManager.setSkillTargets([]);
      sceneManager.setTileTargets(targets.map((t) => t.trackIndex));
    } else {
      sceneManager.setTileTargets([]);
      sceneManager.setSkillTargets(targets.filter((t) => t.kind === 'piece'));
    }
  } else {
    sceneManager.setSkillTargets([]);
    sceneManager.setTileTargets([]);
    const isMyMovePhase =
      room.status === 'playing' &&
      room.currentTurnPlayerId === myId &&
      room.turnPhase === 'waiting_move';
    sceneManager.setValidMoves(isMyMovePhase ? room.validMoves || [] : []);
  }
}

async function restoreSavedSession() {
  sceneManager.setBackground(authClient.getGuestBackground());
  profileUI.setProfile(null, authClient.getGuestBackground());
  loadWorldChat();
  refreshMultiverseState();

  if (!authClient.getToken()) return;
  const res = await authClient.fetchSkills();
  if (res.ok && res.profile) {
    applyProfileState(res.profile, res.skillLevels, res.factions || null);
    await Promise.all([
      refreshMissions(),
      refreshSocialOverview(),
      refreshShopState(),
      refreshCheckinState(),
      refreshRewardsOverview(),
      refreshMultiverseState(),
    ]);
    if (socketClient.connected) {
      socketClient.syncAuth(authClient.getToken());
    }
  }
}

// Sự kiện Socket.io
socketClient.on('connect', () => {
  lobbyUI.setConnectionState('online', 'Đã kết nối Server');
  hudUI.appendLog('Kết nối thành công tới server.');
  const token = authClient.getToken();
  if (token) {
    socketClient.syncAuth(token);
  }
  refreshPublicRooms();
});

socketClient.on('disconnect', () => {
  if (currentRoom && currentRoom.status === 'playing' && !isSpectatorMode) {
    wasDisconnectedMidMatch = true;
  }
  targetingSlot = null;
  isSpectatorMode = false;
  voiceManager.leaveRoomVoice();
  lobbyUI.setMatchmakingStatus({ inQueue: false });
  lobbyUI.setConnectionState('offline', 'Mất kết nối');
  hudUI.appendLog('Mất kết nối với server (đang thử tự kết nối lại...).');
  syncAllUI(null);
});

socketClient.on('match:active_session', (session) => {
  if (!session?.roomCode) return;
  if (wasDisconnectedMidMatch) {
    reconnectToMatch(session);
  } else {
    lobbyUI.setReconnectSession(session);
  }
});

socketClient.on('rooms:updated', (data) => {
  lobbyUI.setPublicRooms(data?.rooms || []);
});

socketClient.on('matchmaking:status', (status) => {
  lobbyUI.setMatchmakingStatus(status);
});

socketClient.on('matchmaking:matched', (data) => {
  lobbyUI.setMatchmakingStatus({ inQueue: false });
  audioManager.play('notify');
  hudUI.showFloatingToast(
    `⚡ Đã ghép trận ${data?.isRanked ? '🏆 Đấu Hạng' : '⚔️ Đấu Thường'} (Phòng ${data?.roomCode})!`,
    { extraClass: 'skill-toast' }
  );
});

socketClient.on('connect_error', () => {
  lobbyUI.setConnectionState('offline', 'Đang đánh thức máy chủ...');
});

socketClient.on('room:update', (room) => {
  syncAllUI(room);
});

socketClient.on('room:notice', ({ message }) => {
  if (message) hudUI.appendLog(message);
});

socketClient.on('game:started', (room) => {
  targetingSlot = null;
  hudUI.setProgressionSummary(null);
  hudUI.appendLog('⚔️ Trận đấu Tứ Giới Đại Chiến đã bắt đầu!', 'win');
  const meInRoom = room?.players?.find((p) => p.id === socketClient.id);
  if (meInRoom?.factionId) {
    sceneManager.setPlayerPerspective(meInRoom.factionId, { instant: false });
  } else {
    sceneManager.resetCamera();
  }
  syncAllUI(room);
});

socketClient.on('game:rolled', (data) => {
  const [d1, d2] = data.dice;
  audioManager.play('dice');
  if (d1 === 6 || d2 === 6 || data.bonusTurn) {
    setTimeout(() => audioManager.play('dice_six'), 420);
  }
  sceneManager.playDiceRoll(d1, d2, data.factionId, data.equippedDice || 'classic');

  const extra = data.bonusTurn ? ' (ĐÔI / 1-6 - Thưởng lượt!)' : '';
  const noMoveText = data.noMoves ? ' — Hết nước đi!' : '';
  hudUI.appendLog(`🎲 ${data.playerName} tung [${d1}, ${d2}] = ${data.total}${extra}${noMoveText}`);
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('skill:cast', (data) => {
  targetingSlot = null;
  sceneManager.setSkillTargets([]);
  sceneManager.setTileTargets([]);

  // Luôn đồng bộ trạng thái phòng NGAY LẬP TỨC (tránh ghi đè state cũ sau khi video kết thúc gây đứng lượt!)
  if (data.room) {
    syncAllUI(data.room);
  }

  const launchBoardVfx = () => {
    audioManager.play(data.skillId);
    sceneManager.playSkillCast(data);
  };

  skillCutIn.play(data.casterFactionId, data.skillSlot || 1, {
    skillId: data.skillId,
    onComplete: launchBoardVfx,
  });

  hudUI.appendLog(data.summary, 'win');
  hudUI.showFloatingToast(data.summary, { extraClass: 'skill-toast' });
});

socketClient.on('skill:counter', (data) => {
  audioManager.play('bat_quai');
  sceneManager.playCounterEffect(data);
  hudUI.appendLog(data.summary, 'win');
  hudUI.showFloatingToast(data.summary, { extraClass: 'skill-toast' });
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('trap:triggered', (data) => {
  audioManager.play('dia_liet');
  sceneManager.playTrapEruptEffect(data);
  hudUI.appendLog(data.summary, 'kick');
  hudUI.showFloatingToast(data.summary, { extraClass: 'kick-toast' });
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('event:triggered', (data) => {
  const evt = data.event;
  audioManager.play('event');
  const text = `${evt.icon} SỰ KIỆN VÒNG ${data.roundNumber}: ${evt.name} — ${evt.description}`;
  hudUI.appendLog(text, 'win');
  hudUI.showFloatingToast(`${evt.icon} ${evt.name}! ${evt.description}`, {
    extraClass: 'event-toast',
  });
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('piece:moved', (data) => {
  sceneManager.setValidMoves([]);
  sceneManager.playMoveAnimation(data.move, data.equippedTrail || null);
  if (data.move?.type === 'enter_home' || data.move?.type === 'climb_home') {
    setTimeout(() => audioManager.play('home_enter'), Math.min(700, (data.move.path?.length || 1) * 150));
  }
  hudUI.appendLog(`🐴 ${data.playerName}: ${data.move.description}`);
});

socketClient.on('piece:kicked', (data) => {
  sceneManager.playKickAnimation(data);
  const text = `💥 ${data.attackerName} ĐÁ bay chiến mã của ${data.victimName} về chuồng!`;
  hudUI.appendLog(text, 'kick');
  hudUI.showFloatingToast(text, { extraClass: 'kick-toast' });
});

socketClient.on('game:finished', (data) => {
  audioManager.play('victory');
  const text = `🏆 ${data.winner.playerName} (${data.winner.factionName}) ĐÃ CHIẾN THẮNG!`;
  hudUI.appendLog(text, 'win');
  hudUI.showFloatingToast(text, { borderColor: '#f5d061' });
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('progression:updated', (data) => {
  hudUI.setProgressionSummary(data);
  if (!data.isGuest && data.profile) {
    if (data.multiverseReward?.profile) {
      currentMvProfile = data.multiverseReward.profile;
    }
    applyProfileState(data.profile, null, data.factions || null);
    if (typeof data.unclaimedMissions === 'number') {
      profileUI.setUnclaimedMissions(data.unclaimedMissions);
    }
    if (data.levelUp) {
      showLevelUpCelebration(data);
    }
  }
});

// ===== PHASE 14 MULTIVERSE REALTIME WORMHOLE LISTENER =====
socketClient.on('wormhole:state', (whState) => {
  if (!whState) return;
  const prevStatus = currentWorldWormhole?.status;
  currentWorldWormhole = whState;
  syncMultiverseViews();
  if (whState.status === 'open' && prevStatus !== 'open') {
    const r = getRealmById(whState.realmId);
    audioManager.play('event');
    hudUI.showFloatingToast(
      `🌀 Lỗ Giun tới ${r?.name || whState.realmId} ĐÃ MỞ trong 30 phút! Hãy xuyên không ngay!`,
      { extraClass: 'skill-toast' }
    );
  } else if (whState.status === 'warning' && prevStatus !== 'warning') {
    const r = getRealmById(whState.realmId);
    audioManager.play('notify');
    hudUI.showFloatingToast(`⚡ Dị tượng thời không! Lỗ Giun tới ${r?.name || whState.realmId} sắp mở sau 5 phút!`);
  }
});

// ===== PHASE 16 ROBOT GLOBAL WAR REALTIME MAP SYNC =====
socketClient.on('robot:map_updated', (payload) => {
  if (payload?.territories) {
    realmViewUI.applyRealtimeRobotMap(payload.territories);
  }
});

// ===== PHASE 17 SỬ THI GIỚI REALTIME WORLD BOSS RAID =====
socketClient.on('suthi:boss_state', (boss) => {
  realmViewUI.applyRealtimeSuthiBoss(boss);
});

socketClient.on('suthi:hit_event', (hitEvent) => {
  realmViewUI.applyRealtimeSuthiHit(hitEvent);
});

socketClient.on('suthi:enrage_resolved', (payload) => {
  realmViewUI.applyRealtimeSuthiEnrageResolved(payload);
});

socketClient.on('suthi:boss_defeated', (report) => {
  realmViewUI.applyRealtimeSuthiBossDefeated(report);
});

socketClient.on('suthi:players_update', (players) => {
  realmViewUI.applyRealtimeSuthiPlayers(players);
});

socketClient.on('suthi:dodge_event', (payload) => {
  realmViewUI.applyRealtimeSuthiDodge(payload);
});

socketClient.on('suthi:players_sync', (pkt) => {
  realmViewUI.applyRealtimeSuthiPlayersSync(pkt);
});

socketClient.on('suthi:boss_aoe', (aoe) => {
  realmViewUI.applyRealtimeSuthiBossAoe(aoe);
});

// ===== PHASE 16 RANKED SEASON & TOURNAMENT REALTIME EVENTS =====
socketClient.on('tournament:updated', (tourData) => {
  tournamentUI.setData(tourData);
});

socketClient.on('tournament:match_ready', (info) => {
  tournamentUI.close();
  audioManager.play('victory');
  hudUI.showFloatingToast(`🏟️ ${info?.label || 'Giải Đấu đã khai mạc'} — Chuẩn bị vào bàn!`, {
    extraClass: 'skill-toast',
  });
});

socketClient.on('tournament:champion', (info) => {
  audioManager.play('victory');
  hudUI.showFloatingToast(
    `👑 QUÁN QUÂN GIẢI ĐẤU #${info?.cycleNumber}: ${info?.winnerName} (+${formatVnd(info?.prizeVnd || 5000)})!`,
    { extraClass: 'skill-toast' }
  );
  refreshRewardsOverview();
});

socketClient.on('ranked:season_settled', (info) => {
  audioManager.play('victory');
  hudUI.showFloatingToast(
    `🏆 Mùa Đấu Hạng #${info?.seasonNumber} đã chốt & trao thưởng Top 3 (15k/10k/5k)!`,
    { extraClass: 'skill-toast' }
  );
  refreshRewardsOverview();
});

socketClient.on('chat:emoji', (data) => {
  const faction = FACTIONS[data.factionId];
  hudUI.showFloatingToast(`${data.emoji} ${data.playerName}`, {
    borderColor: faction?.hexColor || '',
  });
  hudUI.appendLog(`${data.playerName} thả ${data.emoji}`);
});

// ===== PHASE 10 REALTIME SOCIAL LISTENERS =====
socketClient.on('world:message', (msg) => {
  worldChatUI.appendMessage(msg);
});

socketClient.on('social:friend_status', (data) => {
  socialUI.updateFriendStatus(data);
});

socketClient.on('social:friend_request', (data) => {
  audioManager.play('notify');
  hudUI.showFloatingToast(`🤝 ${data.fromDisplayName} (Lv.${data.fromLevel}) gửi lời mời kết bạn!`);
  refreshSocialOverview();
});

socketClient.on('social:friend_accepted', (data) => {
  audioManager.play('notify');
  hudUI.showFloatingToast(`🎉 ${data.byDisplayName} đã chấp nhận kết bạn!`);
  refreshSocialOverview();
});

socketClient.on('social:friend_removed', () => {
  refreshSocialOverview();
});

socketClient.on('social:streak_updated', (data) => {
  socialUI.updateFriendStreak(data);
});

socketClient.on('social:streak_frozen', (data) => {
  audioManager.play('notify');
  hudUI.showFloatingToast(
    `❄️ Thẻ Bảo Vệ Chuỗi của ${data.usedByName} đã kích hoạt! Giữ nguyên chuỗi 🔥 ${data.streakCount} ngày!`,
    { extraClass: 'event-toast' }
  );
  if (currentProfile && data.usedByPlayerId === currentProfile.id) {
    refreshShopState();
  }
});

socketClient.on('dm:receive', (data) => {
  socialUI.receiveRealtimeDm(data);
  if (currentProfile && data.message?.senderId !== currentProfile.id) {
    audioManager.play('notify');
    profileUI.setSocialBadgeCount(socialUI.getBadgeCount());
    if (!socialUI.isOpen()) {
      const st = parseStickerToken(data.message.content);
      const vn = parseVoiceToken(data.message.content);
      const preview = st
        ? `🎌 [${st.label}]`
        : vn
          ? `🎤 Tin nhắn thoại (${vn.durationSec}s)`
          : `"${data.message.content.slice(0, 32)}"`;
      hudUI.showFloatingToast(`💬 Tin nhắn riêng mới: ${preview}`);
    }
  }
});

socketClient.on('social:room_invite', (invite) => {
  audioManager.play('notify');
  socialUI.showRoomInvite(invite);
});

socketClient.on('rewards:ref_paid', (info) => {
  audioManager.play('victory');
  hudUI.showFloatingToast(
    `🔗 Chúc mừng! Bạn mời "${info?.refereeName || 'Bạn mới'}" đã chơi đủ 30 phút liên tiếp → Bạn nhận +${formatVnd(
      info?.amount || 1000
    )}!`,
    { extraClass: 'skill-toast' }
  );
  refreshRewardsOverview();
});

socketClient.on('match:emote', (evt) => {
  audioManager.play('emote');
  hudUI.showPlayerEmoteBubble(evt);
  const logLabel =
    evt.kind === 'sticker'
      ? `🎌 ${getAnimeSticker(evt.value)?.label || 'Sticker Anime'}`
      : evt.value;
  hudUI.appendLog(`${evt.playerName}: ${logLabel}`);
});

if (socketClient.connected) {
  lobbyUI.setConnectionState('online', 'Đã kết nối Server');
}
restoreSavedSession();
hudUI.syncCameraControls(sceneManager.getCameraViewMode(), sceneManager.isActionCamEnabled());
hudUI.syncAudioButton(audioManager.isMuted(), audioManager.getBgmVolume(), audioManager.getSfxVolume());
lobbyUI.syncAudioButton(audioManager.isMuted());
hudUI.appendLog(`Mức đồ họa khởi động: ${sceneManager.preset.label}`);

preloaderUI.setProgress(86, 'Đang hoàn tất ánh sáng & âm thanh...');
sceneManager
  .waitUntilReady()
  .catch(() => {})
  .finally(() => {
    setTimeout(() => preloaderUI.finish(), 220);
  });
