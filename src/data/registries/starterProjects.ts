import type {
  BehaviorCard,
  BiomeId,
  BuildingBlockConfig,
  DoorConfig,
  EntityKind,
  EnvironmentType,
  GameLevel,
  GameProject,
  GameTemplate,
  LevelEntity,
  SkyPresetId,
  StorySkit,
} from '../../types/maker';
import {
  createShowcaseTwinFlameDrakeBlueprint,
} from '../baddieActionLibrary';
import { createDefaultMonsterBlueprint } from '../../three/quadruped/presetsAndResolve';
import {
  createPlatformerModuleEntity,
  DEFAULT_PLATFORMER_MOVEMENT,
} from '../platformerCatalog';
import {
  DEFAULT_ROGUELIKE_CONFIG,
  generateRoguelikeFloor,
} from '../roguelikeEngine';
import {
  BuddiesLandmarks,
  carveRpgRiverGorgeTerrain,
  createBuddiesTerrain,
  createDrivingTerrain,
  createFloatingIslandTerrain,
  createInitialTerrain,
  DrivingWaypoints,
  fromMountainCaveLocal,
  IslandTerrain,
  levelWorldToBoard,
  sampleTerrainHeight,
  uid,
} from '../../utils/terrain';
import {
  buildCanopyConfigFromUserDefaults,
} from '../../utils/vaults/defaultTreeStyles';
import { createDefaultFxEmitterConfig } from '../fxEmitterPresets';
import { StarterActions, defaultHUDProfile, defaultLevelAudio, createEntity } from './catalogs';
import { createStarterOpenWorldPickups } from './inventoryDefaults';
import {
  buildFloatingIslandVillagePieces,
  buildRiverhavenStarterObjective,
  createFloatingIslandVillageEntities,
} from '../floatingIslandVillageBlueprint';

function makeCard(
  whenKey: string,
  actionKeys: string[],
  detail = '',
  conditionKeys: string[] = [],
  whenDetail = ''
): BehaviorCard {
  return {
    id: uid(),
    when: { id: uid(), key: whenKey, detail: whenDetail },
    conditions: conditionKeys.map((k) => ({ id: uid(), key: k, detail: '' })),
    actions: actionKeys.map((k) => ({
      id: uid(),
      key: k,
      detail:
        k === 'say' ||
        k === 'giveTreasure' ||
        k === 'playAnimation' ||
        k === 'showMessage' ||
        k === 'setFlag' ||
        k === 'attack' ||
        k === 'flyPattern' ||
        k === 'landAndAttack'
          ? detail
          : '',
    })),
    isOnce: false,
    isEnabled: true,
  };
}

export function createBlankLevel(
  name = 'New level',
  biome: BiomeId = 'meadow',
  environmentType: EnvironmentType = 'openWorld'
): GameLevel {
  return {
    id: uid(),
    name,
    style: 'openWorld',
    environmentType,
    cameraMode: environmentType === 'sideScroller' ? 'sideScroll' : 'front',
    biome,
    sky: 'sunny',
    sunAngle: 45,
    timeOfDay: environmentType === 'openWorld' ? 11.5 : undefined,
    autoCycleTime: false,
    autoCycleSeasons: false,
    fog: 0,
    cloudDensity: environmentType === 'openWorld' ? 0 : undefined,
    cloudOpacity: environmentType === 'openWorld' ? 0 : undefined,
    godRaysEnabled: environmentType === 'openWorld' ? false : undefined,
    atmosphericDust: environmentType === 'openWorld' ? 0 : undefined,
    hasStart: true,
    hasPortal: true,
    completeCondition: 'reachPortal',
    requiredCount: 3,
    objectives: [{ id: uid(), text: 'Reach the portal', isOptional: false }],
    entities: [],
    terrain: createInitialTerrain(),
    audio: defaultLevelAudio('calm'),
    weather: 'none',
    vistaPreset: environmentType === 'castle' ? 'alpineValley' : 'none',
    vistaDensity: environmentType === 'castle' ? 0.85 : 0,
    vistaTreeDensity: environmentType === 'castle' ? 0.85 : 0,
    vistaItems: [],
    canopyEngine: buildCanopyConfigFromUserDefaults(undefined),
    wind: 0.25,
    canSwim: true,
    volumetricFogEnabled: false,
    notes: '',
  };
}

function buildCastleProject(name: string): GameProject {
  const courtyard: GameLevel = {
    ...createBlankLevel('The Courtyard', 'meadow', 'castle'),
    sky: 'sunny',
    cameraMode: 'front',
    audio: defaultLevelAudio('adventure'),
    objectives: [
      { id: uid(), text: 'Find the gold key', isOptional: false },
      { id: uid(), text: 'Open the big door', isOptional: false },
    ],
    entities: [
      createEntity('npc', 'Mira the Merchant', 0.24, 0.62, {
        dialogue: 'A key? The guard dropped one by the well.',
        cards: [makeCard('playerTalks', ['say', 'playAnimation'], 'A key? The guard dropped one by the well.')],
      }),
      createEntity('key', 'Gold key', 0.58, 0.72),
      createEntity('baddie', 'Guard', 0.42, 0.34, {
        health: 3,
        brain: 'Patroller',
        cards: [makeCard('seesPlayer', ['chase', 'say'], 'Oi! Come back here!')],
      }),
      createEntity('treasure', 'Wooden chest', 0.72, 0.58, {
        cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '3 coins')],
      }),
      createEntity('trap', 'Spike trap', 0.34, 0.48),
      createEntity('prop', 'Barrel', 0.18, 0.42),
      createEntity('door', 'Big door', 0.86, 0.5, {
        cards: [makeCard('playerUses', ['openDoor', 'showMessage'], 'The door creaks open.', ['hasKey'])],
      }),
      createEntity('platform', 'Stone lift', 0.52, 0.52, {
        platformEnd: { x: 0.64, y: 0.42 },
      }),
    ],
  };

  const dungeon: GameLevel = {
    ...createBlankLevel('The Dungeon', 'cave', 'dungeon'),
    sky: 'cave',
    cameraMode: 'front',
    completeCondition: 'defeatAll',
    audio: defaultLevelAudio('tense'),
    objectives: [
      { id: uid(), text: 'Light the two torches', isOptional: false },
      { id: uid(), text: 'Get past the dungeon monsters', isOptional: false },
    ],
    entities: [
      createEntity('baddie', 'Cave Skitterer', 0.32, 0.3, {
        health: 3,
        brain: 'Chaser',
        monsterConfig: {
          ...createDefaultMonsterBlueprint('eight_leg_weaver'),
          id: 'castle_cave_skitterer',
          name: 'Cave Skitterer',
          canFly: false,
          scale: 0.85,
        },
      }),
      createEntity('baddie', 'Mossfang Goblin', 0.55, 0.42, {
        health: 3,
        brain: 'Patroller',
        notes: 'angryTalkToFight',
        dialogue: 'Hey! Nobody asked you to barge into our damp stone hall! Draw your blade!',
      }),
      createEntity('puzzle', 'Torch light', 0.24, 0.66, {
        puzzleType: 'Torch light',
        cards: [makeCard('playerTouches', ['playSound', 'setFlag'], 'torch lit')],
      }),
      createEntity('trap', 'Dart wall', 0.66, 0.6),
      createEntity('treasure', 'Old chest', 0.78, 0.3, {
        cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '6 coins')],
      }),
      createEntity('light', 'Torch', 0.2, 0.28),
      createEntity('checkpoint', 'Checkpoint', 0.5, 0.72),
    ],
  };

  const throne: GameLevel = {
    ...createBlankLevel('The Throne Room', 'cave', 'castle'),
    sky: 'night',
    cameraMode: 'front',
    completeCondition: 'defeatAll',
    audio: defaultLevelAudio('battle'),
    objectives: [
      { id: uid(), text: 'Defeat the guard captain', isOptional: false },
      { id: uid(), text: 'Reach the portal', isOptional: false },
    ],
    entities: [
      createEntity('baddie', 'Captain', 0.6, 0.36, {
        health: 8,
        brain: 'Boss',
        isBoss: true,
        cards: [makeCard('healthLow', ['say', 'shakeCamera', 'chase'], 'You are stronger than you look!', ['isBoss'])],
      }),
      createEntity('treasure', 'Crown', 0.8, 0.62),
      createEntity('prop', 'Throne', 0.5, 0.14),
      createEntity('light', 'Candle', 0.3, 0.3),
      createEntity('light', 'Candle', 0.7, 0.3),
    ],
  };

  courtyard.nextLevelID = dungeon.id;
  dungeon.nextLevelID = throne.id;

  return {
    id: uid(),
    name,
    tagline: 'Save the castle from the grumpy guard.',
    symbol: 'castle.fill',
    colorHex: '#6C4CF1',
    updatedAt: new Date().toISOString(),
    levels: [courtyard, dungeon, throne],
    heroName: 'Pip',
    heroBody: 'StandardHumanoid',
    heroColors: { tunic: '#6C4CF1', cloak: '#F2545B', hair: '#5A3825', skin: '#F4C7A1' },
    enabledActions: [...StarterActions],
    hud: defaultHUDProfile(),
    currencies: ['Coins', 'Gems', 'Keys'],
    coverTagline: 'One key. Three levels. A very grumpy guard.',
    difficulty: 'Easy',
    published: false,
  };
}

function buildThemedProject(
  name: string,
  biome: BiomeId,
  sky: SkyPresetId,
  levels: string[],
  baddie: string,
  npc: string,
  symbol: string,
  colorHex: string,
  tagline: string,
  heroBody = 'StandardHumanoid',
  environmentType: EnvironmentType = 'openWorld'
): GameProject {
  const built: GameLevel[] = levels.map((title, idx) => {
    const level = createBlankLevel(title, biome, environmentType);
    level.sky = sky;
    level.cameraMode = environmentType === 'sideScroller' ? 'sideScroll' : 'front';
    level.audio = defaultLevelAudio(idx === 0 ? 'adventure' : 'mystery');
    level.objectives = [
      { id: uid(), text: 'Find the treasure', isOptional: false },
      { id: uid(), text: 'Reach the portal', isOptional: false },
    ];
    if (environmentType === 'sideScroller') {
      level.platformerTuning = { ...DEFAULT_PLATFORMER_MOVEMENT };
      level.entities = [
        createEntity('npc', npc, 0.13, 0.5, {
          dialogue: 'Jump, air-dash (C), bounce on springs, and grab all 3 Star Coins!',
          cards: [makeCard('playerTalks', ['say', 'playAnimation'], 'Use Space to jump, C to air-dash!')],
        }),
        createPlatformerModuleEntity('coinTrail', { x: 0.2, y: 0.5 }, { elevationY: 0.2 }),
        createPlatformerModuleEntity('shuttlePlatform', { x: 0.26, y: 0.5 }, { elevationY: 1.5 }),
        createPlatformerModuleEntity('starCoin', { x: 0.28, y: 0.5 }, {
          elevationY: 3.4,
          configPatch: { starIndex: 1 },
        }),
        createPlatformerModuleEntity('oneWayPlatform', { x: 0.35, y: 0.5 }, { elevationY: 2.1 }),
        createPlatformerModuleEntity('enemyPatroller', { x: 0.4, y: 0.5 }),
        createPlatformerModuleEntity('checkpointFlag', { x: 0.45, y: 0.5 }),
        createPlatformerModuleEntity('bounceSpring', { x: 0.5, y: 0.5 }),
        createPlatformerModuleEntity('dashCrystal', { x: 0.55, y: 0.5 }, { elevationY: 4.0 }),
        createPlatformerModuleEntity('crumblingPlatform', { x: 0.6, y: 0.5 }, { elevationY: 2.0 }),
        createPlatformerModuleEntity('enemyFlyer', { x: 0.66, y: 0.5 }, { elevationY: 2.8 }),
        createPlatformerModuleEntity('starCoin', { x: 0.67, y: 0.5 }, {
          elevationY: 4.8,
          configPatch: { starIndex: 2 },
        }),
        createPlatformerModuleEntity('barrelCannon', { x: 0.73, y: 0.5 }, { elevationY: 0.5 }),
        createPlatformerModuleEntity('secretWall', { x: 0.8, y: 0.5 }),
        createPlatformerModuleEntity('starCoin', { x: 0.82, y: 0.5 }, {
          elevationY: 1.3,
          configPatch: { starIndex: 3 },
        }),
        createPlatformerModuleEntity('finishGoal', { x: 0.89, y: 0.5 }),
      ];
    } else {
      level.entities = [
        createEntity('npc', npc, 0.22, 0.62, {
          dialogue: 'Careful out there!',
          cards: [makeCard('playerTalks', ['say', 'playAnimation'], 'Careful out there!')],
        }),
        createEntity('baddie', baddie, 0.5, 0.36, {
          health: 3,
          brain: 'Chaser',
          cards: [makeCard('seesPlayer', ['chase'])],
        }),
        createEntity('treasure', 'Hidden treasure', 0.74, 0.3, {
          pickupable: true,
          pickupItemId: 'leaf_cloak',
          pickupQty: 1,
          cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '5 coins')],
        }),
        createEntity('trap', 'Trap', 0.38, 0.56),
        createEntity('prop', 'Crate', 0.62, 0.66, {
          pickupable: true,
          pickupItemId: 'river_stone',
          pickupQty: 2,
        }),
        createEntity('scenery', 'Bush', 0.82, 0.6),
        ...(environmentType === 'openWorld' && idx === 0 ? createStarterOpenWorldPickups() : []),
      ];
      if (name === 'Island Explorer' && idx === 0) {
        const drakeBp = createShowcaseTwinFlameDrakeBlueprint();
        level.entities.push(
          createEntity('baddie', 'Twin-Flame Drake', 0.35, 0.62, {
            isBoss: true,
            brain: 'Boss',
            health: drakeBp.health ?? 18,
            speed: drakeBp.speed ?? 4,
            damage: 2,
            scale: 1.3,
            monsterConfig: drakeBp,
            baddieAI: drakeBp.baddieAI,
            dialogue: 'Twice the jaws, twice the fire!',
            cards: [
              makeCard('seesPlayer', ['chase', 'randomAttack'], '', [], '26m'),
              makeCard('playerNear', ['landAndAttack'], 'groundPound', ['isFlying'], '5m'),
              makeCard('healthLow', ['say', 'enrage', 'shakeCamera'], 'Now feel our twin inferno!', ['isBoss']),
            ],
          })
        );
        level.objectives.unshift({
          id: uid(),
          text: 'Defeat the Twin-Flame Drake boss',
          isOptional: false,
        });
      }
      if (idx > 0) {
        level.entities.push(createEntity('key', 'Old key', 0.3, 0.3));
        level.objectives.push({ id: uid(), text: 'Find the old key', isOptional: true });
      }
    }
    return level;
  });

  for (let i = 0; i < built.length - 1; i++) {
    built[i].nextLevelID = built[i + 1].id;
  }

  return {
    id: uid(),
    name,
    tagline,
    symbol,
    colorHex,
    updatedAt: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
    levels: built,
    heroName: 'Sam',
    heroBody,
    heroColors: { tunic: colorHex, cloak: '#FF9F1C', hair: '#2C2C34', skin: '#F4C7A1' },
    enabledActions: [...StarterActions],
    hud: defaultHUDProfile(),
    currencies: ['Coins', 'Gems', 'Keys'],
    coverTagline: tagline,
    difficulty: 'Easy',
    published: false,
  };
}

/**
 * Builds the Floating Island Sanctuary terrain & natural environment with zero entities/buildings/NPCs
 * so players can load an unpopulated demo world from the Step 1 World Builder guide.
 */
export function buildUnpopulatedFloatingIslandLevel(id?: string): GameLevel {
  const worldR = 640;
  const skyIsland = createBlankLevel('Floating Island Sanctuary', 'meadow', 'openWorld');
  if (id) skyIsland.id = id;
  skyIsland.worldRadius = worldR;
  skyIsland.sky = 'sunny';
  skyIsland.sunAngle = 48;
  skyIsland.timeOfDay = 10.25;
  skyIsland.autoCycleTime = true;
  skyIsland.dayCycleSpeed = 0.018;
  skyIsland.season = 'spring';
  skyIsland.autoCycleSeasons = true;
  skyIsland.seasonDurationSec = 1800;
  skyIsland.fog = 0.12;
  skyIsland.weather = 'none';
  skyIsland.cloudDensity = 0.62;
  skyIsland.cloudSoftness = 0.74;
  skyIsland.vistaHeightFog = 1.15;
  skyIsland.volumetricFogEnabled = true;
  skyIsland.volumetricFogDensity = 0.92;
  skyIsland.volumetricFogHeight = 2.4;
  skyIsland.volumetricFogSoftness = 9.5;
  skyIsland.godRaysEnabled = true;
  skyIsland.godRaysIntensity = 0.45;
  skyIsland.atmosphericDust = 0.65;
  skyIsland.vistaPreset = 'coastalArchipelago';
  skyIsland.vistaDensity = 1.25;
  skyIsland.vistaTreeDensity = 1.45;
  skyIsland.grass = {
    enabled: true,
    presetId: 'lawn',
    quality: 'lush',
    grassCoverage: 1.15,
    viewDistance: 76,
    bladeHeight: 0.46,
    bladeWidth: 0.028,
    windWaveStrength: 1.05,
    tipGlow: 0.72,
    interactiveParting: true,
    primaryColor: '#54B049',
    secondaryColor: '#98D954',
    mixNoiseScale: 1.0,
    carexMix: 0.38,
    tuftClumpiness: 0.58,
  };
  skyIsland.terrain = createFloatingIslandTerrain();
  skyIsland.promotedVillagePieces = [];
  skyIsland.audio = defaultLevelAudio('adventure');
  skyIsland.startPoint = levelWorldToBoard(skyIsland, -106, 84);
  skyIsland.portalPoint = levelWorldToBoard(skyIsland, 86, -242);
  skyIsland.objectives = [];
  skyIsland.entities = [];
  return skyIsland;
}

function buildFloatingIslandProject(name: string): GameProject {
  const worldR = 640;
  const skyIsland = createBlankLevel('Floating Island Sanctuary', 'meadow', 'openWorld');
  skyIsland.worldRadius = worldR;
  skyIsland.sky = 'sunny';
  skyIsland.sunAngle = 48;
  skyIsland.timeOfDay = 10.25;
  skyIsland.autoCycleTime = true;
  skyIsland.dayCycleSpeed = 0.018;
  skyIsland.season = 'spring';
  skyIsland.autoCycleSeasons = true;
  skyIsland.seasonDurationSec = 1800;
  skyIsland.fog = 0.12;
  skyIsland.weather = 'none';
  skyIsland.cloudDensity = 0.62;
  skyIsland.cloudSoftness = 0.74;
  skyIsland.vistaHeightFog = 1.15;
  skyIsland.volumetricFogEnabled = true;
  skyIsland.volumetricFogDensity = 0.92;
  skyIsland.volumetricFogHeight = 2.4;
  skyIsland.volumetricFogSoftness = 9.5;
  skyIsland.godRaysEnabled = true;
  skyIsland.godRaysIntensity = 0.45;
  skyIsland.atmosphericDust = 0.65;
  skyIsland.vistaPreset = 'coastalArchipelago';
  skyIsland.vistaDensity = 1.25;
  skyIsland.vistaTreeDensity = 1.45;
  skyIsland.grass = {
    enabled: true,
    presetId: 'lawn',
    quality: 'lush',
    grassCoverage: 1.15,
    viewDistance: 76,
    bladeHeight: 0.46,
    bladeWidth: 0.028,
    windWaveStrength: 1.05,
    tipGlow: 0.72,
    interactiveParting: true,
    primaryColor: '#54B049',
    secondaryColor: '#98D954',
    mixNoiseScale: 1.0,
    carexMix: 0.38,
    tuftClumpiness: 0.58,
  };
  skyIsland.terrain = createFloatingIslandTerrain();
  skyIsland.promotedVillagePieces = buildFloatingIslandVillagePieces(skyIsland.terrain);
  skyIsland.audio = defaultLevelAudio('adventure');

  const toBoard = (wx: number, wz: number) => levelWorldToBoard(skyIsland, wx, wz);
  const scaleHubEntity = (ent: LevelEntity): LevelEntity => {
    const ratio = IslandTerrain.radius / worldR;
    return {
      ...ent,
      position: {
        x: 0.5 + (ent.position.x - 0.5) * ratio,
        y: 0.5 + (ent.position.y - 0.5) * ratio,
      },
    };
  };

  // Helper to place FX emitters above lake/pond water surfaces cleanly
  const surfaceOffsetY = (wx: number, wz: number, targetAbsY: number): number => {
    const groundY = sampleTerrainHeight(skyIsland.terrain!, wx, wz);
    return targetAbsY - groundY;
  };

  skyIsland.startPoint = toBoard(-106, 84);
  skyIsland.portalPoint = toBoard(86, -242);

  skyIsland.objectives = [
    buildRiverhavenStarterObjective(),
    { id: uid(), text: 'Cross the Stone Arch Bridge to explore Wildflower Downs & Whispering Lilypond', isOptional: false },
    { id: uid(), text: 'Sail or wade to Azure Pine Lake’s Central Island & climb the Alpine Foothills Lift', isOptional: false },
    { id: uid(), text: 'Brave the misty Mirehollow Swamp to visit Witch Morgana & defeat Mirejaw', isOptional: true },
    { id: uid(), text: "Optional: Descend into Shadowrock Cavern's Abyssal Vault & Beast Tomb", isOptional: true },
  ];

  const entrySignPt = toBoard(-90, 75);
  const pugglewugglePt = toBoard(-104.2, 85.4);
  const caveSign = toBoard(...fromMountainCaveLocal(-3.6, 5.2));
  const shrineCenter = toBoard(0, 0);
  const lakeIslandChest = toBoard(272, -195);
  const pondTreasure = toBoard(242, 222);
  const swampTreasure = toBoard(-388, 224);
  const wildflowerChest = toBoard(-64, 272);
  const tombChest = toBoard(...fromMountainCaveLocal(-19.5, -75.5));
  const mirrorRelic = toBoard(...fromMountainCaveLocal(25.2, -69.5));

  const eastStoneBridge = toBoard(46, 49.2);
  const westStoneBridge = toBoard(-140, 24.7);
  const liftStart = toBoard(74, -210);
  const liftEnd = toBoard(86, -242);

  // Additional BotW weathered road signposts at key junctions, cottages, bridgeheads & summit
  const villageGateSignPt = toBoard(-60.8, 64.8);
  const eastBridgeSignPt = toBoard(53, 53);
  const lakeForkSignPt = toBoard(81, 4);
  const pondSignPt = toBoard(179, 181);
  const downsSignPt = toBoard(-66, 134);
  const westForkSignPt = toBoard(-129, 57);
  const swampSignPt = toBoard(-296, 170);
  const mountainBaseSignPt = toBoard(84, -248);
  const summitSignPt = toBoard(-42, -335);

  const shrineGuard = toBoard(14, -8);
  const bluffGuard = toBoard(68, 326);
  const islandGuard = toBoard(265, -188);
  const mirejawPt = toBoard(-344, 282);
  const witchPt = toBoard(-372, 240);

  // Region FX emitter positions (strictly isolated by biome!)
  const bfWestPt = toBoard(-64, 285);
  const bfSouthPt = toBoard(28, 305);
  const bfEdgePt = toBoard(-118, 215);

  const dfPondPt = toBoard(235, 215);
  const dfLakePt = toBoard(202, -162);

  const ffWitchPt = toBoard(-376, 240);
  const ffBogEastPt = toBoard(-336, 212);
  const ffBogWestPt = toBoard(-396, 266);

  const fogHollowPt = toBoard(-366, 234);
  const fogEastPt = toBoard(-332, 206);
  const fogNorthPt = toBoard(-382, 184);
  const fogSouthPt = toBoard(-358, 272);

  const birdsAlpinePt = toBoard(-45, -310);
  const birdsLakePt = toBoard(265, -195);

  const pondWaterAbs = IslandTerrain.waterLevel + 2.35; // +0.70m
  const lakeWaterAbs = IslandTerrain.waterLevel + 0.22; // -1.43m
  const swampWaterAbs = IslandTerrain.waterLevel + 0.14; // -1.51m

  skyIsland.entities = [
    createEntity('prop', 'Pugglewuggle', pugglewugglePt.x, pugglewugglePt.y, {
      notes: 'RPG Prop: villageDog pomeranian followHeroToVillage',
      scale: 0.84,
      rotation: 145,
      styleTint: '#DC8B38',
      dialogue: 'Arf! *happy fluffy tail wag*',
    }),
    createEntity('prop', 'Lantern Signpost', entrySignPt.x, entrySignPt.y, {
      propPreset: 'signpost',
      dialogue:
        'East: Hanklin Village, Covered Bridge & Stone Arch Bridge · NE: Azure Pine Lake & Alpine Peaks · SE: Whispering Lilypond · SW: Wildflower Downs & Mirehollow Swamp',
    }),
    createEntity('prop', 'Cavern Trail Signpost', caveSign.x, caveSign.y, {
      propPreset: 'signpost',
      dialogue:
        'Shadowrock Cavern: Walk the torchlit descent to Echo Crossroads, the Root Waterfall Grotto, and 18m underground to the Abyssal Vault!',
    }),
    createEntity('prop', 'Village Gate Signpost', villageGateSignPt.x, villageGateSignPt.y, {
      propPreset: 'signpost',
      rotation: 20,
      dialogue:
        'Hanklin Village Ahead · Walk the town square, cross the Covered Bridge or East Stone Arch Bridge, or take the south lane toward Wildflower Downs.',
    }),
    createEntity('prop', 'Bridgehead Crossroads Signpost', eastBridgeSignPt.x, eastBridgeSignPt.y, {
      propPreset: 'signpost',
      rotation: -38,
      dialogue:
        'North: Azure Pine Lake & Titanspine Mountain Road · Southeast: Whispering Lilypond & Pondside Cottage · West: Hanklin Village Square',
    }),
    createEntity('prop', 'Lakeside Trail Signpost', lakeForkSignPt.x, lakeForkSignPt.y, {
      propPreset: 'signpost',
      rotation: -14,
      dialogue:
        'Northeast: Azure Pine Lake & Lakeside Cabin · North Fork: Alpine Overlook & Titanspine Spiral Mountain Road',
    }),
    createEntity('prop', 'Lilypond Glade Signpost', pondSignPt.x, pondSignPt.y, {
      propPreset: 'signpost',
      rotation: 42,
      dialogue:
        'Whispering Lilypond · Tranquil reeds, lotus blooms, dragonflies & Pondside Glade Cottage just ahead!',
    }),
    createEntity('prop', 'Wildflower Downs Signpost', downsSignPt.x, downsSignPt.y, {
      propPreset: 'signpost',
      rotation: 18,
      dialogue:
        'Wildflower Downs · Follow the blooming lane south to Meadowbrook Cottage and the Southern Sea-Bluff Cottage!',
    }),
    createEntity('prop', 'West Crossing Fork Signpost', westForkSignPt.x, westForkSignPt.y, {
      propPreset: 'signpost',
      rotation: 52,
      dialogue:
        'Northwest: West Creek Stone Arch Bridge & North Foothills Trail · Southwest: Mirehollow Swamp & Witch Morgana’s Hollow',
    }),
    createEntity('prop', 'Mirehollow Warning Signpost', swampSignPt.x, swampSignPt.y, {
      propPreset: 'signpost',
      rotation: 65,
      dialogue:
        'Here Begins Mirehollow Swamp · Watch your step in the drifting bog mist—Morgana’s Hollow & Mirejaw’s Lagoon lie beyond!',
    }),
    createEntity('prop', 'Titanspine Ascent Signpost', mountainBaseSignPt.x, mountainBaseSignPt.y, {
      propPreset: 'signpost',
      rotation: 120,
      dialogue:
        'Titanspine Spiral Road · Follow the winding alpine switchbacks all the way up to Titanspine Peak Summit!',
    }),
    createEntity('prop', 'Titanspine Summit Signpost', summitSignPt.x, summitSignPt.y, {
      propPreset: 'signpost',
      rotation: 180,
      dialogue:
        'Titanspine Peak Summit (84m) · Gaze out over Azure Pine Lake, Hanklin Valley, Wildflower Downs & Mirehollow Swamp!',
    }),
    createEntity('prop', 'East River Stone Arch Bridge', eastStoneBridge.x, eastStoneBridge.y, {
      notes: 'RPG Prop: stoneArchBridge',
      scale: 1.12,
      rotation: 16,
    }),
    createEntity('prop', 'West Creek Stone Arch Bridge', westStoneBridge.x, westStoneBridge.y, {
      notes: 'RPG Prop: stoneArchBridge',
      scale: 1.12,
      rotation: -29,
    }),
    createEntity('npc', 'Morgana the Bog Witch', witchPt.x, witchPt.y, {
      health: 12,
      speed: 2.5,
      dialogue:
        'Oh, do step closer, sweetling... would you care for a warm mug of moon-lily tea? Wait—why are you eyeing my cauldron?! FOOLISH LITTLE TRESPASSER! Boil their boots in mire!',
      styleTint: '#2E1065',
      autoHeadFocus: true,
      notes: 'twoFacedWitch',
      cards: [
        makeCard(
          'playerTalks',
          ['say', 'playAnimation'],
          'Hehe... so polite! Come just one step closer so Granny Morgana can curse your hide!'
        ),
      ],
    }),
    createEntity(
      'npc',
      'Griselda the Thorn Witch',
      toBoard(-220, 145).x,
      toBoard(-220, 145).y,
      {
        health: 10,
        speed: 2.6,
        dialogue:
          'What a charming little traveler lost in the briar mist! Let granny read your palm... HAH! Empty pockets?! Then leave me your boots instead, worm!',
        styleTint: '#1F2937',
        autoHeadFocus: true,
        notes: 'twoFacedWitch',
      }
    ),
    // Quirky isolated cottage dwellers living far from Hanklin Village
    createEntity(
      'npc',
      'Barnaby Bumble (Lake Hermit)',
      toBoard(144, -142).x,
      toBoard(144, -142).y,
      {
        brain: 'wander',
        speed: 1.0,
        dialogue:
          'Shhh! Counted forty-seven pinecones this morning, and forty-eight yesterday—that lake trout stole the odd one, I swear on my crooked hat!',
        styleTint: '#65A30D',
        strollSkillEnabled: true,
        autoHeadFocus: true,
        notes: 'quirkyHermit',
      }
    ),
    createEntity(
      'npc',
      'Zelda Moonspinner (Lilypond Recluse)',
      toBoard(190, 206).x,
      toBoard(190, 206).y,
      {
        brain: 'wander',
        speed: 0.95,
        dialogue:
          'Do you hear the bullfrogs humming in D-minor? They told me Tuesday smells like turnips, so I planted my shoes in the flowerbed.',
        styleTint: '#7C3AED',
        strollSkillEnabled: true,
        autoHeadFocus: true,
        notes: 'quirkyHermit',
      }
    ),
    createEntity(
      'npc',
      'Wobbles the Bog-Tinker',
      toBoard(-70, 273).x,
      toBoard(-70, 273).y,
      {
        brain: 'wander',
        speed: 1.05,
        dialogue:
          'Left boot says go south, right boot prefers buttered scones! Don’t touch my shiny pebble collection—every one of them is named Barnaby.',
        styleTint: '#B45309',
        strollSkillEnabled: true,
        autoHeadFocus: true,
        notes: 'quirkyHermit',
      }
    ),
    createEntity(
      'npc',
      'Agatha Storm-Watcher',
      toBoard(72, 337).x,
      toBoard(72, 337).y,
      {
        brain: 'wander',
        speed: 0.95,
        dialogue:
          'Look at those sea-clouds! Yesterday a cumulus spelled out dumpling soup, so I boiled rain-buckets till midnight!',
        styleTint: '#0369A1',
        strollSkillEnabled: true,
        autoHeadFocus: true,
        notes: 'quirkyHermit',
      }
    ),

    // Shadowrock Cavern Grounded Cave Monsters (inside the subterranean cave network)
    createEntity(
      'baddie',
      'Gloomfang Cave Weaver',
      toBoard(...fromMountainCaveLocal(1.2, -11.5)).x,
      toBoard(...fromMountainCaveLocal(1.2, -11.5)).y,
      {
        health: 5,
        speed: 3.1,
        brain: 'Chaser',
        spawnInCave: true,
        dialogue: 'Ksssk! Webs spun fresh down in Shadowrock!',
        monsterConfig: {
          ...createDefaultMonsterBlueprint('eight_leg_weaver'),
          id: 'fi_cave_weaver',
          name: 'Gloomfang Cave Weaver',
          canFly: false,
          scale: 0.96,
        },
        cards: [makeCard('seesPlayer', ['chase'])],
      }
    ),
    createEntity(
      'baddie',
      'Grumblor the Cave Troll',
      toBoard(...fromMountainCaveLocal(-2.8, -31.0)).x,
      toBoard(...fromMountainCaveLocal(-2.8, -31.0)).y,
      {
        health: 9,
        speed: 2.35,
        brain: 'Patroller',
        spawnInCave: true,
        notes: 'angryTalkToFight',
        dialogue:
          'OY! WHO TRACKED MUD ON MY FAVORITE STALACTITE?! ... Still standing there gawking at me?! THAT’S IT—CRUSH TIME!',
        monsterConfig: {
          ...createDefaultMonsterBlueprint('grizzly_bear'),
          id: 'fi_cave_troll',
          name: 'Grumblor the Cave Troll',
          headStyle: 'demon',
          hornStyle: 'rhinoHorn',
          bodyColor: '#4B5563',
          bellyColor: '#9CA3AF',
          accentColor: '#EF4444',
          eyeColor: '#FDE047',
          canFly: false,
          scale: 1.18,
          dialogue: 'GRUMBLOR SMASH NOISY SPELUNKERS!',
        },
      }
    ),
    createEntity(
      'baddie',
      'Umbra Six-Paw',
      toBoard(...fromMountainCaveLocal(-16.5, -34.0)).x,
      toBoard(...fromMountainCaveLocal(-16.5, -34.0)).y,
      {
        health: 6,
        speed: 3.4,
        brain: 'Chaser',
        spawnInCave: true,
        monsterConfig: {
          ...createDefaultMonsterBlueprint('six_leg_hound'),
          id: 'fi_cave_hound',
          name: 'Umbra Six-Paw',
          canFly: false,
        },
        cards: [makeCard('seesPlayer', ['chase'])],
      }
    ),
    createEntity(
      'baddie',
      'Cinderjaw the Deep Drake',
      toBoard(...fromMountainCaveLocal(16.5, -68.0)).x,
      toBoard(...fromMountainCaveLocal(16.5, -68.0)).y,
      {
        health: 14,
        speed: 2.8,
        isBoss: true,
        brain: 'Chaser',
        spawnInCave: true,
        monsterConfig: {
          ...createShowcaseTwinFlameDrakeBlueprint(),
          id: 'fi_cave_drake',
          name: 'Cinderjaw the Deep Drake',
          canFly: false,
          wingStyle: 'dragonBat',
          scale: 1.18,
        },
        cards: [makeCard('seesPlayer', ['chase'])],
      }
    ),

    // Grounded Woods Monsters (immediate fighters + angry-talk-to-fight)
    createEntity(
      'baddie',
      'Brambleclaw Forest Bruin',
      toBoard(-112, -48).x,
      toBoard(-112, -48).y,
      {
        health: 8,
        speed: 2.6,
        brain: 'Patroller',
        notes: 'angryTalkToFight',
        dialogue:
          'GRRR! Keep your sticky paws off my wild blackberries! What—you want a piece of my best berry thicket?! HAVE AT YOU!',
        monsterConfig: {
          ...createDefaultMonsterBlueprint('grizzly_bear'),
          id: 'fi_woods_bear',
          name: 'Brambleclaw Forest Bruin',
          canFly: false,
        },
      }
    ),
    createEntity(
      'baddie',
      'Thornback Woods Prowler',
      toBoard(115, -82).x,
      toBoard(115, -82).y,
      {
        health: 6,
        speed: 3.3,
        brain: 'Chaser',
        monsterConfig: {
          ...createDefaultMonsterBlueprint('six_leg_hound'),
          id: 'fi_woods_hound',
          name: 'Thornback Woods Prowler',
          bodyColor: '#365314',
          bellyColor: '#BEF264',
          canFly: false,
        },
        cards: [makeCard('seesPlayer', ['chase'])],
      }
    ),
    createEntity(
      'baddie',
      'Blightweb Marsh Spider',
      toBoard(-248, 128).x,
      toBoard(-248, 128).y,
      {
        health: 5,
        speed: 3.2,
        brain: 'Chaser',
        monsterConfig: {
          ...createDefaultMonsterBlueprint('eight_leg_weaver'),
          id: 'fi_marsh_spider',
          name: 'Blightweb Marsh Spider',
          bodyColor: '#1E293B',
          bellyColor: '#4D7C0F',
          canFly: false,
        },
        cards: [makeCard('seesPlayer', ['chase'])],
      }
    ),
    createEntity(
      'baddie',
      'Snaggletooth Bog-Goblin',
      toBoard(-14, 185).x,
      toBoard(-14, 185).y,
      {
        health: 5,
        speed: 2.75,
        brain: 'Patroller',
        notes: 'angryTalkToFight',
        dialogue:
          'HEY! You just stepped right inside my lucky toadstool ring! Apologize to the mushrooms—NO?! THEN TASTE MY CLUB!',
      }
    ),

    createEntity('baddie', 'Mirejaw the Swamp Monster', mirejawPt.x, mirejawPt.y, {
      health: 16,
      speed: 2.9,
      isBoss: true,
      brain: 'Patroller',
      dialogue: 'Grrrghh... the bog swallows trespassers!',
      monsterConfig: {
        id: 'preset_mirejaw_swamp_monster',
        name: 'Mirejaw the Swamp Monster',
        presetId: 'swamp_colossus',
        role: 'baddie',
        legPairs: 2,
        headCount: 1,
        headStyle: 'dino',
        hornStyle: 'stagAntlers',
        wingStyle: 'none',
        canFly: false,
        tailStyle: 'bladeFin',
        spineSpikes: true,
        bodyLength: 1.32,
        bodyWidth: 1.28,
        legHeight: 0.96,
        scale: 1.38,
        bodyColor: '#253821',
        bellyColor: '#4E6B38',
        accentColor: '#121C0F',
        eyeColor: '#A3E635',
        wingColor: '#1E2D1A',
        isBoss: true,
        speed: 2.9,
        health: 16,
        primaryAttack: 'poisonSpit',
        secondaryAttack: 'clawSlash',
        specialAbility: 'regenerator',
        attackPower: 2,
        attackRange: 8.5,
        attackCooldown: 1.55,
        surfaceCoat: {
          mode: 'scalesDragon',
          intensity: 0.72,
          density: 1.15,
          scaleSize: 1.15,
          clumpiness: 0.48,
          tipColor: '#65A30D',
        },
        baddieAI: {
          detectionMode: 'both',
          aggroRange: 26,
          sightAngleDeg: 140,
          territoryRadius: 24,
          patrolPattern: 'wander',
          flightPattern: 'hover',
          flightAltitude: 0,
          hoverAttackHeight: 0,
          windupClueStyle: 'headSway3',
          varietyFactor: 0.72,
          primaryAction: 'poisonSpit',
          secondaryAction: 'clawSlash',
          actionPool: ['poisonSpit', 'clawSlash', 'groundPound'],
          bossRewardCoins: 28,
          bossRewardItems: ['healing_tonic', 'forest_herbs'],
        },
      },
      cards: [makeCard('seesPlayer', ['chase'])],
    }),
    createEntity('treasure', 'Shrine Chest', shrineCenter.x, shrineCenter.y, {
      mechTemplate: 'treasureChest',
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '5 coins')],
    }),
    createEntity('treasure', 'Lake Island Relic Chest', lakeIslandChest.x, lakeIslandChest.y, {
      mechTemplate: 'treasureChest',
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '12 coins')],
    }),
    createEntity('treasure', 'Lilypond Lotus Crown', pondTreasure.x, pondTreasure.y, {
      pickupable: true,
      pickupItemId: 'golden_crown',
      pickupQty: 1,
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '6 coins')],
    }),
    createEntity('treasure', 'Witch Hollow Chest', swampTreasure.x, swampTreasure.y, {
      mechTemplate: 'treasureChest',
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '9 coins')],
    }),
    createEntity('treasure', 'Meadowbrook Trove', wildflowerChest.x, wildflowerChest.y, {
      mechTemplate: 'treasureChest',
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '6 coins')],
    }),
    createEntity('treasure', 'Abyssal Tomb Relic Chest', tombChest.x, tombChest.y, {
      mechTemplate: 'treasureChest',
      spawnInCave: true,
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '10 coins')],
    }),
    createEntity('treasure', 'Mirror Lake Shrine Crown', mirrorRelic.x, mirrorRelic.y, {
      pickupable: true,
      pickupItemId: 'golden_crown',
      pickupQty: 1,
      spawnInCave: true,
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '8 coins')],
    }),
    createEntity('baddie', 'Corvus the Shrine Raider', shrineGuard.x, shrineGuard.y, {
      health: 4,
      brain: 'Patroller',
      notes: 'angryTalkToFight',
      dialogue:
        'Back off from the shrine chest, pilgrim! Think you can just waltz in and claim the relic?! Watch this!',
    }),
    createEntity('baddie', 'Vesper the Bluff Cutthroat', bluffGuard.x, bluffGuard.y, {
      health: 4,
      brain: 'Chaser',
      speed: 2.8,
      cards: [makeCard('seesPlayer', ['chase'])],
    }),
    createEntity('baddie', 'Gideon the Lake Corsair', islandGuard.x, islandGuard.y, {
      health: 5,
      brain: 'Patroller',
      cards: [makeCard('seesPlayer', ['chase'])],
    }),
    createEntity('platform', 'Alpine Overlook Sky Lift', liftStart.x, liftStart.y, {
      platformPreset: 'stoneLift',
      platformSpeed: 2.6,
      platformEnd: liftEnd,
    }),

    // Living Butterflies — strictly in sunlit Wildflower Downs
    createEntity('fxEmitter', 'Wildflower Meadow Butterflies', bfWestPt.x, bfWestPt.y, {
      fxEmitter: {
        ...createDefaultFxEmitterConfig('butterflies'),
        roamRadius: 24,
        elevationY: 1.45,
        critterCount: 22,
        maxParticles: 44,
        critterSize: 0.145,
        emissiveIntensity: 0.0,
        moveSpeed: 1.45,
      },
    }),
    createEntity('fxEmitter', 'Southern Downs Butterflies', bfSouthPt.x, bfSouthPt.y, {
      fxEmitter: {
        ...createDefaultFxEmitterConfig('butterflies'),
        roamRadius: 26,
        elevationY: 1.45,
        critterCount: 20,
        maxParticles: 44,
        critterSize: 0.145,
        emissiveIntensity: 0.0,
        moveSpeed: 1.5,
      },
    }),
    createEntity('fxEmitter', 'Meadowbrook Butterflies', bfEdgePt.x, bfEdgePt.y, {
      fxEmitter: {
        ...createDefaultFxEmitterConfig('butterflies'),
        roamRadius: 20,
        elevationY: 1.35,
        critterCount: 16,
        maxParticles: 36,
        critterSize: 0.14,
        emissiveIntensity: 0.0,
        moveSpeed: 1.4,
      },
    }),

    // Delicate Dragonflies — strictly over Whispering Lilypond & Azure Pine Lake reeds
    createEntity('fxEmitter', 'Lilypond Dragonflies', dfPondPt.x, dfPondPt.y, {
      elevationY: surfaceOffsetY(235, 215, pondWaterAbs),
      fxEmitter: {
        ...createDefaultFxEmitterConfig('dragonflies'),
        roamRadius: 22,
        elevationY: 0.75,
        critterCount: 16,
        maxParticles: 40,
        critterSize: 0.27,
        moveSpeed: 3.6,
      },
    }),
    createEntity('fxEmitter', 'Lake Cove Dragonflies', dfLakePt.x, dfLakePt.y, {
      elevationY: surfaceOffsetY(202, -162, lakeWaterAbs),
      fxEmitter: {
        ...createDefaultFxEmitterConfig('dragonflies'),
        roamRadius: 22,
        elevationY: 0.85,
        critterCount: 14,
        maxParticles: 36,
        critterSize: 0.27,
        moveSpeed: 3.5,
      },
    }),

    // Glowing Fireflies & Low Bog Mist — strictly over concentrated Mirehollow Mire water
    createEntity('fxEmitter', 'Witch Hollow Fireflies', ffWitchPt.x, ffWitchPt.y, {
      elevationY: surfaceOffsetY(-376, 240, swampWaterAbs),
      fxEmitter: {
        ...createDefaultFxEmitterConfig('fireflies'),
        roamRadius: 20,
        elevationY: 1.15,
        critterCount: 30,
        maxParticles: 60,
        critterSize: 0.08,
        startColor: '#FFF3A8',
        endColor: '#FBBF24',
        emissiveIntensity: 1.9,
      },
    }),
    createEntity('fxEmitter', 'East Bayou Fireflies', ffBogEastPt.x, ffBogEastPt.y, {
      elevationY: surfaceOffsetY(-336, 212, swampWaterAbs),
      fxEmitter: {
        ...createDefaultFxEmitterConfig('fireflies'),
        roamRadius: 20,
        elevationY: 1.05,
        critterCount: 26,
        maxParticles: 56,
        critterSize: 0.08,
        startColor: '#FFF3A8',
        endColor: '#FBBF24',
        emissiveIntensity: 1.85,
      },
    }),
    createEntity('fxEmitter', 'Deep Mire Fireflies', ffBogWestPt.x, ffBogWestPt.y, {
      elevationY: surfaceOffsetY(-396, 266, swampWaterAbs),
      fxEmitter: {
        ...createDefaultFxEmitterConfig('fireflies'),
        roamRadius: 20,
        elevationY: 1.1,
        critterCount: 28,
        maxParticles: 56,
        critterSize: 0.08,
        startColor: '#FFF3A8',
        endColor: '#FBBF24',
        emissiveIntensity: 1.9,
      },
    }),
    createEntity('fxEmitter', 'Witch Hollow Bog Mist', fogHollowPt.x, fogHollowPt.y, {
      elevationY: surfaceOffsetY(-366, 234, swampWaterAbs + 0.25),
      fxEmitter: {
        ...createDefaultFxEmitterConfig('fog'),
        areaRadius: 28,
        areaHeight: 1.45,
        elevationY: 0.45,
        startColor: '#A9BDA0',
        endColor: '#546952',
        maxParticles: 56,
        density: 92,
        startSize: 5.0,
        endSize: 6.6,
        speed: 0.28,
      },
    }),
    createEntity('fxEmitter', 'East Bayou Swamp Mist', fogEastPt.x, fogEastPt.y, {
      elevationY: surfaceOffsetY(-332, 206, swampWaterAbs + 0.25),
      fxEmitter: {
        ...createDefaultFxEmitterConfig('fog'),
        areaRadius: 26,
        areaHeight: 1.4,
        elevationY: 0.42,
        startColor: '#9DB296',
        endColor: '#4E624D',
        maxParticles: 50,
        density: 86,
        startSize: 4.8,
        endSize: 6.4,
        speed: 0.26,
      },
    }),
    createEntity('fxEmitter', 'North Deadwood Mist', fogNorthPt.x, fogNorthPt.y, {
      elevationY: surfaceOffsetY(-382, 184, swampWaterAbs + 0.25),
      fxEmitter: {
        ...createDefaultFxEmitterConfig('fog'),
        areaRadius: 26,
        areaHeight: 1.45,
        elevationY: 0.45,
        startColor: '#99AE93',
        endColor: '#4A5C4B',
        maxParticles: 48,
        density: 84,
        startSize: 4.9,
        endSize: 6.4,
        speed: 0.27,
      },
    }),
    createEntity('fxEmitter', 'Mirejaw Lagoon Mist', fogSouthPt.x, fogSouthPt.y, {
      elevationY: surfaceOffsetY(-358, 272, swampWaterAbs + 0.25),
      fxEmitter: {
        ...createDefaultFxEmitterConfig('fog'),
        areaRadius: 28,
        areaHeight: 1.45,
        elevationY: 0.45,
        startColor: '#9EB598',
        endColor: '#4D614D',
        maxParticles: 54,
        density: 90,
        startSize: 5.0,
        endSize: 6.6,
        speed: 0.28,
      },
    }),

    // Alpine & Lake Birds circling high peaks and open water
    createEntity('fxEmitter', 'Alpine Peak Eagles', birdsAlpinePt.x, birdsAlpinePt.y, {
      elevationY: 26,
      fxEmitter: {
        ...createDefaultFxEmitterConfig('birds'),
        roamRadius: 58,
        elevationY: 14,
        critterCount: 14,
        maxParticles: 32,
        critterSize: 0.48,
        moveSpeed: 3.4,
      },
    }),
    createEntity('fxEmitter', 'Lake Sky Swallows', birdsLakePt.x, birdsLakePt.y, {
      elevationY: 16,
      fxEmitter: {
        ...createDefaultFxEmitterConfig('birds'),
        roamRadius: 48,
        elevationY: 12,
        critterCount: 12,
        maxParticles: 30,
        critterSize: 0.36,
        moveSpeed: 3.1,
      },
    }),

    ...createFloatingIslandVillageEntities(worldR),
    ...createStarterOpenWorldPickups().map(scaleHubEntity),
  ];

  return {
    id: uid(),
    name,
    tagline:
      'A vast 1.28km open-world paradise with soaring snowy peaks, conifer lake island, lilypad pond, stone bridges, wildflowers & a misty witch swamp.',
    symbol: 'sun.max.fill',
    colorHex: '#20B46A',
    updatedAt: new Date().toISOString(),
    levels: [skyIsland],
    heroName: 'Pip',
    heroBody: 'StandardHumanoid',
    heroColors: { tunic: '#20B46A', cloak: '#F59E0B', hair: '#4A3122', skin: '#F4C7A1' },
    enabledActions: [...StarterActions, 'pickFruit'],
    hud: defaultHUDProfile(),
    currencies: ['Coins', 'Gems', 'Keys'],
    postProcessing: {
      enabled: true,
      bloomEnabled: true,
      bloomIntensity: 0.34,
      bloomThreshold: 0.8,
      bloomRadius: 0.55,
      lensFlareEnabled: true,
      lensFlareIntensity: 0.44,
      lensFlareGhosts: 0.45,
      lensFlareHalo: 0.4,
      colorGradingEnabled: true,
      colorGradingPreset: 'goldenHour',
      exposure: 1.03,
      contrast: 0.06,
      saturation: 0.12,
      temperature: 0.08,
      tint: 0.01,
      highlightsWarmth: 0.14,
      shadowsCoolness: 0.12,
      vignetteEnabled: true,
      vignette: 0.15,
      vignetteSoftness: 0.62,
      ssrEnabled: false,
      ssrIntensity: 0.5,
      ssrMaxRoughness: 0.45,
      toneMapping: 'agx',
      gtaoEnabled: true,
      gtaoIntensity: 0.65,
      gtaoRadius: 0.85,
      godRaysEnabled: true,
      godRaysIntensity: 0.42,
      volumetricFogEnabled: true,
      volumetricFogDensity: 0.92,
      volumetricFogHeight: 2.4,
      volumetricFogSoftness: 9.5,
      volumetricFogSharpness: 0.28,
      volumetricFogNoise: 0.95,
      volumetricFogPatchiness: 0.42,
      volumetricFogSpeed: 0.72,
      atmosphericDust: 0.65,
      traaEnabled: false,
    },
    coverTagline: 'Alpine ranges, bridges, lilyponds, lakes & Witch Morgana’s spooky swamp.',
    difficulty: 'Easy',
    published: false,
  };
}

function buildBuddiesProject(name: string): GameProject {
  const forest = createBlankLevel('Acorn Feast Trail', 'forest', 'openWorld');
  forest.sky = 'golden';
  forest.sunAngle = 28;
  forest.timeOfDay = 16.5;
  forest.fog = 0.18;
  forest.weather = 'leaves';
  forest.vistaPreset = 'alpineValley';
  forest.vistaDensity = 1.0;
  forest.gameplayMode = 'buddies';
  forest.startWithDuckling = true;
  forest.completeCondition = 'gatherBuddies';
  forest.requiredCount = 3;
  forest.startPoint = BuddiesLandmarks.startBoard;
  forest.portalPoint = BuddiesLandmarks.portalBoard;
  forest.heroIntroSpeech =
    "Hang tight, little duckling! Let's gather Digby, Prickles, and Pippa — each misfit's quirky talent unlocks a new power (Q) for our journey to the Woodland Tavern!";
  forest.chapterNumber = 1;
  forest.chapterTitle = 'The Stinky Little Hero';
  forest.chapterSummary =
    'With a lost baby duckling waddling close behind, Pepper the Skunk sets off across Whispering Woods to prove that odd quirks make the finest heroes.';
  forest.terrain = createBuddiesTerrain();
  forest.audio = defaultLevelAudio('adventure');
  forest.objectives = [
    { id: uid(), text: 'Detour NW into the Mountain Cave to find Digby the Mole Rat', isOptional: false },
    { id: uid(), text: 'Follow the south forest path to Prickles the Porcupine’s cottage', isOptional: false },
    { id: uid(), text: 'Cross the footbridge & detour to Whispering Lake for Pippa the Vulture', isOptional: false },
    { id: uid(), text: 'Bring all 3 buddies to the Woodland Tavern for your reward', isOptional: false },
  ];

  const [caveMossX, caveMossZ] = fromMountainCaveLocal(-1.7, -4.4);
  const caveMossBoard = IslandTerrain.worldToBoard(caveMossX, caveMossZ);
  const [caveTorchX, caveTorchZ] = fromMountainCaveLocal(-1.9, -9.2);
  const caveTorchBoard = IslandTerrain.worldToBoard(caveTorchX, caveTorchZ);
  const caveLamp2 = IslandTerrain.worldToBoard(...fromMountainCaveLocal(2.1, -6.5));
  const tavernHost = IslandTerrain.worldToBoard(BuddiesLandmarks.tavernWorld[0] - 2.5, BuddiesLandmarks.tavernWorld[1] + 5.2);
  const tavernFeastChest = IslandTerrain.worldToBoard(BuddiesLandmarks.tavernWorld[0] + 5.2, BuddiesLandmarks.tavernWorld[1] + 2.5);
  const tavernFire = IslandTerrain.worldToBoard(BuddiesLandmarks.tavernWorld[0] - 6.0, BuddiesLandmarks.tavernWorld[1] + 6.4);
  const berriesSpot = IslandTerrain.worldToBoard(26, 85);
  const fishSpot = IslandTerrain.worldToBoard(BuddiesLandmarks.dockSpotWorld[0] + 4.5, BuddiesLandmarks.dockSpotWorld[1] + 2.5);
  const scentBrambleSpot = IslandTerrain.worldToBoard(-98, 86);
  const quillLatchSpot = IslandTerrain.worldToBoard(22, 85);
  const sonarMoundSpot = IslandTerrain.worldToBoard(-19, -43);
  const lookoutTotemSpot = IslandTerrain.worldToBoard(58, -38);

  forest.entities = [
    // Detour signposts
    createEntity('sign', 'Signpost: Mountain Cave', BuddiesLandmarks.caveSignBoard.x, BuddiesLandmarks.caveSignBoard.y, {
      propPreset: 'signpost',
      dialogue: 'North Spur: Whispering Mountain Cave (Watch your step — Digby the Mole Rat is digging deep inside!)',
    }),
    createEntity('sign', 'Signpost: Burrow Home', BuddiesLandmarks.homeSignBoard.x, BuddiesLandmarks.homeSignBoard.y, {
      propPreset: 'signpost',
      dialogue: 'South Trail Detour: Pine-Needle Hollow — Home of Prickles the Porcupine.',
    }),
    createEntity('sign', 'Signpost: Forest Lake & Tavern', BuddiesLandmarks.lakeSignBoard.x, BuddiesLandmarks.lakeSignBoard.y, {
      propPreset: 'signpost',
      dialogue: 'NW Fork: Whispering Forest Lake & Village Dock (Pippa!) · NE Main Road: Woodland Acorn Tavern',
    }),

    // Misfit Trait Puzzles showcasing each buddy's flaw-turned-superpower
    createEntity('puzzle', 'Grumpy Briar Bramble', scentBrambleSpot.x, scentBrambleSpot.y, {
      puzzleRequires: 'skunkScent',
      puzzleFlag: 'briar_bramble_cleared',
      puzzleRewardText: 'Your Skunk Scent cleared the thorny briar patch! (+5 Coins)',
      notes: 'Use Q (Skunk Scent) nearby to clear the stinky-allergic bramble.',
    }),
    createEntity('puzzle', 'Hanging Acorn Latch', quillLatchSpot.x, quillLatchSpot.y, {
      puzzleRequires: 'porcupineQuills',
      puzzleFlag: 'acorn_latch_snapped',
      puzzleRewardText: "Prickles's Quill Shot snapped the high acorn latch! (+5 Coins)",
      notes: 'Recruit Prickles, switch to Quill Shot (X), and fire (Q) at the hanging latch!',
    }),
    createEntity('puzzle', 'Buried Truffle Mound', sonarMoundSpot.x, sonarMoundSpot.y, {
      puzzleRequires: 'moleSonar',
      puzzleFlag: 'truffle_mound_unearthed',
      puzzleRewardText: "Digby's Ear Sonar unearthed a hidden Truffle Cache! (+5 Coins)",
      notes: 'Use Ear Sonar (Q) near the lake clearing to ping & unearth hidden truffles!',
    }),
    createEntity('puzzle', 'Sky-Lookout Totem', lookoutTotemSpot.x, lookoutTotemSpot.y, {
      puzzleRequires: 'vultureSight',
      puzzleFlag: 'lookout_totem_charted',
      puzzleRewardText: "Pippa's High Sight charted the Lantern Tavern valley! (+5 Coins)",
      notes: 'Activate High Sight (Q) near the ridge totem to survey the forest from above.',
    }),

    // Buddy 1: Digby the Mole Rat inside the torchlit Mountain Cave!
    createEntity('npc', 'Digby the Mole Rat', BuddiesLandmarks.caveInteriorBoard.x, BuddiesLandmarks.caveInteriorBoard.y, {
      creatureType: 'Mole Rat',
      isBuddy: true,
      spawnInCave: true,
      misfitAbility: 'moleSonar',
      buddyAreaLabel: 'Mountain Cave',
      speed: 5.2,
      dialogue:
        "Whoa, you braved the mountain cavern! My eyes are squinty, yet my ears hear everything — press X to pick Ear Sonar and Q to ping buried secrets!",
      cards: [makeCard('playerTalks', ['say', 'playSound'], "Lead the way out of the cave, Pepper! My ears are yours!")],
    }),
    createEntity('light', 'Cave Torch West', caveTorchBoard.x, caveTorchBoard.y, { spawnInCave: true }),
    createEntity('light', 'Cave Torch East', caveLamp2.x, caveLamp2.y, { spawnInCave: true }),
    createEntity('pickup', 'Glowing Cave Moss', caveMossBoard.x, caveMossBoard.y, {
      pickupable: true,
      pickupItemId: 'cave_moss',
      pickupQty: 2,
      spawnInCave: true,
    }),

    // Buddy 2: Prickles the Porcupine at Southern Forest Home Clearing
    createEntity('prop', 'Pine-Needle Cottage', BuddiesLandmarks.homeCottageBoard.x, BuddiesLandmarks.homeCottageBoard.y, {
      propPreset: 'cottage',
      rotation: -140,
    }),
    createEntity('npc', 'Prickles the Porcupine', BuddiesLandmarks.porcupineBoard.x, BuddiesLandmarks.porcupineBoard.y, {
      creatureType: 'Porcupine',
      isBuddy: true,
      misfitAbility: 'porcupineQuills',
      buddyAreaLabel: 'Forest Home',
      speed: 5.2,
      dialogue:
        "Everyone says I'm too prickly, Pepper, yet watch my quills pop high targets! Press X to switch to Quill Shot and Q to fire!",
      cards: [makeCard('playerTalks', ['say', 'playSound'], "Let's roll out, my quills are ready!")],
    }),
    createEntity('npc', 'Nutkin the Squirrel', IslandTerrain.worldToBoard(28, 84).x, IslandTerrain.worldToBoard(28, 84).y, {
      creatureType: 'Squirrel',
      critterAttitude: 'teasing',
      critterWarmOn: 'nearbyPower',
      dialogue:
        "Haha, a stinky skunk and a prickly porcupine? Don't poke my acorns! Bet you can't even reach that Hanging Acorn Latch!",
      critterWarmLines:
        "Whoa — you snapped that latch in one clean shot! Guess sharp quills are pretty amazing after all.\nSee you at the Lantern Tavern!",
    }),
    createEntity('pickup', 'Wild Forest Berries', berriesSpot.x, berriesSpot.y, {
      pickupable: true,
      pickupItemId: 'wild_berries',
      pickupQty: 3,
    }),

    // Buddy 3: Pippa the Vulture at Whispering Lake & Village Dock
    createEntity('prop', 'Whispering Lake Dock', BuddiesLandmarks.dockBoard.x, BuddiesLandmarks.dockBoard.y, {
      propPreset: 'dock',
      rotation: -55,
    }),
    createEntity('light', 'Village Campfire', BuddiesLandmarks.campfireBoard.x, BuddiesLandmarks.campfireBoard.y, {
      propPreset: 'campfire',
    }),
    createEntity('npc', 'Pippa the Vulture', BuddiesLandmarks.vultureBoard.x, BuddiesLandmarks.vultureBoard.y, {
      creatureType: 'Vulture',
      isBuddy: true,
      misfitAbility: 'vultureSight',
      buddyAreaLabel: 'Lakeside Village',
      speed: 5.4,
      dialogue:
        "Folks side-eye a vulture, yet nobody spots trouble faster from the clouds! Use High Sight (X then Q) to scout landmarks!",
      cards: [makeCard('playerTalks', ['say', 'playSound'], "Wingmates stick together! To the Lantern Tavern!")],
    }),
    createEntity('npc', 'Barnaby the Badger', IslandTerrain.worldToBoard(-20, -47).x, IslandTerrain.worldToBoard(-20, -47).y, {
      creatureType: 'Badger',
      critterAttitude: 'grumpy',
      critterWarmOn: 'nearbyPower',
      dialogue:
        "Hmph. No mole rat with squinty eyes is going to find truffles around MY lake dock.",
      critterWarmLines:
        "Well, butter my whiskers — Digby's Ear Sonar found the truffles right under my nose!\nMy apologies, little misfits. You're true forest scouts!",
    }),
    createEntity('pickup', 'Bamboo Fishing Pole', fishSpot.x, fishSpot.y, {
      pickupable: true,
      pickupItemId: 'fishing_pole',
      pickupQty: 1,
    }),

    // Final Area: Woodland Acorn & Lantern Tavern + Innkeeper + Celebration Campfire & Reward Chest
    createEntity('prop', 'Woodland Lantern Tavern', BuddiesLandmarks.tavernBoard.x, BuddiesLandmarks.tavernBoard.y, {
      propPreset: 'tavern',
      rotation: -135,
    }),
    createEntity('light', 'Tavern Courtyard Bonfire', tavernFire.x, tavernFire.y, {
      propPreset: 'campfire',
    }),
    createEntity('npc', 'Hootie the Owl', IslandTerrain.worldToBoard(98, -68).x, IslandTerrain.worldToBoard(98, -68).y, {
      creatureType: 'Owl',
      critterAttitude: 'nervous',
      critterWarmOn: 'allBuddies',
      dialogue:
        "Hoo-hoo... a skunk AND a vulture on the road? I'll just stay perched at the edge of the courtyard, thank you!",
      critterWarmLines:
        "Hoo! You brought everyone safely to the Lantern Tavern — and the baby duckling too!\nEvery critter in Whispering Woods owes you an apology!",
    }),
    createEntity('npc', 'Bram the Innkeeper', tavernHost.x, tavernHost.y, {
      dialogue:
        'Welcome to the Lantern Tavern! Bring all three woodland buddies here and our Acorn Feast celebration begins!',
      cards: [
        makeCard(
          'playerTalks',
          ['say'],
          'Gather Digby from the cave, Prickles from her cottage, and Pippa from the lake village — then step up to the feast altar!'
        ),
      ],
    }),
    createEntity('treasure', 'Acorn Feast Reward Chest', tavernFeastChest.x, tavernFeastChest.y, {
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '15 coins')],
    }),
    ...createStarterOpenWorldPickups().slice(0, 3),
  ];

  const digby = forest.entities.find((e) => e.name.includes('Digby'));
  const prickles = forest.entities.find((e) => e.name.includes('Prickles'));
  const pippa = forest.entities.find((e) => e.name.includes('Pippa'));
  const nutkin = forest.entities.find((e) => e.name.includes('Nutkin'));
  forest.storyShots = [
    ...(digby
      ? [
          {
            id: uid(),
            name: 'Digby in Cave',
            targetMode: 'entity' as const,
            targetEntityId: digby.id,
            yaw: 25,
            pitch: 18,
            distance: 6.5,
            heightOffset: 1.3,
            fov: 46,
          },
        ]
      : []),
    ...(prickles
      ? [
          {
            id: uid(),
            name: 'Prickles at Hollow',
            targetMode: 'entity' as const,
            targetEntityId: prickles.id,
            yaw: -32,
            pitch: 20,
            distance: 7.5,
            heightOffset: 1.4,
            fov: 48,
          },
        ]
      : []),
    ...(nutkin
      ? [
          {
            id: uid(),
            name: 'Nutkin Scolding',
            targetMode: 'entity' as const,
            targetEntityId: nutkin.id,
            yaw: 28,
            pitch: 16,
            distance: 6.2,
            heightOffset: 1.35,
            fov: 44,
          },
        ]
      : []),
    ...(pippa
      ? [
          {
            id: uid(),
            name: 'Pippa by Lake',
            targetMode: 'entity' as const,
            targetEntityId: pippa.id,
            yaw: 40,
            pitch: 22,
            distance: 8.2,
            heightOffset: 1.5,
            fov: 48,
          },
        ]
      : []),
  ];

  if (nutkin && prickles) {
    const nutkinShot = forest.storyShots.find((s) => s.targetEntityId === nutkin.id);
    const pricklesShot = forest.storyShots.find((s) => s.targetEntityId === prickles.id);
    const sampleSkit: StorySkit = {
      id: uid(),
      name: 'Nutkin Teases Prickles',
      caption: 'Meanwhile, over by the cottage fence...',
      triggerKind: 'nearEntity',
      triggerEntityId: prickles.id,
      triggerRadius: 15,
      playOnce: true,
      pauseHeroMovement: true,
      returnTransition: 'whipPan',
      showLetterbox: true,
      beats: [
        {
          id: uid(),
          speakerKind: 'narrator',
          text: 'Over by the cottage fence, Nutkin the Squirrel was loudly warning Prickles to keep those quills to herself.',
          cameraShotId: nutkinShot?.id,
          transition: 'whipPan',
          lookAtKind: 'entity',
          lookAtEntityId: prickles.id,
          emote: 'angry',
          durationSec: 3.4,
          waitForVoice: true,
        },
        {
          id: uid(),
          speakerKind: 'entity',
          speakerEntityId: nutkin.id,
          text: 'Careful with those needles, Prickles! Nobody wants a walking pincushion near the acorn patch!',
          cameraShotId: nutkinShot?.id,
          transition: 'glide',
          lookAtKind: 'entity',
          lookAtEntityId: prickles.id,
          emote: 'angry',
          durationSec: 3.2,
          waitForVoice: true,
        },
        {
          id: uid(),
          speakerKind: 'entity',
          speakerEntityId: prickles.id,
          text: "I'm sorry... I didn't mean to get too close again.",
          cameraShotId: pricklesShot?.id,
          transition: 'glide',
          lookAtKind: 'entity',
          lookAtEntityId: nutkin.id,
          emote: 'shy',
          durationSec: 3.2,
          waitForVoice: true,
        },
      ],
    };
    forest.storySkits = [sampleSkit];
  }

  return {
    id: uid(),
    name,
    tagline: 'Detour off the forest trail to gather your three woodland buddies and celebrate at the Tavern.',
    symbol: 'pawprint.fill',
    colorHex: '#FF9F1C',
    updatedAt: new Date().toISOString(),
    levels: [forest],
    heroName: 'Pepper',
    heroBody: 'Skunk',
    heroColors: { tunic: '#1E2028', cloak: '#F8FAFC', hair: '#1A1B22', skin: '#1E2028' },
    enabledActions: [...StarterActions],
    hud: defaultHUDProfile(),
    currencies: ['Coins', 'Gems', 'Keys'],
    storybook: {
      enabled: true,
      theme: 'woodland',
      subtitle: 'Book I · The Misfits of Whispering Woods',
      authorCredit: 'An Interactive Road-Trip Storybook',
      prologueText:
        'Deep in Whispering Woods, everyone crossed to the other side of the trail whenever Pepper the Skunk strolled by. Yet when a lost baby duckling peeped for help, four overlooked misfits set out together—about to prove that every seeming flaw hides a wonder.',
      epilogueTitle: 'Warm Lanterns & New Friends',
      epilogueText:
        'By the time Pepper, Digby, Prickles, Pippa, and the little duckling reached the Lantern Tavern, every squirrel, badger, and owl who had teased or hidden from them was cheering along the trail.',
      moralLine:
        'The very things that make you feel out of place are often the gifts the world needs most.',
    },
    coverTagline: 'A skunk, a porcupine, a mole rat, a vulture — and one legendary Tavern feast.',
    difficulty: 'Easy',
    published: false,
  };
}

function buildDrivingProject(name: string): GameProject {
  const rally = createBlankLevel('Timberline Rally Loop', 'forest', 'openWorld');
  rally.sky = 'sunny';
  rally.sunAngle = 38;
  rally.fog = 0.14;
  rally.weather = 'leaves';
  rally.vistaPreset = 'alpineValley';
  rally.gameplayMode = 'driving';
  rally.completeCondition = 'completeCourse';
  rally.cameraMode = 'chase';
  rally.drivingConfig = {
    carId: 'trailBuggy',
    physicsId: 'arcadeDrift',
    driverId: 'stunt',
    cameraView: 'closeChase',
  };
  rally.terrain = createDrivingTerrain();
  rally.audio = defaultLevelAudio('adventure');

  const startPt = IslandTerrain.worldToBoard(DrivingWaypoints[0][0], DrivingWaypoints[0][1]);
  const portalPt = IslandTerrain.worldToBoard(DrivingWaypoints[DrivingWaypoints.length - 2][0], DrivingWaypoints[DrivingWaypoints.length - 2][1]);
  rally.startPoint = startPt;
  rally.portalPoint = portalPt;

  const checkpointIndices = [1, 3, 4, 6, 7, 9];
  const checkpoints: LevelEntity[] = checkpointIndices.map((wpIdx, order) => {
    const p = DrivingWaypoints[wpIdx];
    const next = DrivingWaypoints[Math.min(DrivingWaypoints.length - 1, wpIdx + 1)];
    const yawDeg = (Math.atan2(next[0] - p[0], next[1] - p[1]) * 180) / Math.PI;
    const bp = IslandTerrain.worldToBoard(p[0], p[1]);
    return createEntity('checkpoint', `Checkpoint Arch ${order + 1}`, bp.x, bp.y, {
      propPreset: 'checkpointArch',
      rotation: yawDeg,
      checkpointOrder: order + 1,
    });
  });

  // Stunt ramps aligned smoothly along straight sections of the loop
  const rampIndices = [2, 5, 8];
  const ramps: LevelEntity[] = rampIndices.map((wpIdx, idx) => {
    const p = DrivingWaypoints[wpIdx];
    const next = DrivingWaypoints[Math.min(DrivingWaypoints.length - 1, wpIdx + 1)];
    const yawDeg = (Math.atan2(next[0] - p[0], next[1] - p[1]) * 180) / Math.PI;
    const bp = IslandTerrain.worldToBoard(p[0], p[1]);
    return createEntity('prop', `Timber Stunt Ramp ${idx + 1}`, bp.x, bp.y, {
      propPreset: 'ramp',
      rotation: yawDeg,
    });
  });

  // Trackside scenic props & lakeside vista tavern
  const vistaTavern = IslandTerrain.worldToBoard(112, -52);
  rally.entities = [
    ...checkpoints,
    ...ramps,
    createEntity('prop', 'Pit Stop Tavern', vistaTavern.x, vistaTavern.y, {
      propPreset: 'tavern',
      rotation: -120,
    }),
    createEntity('sign', 'Rally Pit Board', 0.2, 0.72, {
      propPreset: 'signpost',
      dialogue: 'Switch your Car, Physics Mode, or Driver Type anytime using the Driving Deck!',
    }),
  ];

  rally.objectives = [
    { id: uid(), text: 'Blast through all 6 forest rally checkpoint arches', isOptional: false },
    { id: uid(), text: 'Hit the timber stunt ramps & test different cars & physics presets', isOptional: true },
  ];

  return {
    id: uid(),
    name,
    tagline: 'Switch cars, physics presets, and drivers across a banked forest rally loop.',
    symbol: 'car.fill',
    colorHex: '#38BDF8',
    updatedAt: new Date().toISOString(),
    levels: [rally],
    heroName: 'Ace',
    heroBody: 'StandardHumanoid',
    heroColors: { tunic: '#38BDF8', cloak: '#F59E0B', hair: '#1F2937', skin: '#F4C7A1' },
    enabledActions: [...StarterActions],
    hud: defaultHUDProfile(),
    currencies: ['Coins', 'Gems', 'Keys'],
    coverTagline: '4 vehicles · 4 physics presets · 4 drivers · Stunt ramps.',
    difficulty: 'Easy',
    published: false,
  };
}

function buildRpgProject(name: string): GameProject {
  const rpgLevel: GameLevel = {
    ...createBlankLevel('Nottingham Forest · Oakhollow & Cursed Caves', 'forest', 'openWorld'),
    style: 'openWorld',
    environmentType: 'openWorld',
    visualStyle: 'painterlyPBR',
    cameraMode: 'isometric',
    biome: 'forest',
    sky: 'golden',
    sunAngle: 38,
    fog: 0.24,
    weather: 'fireflies',
    vistaPreset: 'none',
    canSwim: false,
    gameplayMode: 'rpg',
    completeCondition: 'defeatAll',
    audio: defaultLevelAudio('adventure'),
    rpgConfig: {
      scenario: 'medievalVillage',
      lootMode: 'both',
      pathStyle: 'weatheredStone',
      isInterior: false,
      volumetricLanterns: true,
      cameraZoom: 25,
    },
    notes: 'Nottingham Forest isometric RPG featuring Forest Crossroads spawn, compact Oakhollow village with tavern/blacksmith/cottage/watermill/windmill/livestock, stone arch river bridge, peak-to-peak rope bridge, and 5-room walkable MountainCave.',
  };

  if (rpgLevel.terrain) {
    rpgLevel.terrain = carveRpgRiverGorgeTerrain(rpgLevel.terrain, 0, -14);
  }

  const at = (wx: number, wz: number) => levelWorldToBoard(rpgLevel, wx, wz);
  const place = (
    kind: EntityKind,
    label: string,
    wx: number,
    wz: number,
    extra?: Partial<LevelEntity> & { rotation?: number }
  ) => {
    const pt = at(wx, wz);
    return createEntity(kind, label, pt.x, pt.y, extra);
  };

  const [caveHubX, caveHubZ] = fromMountainCaveLocal(0, -31.0);
  const [caveWestX, caveWestZ] = fromMountainCaveLocal(-18.5, -31.0);
  const [caveBossX, caveBossZ] = fromMountainCaveLocal(0, -73.0);
  const [caveGuardX, caveGuardZ] = fromMountainCaveLocal(1.2, -7.5);

  rpgLevel.startPoint = at(0, 34);
  rpgLevel.portalPoint = at(0, -39);

  rpgLevel.entities = [
    // Crossroads Signpost & Companion Party greeting hero at Forest Crossroads (0, 34)
    place('prop', 'Forest Crossroads Signpost', 3.2, 33.0, {
      notes: 'RPG Prop: crossroadsSignpost',
      scale: 1.0,
      rotation: 0,
    }),
    place('npc', 'Sir Alden (Companion Knight)', -2.6, 30.8, {
      isBuddy: true,
      dialogue: 'Ahead lies Oakhollow Village, with the Cursed Caves in the western crags! Walk to any building door and press E to explore inside.',
      health: 40,
      styleTint: '#3B82F6',
      notes: 'RPG Companion: knight',
    }),
    place('npc', 'Lyra (Companion Mage)', 2.6, 30.8, {
      isBuddy: true,
      dialogue: 'Cross the Stone Arch Bridge north of Oakhollow, or climb to the Peak Rope Bridge between the twin mountain crags!',
      health: 32,
      styleTint: '#A855F7',
      notes: 'RPG Companion: mage',
    }),
    place('npc', 'Rowan (Companion Ranger)', 0, 29.2, {
      isBuddy: true,
      dialogue: 'Watch the western trail—torchlit Cursed Caves cut deep beneath the crags, while bandits hold the North Temple.',
      health: 34,
      styleTint: '#10B981',
      notes: 'RPG Companion: ranger',
    }),

    // Strolling Medieval Villagers walking Oakhollow lanes
    place('npc', 'Miller Gareth (Village Peddler)', -1.5, 22.0, {
      brain: 'wander',
      speed: 1.35,
      dialogue: 'Fine morning in Oakhollow! Fresh bread at the market stalls, and the sawmill wheel is turning down by the river.',
      styleTint: '#B45309',
      notes: 'RPG Villager: roadWalker',
    }),
    place('npc', 'Bessie the Market Baker', -4.2, 21.0, {
      brain: 'wander',
      speed: 1.05,
      dialogue: 'Fresh country loaves straight from the hearth! Carry a crisp loaf in your pack before crossing the river!',
      styleTint: '#B45309',
      strollSkillEnabled: true,
      notes: 'RPG Villager: breadBasket',
    }),
    place('npc', 'Tamsin the Lane Sweeper', -2.6, 14.5, {
      brain: 'wander',
      speed: 1.1,
      dialogue: 'Sweeping up autumn leaves and wagon dust! Walk up to the blacksmith door and press E to see Master Brom tending the glowing coals!',
      styleTint: '#4D7C0F',
      strollSkillEnabled: true,
      notes: 'RPG Villager: broomSweeper',
    }),
    place('npc', 'Elspeth (Village Weaver)', 1.8, 8.5, {
      brain: 'wander',
      speed: 1.25,
      dialogue: 'Look inside Ironhearth Blacksmith—Master Brom has his horseshoe glowing bright red in the coals!',
      styleTint: '#15803D',
      notes: 'RPG Villager: roadWalker',
    }),
    place('npc', 'Old Toma (Bridge Watchman)', -1.4, -5.5, {
      brain: 'wander',
      speed: 1.15,
      dialogue: 'The Stone Arch Bridge carries wagons over the emerald river, while daredevils still brave the high peak Rope Bridge to the northwest!',
      styleTint: '#475569',
      notes: 'RPG Villager: roadWalker',
    }),
    // Friendly Roaming Village Dogs & Free Pasture Horse (strictly outside Oakhollow's pasture fence!)
    place('prop', 'Barnaby the Golden Village Dog', 1.4, 18.0, {
      notes: 'RPG Prop: villageDog',
      scale: 0.96,
      styleTint: '#D99B4E',
    }),
    place('prop', 'Pip the Border Collie Dog', -3.2, 10.2, {
      notes: 'RPG Prop: villageDog',
      scale: 0.94,
      styleTint: '#1F2937',
    }),
    place('prop', 'Willow the Free Pasture Horse', 16.2, 2.2, {
      notes: 'RPG Prop: freePastureHorse',
      scale: 1.0,
      rotation: -50,
      styleTint: '#8C4A1E',
    }),
    place('treasure', 'Orchard Apple Basket', 11.4, 5.4, {
      pickupable: true,
      pickupItemId: 'orchard_apple',
      pickupQty: 3,
      notes: 'Oakhollow Orchard Apple Basket',
    }),

    // Full-Sized Walk-In Enterable Buildings (Press E at front door; interior shifts smoothly to Close camera with roof intact!)
    place('prop', 'Golden Acorn Walk-In Tavern', -13, 11, {
      notes: 'RPG Building: tavern',
      scale: 1.0,
      rotation: 0,
    }),
    place('prop', 'Ironhearth Walk-In Blacksmith Forge', 13, 11, {
      notes: 'RPG Building: blacksmith',
      scale: 1.0,
      rotation: 0,
    }),
    place('prop', 'Forest Herbalist Walk-In Cottage', -16.5, -1.5, {
      notes: 'RPG Building: cottage',
      scale: 1.0,
      rotation: 90,
    }),
    place('prop', 'Ancient Vine Stone Temple Sanctum', 0, -33, {
      notes: 'RPG Building: stoneShrine',
      scale: 1.0,
      rotation: 0,
    }),

    // River Sawmill / Watermill, Hilltop Windmill & Market Stalls
    place('prop', 'Nottingham River Watermill & Sawmill', 23, -5.5, {
      notes: 'RPG Prop: watermill',
      scale: 1.0,
      rotation: 18,
    }),
    place('prop', 'Hilltop Timber Windmill', 28, 28, {
      notes: 'RPG Prop: windmill',
      scale: 1.0,
      rotation: -28,
    }),
    place('prop', 'Crimson Banner Market Stall', -6.8, 22.0, {
      notes: 'RPG Prop: marketStall',
      styleTint: '#B91C1C',
      scale: 1.0,
      rotation: 90,
    }),
    place('prop', 'Emerald Herb Market Stall', 6.8, 22.0, {
      notes: 'RPG Prop: marketStall',
      styleTint: '#15803D',
      scale: 1.0,
      rotation: -90,
    }),

    // Tethered Saddle Horses outside the Tavern & Villager Raking Yard Leaves outside the Cottage
    place('prop', 'Tethered Tavern Horses & Hitching Post', -7.2, 16.5, {
      notes: 'RPG Prop: tetheredHorses',
      scale: 1.0,
      rotation: 0,
    }),
    place('prop', 'Villager Raking Yard Leaves', -9.8, 2.2, {
      notes: 'RPG Prop: rakingVillager',
      scale: 1.0,
      rotation: 24,
    }),

    // 1) Chamfered Stone Arch Bridge across the main Nottingham River road (0, -14)
    place('prop', 'Ancient Chamfered Stone Arch Bridge', 0, -14, {
      notes: 'RPG Prop: stoneArchBridge',
      scale: 1.0,
      rotation: 0,
    }),
    // 2) Peak-to-Peak Rope & Broken-Slat Suspension Bridge between the twin northwest mountain peaks (-32, -33)
    place('prop', 'Peak-to-Peak Rope Bridge with Broken Slat', -32, -33, {
      notes: 'RPG Prop: ropeBridge',
      scale: 1.0,
      rotation: 0,
    }),

    // Hanging Lamps on Posts flanking the crossroads, village square & bridge approaches
    place('prop', 'Village Hanging Lamp Post', -3.6, 25.0, {
      notes: 'RPG Prop: hangingLampPost',
      scale: 1.0,
      rotation: 0,
    }),
    place('prop', 'Village Hanging Lamp Post', 3.6, 25.0, {
      notes: 'RPG Prop: hangingLampPost',
      scale: 1.0,
      rotation: 180,
    }),
    place('prop', 'Village Hanging Lamp Post', -3.6, 11.5, {
      notes: 'RPG Prop: hangingLampPost',
      scale: 1.0,
      rotation: 0,
    }),
    place('prop', 'Village Hanging Lamp Post', 3.6, 11.5, {
      notes: 'RPG Prop: hangingLampPost',
      scale: 1.0,
      rotation: 180,
    }),
    place('prop', 'Village Hanging Lamp Post', -3.6, -4.5, {
      notes: 'RPG Prop: hangingLampPost',
      scale: 1.0,
      rotation: 0,
    }),
    place('prop', 'Village Hanging Lamp Post', 3.6, -4.5, {
      notes: 'RPG Prop: hangingLampPost',
      scale: 1.0,
      rotation: 180,
    }),

    // Weathered Broken Organic Stone Path Slabs along the village lane & bridge approaches
    place('prop', 'Weathered Broken Stone Path', 0, 28, {
      notes: 'RPG Prop: weatheredStonePath',
      scale: 1.15,
      rotation: 6,
    }),
    place('prop', 'Weathered Broken Stone Path', 0, 20, {
      notes: 'RPG Prop: weatheredStonePath',
      scale: 1.15,
      rotation: -8,
    }),
    place('prop', 'Weathered Broken Stone Path', 0, 12.5, {
      notes: 'RPG Prop: weatheredStonePath',
      scale: 1.15,
      rotation: 12,
    }),
    place('prop', 'Weathered Broken Stone Path', -6.4, 15.8, {
      notes: 'RPG Prop: weatheredStonePath',
      scale: 1.1,
      rotation: 20,
    }),
    place('prop', 'Weathered Broken Stone Path', 6.4, 15.8, {
      notes: 'RPG Prop: weatheredStonePath',
      scale: 1.1,
      rotation: -18,
    }),
    place('prop', 'Weathered Broken Stone Path', 0, 3.5, {
      notes: 'RPG Prop: weatheredStonePath',
      scale: 1.15,
      rotation: -10,
    }),
    place('prop', 'Weathered Broken Stone Path', 0, -23.5, {
      notes: 'RPG Prop: weatheredStonePath',
      scale: 1.15,
      rotation: -12,
    }),

    // Enclosed Chicken Coop Pen around (11, 19)
    place('prop', 'Distressed Split-Rail Fence', 9.8, 16.8, { notes: 'RPG Prop: fence', scale: 1.0, rotation: 4 }),
    place('prop', 'Distressed Split-Rail Fence', 12.2, 16.8, { notes: 'RPG Prop: fence', scale: 1.0, rotation: -5 }),
    place('prop', 'Distressed Split-Rail Fence', 9.8, 21.2, { notes: 'RPG Prop: fence', scale: 1.0, rotation: -4 }),
    place('prop', 'Distressed Split-Rail Fence', 12.2, 21.2, { notes: 'RPG Prop: fence', scale: 1.0, rotation: 5 }),
    place('prop', 'Distressed Split-Rail Fence', 8.6, 19.0, { notes: 'RPG Prop: fence', scale: 1.0, rotation: 92 }),
    place('prop', 'Distressed Split-Rail Fence', 13.4, 19.0, { notes: 'RPG Prop: fence', scale: 1.0, rotation: 88 }),
    place('prop', 'Wandering White Chicken', 10.4, 18.4, { notes: 'RPG Prop: chicken', scale: 0.9, styleTint: '#FFFBEB' }),
    place('prop', 'Wandering Speckled Hen', 11.6, 19.3, { notes: 'RPG Prop: chicken', scale: 0.86, styleTint: '#FDE68A' }),
    place('prop', 'Wandering Brown Hen', 10.7, 20.0, { notes: 'RPG Prop: chicken', scale: 0.88, styleTint: '#D97706' }),
    place('prop', 'Wandering Copper Rooster', 11.9, 18.2, { notes: 'RPG Prop: chicken', scale: 0.94, styleTint: '#B45309' }),

    // Enclosed Pasture with Dairy Cows & Farm Pigs around (11, 2)
    place('prop', 'Distressed Split-Rail Fence', 9.6, -0.4, { notes: 'RPG Prop: fence', scale: 1.0, rotation: -3 }),
    place('prop', 'Distressed Split-Rail Fence', 12.4, -0.4, { notes: 'RPG Prop: fence', scale: 1.0, rotation: 4 }),
    place('prop', 'Distressed Split-Rail Fence', 9.6, 4.4, { notes: 'RPG Prop: fence', scale: 1.0, rotation: 3 }),
    place('prop', 'Distressed Split-Rail Fence', 12.4, 4.4, { notes: 'RPG Prop: fence', scale: 1.0, rotation: -4 }),
    place('prop', 'Distressed Split-Rail Fence', 8.2, 2.0, { notes: 'RPG Prop: fence', scale: 1.0, rotation: 90 }),
    place('prop', 'Distressed Split-Rail Fence', 13.8, 2.0, { notes: 'RPG Prop: fence', scale: 1.0, rotation: 90 }),
    place('prop', 'Oakhollow Dairy Cow', 9.8, 1.4, { notes: 'RPG Prop: pastureCow', scale: 1.0, rotation: 35 }),
    place('prop', 'Oakhollow Spotted Cow', 12.2, 2.8, { notes: 'RPG Prop: pastureCow', scale: 0.94, rotation: -125 }),
    place('prop', 'Pasture Farm Pig', 11.4, 0.9, { notes: 'RPG Prop: pasturePig', scale: 0.95, rotation: 60 }),
    place('prop', 'Pasture Piglet', 10.2, 3.1, { notes: 'RPG Prop: pasturePig', scale: 0.82, rotation: -40 }),

    // Village Well & Hollow Magic Forest Tree
    place('prop', 'Village Stone Well', -4.8, 13.5, { notes: 'RPG Prop: well', scale: 1.0 }),
    place('prop', 'Hollow Magic Forest Tree', -24.5, 42.0, { notes: 'RPG Prop: hollowMagicTree', scale: 1.12 }),

    // Volumetric Lanterns
    place('light', 'Crossroads Volumetric Lantern', -2.8, 34.0, { notes: 'RPG Volumetric Lantern', styleTint: '#FFAE34' }),
    place('light', 'Courtyard Volumetric Lantern', -4.2, 16.5, { notes: 'RPG Volumetric Lantern', styleTint: '#FFAE34' }),
    place('light', 'Temple Volumetric Lantern', -3.4, -26.8, { notes: 'RPG Volumetric Lantern', styleTint: '#FFAE34' }),

    // Enemies guarding North Temple Ruins & woods across the Stone Arch Bridge
    place('baddie', 'Bandit Raider', -5.2, -23.5, {
      brain: 'Chaser',
      health: 24,
      speed: 2.7,
      damage: 1,
      styleTint: '#EF4444',
      notes: 'angryTalkToFight',
      dialogue: 'Toll road, stranger! Pay up in steel or coins—wait, why are you reaching for your sword?! ATTACK!',
    }),
    place('baddie', 'Dark Forest Cultist', 5.4, -24.0, {
      brain: 'patrol',
      health: 22,
      speed: 2.5,
      damage: 1,
      styleTint: '#8B5CF6',
    }),
    place('baddie', 'Briarwood Six-Paw Hound', -18.5, 24.0, {
      brain: 'Chaser',
      health: 18,
      speed: 3.1,
      damage: 1,
      monsterConfig: {
        ...createDefaultMonsterBlueprint('six_leg_hound'),
        id: 'oak_woods_hound',
        name: 'Briarwood Six-Paw Hound',
        canFly: false,
      },
    }),
    place('baddie', 'Ogre Brute Warlord', 0, -24.2, {
      brain: 'Chaser',
      health: 48,
      speed: 2.2,
      damage: 2,
      scale: 1.38,
      isBoss: true,
      styleTint: '#991B1B',
      notes: 'RPG Boss: ogre',
    }),

    // Encounters & Treasure INSIDE the multi-level subterranean MountainCave ("The Cursed Caves")
    place('baddie', 'Cave Tunnel Weaver', caveGuardX, caveGuardZ, {
      brain: 'Chaser',
      health: 20,
      speed: 2.6,
      damage: 1,
      spawnInCave: true,
      monsterConfig: {
        ...createDefaultMonsterBlueprint('eight_leg_weaver'),
        id: 'oak_cave_weaver',
        name: 'Cave Tunnel Weaver',
        canFly: false,
        scale: 0.92,
      },
    }),
    place('baddie', 'Crystal Cavern Stalker', caveHubX, caveHubZ, {
      brain: 'Chaser',
      health: 28,
      speed: 2.7,
      damage: 1,
      spawnInCave: true,
      notes: 'angryTalkToFight',
      dialogue: 'WHO DARES SHINE A LANTERN IN MY CRYSTAL HALL?! Begone—NO?! THEN FACE MY CLAWS!',
      monsterConfig: {
        ...createDefaultMonsterBlueprint('six_leg_hound'),
        id: 'oak_cave_hound',
        name: 'Crystal Cavern Stalker',
        canFly: false,
      },
    }),
    place('baddie', 'Deep Sanctum Cave Troll', caveBossX, caveBossZ, {
      brain: 'Chaser',
      health: 52,
      speed: 2.1,
      damage: 2,
      scale: 1.32,
      isBoss: true,
      styleTint: '#4338CA',
      notes: 'RPG Boss: ogre',
      spawnInCave: true,
    }),
    place('treasure', 'Crystal Grotto Vault Chest', caveWestX, caveWestZ, {
      loot: 'Coins',
      pickupable: true,
      pickupItemId: 'health_potion',
      pickupQty: 3,
      notes: 'RPG Cave Crystal Grotto Treasure',
      spawnInCave: true,
    }),

    // Dual Treasure at North Temple
    place('treasure', 'Adventurer Loot Chest', -4.5, -26.5, {
      loot: 'Health',
      pickupable: true,
      pickupItemId: 'health_potion',
      pickupQty: 2,
      notes: 'RPG Traditional Chest',
    }),
    place('treasure', 'Fanned Skill & Loot Cards Shrine', 4.5, -26.5, {
      loot: 'Coins',
      notes: 'RPG Card Choice: Fanned-out colorful reward cards (Crimson Sunblade, Emerald Elixir & Herb Bundle, Arcane Storm Tome)',
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], 'Choose Skill Reward')],
    }),
  ];

  rpgLevel.objectives = [
    { id: uid(), text: 'Explore Oakhollow Village & press E at Tavern or Blacksmith doors (auto-switches to Close View)', isOptional: false },
    { id: uid(), text: 'Cross the Stone Arch Bridge or Peak-to-Peak Rope Bridge to defeat the Ogre Brute Warlord', isOptional: false },
    { id: uid(), text: 'Follow the western trail into The Cursed Caves to vanquish the Deep Sanctum Cave Troll', isOptional: false },
    { id: uid(), text: 'Loot the Crystal Grotto chest or choose a reward card at the North Temple shrine', isOptional: true },
  ];

  return {
    id: uid(),
    name,
    tagline: 'Nottingham Forest isometric RPG with village taverns, mills, livestock, stone & rope bridges, and 5-room walkable mountain caves.',
    symbol: 'shield.fill',
    colorHex: '#8B5CF6',
    updatedAt: new Date().toISOString(),
    levels: [rpgLevel],
    heroName: 'Valen',
    heroBody: 'Knight',
    heroColors: { tunic: '#8B5CF6', cloak: '#1F2430', hair: '#3B2820', skin: '#F4C7A1' },
    enabledActions: [
      'idle',
      'walk',
      'run',
      'sprint',
      'jump',
      'dodge',
      'swordLight',
      'swordHeavy',
      'block',
      'magicBolt',
      'heal',
      'open',
      'pickUp',
    ],
    hud: {
      ...defaultHUDProfile(),
      name: 'RPG',
      themeName: 'Fantasy',
    },
    currencies: ['Coins', 'Gems', 'Keys'],
    coverTagline: 'Isometric Diorama · Companion Party · Sword/Magic Combat · Loot Cards.',
    difficulty: 'Normal',
    published: false,
  };
}

function buildRoguelikeProject(name: string): GameProject {
  const baseFloor: GameLevel = {
    ...createBlankLevel('Floor 1 · Torchlit Crypt', 'cave', 'dungeon'),
    style: 'roomChain',
    environmentType: 'dungeon',
    visualStyle: 'painterlyPBR',
    cameraMode: 'isometric',
    biome: 'cave',
    sky: 'cave',
    sunAngle: 35,
    fog: 0.45,
    weather: 'none',
    vistaPreset: 'none',
    canSwim: false,
    gameplayMode: 'roguelike',
    completeCondition: 'defeatAll',
    audio: defaultLevelAudio('tense'),
    roguelikeConfig: { ...DEFAULT_ROGUELIKE_CONFIG },
    notes: 'Procedural isometric roguelike crypt with escalating bosses and relic drafts.',
  };

  const floor1 = generateRoguelikeFloor(
    baseFloor,
    DEFAULT_ROGUELIKE_CONFIG.fixedSeed ?? 104729,
    1,
    DEFAULT_ROGUELIKE_CONFIG
  );

  return {
    id: uid(),
    name,
    tagline: 'Descend through procedural stone vaults, draft relics & survive escalating bosses.',
    symbol: 'flame.fill',
    colorHex: '#E11D48',
    updatedAt: new Date().toISOString(),
    levels: [floor1],
    heroName: 'Delver',
    heroBody: 'Knight',
    heroColors: { tunic: '#E11D48', cloak: '#1F2430', hair: '#3B2820', skin: '#F4C7A1' },
    enabledActions: [
      'idle',
      'walk',
      'run',
      'sprint',
      'jump',
      'dodge',
      'swordLight',
      'swordHeavy',
      'block',
      'magicBolt',
      'heal',
      'open',
      'pickUp',
    ],
    hud: {
      ...defaultHUDProfile(),
      name: 'Roguelike',
      themeName: 'Crypt',
    },
    currencies: ['Coins', 'Gems', 'Keys'],
    coverTagline: 'Procedural dungeon floors · Relic drafts · Escalating bosses · Permadeath.',
    difficulty: 'Tricky',
    published: false,
  };
}

function buildDungeonBuilderProject(name: string): GameProject {
  const crypt: GameLevel = {
    ...createBlankLevel('Crypt Keep · Floor 1', 'cave', 'dungeon'),
    style: 'roomChain',
    environmentType: 'dungeon',
    visualStyle: 'painterlyPBR',
    cameraMode: 'front',
    biome: 'cave',
    sky: 'cave',
    sunAngle: 32,
    fog: 0.34,
    weather: 'none',
    vistaPreset: 'none',
    canSwim: false,
    completeCondition: 'reachPortal',
    audio: defaultLevelAudio('tense'),
    notes: 'Starter dungeon chamber built on the 2m snap grid with modular masonry blocks, stairs, torches, and animated doors.',
  };

  const at = (wx: number, wz: number) => levelWorldToBoard(crypt, wx, wz);
  const block = (
    nameLabel: string,
    wx: number,
    wz: number,
    bb: BuildingBlockConfig,
    opts: Partial<LevelEntity> = {}
  ): LevelEntity => {
    const bp = at(wx, wz);
    return createEntity(bb.shape === 'wallTorch' ? 'light' : 'prop', nameLabel, bp.x, bp.y, {
      buildingBlock: bb,
      ...opts,
    });
  };
  const modDoor = (
    nameLabel: string,
    wx: number,
    wz: number,
    dc: DoorConfig,
    opts: Partial<LevelEntity> = {}
  ): LevelEntity => {
    const bp = at(wx, wz);
    return createEntity('door', nameLabel, bp.x, bp.y, {
      doorConfig: dc,
      ...opts,
    });
  };

  const entities: LevelEntity[] = [];

  // Courtyard stone flagstone & cobble floor grid (x: -4..4, z: -4..4, 2m tiles)
  for (let gx = -4; gx <= 4; gx += 2) {
    for (let gz = -4; gz <= 4; gz += 2) {
      // Leave pit gap under trapdoor tile at (2, 2)
      if (gx === 2 && gz === 2) continue;
      const isCenterCross = gx === 0 || gz === 0;
      const worn = (gx + gz) % 4 === 0;
      entities.push(
        block(
          isCenterCross ? 'Flagstone Floor' : 'Cobble Floor',
          gx,
          gz,
          { shape: 'floorTile', material: isCenterCross ? 'squareFlagstone' : 'randomCobble' },
          worn ? { materialVariant: { wearFactor: 0.36, weathering: 'moss', weatheringIntensity: 0.45 } } : {}
        )
      );
    }
  }

  // Interactive floor trapdoor at (2, 2)
  entities.push(
    block('Cellar Trapdoor', 2, 2, { shape: 'trapdoor', material: 'timberPlank' }, {
      materialVariant: { wearFactor: 0.28, weathering: 'muddy', weatheringIntensity: 0.4 },
    })
  );

  // North chamber wall along z = -6 with central archway + barred/shuttered windows
  entities.push(
    block('North Wall NW', -6, -6, { shape: 'wallCube', material: 'hewnStone' }, {
      materialVariant: { wearFactor: 0.48, weathering: 'moss', weatheringIntensity: 0.55 },
    }),
    block('Shuttered Window', -4, -6, { shape: 'windowWall', material: 'hewnStone', windowStyle: 'shuttered' }),
    block('North Wall W', -2, -6, { shape: 'wallCube', material: 'hewnStone' }, {
      materialVariant: { wearFactor: 0.24, weathering: 'cracked', weatheringIntensity: 0.5 },
    }),
    block('Main Vault Archway', 0, -6, { shape: 'archway', material: 'hewnStone', archStyle: 'arched' }),
    block('North Wall E', 2, -6, { shape: 'wallCube', material: 'hewnStone' }),
    block('Barred Window', 4, -6, { shape: 'windowWall', material: 'hewnStone', windowStyle: 'barred' }),
    block('North Wall NE', 6, -6, { shape: 'wallCube', material: 'hewnStone' }, {
      materialVariant: { wearFactor: 0.42, weathering: 'moss', weatheringIntensity: 0.5 },
    })
  );

  // Inner vault chamber behind North wall (z = -8..-12)
  for (let gx = -2; gx <= 2; gx += 2) {
    for (let gz = -12; gz <= -8; gz += 2) {
      entities.push(
        block('Vault Floor', gx, gz, { shape: 'floorTile', material: 'crackedSlate' })
      );
    }
  }
  entities.push(
    modDoor(
      'Double Vault Door',
      0,
      -8,
      {
        frameShape: 'rectangular',
        leafStyle: 'woodPlank',
        openMode: 'doubleSplit',
        slotStyle: 'peepSlot',
        frameMaterial: 'masonryBrick',
        requiresKey: true,
      },
      { materialVariant: { wearFactor: 0.2, weathering: 'muddy', weatheringIntensity: 0.35 } }
    ),
    block('Vault Wall W', -2, -8, { shape: 'wallCube', material: 'masonryBrick' }),
    block('Vault Wall E', 2, -8, { shape: 'wallCube', material: 'masonryBrick' }),
    block('Vault Back W', -2, -12, { shape: 'wallCube', material: 'hewnStone' }),
    block('Vault Back C', 0, -12, { shape: 'wallCube', material: 'hewnStone' }),
    block('Vault Back E', 2, -12, { shape: 'wallCube', material: 'hewnStone' })
  );

  // West cell alcove (x = -6..-8) guarded by a sliding iron-bar portcullis
  entities.push(
    block('Cell Wall N', -6, -4, { shape: 'wallCube', material: 'hewnStone' }),
    modDoor(
      'Iron Cell Portcullis',
      -6,
      -2,
      {
        frameShape: 'arched',
        leafStyle: 'ironBars',
        openMode: 'sliding',
        slotStyle: 'none',
        frameMaterial: 'hewnStone',
        requiresKey: false,
      },
      { rotation: 90 }
    ),
    block('Cell Wall S', -6, 0, { shape: 'wallCube', material: 'hewnStone' }),
    block('Cell Floor N', -8, -4, { shape: 'floorTile', material: 'packedDirt' }),
    block('Cell Floor C', -8, -2, { shape: 'floorTile', material: 'packedDirt' }),
    block('Cell Floor S', -8, 0, { shape: 'floorTile', material: 'packedDirt' }),
    block('Cell Back N', -10, -4, { shape: 'wallCube', material: 'hewnStone' }),
    block('Cell Back C', -10, -2, { shape: 'windowWall', material: 'hewnStone', windowStyle: 'barred' }, { rotation: 90 }),
    block('Cell Back S', -10, 0, { shape: 'wallCube', material: 'hewnStone' })
  );

  // East wall & 2m upper mezzanine staircase (climb straight stairs at (4, 2) onto (+4, 0) & (+4, -2))
  entities.push(
    block('Stone Straight Stairs', 4, 2, { shape: 'stairsStraight', material: 'hewnStone' }),
    block('Mezzanine Floor S', 4, 0, { shape: 'floorTile', material: 'timberPlank' }, { elevationY: 2 }),
    block('Mezzanine Floor N', 4, -2, { shape: 'floorTile', material: 'timberPlank' }, { elevationY: 2 }),
    block('Mezzanine Wall E', 6, 0, { shape: 'wallCube', material: 'hewnStone' }),
    block('Mezzanine Wall NE', 6, -2, { shape: 'wallCube', material: 'hewnStone' }),
    block('Mezzanine Parapet W', 2, -2, { shape: 'halfWall', material: 'hewnStone' }, { elevationY: 2, rotation: 90 }),

    // West spiral stairs climbing up to a lookout pillar platform
    block('Dungeon Spiral Stairs', -4, 2, { shape: 'stairsSpiral', material: 'hewnStone' }),
    block('Watchtower Platform', -4, 0, { shape: 'floorTile', material: 'timberPlank' }, { elevationY: 2 }),

    // Pillars framing the courtyard
    block('Courtyard Pillar NW', -2, -2, { shape: 'pillar', material: 'hewnStone' }),
    block('Courtyard Pillar NE', 2, -2, { shape: 'pillar', material: 'hewnStone' }),

    // Mounted wall torches lighting the courtyard & vault
    block('Arch Torch W', -2, -5, { shape: 'wallTorch', material: 'rustedIron' }),
    block('Arch Torch E', 2, -5, { shape: 'wallTorch', material: 'rustedIron' }),
    block('Vault Torch', 0, -11, { shape: 'wallTorch', material: 'rustedIron' }),
    block('Mezzanine Torch', 5, -2, { shape: 'wallTorch', material: 'rustedIron' }, { elevationY: 2, rotation: -90 })
  );

  // Interactive game objects: Key in the West cell, chest on mezzanine, patrolling Skeleton
  const cellKeyPt = at(-8, -2);
  const mezzChestPt = at(4, -2);
  const skelPt = at(0, -2);
  entities.push(
    createEntity('key', 'Vault Key', cellKeyPt.x, cellKeyPt.y),
    createEntity('treasure', 'Upper Gallery Chest', mezzChestPt.x, mezzChestPt.y, {
      elevationY: 2.24,
      cards: [makeCard('playerTouches', ['giveTreasure', 'playSound', 'destroySelf'], '5 coins')],
    }),
    createEntity('baddie', 'Crypt Skeleton', skelPt.x, skelPt.y, {
      health: 3,
      speed: 2.6,
      brain: 'Patroller',
      cards: [makeCard('seesPlayer', ['chase', 'say'], 'None shall pass!')],
    })
  );

  crypt.entities = entities;
  crypt.startPoint = at(0, 4);
  crypt.portalPoint = at(0, -10);
  crypt.objectives = [
    { id: uid(), text: 'Open the West Iron Cell Gate (Press E) & grab the Vault Key', isOptional: false },
    { id: uid(), text: 'Climb the stone or spiral stairs to the 2m upper mezzanine', isOptional: true },
    { id: uid(), text: 'Unlock the Double Vault Door & reach the exit portal', isOptional: false },
  ];

  return {
    id: uid(),
    name,
    tagline: 'Build & explore multi-level snap-grid dungeons with animated gates, stairs & weathering.',
    symbol: 'cube.fill',
    colorHex: '#F59E0B',
    updatedAt: new Date().toISOString(),
    levels: [crypt],
    heroName: 'Warden',
    heroBody: 'Knight',
    heroColors: { tunic: '#6366F1', cloak: '#F59E0B', hair: '#3B2820', skin: '#F4C7A1' },
    enabledActions: [...StarterActions],
    hud: defaultHUDProfile(),
    currencies: ['Coins', 'Gems', 'Keys'],
    coverTagline: '2m Snap Grid · Multi-style Doors · Stairs & Mezzanine · Wear & Moss.',
    difficulty: 'Easy',
    published: false,
  };
}

export function projectFromTemplate(name: string, template: GameTemplate): GameProject {
  const cleanName = name.trim() || template.name;
  switch (template.id) {
    case 'rpg':
      return buildRpgProject(cleanName);
    case 'floatingIsland':
      return buildFloatingIslandProject(cleanName);
    case 'buddies':
      return buildBuddiesProject(cleanName);
    case 'driving':
      return buildDrivingProject(cleanName);
    case 'roguelike':
      return buildRoguelikeProject(cleanName);
    case 'dungeonBuilder':
      return buildDungeonBuilderProject(cleanName);
    case 'adventure':
      return buildCastleProject(cleanName);
    case 'platformer':
      return buildThemedProject(
        cleanName,
        'island',
        'sunny',
        ['Sunny Cliffs', 'Sky Bridges'],
        'Crab',
        'Skipper',
        'figure.run',
        '#22B573',
        'Side-scrolling cliffs, bridges, and multi-layer 3D skies.',
        'StandardHumanoid',
        'sideScroller'
      );
    case 'quest':
      return buildThemedProject(
        cleanName,
        'meadow',
        'golden',
        ['Oak Village', 'Whispering Woods'],
        'Bandit',
        'Mayor Elm',
        'bubble.left.fill',
        '#FF9F1C',
        'Help the village find the lost lantern.',
        'StandardHumanoid',
        'openWorld'
      );
    case 'dungeon':
      return buildThemedProject(
        cleanName,
        'cave',
        'cave',
        ['Outer Gate', 'Deep Vault'],
        'Skeleton',
        'Scholar',
        'flame.fill',
        '#9B5DE5',
        'Damp stone chambers, mossy caves & torchlit fights.',
        'Knight',
        'dungeon'
      );
    case 'scifi':
      return buildThemedProject(
        cleanName,
        'night',
        'night',
        ['Crater Base', 'Orbital Core'],
        'Drone',
        'Pilot Vega',
        'sparkles',
        '#3AA0FF',
        'Fix the base and get home.',
        'Robot',
        'scifi'
      );
    case 'dojo':
      return buildThemedProject(
        cleanName,
        'forest',
        'golden',
        ['The Courtyard', 'The Bell Tower'],
        'Ninja',
        'Master',
        'shield.fill',
        '#F2545B',
        'Sneak in and ring the bell.',
        'Ninja',
        'castle'
      );
    default: {
      const level = createBlankLevel('Level 1', 'meadow', 'openWorld');
      level.hasPortal = false;
      level.objectives = [];
      return {
        id: uid(),
        name: cleanName,
        tagline: 'Your very own world.',
        symbol: template.symbol,
        colorHex: template.colorHex,
        updatedAt: new Date().toISOString(),
        levels: [level],
        heroName: 'Pip',
        heroBody: 'StandardHumanoid',
        heroColors: { tunic: '#6C4CF1', cloak: '#F2545B', hair: '#5A3825', skin: '#F4C7A1' },
        enabledActions: [...StarterActions],
        hud: defaultHUDProfile(),
        currencies: ['Coins', 'Gems', 'Keys'],
        coverTagline: 'A brand new adventure.',
        difficulty: 'Easy',
        published: false,
      };
    }
  }
}

export function starterProjects(): GameProject[] {
  return [
    buildCastleProject('Castle Adventure'),
    buildThemedProject(
      'Island Explorer',
      'forest',
      'golden',
      ['Pinewood Trail', 'Hidden Cave'],
      'Crab',
      'Skipper',
      'sun.max.fill',
      '#22B573',
      'Explore a warm twilight-lit forest island and uncover hidden grottos.',
      'StandardHumanoid',
      'openWorld'
    ),
  ];
}

