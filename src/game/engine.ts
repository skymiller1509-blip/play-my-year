// Play My Year — Phaser 3 game engine (pure Phaser, no React imports).
// Consumes GeneratedYear objects only. Layouts are built by the pure,
// deterministic buildLevelLayout() below; the scene renders them.

import Phaser from "phaser";
import {
  mulberry32,
  seedFromSlug,
  type GeneratedYear,
  type Terrain,
} from "../lib/year";
import {
  startAudio,
  startMusic,
  startBossMusic,
  stopMusic,
  sfxJump,
  sfxPowerup,
  sfxCollect,
  sfxHit,
  sfxLevelComplete,
  sfxBossAppear,
  sfxBossDefeated,
} from "../lib/sfx";

const FONT = '"Press Start 2P", monospace';
const WORLD_W = 2400;
const WORLD_H = 540;
const VIEW_W = 800;
const VIEW_H = 540;
const GRAVITY_Y = 1400;
const BASE_SPEED = 230;
const BASE_JUMP = -540;

export interface PlatformDef {
  x: number;
  y: number;
  w: number;
}

export interface EnemyDef {
  x: number;
  y: number;
  type: "walker" | "flyer" | "jumper";
  name: string;
}

export interface LevelLayout {
  platforms: PlatformDef[];
  enemies: EnemyDef[];
  powerup: { x: number; y: number; name: string; effect: string };
  collectible: { x: number; y: number; name: string };
  goalX: number;
  spawn: { x: number; y: number };
  boss?: { x: number; y: number; name: string; hp: number };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function hexToNum(hex: string): number {
  return parseInt(hex.slice(1), 16);
}

/** Body.allowGravity is typed readonly in Phaser 3.90; set it via a cast. */
function setNoGravity(s: Phaser.Physics.Arcade.Sprite): void {
  (s.body as unknown as { allowGravity: boolean }).allowGravity = false;
}

/**
 * Pure, deterministic level layout. Same (year, levelIndex, seed) always
 * returns the identical layout. Platforms form one chain from x=0 to
 * x=2400: every horizontal gap is 50-160px and every rise is at most
 * 100px, so every gap is jumpable. Power-up, collectible and goal all
 * sit on platforms. Level 12 (index 11) also carries the boss spawn.
 */
export function buildLevelLayout(
  year: GeneratedYear,
  levelIndex: number,
  seed: number,
): LevelLayout {
  const level = year.levels[levelIndex];
  const rand = mulberry32((seed ^ Math.imul(levelIndex + 1, 2654435761)) >>> 0);

  // --- platform chain ---
  const platforms: PlatformDef[] = [{ x: 0, y: 460, w: 280 }];
  let x = 280;
  let y = 460;
  while (x < 1950) {
    const gap = 50 + Math.floor(rand() * 110); // 50..159 (<= 170)
    const w = 130 + Math.floor(rand() * 130); // 130..259
    const dy = Math.floor(rand() * 181) - 100; // -100..+80 (rise <= 100)
    y = clamp(y + dy, 300, 480);
    x += gap;
    platforms.push({ x, y, w });
    x += w;
  }
  // Final goal platform: runs to the right edge of the world.
  const last = platforms[platforms.length - 1];
  const lastEnd = last.x + last.w;
  const finalX = lastEnd + 60;
  if (WORLD_W - finalX < 180) {
    // Not enough room for a separate platform: extend the last one.
    last.w = WORLD_W - last.x;
  } else {
    platforms.push({
      x: finalX,
      y: clamp(last.y + Math.floor(rand() * 61) - 30, 320, 470),
      w: WORLD_W - finalX,
    });
  }
  const goalPlat = platforms[platforms.length - 1];
  const goalX = goalPlat.x + goalPlat.w / 2;

  // --- pick distinct middle platforms for actors ---
  const middle = platforms.slice(1, -1);
  const shuffled = [...middle].sort(() => rand() - 0.5);
  let pick = 0;
  const nextPlat = (): PlatformDef => {
    const p = shuffled[pick % shuffled.length];
    pick += 1;
    return p;
  };

  const enemies: EnemyDef[] = level.enemies.map((e) => {
    const p = nextPlat();
    return {
      x: Math.round(p.x + 20 + rand() * Math.max(20, p.w - 60)),
      y: p.y - 18,
      type: e.type,
      name: e.name,
    };
  });

  const powerPlat = nextPlat();
  const powerup = {
    x: Math.round(powerPlat.x + powerPlat.w / 2),
    y: powerPlat.y - 30,
    name: level.powerup.name,
    effect: level.powerup.effect,
  };

  const collPlat = nextPlat();
  const collectible = {
    x: Math.round(collPlat.x + collPlat.w / 2),
    y: collPlat.y - 30,
    name: level.collectible,
  };

  const layout: LevelLayout = {
    platforms,
    enemies,
    powerup,
    collectible,
    goalX,
    spawn: { x: 60, y: 460 - 40 },
  };

  if (levelIndex === 11) {
    layout.boss = {
      x: Math.round(goalX - 60),
      y: goalPlat.y - 50,
      name: year.boss.name,
      hp: year.boss.hp,
    };
  }
  return layout;
}

// --- terrain looks ---

const TERRAIN_BG: Record<Terrain, number> = {
  city: 0x1a1a3a,
  forest: 0x0e3b1e,
  ice: 0xbfe3f0,
  desert: 0xf2c14e,
  space: 0x050514,
  ocean: 0x0a4a6b,
  office: 0x2a2a33,
  night: 0x0b0b26,
};

const TERRAIN_FG: Record<Terrain, number> = {
  city: 0x2de2e6,
  forest: 0x7cff4f,
  ice: 0xffffff,
  desert: 0xff8c42,
  space: 0xffd319,
  ocean: 0x2de2e6,
  office: 0xffd319,
  night: 0xff3ea5,
};

export interface YearGameOptions {
  parent: HTMLElement;
  year: GeneratedYear;
  slug: string;
  ownerName: string;
  onComplete: (result: { timeMs: number; score: number }) => void;
  onExit: () => void;
}

interface EnemyObj {
  sprite: Phaser.Physics.Arcade.Sprite;
  label: Phaser.GameObjects.Text;
  type: "walker" | "flyer" | "jumper";
  minX: number;
  maxX: number;
  baseX: number;
  baseY: number;
  dir: number;
  speed: number;
  hopAt: number;
  t: number;
  mini: boolean;
  alive: boolean;
}

interface BossObj {
  sprite: Phaser.Physics.Arcade.Sprite;
  label: Phaser.GameObjects.Text;
  hp: number;
  maxHp: number;
  barBg: Phaser.GameObjects.Rectangle;
  bar: Phaser.GameObjects.Rectangle;
  invulnUntil: number;
  nextAttackAt: number;
  chargingUntil: number;
  splitDone: boolean;
}

type Phase = "title" | "play" | "paused" | "level-done" | "game-over" | "complete";

export class YearGame extends Phaser.Game {
  year: GeneratedYear;
  slug: string;
  ownerName: string;
  onComplete: (result: { timeMs: number; score: number }) => void;
  onExit: () => void;
  moveDir: -1 | 0 | 1 = 0;
  jumpQueued = false;
  jumpHeld = false;

  constructor(opts: YearGameOptions) {
    super({
      type: Phaser.AUTO,
      parent: opts.parent,
      width: VIEW_W,
      height: VIEW_H,
      backgroundColor: "#0b0820",
      physics: {
        default: "arcade",
        arcade: { gravity: { x: 0, y: GRAVITY_Y }, debug: false },
      },
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene: [YearScene],
    });
    this.year = opts.year;
    this.slug = opts.slug;
    this.ownerName = opts.ownerName;
    this.onComplete = opts.onComplete;
    this.onExit = opts.onExit;
  }

  private sceneRef(): YearScene | null {
    const s = this.scene.getScene("YearScene");
    return s instanceof YearScene ? s : null;
  }

  setMove(dir: -1 | 0 | 1): void {
    this.moveDir = dir;
  }

  setJump(down: boolean): void {
    this.jumpHeld = down;
    if (down) this.jumpQueued = true;
  }

  pauseGame(): void {
    this.sceneRef()?.pauseGame();
  }

  resumeGame(): void {
    this.sceneRef()?.resumeGame();
  }
}

class YearScene extends Phaser.Scene {
  private g!: YearGame;
  private seed = 0;
  private levelIndex = 0;
  private layout: LevelLayout | null = null;
  private phase: Phase = "title";
  private phaseBeforePause: Phase = "play";

  private score = 0;
  private scoreAtLevelStart = 0;
  private lives = 3;
  private totalTimeMs = 0;
  private completed = false;

  private player!: Phaser.Physics.Arcade.Sprite;
  private playerSpeed = BASE_SPEED;
  private jumpVel = BASE_JUMP;
  private jumps = 0;
  private jumpsUsed = 0;
  private invulnUntil = 0;
  private shield = false;
  private scoreMult = 1;
  private powerupTaken = false;

  private enemies: EnemyObj[] = [];
  private boss: BossObj | null = null;
  private projectiles: Phaser.Physics.Arcade.Sprite[] = [];
  private powerupSprite: Phaser.Physics.Arcade.Sprite | null = null;
  private collectSprite: Phaser.Physics.Arcade.Sprite | null = null;

  private platforms: Phaser.Physics.Arcade.StaticGroup | null = null;
  private colliders: Phaser.Physics.Arcade.Collider[] = [];
  private pendingTimers: Phaser.Time.TimerEvent[] = [];
  private disposables: Phaser.GameObjects.GameObject[] = [];
  private decor: Phaser.GameObjects.Graphics | null = null;
  private titleCard: Phaser.GameObjects.Container | null = null;
  private overlay: Phaser.GameObjects.Container | null = null;
  private banner: Phaser.GameObjects.Text | null = null;
  private countdownText: Phaser.GameObjects.Text | null = null;

  private scoreText!: Phaser.GameObjects.Text;
  private timeText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private shieldText!: Phaser.GameObjects.Text;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyW!: Phaser.Input.Keyboard.Key;
  private hudTimer = 0;

  constructor() {
    super("YearScene");
  }

  // ---------- setup ----------

  create(): void {
    this.g = this.game as YearGame;
    this.seed = seedFromSlug(this.g.slug);
    this.physics.world.setBounds(0, 0, WORLD_W, 600);
    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
    this.makeTextures();
    this.makeHud();

    const kb = this.input.keyboard;
    if (kb) {
      this.cursors = kb.createCursorKeys();
      this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
      this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
      kb.on("keydown-P", () => this.togglePause());
      kb.on("keydown-ESC", () => this.togglePause());
      kb.on("keydown", () => {
        void startAudio();
      });
    }
    this.input.on("pointerdown", () => {
      void startAudio();
    });

    this.startLevel(0);
  }

  private makeTextures(): void {
    if (this.textures.exists("player")) return;
    const palette = this.g.year.theme.palette;
    const playerCol = hexToNum(palette[0]);
    const g = this.make.graphics(undefined, false);

    // player 24x32
    g.fillStyle(playerCol, 1);
    g.fillRect(4, 6, 16, 20); // body
    g.fillStyle(0xffe0bd, 1);
    g.fillRect(5, 0, 14, 8); // face
    g.fillStyle(0x111111, 1);
    g.fillRect(8, 3, 3, 3);
    g.fillRect(14, 3, 3, 3); // eyes
    g.fillStyle(0x222222, 1);
    g.fillRect(4, 26, 7, 6);
    g.fillRect(13, 26, 7, 6); // feet
    g.generateTexture("player", 24, 32);

    // enemies 28x26
    const enemyCols: Record<string, number> = {
      walker: 0xff4757,
      flyer: 0xa55eea,
      jumper: 0xff8c42,
    };
    for (const [type, col] of Object.entries(enemyCols)) {
      g.clear();
      g.fillStyle(col, 1);
      g.fillRect(2, 4, 24, 18);
      g.fillStyle(0xffffff, 1);
      g.fillRect(7, 9, 4, 4);
      g.fillRect(17, 9, 4, 4);
      g.fillStyle(0x111111, 1);
      g.fillRect(8, 10, 2, 2);
      g.fillRect(18, 10, 2, 2);
      if (type === "flyer") {
        g.fillStyle(0xffffff, 1);
        g.fillRect(0, 0, 8, 5);
        g.fillRect(20, 0, 8, 5);
      }
      if (type === "jumper") {
        g.fillStyle(0x888888, 1);
        g.fillRect(4, 22, 20, 4);
      }
      g.generateTexture(`enemy-${type}`, 28, 26);
    }

    // boss 72x72
    g.clear();
    g.fillStyle(0x8b0000, 1);
    g.fillRect(4, 4, 64, 64);
    g.fillStyle(0xff3ea5, 1);
    g.fillRect(8, 8, 12, 12);
    g.fillRect(52, 8, 12, 12);
    g.fillStyle(0xffffff, 1);
    g.fillRect(14, 40, 8, 8);
    g.fillRect(26, 40, 8, 8);
    g.fillRect(38, 40, 8, 8);
    g.fillRect(50, 40, 8, 8);
    g.generateTexture("boss", 72, 72);

    // mini boss 22x22
    g.clear();
    g.fillStyle(0x8b0000, 1);
    g.fillRect(1, 1, 20, 20);
    g.fillStyle(0xff3ea5, 1);
    g.fillRect(4, 4, 4, 4);
    g.fillRect(14, 4, 4, 4);
    g.generateTexture("boss-mini", 22, 22);

    // power-up star 24x24
    g.clear();
    g.fillStyle(0xffd319, 1);
    g.fillRect(10, 0, 4, 24);
    g.fillRect(0, 10, 24, 4);
    g.fillRect(4, 4, 16, 16);
    g.generateTexture("powerup", 24, 24);

    // collectible gem 20x20
    g.clear();
    g.fillStyle(0x2de2e6, 1);
    g.fillRect(6, 0, 8, 20);
    g.fillRect(0, 6, 20, 8);
    g.generateTexture("collect", 20, 20);

    // flag 16x40
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.fillRect(2, 0, 3, 40);
    g.fillStyle(0x7cff4f, 1);
    g.fillRect(5, 0, 11, 10);
    g.generateTexture("flag", 16, 40);

    // platform block 32x16 (tinted per level)
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.fillRect(0, 0, 32, 16);
    g.fillRect(0, 0, 32, 4);
    g.generateTexture("block", 32, 16);

    // particle dot 8x8
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.fillCircle(4, 4, 4);
    g.generateTexture("dot", 8, 8);

    // projectile 12x12
    g.clear();
    g.fillStyle(0xff3ea5, 1);
    g.fillCircle(6, 6, 6);
    g.generateTexture("projectile", 12, 12);

    g.destroy();
  }

  private makeHud(): void {
    const style: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: FONT,
      fontSize: "11px",
      color: "#ffffff",
    };
    this.scoreText = this.add.text(10, 10, "SCORE 0", style).setScrollFactor(0).setStroke("#000000", 4);
    this.timeText = this.add.text(VIEW_W / 2, 10, "0:00", style).setOrigin(0.5, 0).setScrollFactor(0).setStroke("#000000", 4);
    this.livesText = this.add.text(VIEW_W - 10, 10, "♥♥♥", style).setOrigin(1, 0).setScrollFactor(0).setStroke("#000000", 4);
    this.levelText = this.add.text(10, 30, "LEVEL 1/12", {
      fontFamily: FONT,
      fontSize: "9px",
      color: "#ffd319",
    }).setScrollFactor(0).setStroke("#000000", 4);
    this.shieldText = this.add.text(VIEW_W - 10, 30, "", {
      fontFamily: FONT,
      fontSize: "9px",
      color: "#2de2e6",
    }).setOrigin(1, 0).setScrollFactor(0).setStroke("#000000", 4);
    this.updateHud();
  }

  private updateHud(): void {
    this.scoreText.setText(`SCORE ${this.score}`);
    const totalS = Math.floor(this.totalTimeMs / 1000);
    this.timeText.setText(`${Math.floor(totalS / 60)}:${String(totalS % 60).padStart(2, "0")}`);
    this.livesText.setText("♥".repeat(Math.max(0, this.lives)) + "♡".repeat(Math.max(0, 3 - this.lives)));
    this.levelText.setText(`LEVEL ${this.levelIndex + 1}/12`);
    this.shieldText.setText(this.shield ? "SHIELD" : this.scoreMult > 1 ? "2X SCORE" : "");
  }

  // ---------- level lifecycle ----------

  /** Scene-level delayed call tracked so a level restart can cancel it. */
  private delay(ms: number, cb: () => void): void {
    this.pendingTimers.push(this.time.delayedCall(ms, cb));
  }

  private clearLevel(): void {
    for (const t of this.pendingTimers) this.time.removeEvent(t);
    this.pendingTimers = [];
    for (const c of this.colliders) c.destroy();
    this.colliders = [];
    if (this.platforms) {
      this.platforms.destroy(true);
      this.platforms = null;
    }
    for (const d of this.disposables) d.destroy();
    this.disposables = [];
    this.enemies = [];
    this.projectiles = [];
    this.boss = null;
    this.powerupSprite = null;
    this.collectSprite = null;
    if (this.decor) {
      this.decor.destroy();
      this.decor = null;
    }
    if (this.titleCard) {
      this.titleCard.destroy();
      this.titleCard = null;
    }
    this.destroyOverlay();
    if (this.banner) {
      this.banner.destroy();
      this.banner = null;
    }
    if (this.countdownText) {
      this.countdownText.destroy();
      this.countdownText = null;
    }
  }

  private startLevel(index: number): void {
    this.levelIndex = index;
    this.scoreAtLevelStart = this.score;
    this.clearLevel();
    const level = this.g.year.levels[index];
    this.layout = buildLevelLayout(this.g.year, index, this.seed);
    const palette = this.g.year.theme.palette;
    const platCol = hexToNum(palette[1]);
    const accentCol = hexToNum(palette[2]);

    this.cameras.main.setBackgroundColor(TERRAIN_BG[level.terrain]);
    this.drawDecor(level.terrain, accentCol);

    // platforms
    const platforms = this.physics.add.staticGroup();
    this.platforms = platforms;
    for (const p of this.layout.platforms) {
      const img = platforms.create(p.x + p.w / 2, p.y + 10, "block") as Phaser.Physics.Arcade.Image;
      img.setDisplaySize(p.w, 20);
      img.setTint(platCol);
      img.refreshBody();
    }

    // player
    this.player = this.physics.add.sprite(this.layout.spawn.x, this.layout.spawn.y, "player");
    this.player.setCollideWorldBounds(true);
    this.player.setDepth(5);
    this.playerSpeed = BASE_SPEED;
    this.jumpVel = BASE_JUMP;
    this.jumps = 0;
    this.jumpsUsed = 0;
    this.shield = false;
    this.scoreMult = 1;
    this.powerupTaken = false;
    this.invulnUntil = 0;
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.disposables.push(this.player);

    this.colliders.push(this.physics.add.collider(this.player, platforms));

    // enemies
    const difficulty = level.difficulty;
    for (const e of this.layout.enemies) {
      this.spawnEnemy(e.x, e.y, e.type, e.name, difficulty, false);
    }

    // power-up + collectible
    const pu = this.layout.powerup;
    this.powerupSprite = this.physics.add.sprite(pu.x, pu.y, "powerup");
    this.powerupSprite.setImmovable(true);
    setNoGravity(this.powerupSprite);
    this.powerupSprite.setDepth(4);
    this.disposables.push(this.powerupSprite);
    this.colliders.push(
      this.physics.add.overlap(this.player, this.powerupSprite, () => this.takePowerup()),
    );

    const co = this.layout.collectible;
    this.collectSprite = this.physics.add.sprite(co.x, co.y, "collect");
    this.collectSprite.setImmovable(true);
    setNoGravity(this.collectSprite);
    this.collectSprite.setDepth(4);
    this.disposables.push(this.collectSprite);
    this.colliders.push(
      this.physics.add.overlap(this.player, this.collectSprite, () => this.takeCollectible()),
    );

    // goal flag (normal levels only)
    if (index < 11) {
      const goalPlat = this.layout.platforms[this.layout.platforms.length - 1];
      const flag = this.physics.add.sprite(this.layout.goalX, goalPlat.y - 20, "flag");
      flag.setImmovable(true);
      setNoGravity(flag);
      flag.setDepth(4);
      this.disposables.push(flag);
      this.colliders.push(
        this.physics.add.overlap(this.player, flag, () => this.levelComplete()),
      );
    }

    // boss (level 12)
    if (index === 11 && this.layout.boss) {
      this.spawnBoss(this.layout.boss);
    }

    this.updateHud();
    this.phase = "title";
    this.physics.world.pause();
    this.showTitleCard(level);
  }

  private spawnEnemy(
    x: number,
    y: number,
    type: "walker" | "flyer" | "jumper",
    name: string,
    difficulty: number,
    mini: boolean,
  ): void {
    const tex = mini ? "boss-mini" : `enemy-${type}`;
    const sprite = this.physics.add.sprite(x, y, tex);
    sprite.setDepth(4);
    if (type === "flyer") {
      setNoGravity(sprite);
    }
    const label = this.add.text(x, y - 26, mini ? "MINI BOSS" : name.toUpperCase(), {
      fontFamily: FONT,
      fontSize: "8px",
      color: "#ffffff",
    }).setOrigin(0.5).setStroke("#000000", 3);
    label.setDepth(4);
    this.disposables.push(sprite, label);
    this.colliders.push(this.physics.add.collider(sprite, this.platforms!));
    this.colliders.push(
      this.physics.add.collider(this.player, sprite, () => this.hitEnemy(sprite)),
    );
    const speed = 50 + difficulty * 12 + (mini ? 30 : 0);
    this.enemies.push({
      sprite,
      label,
      type,
      minX: x - 90,
      maxX: x + 90,
      baseX: x,
      baseY: y,
      dir: 1,
      speed,
      hopAt: 0,
      t: Math.random() * 10,
      mini,
      alive: true,
    });
  }

  private spawnBoss(b: { x: number; y: number; name: string; hp: number }): void {
    const sprite = this.physics.add.sprite(b.x, b.y, "boss");
    sprite.setDepth(5);
    sprite.setCollideWorldBounds(true);
    const label = this.add.text(b.x, b.y - 52, b.name, {
      fontFamily: FONT,
      fontSize: "10px",
      color: "#ff3ea5",
    }).setOrigin(0.5).setStroke("#000000", 4);
    label.setDepth(5);
    const barBg = this.add.rectangle(b.x, b.y - 40, 80, 8, 0x330000).setDepth(5);
    const bar = this.add.rectangle(b.x, b.y - 40, 80, 8, 0xff3ea5).setDepth(5);
    this.disposables.push(sprite, label, barBg, bar);
    this.colliders.push(this.physics.add.collider(sprite, this.platforms!));
    this.colliders.push(
      this.physics.add.collider(this.player, sprite, () => this.hitBoss()),
    );
    this.boss = {
      sprite,
      label,
      hp: b.hp,
      maxHp: b.hp,
      barBg,
      bar,
      invulnUntil: 0,
      nextAttackAt: this.time.now + 2000,
      chargingUntil: 0,
      splitDone: false,
    };
    // taunt bubble
    const taunt = this.add.text(b.x, b.y - 110, `"${this.g.year.boss.taunt}"`, {
      fontFamily: FONT,
      fontSize: "9px",
      color: "#000000",
      backgroundColor: "#ffffff",
      padding: { x: 8, y: 8 },
      wordWrap: { width: 260 },
      align: "center",
    }).setOrigin(0.5).setDepth(6);
    this.disposables.push(taunt);
    this.time.delayedCall(2600, () => taunt.destroy());
  }

  private drawDecor(terrain: Terrain, accent: number): void {
    const g = this.add.graphics();
    g.setDepth(-1);
    const fg = TERRAIN_FG[terrain];
    if (terrain === "city") {
      for (let i = 0; i < 10; i++) {
        const bx = i * 250 + 20;
        const bh = 120 + ((i * 53) % 140);
        g.fillStyle(0x111133, 1);
        g.fillRect(bx, WORLD_H - bh, 150, bh);
        g.fillStyle(0xffd319, 0.9);
        for (let w = 0; w < 4; w++) {
          g.fillRect(bx + 18 + w * 32, WORLD_H - bh + 24, 12, 14);
          g.fillRect(bx + 18 + w * 32, WORLD_H - bh + 70, 12, 14);
        }
      }
    } else if (terrain === "forest") {
      for (let i = 0; i < 14; i++) {
        const tx = i * 180 + 40;
        g.fillStyle(0x5a3a1a, 1);
        g.fillRect(tx, 380, 16, 100);
        g.fillStyle(0x1d7a33, 1);
        g.fillCircle(tx + 8, 350, 42);
        g.fillCircle(tx + 8, 310, 30);
      }
    } else if (terrain === "ice") {
      g.fillStyle(0xffffff, 0.8);
      for (let i = 0; i < 40; i++) {
        g.fillCircle((i * 173) % WORLD_W, (i * 97) % 300, 3);
      }
      g.fillStyle(0x9fd8ef, 1);
      for (let i = 0; i < 6; i++) g.fillTriangle(i * 420, 480, i * 420 + 90, 300, i * 420 + 180, 480);
    } else if (terrain === "desert") {
      g.fillStyle(0xffd319, 1);
      g.fillCircle(2100, 90, 46);
      g.fillStyle(0xe8a93d, 1);
      for (let i = 0; i < 8; i++) g.fillEllipse(i * 320, 500, 340, 60);
    } else if (terrain === "space") {
      g.fillStyle(0xffffff, 1);
      for (let i = 0; i < 50; i++) g.fillCircle((i * 211) % WORLD_W, (i * 131) % 320, 2);
      g.fillStyle(accent, 1);
      g.fillCircle(300, 100, 34);
      g.fillCircle(1900, 140, 22);
      g.fillStyle(0xff3ea5, 1);
      g.fillCircle(1200, 80, 16);
    } else if (terrain === "ocean") {
      g.fillStyle(0x2de2e6, 0.7);
      for (let i = 0; i < 8; i++) g.fillEllipse(i * 320, 120 + (i % 2) * 40, 260, 26);
      g.fillStyle(0x0d7a8a, 1);
      for (let i = 0; i < 5; i++) g.fillTriangle(i * 500, 480, i * 500 + 60, 380, i * 500 + 120, 480);
    } else if (terrain === "office") {
      g.fillStyle(0x3a3a4a, 1);
      for (let i = 0; i < 8; i++) g.fillRect(i * 310 + 30, 300, 180, 180);
      g.fillStyle(0x2de2e6, 0.8);
      for (let i = 0; i < 8; i++) g.fillRect(i * 310 + 55, 320, 130, 60);
      g.fillStyle(0x554433, 1);
      for (let i = 0; i < 6; i++) g.fillRect(i * 400 + 120, 420, 120, 60);
    } else {
      // night
      g.fillStyle(0xfff6c9, 1);
      g.fillCircle(2050, 90, 38);
      g.fillStyle(0xffffff, 1);
      for (let i = 0; i < 40; i++) g.fillCircle((i * 197) % WORLD_W, (i * 89) % 260, 2);
      g.fillStyle(fg, 0.9);
      for (let i = 0; i < 6; i++) g.fillRect(i * 420 + 60, 400, 90, 80);
    }
    this.decor = g;
  }

  // ---------- title card + countdown ----------

  private showTitleCard(level: GeneratedYear["levels"][number]): void {
    const card = this.add.container(VIEW_W / 2, VIEW_H / 2);
    card.setScrollFactor(0);
    card.setDepth(20);
    const bg = this.add.rectangle(0, 0, 620, 300, 0x0b0820, 0.92);
    bg.setStrokeStyle(3, 0x2de2e6);
    const month = this.add.text(0, -110, `LEVEL ${this.levelIndex + 1}/12 — ${level.month.toUpperCase()}`, {
      fontFamily: FONT, fontSize: "11px", color: "#2de2e6",
    }).setOrigin(0.5);
    const name = this.add.text(0, -70, level.name.toUpperCase(), {
      fontFamily: FONT, fontSize: "16px", color: "#ffd319", wordWrap: { width: 560 }, align: "center",
    }).setOrigin(0.5);
    const story = this.add.text(0, -10, level.story, {
      fontFamily: FONT, fontSize: "10px", color: "#ffffff", wordWrap: { width: 540 }, align: "center", lineSpacing: 10,
    }).setOrigin(0.5);
    const hint = this.add.text(0, 90, this.levelIndex === 11 ? "BOSS FIGHT — JUMP ON THE BOSS!" : "REACH THE FLAG — STOMP ENEMIES!", {
      fontFamily: FONT, fontSize: "9px", color: "#ff3ea5",
    }).setOrigin(0.5);
    card.add([bg, month, name, story, hint]);
    this.titleCard = card;
    this.delay(1900, () => {
      if (this.titleCard) {
        this.titleCard.destroy();
        this.titleCard = null;
      }
      this.runCountdown();
    });
  }

  private runCountdown(): void {
    const steps = ["3", "2", "1", "GO!"];
    this.countdownText = this.add.text(VIEW_W / 2, VIEW_H / 2, steps[0], {
      fontFamily: FONT, fontSize: "48px", color: "#ffd319",
    }).setOrigin(0.5).setScrollFactor(0).setDepth(20).setStroke("#000000", 8);
    let i = 0;
    const tick = () => {
      i += 1;
      if (i < steps.length) {
        this.countdownText?.setText(steps[i]);
        if (i === steps.length - 1) {
          this.delay(500, () => this.beginPlay());
        } else {
          this.delay(600, tick);
        }
      }
    };
    this.delay(600, tick);
  }

  private beginPlay(): void {
    if (this.countdownText) {
      this.countdownText.destroy();
      this.countdownText = null;
    }
    this.phase = "play";
    this.physics.world.resume();
    const level = this.g.year.levels[this.levelIndex];
    if (this.levelIndex === 11) {
      startBossMusic();
      sfxBossAppear();
    } else {
      startMusic(level.terrain);
    }
    this.updateHud();
  }

  // ---------- pickups / scoring ----------

  private burst(x: number, y: number, color: number): void {
    const emitter = this.add.particles(0, 0, "dot", {
      speed: 140,
      lifespan: 500,
      quantity: 12,
      scale: { start: 1.4, end: 0 },
      tint: color,
      emitting: false,
    });
    emitter.setDepth(8);
    emitter.explode(12, x, y);
    this.time.delayedCall(700, () => emitter.destroy());
  }

  private showBanner(text: string, color = "#ffd319"): void {
    if (this.banner) this.banner.destroy();
    this.banner = this.add.text(VIEW_W / 2, 90, text, {
      fontFamily: FONT, fontSize: "13px", color, wordWrap: { width: 700 }, align: "center",
    }).setOrigin(0.5).setScrollFactor(0).setDepth(20).setStroke("#000000", 5);
    this.time.delayedCall(1800, () => {
      if (this.banner) {
        this.banner.destroy();
        this.banner = null;
      }
    });
  }

  private takePowerup(): void {
    if (this.powerupTaken || !this.powerupSprite) return;
    this.powerupTaken = true;
    const level = this.g.year.levels[this.levelIndex];
    const { name, effect } = level.powerup;
    const label = effect.toUpperCase();
    if (effect === "speed") this.playerSpeed = 340;
    if (effect === "jump") this.jumpVel = -700;
    if (effect === "shield") this.shield = true;
    if (effect === "double") this.scoreMult = 2;
    this.burst(this.powerupSprite.x, this.powerupSprite.y, 0xffd319);
    this.powerupSprite.destroy();
    this.powerupSprite = null;
    sfxPowerup();
    this.showBanner(`${name.toUpperCase()}: ${label}!`);
    this.updateHud();
  }

  private takeCollectible(): void {
    if (!this.collectSprite) return;
    this.burst(this.collectSprite.x, this.collectSprite.y, 0x2de2e6);
    this.collectSprite.destroy();
    this.collectSprite = null;
    this.score += 250 * this.scoreMult;
    sfxCollect();
    this.updateHud();
  }

  private addScore(n: number): void {
    this.score += n * this.scoreMult;
    this.updateHud();
  }

  // ---------- combat / damage ----------

  private hitEnemy(sprite: Phaser.Physics.Arcade.Sprite): void {
    const enemy = this.enemies.find((e) => e.sprite === sprite && e.alive);
    if (!enemy || this.phase !== "play") return;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const stomping = body.velocity.y > 0 && this.player.y < sprite.y - 6;
    if (stomping) {
      enemy.alive = false;
      this.burst(sprite.x, sprite.y, 0xff4757);
      enemy.label.destroy();
      sprite.destroy();
      this.addScore(enemy.mini ? 50 : 100);
      this.player.setVelocityY(-380);
      this.jumps = 1; // bounce keeps a jump in hand
    } else {
      this.hurtPlayer();
    }
  }

  private hitBoss(): void {
    const boss = this.boss;
    if (!boss || this.phase !== "play") return;
    const now = this.time.now;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const stomping = body.velocity.y > 0 && this.player.y < boss.sprite.y - 20;
    if (stomping) {
      if (now < boss.invulnUntil) return;
      boss.hp -= 1;
      boss.invulnUntil = now + 1000;
      this.player.setVelocityY(-420);
      this.burst(boss.sprite.x, boss.sprite.y - 20, 0xff3ea5);
      this.cameras.main.shake(150, 0.01);
      sfxHit();
      if (!boss.splitDone && this.g.year.boss.attackPattern === "split") {
        boss.splitDone = true;
        this.spawnEnemy(boss.sprite.x - 70, boss.sprite.y - 10, "walker", "Mini Boss", 3, true);
        this.spawnEnemy(boss.sprite.x + 70, boss.sprite.y - 10, "walker", "Mini Boss", 3, true);
        this.showBanner("THE BOSS SPLIT IN TWO!", "#ff3ea5");
      }
      if (boss.hp <= 0) this.bossDefeated();
    } else {
      this.hurtPlayer();
    }
  }

  private bossDefeated(): void {
    const boss = this.boss;
    if (!boss) return;
    this.phase = "complete";
    // Schedule the ending FIRST: nothing below (particles, audio) may throw
    // and skip it. Proved 8 Dec 2026: a Tone.js throw here froze the game
    // on the victory banner with no ending screen.
    this.delay(2200, () => {
      if (!this.completed) {
        this.completed = true;
        this.g.onComplete({ timeMs: Math.round(this.totalTimeMs), score: this.score });
      }
    });
    this.burst(boss.sprite.x, boss.sprite.y, 0xffd319);
    boss.label.destroy();
    boss.bar.destroy();
    boss.barBg.destroy();
    boss.sprite.destroy();
    this.boss = null;
    stopMusic();
    sfxBossDefeated();
    this.addScore(500);
    this.showBanner(this.g.year.boss.defeatLine.toUpperCase(), "#7cff4f");
  }

  private hurtPlayer(): void {
    const now = this.time.now;
    if (now < this.invulnUntil || this.phase !== "play") return;
    if (this.shield) {
      this.shield = false;
      this.invulnUntil = now + 2000;
      this.cameras.main.shake(200, 0.012);
      sfxHit();
      this.showBanner("SHIELD SAVED YOU!", "#2de2e6");
      this.updateHud();
      return;
    }
    this.lives -= 1;
    this.cameras.main.shake(250, 0.015);
    sfxHit();
    this.updateHud();
    if (this.lives <= 0) {
      this.gameOver();
      return;
    }
    this.invulnUntil = now + 2000;
    this.respawn();
  }

  private respawn(): void {
    if (!this.layout) return;
    this.player.setPosition(this.layout.spawn.x, this.layout.spawn.y);
    this.player.setVelocity(0, 0);
    this.jumps = 0;
    this.tweens.add({
      targets: this.player,
      alpha: 0.3,
      duration: 180,
      yoyo: true,
      repeat: 9,
      onComplete: () => this.player.setAlpha(1),
    });
  }

  private levelComplete(): void {
    if (this.phase !== "play") return;
    this.phase = "level-done";
    sfxLevelComplete();
    this.player.setVelocity(0, 0);
    this.showBanner("LEVEL COMPLETE!", "#7cff4f");
    this.delay(1500, () => this.startLevel(this.levelIndex + 1));
  }

  private gameOver(): void {
    this.phase = "game-over";
    this.physics.world.pause();
    stopMusic();
    this.showOverlay("GAME OVER", [
      { label: "RETRY LEVEL", action: () => {
        this.lives = 3;
        this.score = this.scoreAtLevelStart;
        this.physics.world.resume();
        this.startLevel(this.levelIndex);
      } },
      { label: "QUIT", action: () => {
        stopMusic();
        this.g.onExit();
      } },
    ]);
  }

  // ---------- pause / overlays ----------

  private togglePause(): void {
    if (this.phase === "play") this.pauseGame();
    else if (this.phase === "paused") this.resumeGame();
  }

  pauseGame(): void {
    if (this.phase !== "play") return;
    this.phaseBeforePause = this.phase;
    this.phase = "paused";
    this.physics.world.pause();
    this.showOverlay("PAUSED", [
      { label: "RESUME", action: () => this.resumeGame() },
      { label: "QUIT", action: () => {
        stopMusic();
        this.g.onExit();
      } },
    ]);
  }

  resumeGame(): void {
    if (this.phase !== "paused") return;
    this.destroyOverlay();
    this.physics.world.resume();
    this.phase = this.phaseBeforePause;
  }

  private destroyOverlay(): void {
    if (this.overlay) {
      this.overlay.destroy();
      this.overlay = null;
    }
  }

  private showOverlay(
    title: string,
    buttons: { label: string; action: () => void }[],
  ): void {
    this.destroyOverlay();
    const c = this.add.container(VIEW_W / 2, VIEW_H / 2);
    c.setScrollFactor(0);
    c.setDepth(30);
    const bg = this.add.rectangle(0, 0, 480, 240, 0x0b0820, 0.95);
    bg.setStrokeStyle(3, 0xff3ea5);
    const titleText = this.add.text(0, -70, title, {
      fontFamily: FONT, fontSize: "18px", color: "#ff3ea5",
    }).setOrigin(0.5);
    c.add([bg, titleText]);
    buttons.forEach((b, i) => {
      const y = -10 + i * 60;
      const btnBg = this.add.rectangle(0, y, 300, 42, 0xffd319);
      const btnText = this.add.text(0, y, b.label, {
        fontFamily: FONT, fontSize: "11px", color: "#0b0820",
      }).setOrigin(0.5);
      btnBg.setInteractive({ useHandCursor: true });
      btnBg.on("pointerdown", () => b.action());
      btnText.setInteractive({ useHandCursor: true });
      btnText.on("pointerdown", () => b.action());
      c.add([btnBg, btnText]);
    });
    this.overlay = c;
  }

  // ---------- boss attacks ----------

  private bossRain(): void {
    if (!this.boss || !this.player) return;
    for (let i = 0; i < 3; i++) {
      const px = clamp(this.player.x + (Math.random() * 240 - 120), 20, WORLD_W - 20);
      const proj = this.physics.add.sprite(px, this.cameras.main.scrollX + 40, "projectile");
      proj.setVelocityY(240);
      setNoGravity(proj);
      proj.setDepth(4);
      this.projectiles.push(proj);
      this.disposables.push(proj);
      this.colliders.push(
        this.physics.add.overlap(this.player, proj, () => {
          proj.destroy();
          this.hurtPlayer();
        }),
      );
    }
  }

  // ---------- update ----------

  update(_time: number, delta: number): void {
    if (this.phase === "play") {
      this.totalTimeMs += delta;
      this.hudTimer += delta;
      if (this.hudTimer > 250) {
        this.hudTimer = 0;
        this.updateHud();
      }
    }
    if (this.phase !== "play") return;
    if (!this.player || !this.player.body) return;

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const left = this.cursors.left.isDown || this.keyA.isDown || this.g.moveDir === -1;
    const right = this.cursors.right.isDown || this.keyD.isDown || this.g.moveDir === 1;
    if (left) {
      this.player.setVelocityX(-this.playerSpeed);
      this.player.setFlipX(true);
    } else if (right) {
      this.player.setVelocityX(this.playerSpeed);
      this.player.setFlipX(false);
    } else {
      this.player.setVelocityX(0);
    }

    if (body.blocked.down || body.touching.down) {
      this.jumps = 0;
      this.jumpsUsed = 0;
    }
    const jumpPressed =
      Phaser.Input.Keyboard.JustDown(this.cursors.up) ||
      Phaser.Input.Keyboard.JustDown(this.cursors.space) ||
      Phaser.Input.Keyboard.JustDown(this.keyW) ||
      this.g.jumpQueued;
    if (jumpPressed) {
      this.g.jumpQueued = false;
      if (this.jumps < 2) {
        this.player.setVelocityY(this.jumpVel);
        this.jumps += 1;
        this.jumpsUsed += 1;
        sfxJump();
      }
    }

    // falling off the world
    if (this.player.y > WORLD_H + 40) {
      if (this.time.now < this.invulnUntil) {
        this.respawn();
      } else {
        this.hurtPlayer();
      }
      return;
    }

    // enemies
    const now = this.time.now;
    for (const e of [...this.enemies]) {
      if (!e.alive || !e.sprite.active) continue;
      e.t += delta / 1000;
      e.label.setPosition(e.sprite.x, e.sprite.y - 26);
      if (e.type === "walker" || e.mini) {
        e.sprite.setVelocityX(e.dir * e.speed);
        if (e.sprite.x < e.minX) e.dir = 1;
        if (e.sprite.x > e.maxX) e.dir = -1;
      } else if (e.type === "flyer") {
        e.sprite.setVelocityX(Math.cos(e.t * 1.4) * 90);
        e.sprite.setVelocityY(Math.sin(e.t * 2.2) * 70);
      } else if (e.type === "jumper") {
        if ((e.sprite.body as Phaser.Physics.Arcade.Body).blocked.down && now > e.hopAt) {
          e.sprite.setVelocityY(-360);
          e.hopAt = now + 1100 + Math.random() * 500;
        }
      }
    }

    // boss
    const boss = this.boss;
    if (boss && boss.sprite.active) {
      boss.label.setPosition(boss.sprite.x, boss.sprite.y - 52);
      boss.barBg.setPosition(boss.sprite.x, boss.sprite.y - 40);
      boss.bar.setPosition(boss.sprite.x, boss.sprite.y - 40);
      boss.bar.setDisplaySize(Math.max(0, (80 * boss.hp) / boss.maxHp), 8);
      const pattern = this.g.year.boss.attackPattern;
      const dx = this.player.x - boss.sprite.x;
      if (now < boss.chargingUntil) {
        boss.sprite.setVelocityX(Math.sign(dx) * 280);
      } else if (now > boss.nextAttackAt) {
        if (pattern === "charge") {
          boss.chargingUntil = now + 700;
          boss.nextAttackAt = now + 2600;
        } else if (pattern === "rain") {
          this.bossRain();
          boss.nextAttackAt = now + 2000;
        } else {
          // split: slow chase; the split itself happens on first stomp
          boss.nextAttackAt = now + 2200;
        }
        if (pattern !== "charge") boss.sprite.setVelocityX(clamp(dx, -40, 40));
      } else if (pattern === "charge") {
        boss.sprite.setVelocityX(clamp(dx, -50, 50));
      } else {
        boss.sprite.setVelocityX(clamp(dx, -40, 40));
      }
      if (now < boss.invulnUntil) {
        boss.sprite.setTintFill(0xffffff);
      } else {
        boss.sprite.clearTint();
      }
    }

    // projectiles cleanup
    for (const p of [...this.projectiles]) {
      if (!p.active || p.y > WORLD_H + 20) {
        p.destroy();
        this.projectiles = this.projectiles.filter((q) => q !== p);
      }
    }
  }
}
