import { GRID_COLUMNS, GRID_ROWS, LEVELS, TOWERS } from './levels';
import type {
  Cell,
  GameCommand,
  GamePhase,
  GameSnapshot,
  LevelConfig,
  Point,
  TowerType,
  WaveConfig,
} from './types';

const TILE_SIZE = 56;
const CANVAS_WIDTH = GRID_COLUMNS * TILE_SIZE;
const CANVAS_HEIGHT = GRID_ROWS * TILE_SIZE;

type Enemy = {
  id: number;
  wave: WaveConfig;
  hp: number;
  maxHp: number;
  progress: number;
  speed: number;
  slowTimer: number;
  slowFactor: number;
  alive: boolean;
};

type Tower = {
  id: number;
  tile: Point;
  type: TowerType;
  level: number;
  cooldown: number;
};

type Projectile = {
  id: number;
  from: Point;
  to: Point;
  age: number;
  ttl: number;
  color: string;
};

type FloatingText = {
  text: string;
  position: Point;
  age: number;
  color: string;
};

export class TowerDefenseGame {
  readonly canvasSize = { width: CANVAS_WIDTH, height: CANVAS_HEIGHT };

  private level: LevelConfig;
  private cells: Cell[][];
  private pathPixels: Point[];
  private segmentLengths: number[];
  private pathLength = 0;
  private phase: GamePhase = 'ready';
  private enemies: Enemy[] = [];
  private towers: Tower[] = [];
  private projectiles: Projectile[] = [];
  private floatingTexts: FloatingText[] = [];
  private selectedTower: TowerType = 'pulse';
  private selectedTile: Point | null = null;
  private selectedPlacedTowerId: number | null = null;
  private gold = 0;
  private lives = 0;
  private waveIndex = 0;
  private spawnCount = 0;
  private spawnTimer = 0;
  private score = 0;
  private enemyId = 1;
  private towerId = 1;
  private projectileId = 1;
  private speed: 1 | 2 = 1;
  private message = '选择防御塔并点击地图空地建造。';
  private dirtySnapshot = true;
  private lastSnapshot: GameSnapshot | null = null;
  private onSnapshot: (snapshot: GameSnapshot) => void;
  private onComplete: (won: boolean, levelId: number) => void;

  constructor(
    levelId: number,
    onSnapshot: (snapshot: GameSnapshot) => void,
    onComplete: (won: boolean, levelId: number) => void,
  ) {
    this.onSnapshot = onSnapshot;
    this.onComplete = onComplete;
    this.level = LEVELS[levelId - 1] ?? LEVELS[0];
    this.cells = this.createCells(this.level);
    this.pathPixels = this.level.path.map((point) => this.tileCenter(point));
    this.segmentLengths = this.pathPixels.slice(1).map((point, index) => distance(point, this.pathPixels[index]));
    this.pathLength = this.segmentLengths.reduce((sum, length) => sum + length, 0);
    this.reset();
  }

  reset(levelId = this.level.id) {
    this.level = LEVELS[levelId - 1] ?? LEVELS[0];
    this.cells = this.createCells(this.level);
    this.pathPixels = this.level.path.map((point) => this.tileCenter(point));
    this.segmentLengths = this.pathPixels.slice(1).map((point, index) => distance(point, this.pathPixels[index]));
    this.pathLength = this.segmentLengths.reduce((sum, length) => sum + length, 0);
    this.phase = 'ready';
    this.enemies = [];
    this.towers = [];
    this.projectiles = [];
    this.floatingTexts = [];
    this.selectedTile = null;
    this.selectedPlacedTowerId = null;
    this.gold = this.level.startingGold;
    this.lives = this.level.lives;
    this.waveIndex = 0;
    this.spawnCount = 0;
    this.spawnTimer = 0;
    this.score = 0;
    this.enemyId = 1;
    this.towerId = 1;
    this.projectileId = 1;
    this.speed = 1;
    this.message = `第 ${this.level.id} 关：${this.level.name}`;
    this.emitSnapshot();
  }

  dispatch(command: GameCommand) {
    if (command.type === 'start' && this.phase === 'ready') {
      this.phase = 'playing';
      this.message = '敌人正在靠近。';
    }
    if (command.type === 'pause' && this.phase === 'playing') {
      this.phase = 'paused';
      this.message = '已暂停。';
    }
    if (command.type === 'resume' && this.phase === 'paused') {
      this.phase = 'playing';
      this.message = '继续防守。';
    }
    if (command.type === 'restart') {
      this.reset();
    }
    if (command.type === 'setTower') {
      this.selectedTower = command.tower;
      this.selectedPlacedTowerId = null;
      this.message = `${TOWERS[command.tower].name} 已选中。`;
    }
    if (command.type === 'setSpeed') {
      this.speed = command.speed;
      this.message = command.speed === 2 ? '二倍速运行。' : '正常速度运行。';
    }
    if (command.type === 'selectTile') {
      this.selectTile(command.tile);
    }
    if (command.type === 'placeTower') {
      this.placeTower(command.tile);
    }
    if (command.type === 'upgradeTower') {
      this.upgradeTower();
    }
    if (command.type === 'sellTower') {
      this.sellTower();
    }
    this.emitSnapshot();
  }

  tick(deltaSeconds: number) {
    if (this.phase !== 'playing') {
      this.emitSnapshot();
      return;
    }

    const dt = Math.min(deltaSeconds, 0.05) * this.speed;
    this.spawn(dt);
    this.updateEnemies(dt);
    this.updateTowers(dt);
    this.updateEffects(dt);
    this.checkEnd();
    this.emitSnapshot();
  }

  render(ctx: CanvasRenderingContext2D) {
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.drawBoard(ctx);
    this.drawPath(ctx);
    this.drawTowers(ctx);
    this.drawEnemies(ctx);
    this.drawEffects(ctx);
  }

  screenToTile(rect: DOMRect, clientX: number, clientY: number): Point | null {
    const scaleX = CANVAS_WIDTH / rect.width;
    const scaleY = CANVAS_HEIGHT / rect.height;
    const x = Math.floor((clientX - rect.left) * scaleX / TILE_SIZE);
    const y = Math.floor((clientY - rect.top) * scaleY / TILE_SIZE);
    if (x < 0 || y < 0 || x >= GRID_COLUMNS || y >= GRID_ROWS) return null;
    return { x, y };
  }

  getCell(tile: Point) {
    return this.cells[tile.y]?.[tile.x];
  }

  getSelectedTower() {
    return this.selectedPlacedTowerId
      ? this.towers.find((tower) => tower.id === this.selectedPlacedTowerId) ?? null
      : null;
  }

  getLevel() {
    return this.level;
  }

  private createCells(level: LevelConfig): Cell[][] {
    const cells: Cell[][] = Array.from({ length: GRID_ROWS }, () =>
      Array.from({ length: GRID_COLUMNS }, () => 'build' as Cell),
    );
    for (const point of level.blocked) {
      cells[point.y][point.x] = 'blocked';
    }
    const pathTiles = expandPath(level.path);
    for (const point of pathTiles) {
      cells[point.y][point.x] = 'path';
    }
    const start = level.path[0];
    const end = level.path[level.path.length - 1];
    cells[start.y][start.x] = 'start';
    cells[end.y][end.x] = 'end';
    return cells;
  }

  private selectTile(tile: Point | null) {
    this.selectedTile = tile;
    this.selectedPlacedTowerId = null;
    if (!tile) return;
    const tower = this.towers.find((candidate) => sameTile(candidate.tile, tile));
    if (tower) {
      this.selectedPlacedTowerId = tower.id;
      this.message = `${TOWERS[tower.type].name} Lv.${tower.level}`;
      return;
    }
    const cell = this.getCell(tile);
    if (cell === 'build') {
      this.message = `可建造：${TOWERS[this.selectedTower].name}`;
    } else if (cell === 'path' || cell === 'start' || cell === 'end') {
      this.message = '路径上不能建塔。';
    } else {
      this.message = '障碍格无法建塔。';
    }
  }

  private placeTower(tile: Point) {
    if (this.phase === 'won' || this.phase === 'lost') return;
    const existing = this.towers.find((tower) => sameTile(tower.tile, tile));
    if (existing) {
      this.selectTile(tile);
      return;
    }
    if (this.getCell(tile) !== 'build') {
      this.selectTile(tile);
      return;
    }
    const definition = TOWERS[this.selectedTower];
    if (this.gold < definition.cost) {
      this.message = `金币不足，需要 ${definition.cost}。`;
      return;
    }
    this.gold -= definition.cost;
    this.towers.push({
      id: this.towerId++,
      tile,
      type: this.selectedTower,
      level: 1,
      cooldown: 0.15,
    });
    this.selectTile(tile);
    this.floatingTexts.push({
      text: `-${definition.cost}`,
      position: this.tileCenter(tile),
      age: 0,
      color: '#ffd166',
    });
  }

  private upgradeTower() {
    const tower = this.getSelectedTower();
    if (!tower || tower.level >= 3) {
      this.message = tower ? '已达到最高等级。' : '请选择一个已建造的塔。';
      return;
    }
    const cost = this.upgradeCost(tower);
    if (this.gold < cost) {
      this.message = `升级需要 ${cost} 金币。`;
      return;
    }
    this.gold -= cost;
    tower.level += 1;
    this.message = `${TOWERS[tower.type].name} 升至 Lv.${tower.level}`;
    this.floatingTexts.push({
      text: '升级',
      position: this.tileCenter(tower.tile),
      age: 0,
      color: '#a7f3d0',
    });
  }

  private sellTower() {
    const tower = this.getSelectedTower();
    if (!tower) {
      this.message = '请选择一个已建造的塔。';
      return;
    }
    const index = this.towers.findIndex((candidate) => candidate.id === tower.id);
    const refund = Math.floor((TOWERS[tower.type].cost + (tower.level - 1) * this.upgradeCost(tower) * 0.65) * 0.62);
    this.towers.splice(index, 1);
    this.gold += refund;
    this.selectedPlacedTowerId = null;
    this.message = `已出售，返还 ${refund} 金币。`;
  }

  private upgradeCost(tower: Tower) {
    return Math.floor(TOWERS[tower.type].cost * (0.72 + tower.level * 0.42));
  }

  private spawn(dt: number) {
    if (this.waveIndex >= this.level.waves.length) return;
    const wave = this.level.waves[this.waveIndex];
    this.spawnTimer -= dt;
    while (this.spawnCount < wave.count && this.spawnTimer <= 0) {
      this.enemies.push({
        id: this.enemyId++,
        wave,
        hp: wave.hp,
        maxHp: wave.hp,
        progress: 0,
        speed: wave.speed,
        slowTimer: 0,
        slowFactor: 0,
        alive: true,
      });
      this.spawnCount += 1;
      this.spawnTimer += wave.interval;
    }
    if (this.spawnCount >= wave.count && this.enemies.length === 0) {
      this.waveIndex += 1;
      this.spawnCount = 0;
      this.spawnTimer = 1.4;
      if (this.waveIndex < this.level.waves.length) {
        this.gold += 18 + this.level.id * 2;
        this.message = `第 ${this.waveIndex + 1} 波即将到来。`;
      }
    }
  }

  private updateEnemies(dt: number) {
    for (const enemy of this.enemies) {
      if (enemy.slowTimer > 0) enemy.slowTimer -= dt;
      const slow = enemy.slowTimer > 0 ? enemy.slowFactor : 0;
      enemy.progress += enemy.speed * (1 - slow) * TILE_SIZE * dt;
      if (enemy.progress >= this.pathLength) {
        enemy.alive = false;
        this.lives -= 1;
        this.message = `有敌人突破防线，生命 ${Math.max(0, this.lives)}。`;
      }
    }
    this.enemies = this.enemies.filter((enemy) => enemy.alive);
  }

  private updateTowers(dt: number) {
    for (const tower of this.towers) {
      tower.cooldown -= dt;
      if (tower.cooldown > 0) continue;

      const definition = TOWERS[tower.type];
      const levelScale = 1 + (tower.level - 1) * 0.38;
      const range = definition.range * TILE_SIZE * (1 + (tower.level - 1) * 0.09);
      const origin = this.tileCenter(tower.tile);
      const target = this.enemies
        .map((enemy) => ({ enemy, position: this.enemyPosition(enemy) }))
        .filter(({ position }) => distance(origin, position) <= range)
        .sort((a, b) => b.enemy.progress - a.enemy.progress)[0];

      if (!target) continue;

      const damage = Math.max(1, definition.damage * levelScale - (target.enemy.wave.armor ?? 0));
      this.damageEnemy(target.enemy, damage, tower);
      if (definition.splash > 0) {
        const splashRadius = definition.splash * TILE_SIZE * (1 + (tower.level - 1) * 0.08);
        for (const enemy of this.enemies) {
          if (enemy.id === target.enemy.id) continue;
          if (distance(this.enemyPosition(enemy), target.position) <= splashRadius) {
            this.damageEnemy(enemy, damage * 0.55, tower);
          }
        }
      }
      if (definition.slow > 0) {
        target.enemy.slowTimer = 1.5 + tower.level * 0.2;
        target.enemy.slowFactor = Math.min(0.65, definition.slow + tower.level * 0.06);
      }
      this.projectiles.push({
        id: this.projectileId++,
        from: origin,
        to: target.position,
        age: 0,
        ttl: 0.16,
        color: definition.color,
      });
      tower.cooldown = definition.fireRate / (1 + (tower.level - 1) * 0.22);
    }
    const defeated = this.enemies.filter((enemy) => enemy.hp <= 0);
    for (const enemy of defeated) {
      enemy.alive = false;
      this.gold += enemy.wave.reward;
      this.score += enemy.wave.reward * 10 + this.level.id * 5;
      this.floatingTexts.push({
        text: `+${enemy.wave.reward}`,
        position: this.enemyPosition(enemy),
        age: 0,
        color: '#fef08a',
      });
    }
    this.enemies = this.enemies.filter((enemy) => enemy.alive);
  }

  private damageEnemy(enemy: Enemy, damage: number, tower: Tower) {
    enemy.hp -= damage;
    if (tower.type === 'cannon') {
      this.floatingTexts.push({
        text: Math.round(damage).toString(),
        position: this.enemyPosition(enemy),
        age: 0,
        color: '#fed7aa',
      });
    }
  }

  private updateEffects(dt: number) {
    for (const projectile of this.projectiles) projectile.age += dt;
    this.projectiles = this.projectiles.filter((projectile) => projectile.age < projectile.ttl);
    for (const text of this.floatingTexts) text.age += dt;
    this.floatingTexts = this.floatingTexts.filter((text) => text.age < 0.8);
  }

  private checkEnd() {
    if (this.lives <= 0) {
      this.phase = 'lost';
      this.message = '基地失守，重新部署试试。';
      this.onComplete(false, this.level.id);
      return;
    }
    if (this.waveIndex >= this.level.waves.length && this.enemies.length === 0) {
      this.phase = 'won';
      this.message = '防守成功，下一关已解锁。';
      this.onComplete(true, this.level.id);
    }
  }

  private drawBoard(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = this.level.theme.ground;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    for (let y = 0; y < GRID_ROWS; y += 1) {
      for (let x = 0; x < GRID_COLUMNS; x += 1) {
        const cell = this.cells[y][x];
        if (cell === 'blocked') {
          ctx.fillStyle = this.level.theme.blocked;
          roundedRect(ctx, x * TILE_SIZE + 8, y * TILE_SIZE + 8, TILE_SIZE - 16, TILE_SIZE - 16, 8);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.07)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }

    if (this.selectedTile) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(
        this.selectedTile.x * TILE_SIZE + 3,
        this.selectedTile.y * TILE_SIZE + 3,
        TILE_SIZE - 6,
        TILE_SIZE - 6,
      );
    }
  }

  private drawPath(ctx: CanvasRenderingContext2D) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = this.level.theme.path;
    ctx.lineWidth = TILE_SIZE * 0.72;
    ctx.beginPath();
    this.pathPixels.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 3;
    ctx.stroke();

    const start = this.pathPixels[0];
    const end = this.pathPixels[this.pathPixels.length - 1];
    ctx.fillStyle = this.level.theme.start;
    circle(ctx, start.x, start.y, 15);
    ctx.fill();
    ctx.fillStyle = this.level.theme.end;
    circle(ctx, end.x, end.y, 17);
    ctx.fill();
  }

  private drawTowers(ctx: CanvasRenderingContext2D) {
    for (const tower of this.towers) {
      const definition = TOWERS[tower.type];
      const center = this.tileCenter(tower.tile);
      if (tower.id === this.selectedPlacedTowerId) {
        ctx.strokeStyle = `${definition.color}55`;
        ctx.lineWidth = 2;
        circle(ctx, center.x, center.y, definition.range * TILE_SIZE * (1 + (tower.level - 1) * 0.09));
        ctx.stroke();
      }
      ctx.fillStyle = '#111827';
      circle(ctx, center.x, center.y, 20);
      ctx.fill();
      ctx.fillStyle = definition.color;
      circle(ctx, center.x, center.y, 14 + tower.level * 2);
      ctx.fill();
      ctx.fillStyle = '#0b1220';
      ctx.font = '700 13px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(tower.level), center.x, center.y + 1);
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D) {
    for (const enemy of this.enemies) {
      const position = this.enemyPosition(enemy);
      const radius = 12 + Math.min(7, enemy.maxHp / 65);
      ctx.fillStyle = enemy.slowTimer > 0 ? '#bff7ff' : enemy.wave.color;
      circle(ctx, position.x, position.y, radius);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.36)';
      ctx.lineWidth = 3;
      ctx.stroke();
      const width = 34;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      roundedRect(ctx, position.x - width / 2, position.y - radius - 10, width, 5, 3);
      ctx.fill();
      ctx.fillStyle = '#7ddc8b';
      roundedRect(ctx, position.x - width / 2, position.y - radius - 10, width * Math.max(0, enemy.hp / enemy.maxHp), 5, 3);
      ctx.fill();
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D) {
    for (const projectile of this.projectiles) {
      const alpha = 1 - projectile.age / projectile.ttl;
      ctx.strokeStyle = hexToRgba(projectile.color, alpha);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(projectile.from.x, projectile.from.y);
      ctx.lineTo(projectile.to.x, projectile.to.y);
      ctx.stroke();
    }
    for (const text of this.floatingTexts) {
      const alpha = 1 - text.age / 0.8;
      ctx.fillStyle = hexToRgba(text.color, alpha);
      ctx.font = '700 15px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(text.text, text.position.x, text.position.y - text.age * 34);
    }
  }

  private enemyPosition(enemy: Enemy): Point {
    let remaining = enemy.progress;
    for (let index = 0; index < this.segmentLengths.length; index += 1) {
      const length = this.segmentLengths[index];
      if (remaining <= length) {
        const start = this.pathPixels[index];
        const end = this.pathPixels[index + 1];
        const t = length === 0 ? 0 : remaining / length;
        return {
          x: start.x + (end.x - start.x) * t,
          y: start.y + (end.y - start.y) * t,
        };
      }
      remaining -= length;
    }
    return this.pathPixels[this.pathPixels.length - 1];
  }

  private tileCenter(tile: Point): Point {
    return { x: tile.x * TILE_SIZE + TILE_SIZE / 2, y: tile.y * TILE_SIZE + TILE_SIZE / 2 };
  }

  private emitSnapshot() {
    const snapshot: GameSnapshot = {
      phase: this.phase,
      gold: this.gold,
      lives: this.lives,
      wave: Math.min(this.waveIndex + 1, this.level.waves.length),
      totalWaves: this.level.waves.length,
      enemies: this.enemies.length,
      score: this.score,
      selectedTower: this.selectedTower,
      selectedTile: this.selectedTile,
      selectedPlacedTowerId: this.selectedPlacedTowerId,
      speed: this.speed,
      message: this.message,
    };
    if (this.dirtySnapshot || JSON.stringify(snapshot) !== JSON.stringify(this.lastSnapshot)) {
      this.dirtySnapshot = false;
      this.lastSnapshot = snapshot;
      this.onSnapshot(snapshot);
    }
  }
}

const expandPath = (points: Point[]) => {
  const tiles: Point[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    const dx = Math.sign(end.x - start.x);
    const dy = Math.sign(end.y - start.y);
    let current = { ...start };
    tiles.push({ ...current });
    while (!sameTile(current, end)) {
      current = { x: current.x + dx, y: current.y + dy };
      tiles.push({ ...current });
    }
  }
  return tiles;
};

const sameTile = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const circle = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) => {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
};

const roundedRect = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) => {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
};

const hexToRgba = (hex: string, alpha: number) => {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((char) => char + char).join('') : value;
  const number = Number.parseInt(full, 16);
  const red = (number >> 16) & 255;
  const green = (number >> 8) & 255;
  const blue = number & 255;
  return `rgba(${red},${green},${blue},${Math.max(0, Math.min(1, alpha))})`;
};
