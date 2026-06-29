import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleDollarSign, Pause, Play, RotateCcw, Shield, Swords, Zap } from 'lucide-react';
import { TowerDefenseGame } from './game/engine';
import { LEVELS, TOWERS } from './game/levels';
import type { GameSnapshot, TowerType } from './game/types';

const initialSnapshot: GameSnapshot = {
  phase: 'ready',
  gold: 0,
  lives: 0,
  wave: 1,
  totalWaves: 1,
  enemies: 0,
  score: 0,
  selectedTower: 'pulse',
  selectedTile: null,
  selectedPlacedTowerId: null,
  speed: 1,
  message: '',
};

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<TowerDefenseGame | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(performance.now());
  const [activeLevel, setActiveLevel] = useState(1);
  const [unlockedLevel, setUnlockedLevel] = useState(() => Number(localStorage.getItem('td-unlocked-level') ?? '1'));
  const [snapshot, setSnapshot] = useState<GameSnapshot>(initialSnapshot);

  const selectedPlacedTower = gameRef.current?.getSelectedTower() ?? null;
  const selectedLevel = useMemo(() => LEVELS[activeLevel - 1], [activeLevel]);

  useEffect(() => {
    const game = new TowerDefenseGame(
      activeLevel,
      setSnapshot,
      (won, levelId) => {
        if (won) {
          setUnlockedLevel((current) => {
            const next = Math.max(current, Math.min(LEVELS.length, levelId + 1));
            localStorage.setItem('td-unlocked-level', String(next));
            return next;
          });
        }
      },
    );
    gameRef.current = game;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const loop = (time: number) => {
      const dt = (time - lastTimeRef.current) / 1000;
      lastTimeRef.current = time;
      game.tick(dt);
      game.render(ctx);
      rafRef.current = requestAnimationFrame(loop);
    };

    lastTimeRef.current = performance.now();
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [activeLevel]);

  const command = (type: Parameters<TowerDefenseGame['dispatch']>[0]) => {
    gameRef.current?.dispatch(type);
  };

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const game = gameRef.current;
    if (!canvas || !game) return;
    const tile = game.screenToTile(canvas.getBoundingClientRect(), event.clientX, event.clientY);
    if (!tile) return;
    const cell = game.getCell(tile);
    if (cell === 'build' && !game.getSelectedTower()) {
      command({ type: 'placeTower', tile });
    } else if (cell === 'build') {
      command({ type: 'selectTile', tile });
    } else {
      command({ type: 'selectTile', tile });
    }
  };

  const chooseLevel = (levelId: number) => {
    if (levelId > unlockedLevel) return;
    setActiveLevel(levelId);
  };

  return (
    <main className="shell">
      <section className="topbar">
        <div>
          <p className="eyebrow">H5 Tower Defense</p>
          <h1>晶核守线</h1>
        </div>
        <div className="stats">
          <Stat icon={<CircleDollarSign size={18} />} label="金币" value={snapshot.gold} />
          <Stat icon={<Shield size={18} />} label="生命" value={snapshot.lives} />
          <Stat icon={<Swords size={18} />} label="波次" value={`${snapshot.wave}/${snapshot.totalWaves}`} />
          <Stat icon={<Zap size={18} />} label="分数" value={snapshot.score} />
        </div>
      </section>

      <section className="game-layout">
        <aside className="panel levels-panel">
          <div className="panel-heading">
            <h2>关卡</h2>
            <span>{selectedLevel.name}</span>
          </div>
          <div className="level-grid">
            {LEVELS.map((level) => (
              <button
                key={level.id}
                className={level.id === activeLevel ? 'level active' : 'level'}
                disabled={level.id > unlockedLevel}
                onClick={() => chooseLevel(level.id)}
                title={level.name}
              >
                {level.id}
              </button>
            ))}
          </div>
          <p className="message">{snapshot.message}</p>
          <div className="controls">
            {snapshot.phase === 'playing' ? (
              <button onClick={() => command({ type: 'pause' })}>
                <Pause size={17} />暂停
              </button>
            ) : (
              <button onClick={() => command({ type: snapshot.phase === 'paused' ? 'resume' : 'start' })}>
                <Play size={17} />{snapshot.phase === 'paused' ? '继续' : '开始'}
              </button>
            )}
            <button onClick={() => command({ type: 'restart' })}>
              <RotateCcw size={17} />重开
            </button>
          </div>
          <div className="speed-toggle" role="group" aria-label="速度">
            <button className={snapshot.speed === 1 ? 'active' : ''} onClick={() => command({ type: 'setSpeed', speed: 1 })}>
              1x
            </button>
            <button className={snapshot.speed === 2 ? 'active' : ''} onClick={() => command({ type: 'setSpeed', speed: 2 })}>
              2x
            </button>
          </div>
        </aside>

        <div className="canvas-wrap">
          <canvas
            ref={canvasRef}
            width={gameRef.current?.canvasSize.width ?? 896}
            height={gameRef.current?.canvasSize.height ?? 560}
            onClick={handleCanvasClick}
            aria-label="塔防游戏地图"
          />
          {(snapshot.phase === 'won' || snapshot.phase === 'lost') && (
            <div className="result">
              <h2>{snapshot.phase === 'won' ? '防守成功' : '基地失守'}</h2>
              <p>{snapshot.phase === 'won' ? '下一关已经解锁，可以继续推进。' : '调整塔的位置和升级节奏再来一局。'}</p>
              <button onClick={() => command({ type: 'restart' })}>再来一次</button>
            </div>
          )}
        </div>

        <aside className="panel shop-panel">
          <div className="panel-heading">
            <h2>防御塔</h2>
            <span>点击地图空地建造</span>
          </div>
          <div className="tower-list">
            {(Object.keys(TOWERS) as TowerType[]).map((towerId) => {
              const tower = TOWERS[towerId];
              return (
                <button
                  key={tower.id}
                  className={snapshot.selectedTower === tower.id ? 'tower-card active' : 'tower-card'}
                  onClick={() => command({ type: 'setTower', tower: tower.id })}
                >
                  <span className="tower-chip" style={{ background: tower.color }} />
                  <span>
                    <strong>{tower.name}</strong>
                    <small>{tower.description}</small>
                  </span>
                  <b>{tower.cost}</b>
                </button>
              );
            })}
          </div>
          <div className="tower-actions">
            <button disabled={!selectedPlacedTower || selectedPlacedTower.level >= 3} onClick={() => command({ type: 'upgradeTower' })}>
              升级
            </button>
            <button disabled={!selectedPlacedTower} onClick={() => command({ type: 'sellTower' })}>
              出售
            </button>
          </div>
          <div className="mini-help">
            <span>目标</span>
            <p>利用拐角集中火力，霜冻塔拖慢敌人，轰击塔清理密集波次。</p>
          </div>
        </aside>
      </section>
    </main>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="stat">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
