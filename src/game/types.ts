export type Point = { x: number; y: number };

export type TowerType = 'pulse' | 'frost' | 'cannon';

export type GamePhase = 'ready' | 'playing' | 'paused' | 'won' | 'lost';

export type Cell = 'path' | 'build' | 'blocked' | 'start' | 'end';

export type TowerDefinition = {
  id: TowerType;
  name: string;
  cost: number;
  color: string;
  range: number;
  fireRate: number;
  damage: number;
  splash: number;
  slow: number;
  description: string;
};

export type LevelConfig = {
  id: number;
  name: string;
  theme: {
    ground: string;
    path: string;
    blocked: string;
    accent: string;
    start: string;
    end: string;
  };
  path: Point[];
  blocked: Point[];
  startingGold: number;
  lives: number;
  waves: WaveConfig[];
};

export type WaveConfig = {
  count: number;
  interval: number;
  hp: number;
  speed: number;
  reward: number;
  color: string;
  armor?: number;
};

export type GameSnapshot = {
  phase: GamePhase;
  gold: number;
  lives: number;
  wave: number;
  totalWaves: number;
  enemies: number;
  score: number;
  selectedTower: TowerType;
  selectedTile: Point | null;
  selectedPlacedTowerId: number | null;
  speed: 1 | 2;
  message: string;
};

export type GameCommand =
  | { type: 'start' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'restart' }
  | { type: 'setTower'; tower: TowerType }
  | { type: 'placeTower'; tile: Point }
  | { type: 'upgradeTower' }
  | { type: 'sellTower' }
  | { type: 'setSpeed'; speed: 1 | 2 }
  | { type: 'selectTile'; tile: Point | null };
