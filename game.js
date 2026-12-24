/**
 * Hyphae Network Alembic — Core Engine Foundation
 *
 * Modular vanilla JavaScript architecture:
 *  - Config        : Logical resolution, timing, and theme constants
 *  - EventBus      : Lightweight pub/sub for decoupled systems
 *  - KeyboardInput : Key state tracking (down, pressed, released)
 *  - MouseInput    : Pointer tracking mapped to logical 1280×720 space
 *  - InputManager  : Unified wrapper around keyboard & mouse managers
 *  - AssetLoader   : Promise-based preloader for images, audio, and JSON
 *  - Scene         : Base class for game states/scenes
 *  - SceneManager  : Scene registry, switching, and stack management
 *  - GameLoop      : Fixed-timestep requestAnimationFrame loop with delta time
 *  - TitleScene    : Temporary title screen with subtle procedural hyphae
 *  - SimulationScene: Placeholder scene for future simulation phases
 *  - Game          : Top-level engine bootstrapper
 */

(() => {
  'use strict';

  /* ==========================================================================
   * 1. Configuration & Constants
   * ========================================================================== */

  const Config = Object.freeze({
    TITLE: 'Hyphae Network Alembic',
    VERSION: 'v0.1.0 — Foundation',
    LOGICAL_WIDTH: 1280,
    LOGICAL_HEIGHT: 720,
    FIXED_DT: 1 / 60,        // 60 Hz simulation step
    MAX_FRAME_DT: 0.1,       // Clamp dt to avoid spiral of death on tab switch
    PALETTE: Object.freeze({
      bgTop: '#0a1210',
      bgBottom: '#070b0a',
      accentGold: '#d8b46c',
      accentSage: '#78b89b',
      accentGlow: 'rgba(120, 184, 155, 0.25)',
      textPrimary: '#eef4ef',
      textSecondary: '#9fb5a8',
      textMuted: '#657a6f',
      gridLine: 'rgba(120, 184, 155, 0.08)',
    }),
  });

  /* ==========================================================================
   * 2. EventBus (Decoupled Pub/Sub)
   * ========================================================================== */

  class EventBus {
    constructor() {
      /** @type {Map<string, Set<Function>>} */
      this._listeners = new Map();
    }

    on(event, callback) {
      if (!this._listeners.has(event)) {
        this._listeners.set(event, new Set());
      }
      this._listeners.get(event).add(callback);
      return () => this.off(event, callback);
    }

    off(event, callback) {
      const set = this._listeners.get(event);
      if (set) {
        set.delete(callback);
        if (set.size === 0) this._listeners.delete(event);
      }
    }

    emit(event, payload) {
      const set = this._listeners.get(event);
      if (!set) return;
      for (const callback of set) {
        callback(payload);
      }
    }
  }

  /* ==========================================================================
   * 3. Input Managers (Keyboard & Mouse)
   * ========================================================================== */

  class KeyboardInput {
    constructor(target = window) {
      this._target = target;
      this._down = new Set();
      this._pressed = new Set();
      this._released = new Set();
      this._preventDefaultCodes = new Set([
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
      ]);

      this._onKeyDown = (e) => {
        if (this._preventDefaultCodes.has(e.code)) {
          e.preventDefault();
        }
        if (!this._down.has(e.code)) {
          this._pressed.add(e.code);
        }
        this._down.add(e.code);
      };

      this._onKeyUp = (e) => {
        this._down.delete(e.code);
        this._released.add(e.code);
      };

      this._onBlur = () => {
        this._down.clear();
        this._pressed.clear();
        this._released.clear();
      };

      this._target.addEventListener('keydown', this._onKeyDown, { passive: false });
      this._target.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
    }

    isDown(code) {
      return this._down.has(code);
    }

    wasPressed(code) {
      return this._pressed.has(code);
    }

    wasReleased(code) {
      return this._released.has(code);
    }

    endFrame() {
      this._pressed.clear();
      this._released.clear();
    }

    destroy() {
      this._target.removeEventListener('keydown', this._onKeyDown);
      this._target.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onBlur);
    }
  }

  class MouseInput {
    constructor(canvas, logicalWidth, logicalHeight) {
      this._canvas = canvas;
      this._logicalWidth = logicalWidth;
      this._logicalHeight = logicalHeight;

      this.x = logicalWidth * 0.5;
      this.y = logicalHeight * 0.5;
      this.isInside = false;
      this.wheelDelta = 0;

      this._down = new Set();
      this._pressed = new Set();
      this._released = new Set();

      this._updateCoords = (e) => {
        const rect = this._canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const scaleX = this._logicalWidth / rect.width;
        const scaleY = this._logicalHeight / rect.height;
        this.x = Math.max(0, Math.min(this._logicalWidth, (e.clientX - rect.left) * scaleX));
        this.y = Math.max(0, Math.min(this._logicalHeight, (e.clientY - rect.top) * scaleY));
      };

      this._onPointerMove = (e) => {
        this._updateCoords(e);
        this.isInside = true;
      };

      this._onPointerDown = (e) => {
        this._updateCoords(e);
        this.isInside = true;
        if (!this._down.has(e.button)) {
          this._pressed.add(e.button);
        }
        this._down.add(e.button);
      };

      this._onPointerUp = (e) => {
        this._updateCoords(e);
        this._down.delete(e.button);
        this._released.add(e.button);
      };

      this._onPointerLeave = () => {
        this.isInside = false;
      };

      this._onWheel = (e) => {
        this.wheelDelta += e.deltaY;
      };

      this._onContextMenu = (e) => {
        e.preventDefault();
      };

      this._canvas.addEventListener('pointermove', this._onPointerMove);
      this._canvas.addEventListener('pointerdown', this._onPointerDown);
      window.addEventListener('pointerup', this._onPointerUp);
      this._canvas.addEventListener('pointerleave', this._onPointerLeave);
      this._canvas.addEventListener('wheel', this._onWheel, { passive: true });
      this._canvas.addEventListener('contextmenu', this._onContextMenu);
    }

    isDown(button = 0) {
      return this._down.has(button);
    }

    wasPressed(button = 0) {
      return this._pressed.has(button);
    }

    wasReleased(button = 0) {
      return this._released.has(button);
    }

    endFrame() {
      this._pressed.clear();
      this._released.clear();
      this.wheelDelta = 0;
    }

    destroy() {
      this._canvas.removeEventListener('pointermove', this._onPointerMove);
      this._canvas.removeEventListener('pointerdown', this._onPointerDown);
      window.removeEventListener('pointerup', this._onPointerUp);
      this._canvas.removeEventListener('pointerleave', this._onPointerLeave);
      this._canvas.removeEventListener('wheel', this._onWheel);
      this._canvas.removeEventListener('contextmenu', this._onContextMenu);
    }
  }

  class InputManager {
    constructor(canvas, logicalWidth, logicalHeight) {
      this.keyboard = new KeyboardInput(window);
      this.mouse = new MouseInput(canvas, logicalWidth, logicalHeight);
    }

    endFrame() {
      this.keyboard.endFrame();
      this.mouse.endFrame();
    }

    destroy() {
      this.keyboard.destroy();
      this.mouse.destroy();
    }
  }

  /* ==========================================================================
   * 4. Asset Loader
   * ========================================================================== */

  class AssetLoader {
    constructor() {
      this._queue = [];
      this._assets = new Map();
      this.loadedCount = 0;
      this.totalCount = 0;
    }

    addImage(key, src) {
      this._queue.push({ type: 'image', key, src });
      return this;
    }

    addAudio(key, src) {
      this._queue.push({ type: 'audio', key, src });
      return this;
    }

    addJSON(key, src) {
      this._queue.push({ type: 'json', key, src });
      return this;
    }

    get(key) {
      return this._assets.get(key) ?? null;
    }

    get progress() {
      if (this.totalCount === 0) return 1;
      return this.loadedCount / this.totalCount;
    }

    async loadAll(onProgress = null) {
      this.totalCount = this._queue.length;
      this.loadedCount = 0;

      if (this.totalCount === 0) {
        if (onProgress) onProgress(1);
        return this._assets;
      }

      const tasks = this._queue.map(async (item) => {
        try {
          let asset = null;
          if (item.type === 'image') {
            asset = await this._loadImage(item.src);
          } else if (item.type === 'audio') {
            asset = await this._loadAudio(item.src);
          } else if (item.type === 'json') {
            const response = await fetch(item.src);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            asset = await response.json();
          }
          this._assets.set(item.key, asset);
        } catch (err) {
          console.warn(`[AssetLoader] Failed to load "${item.key}" (${item.src}):`, err);
        } finally {
          this.loadedCount += 1;
          if (onProgress) onProgress(this.progress);
        }
      });

      await Promise.all(tasks);
      this._queue.length = 0;
      return this._assets;
    }

    _loadImage(src) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = (e) => reject(e);
        img.src = src;
      });
    }

    _loadAudio(src) {
      return new Promise((resolve, reject) => {
        const audio = new Audio();
        audio.oncanplaythrough = () => resolve(audio);
        audio.onerror = (e) => reject(e);
        audio.src = src;
        audio.load();
      });
    }
  }

  /* ==========================================================================
   * 5. Scene / State Manager
   * ========================================================================== */

  class Scene {
    /**
     * @param {Game} game
     */
    constructor(game) {
      this.game = game;
    }

    /** Called when this scene becomes active. */
    onEnter(_params) {}

    /** Called when leaving or popping this scene. */
    onExit() {}

    /**
     * Fixed-timestep logic update.
     * @param {number} _dt - Fixed delta time in seconds.
     */
    update(_dt) {}

    /**
     * Render frame.
     * @param {CanvasRenderingContext2D} _ctx
     * @param {number} _alpha - Interpolation factor in [0, 1).
     */
    render(_ctx, _alpha) {}
  }

  class SceneManager {
    constructor(game) {
      this._game = game;
      /** @type {Map<string, Scene>} */
      this._registry = new Map();
      /** @type {Scene[]} */
      this._stack = [];
    }

    register(name, scene) {
      this._registry.set(name, scene);
      return this;
    }

    get current() {
      return this._stack.length > 0 ? this._stack[this._stack.length - 1] : null;
    }

    switchTo(name, params = null) {
      const next = this._registry.get(name);
      if (!next) {
        throw new Error(`[SceneManager] Scene "${name}" is not registered.`);
      }
      while (this._stack.length > 0) {
        const popped = this._stack.pop();
        popped.onExit();
      }
      this._stack.push(next);
      next.onEnter(params);
      this._game.events.emit('scene:changed', { name, params });
    }

    push(name, params = null) {
      const next = this._registry.get(name);
      if (!next) {
        throw new Error(`[SceneManager] Scene "${name}" is not registered.`);
      }
      this._stack.push(next);
      next.onEnter(params);
    }

    pop() {
      if (this._stack.length === 0) return;
      const popped = this._stack.pop();
      popped.onExit();
    }

    update(dt) {
      const scene = this.current;
      if (scene) scene.update(dt);
    }

    render(ctx, alpha) {
      for (const scene of this._stack) {
        scene.render(ctx, alpha);
      }
    }
  }

  /* ==========================================================================
   * 6. Fixed-Timestep Game Loop
   * ========================================================================== */

  class GameLoop {
    constructor({ fixedDt, maxFrameDt, onUpdate, onRender }) {
      this._fixedDt = fixedDt;
      this._maxFrameDt = maxFrameDt;
      this._onUpdate = onUpdate;
      this._onRender = onRender;

      this._running = false;
      this._rafId = null;
      this._lastTime = 0;
      this._accumulator = 0;

      // FPS tracking
      this._fpsTimer = 0;
      this._frameCount = 0;
      this.fps = 60;

      this._tick = this._tick.bind(this);
    }

    start() {
      if (this._running) return;
      this._running = true;
      this._lastTime = performance.now();
      this._accumulator = 0;
      this._rafId = requestAnimationFrame(this._tick);
    }

    stop() {
      this._running = false;
      if (this._rafId !== null) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    _tick(now) {
      if (!this._running) return;

      let frameDt = (now - this._lastTime) / 1000;
      this._lastTime = now;

      if (frameDt > this._maxFrameDt) {
        frameDt = this._maxFrameDt;
      }

      this._accumulator += frameDt;

      // Fixed-timestep simulation updates
      while (this._accumulator >= this._fixedDt) {
        this._onUpdate(this._fixedDt);
        this._accumulator -= this._fixedDt;
      }

      // Render with interpolation factor
      const alpha = this._accumulator / this._fixedDt;
      this._onRender(alpha);

      // Update smoothed FPS once every 0.5s
      this._frameCount += 1;
      this._fpsTimer += frameDt;
      if (this._fpsTimer >= 0.5) {
        this.fps = Math.round(this._frameCount / this._fpsTimer);
        this._frameCount = 0;
        this._fpsTimer = 0;
      }

      this._rafId = requestAnimationFrame(this._tick);
    }
  }

  /* ==========================================================================
   * 7. Scenes
   * ========================================================================== */

  /**
   * Temporary Title Screen with subtle procedural hyphae filaments and spores.
   */
  class TitleScene extends Scene {
    constructor(game) {
      super(game);
      this._time = 0;
      this._spores = [];
      this._strands = [];
    }

    onEnter() {
      this._time = 0;
      this._initAmbientVisuals();
    }

    _initAmbientVisuals() {
      const { LOGICAL_WIDTH: W, LOGICAL_HEIGHT: H } = Config;

      // Ambient floating spores
      this._spores = Array.from({ length: 42 }, () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        radius: 1 + Math.random() * 2.2,
        speedY: -6 - Math.random() * 14,
        driftAmp: 8 + Math.random() * 18,
        driftFreq: 0.4 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.15 + Math.random() * 0.35,
      }));

      // Decorative radiating hyphae curves
      this._strands = Array.from({ length: 14 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        return {
          angle,
          length: 220 + Math.random() * 340,
          bend: (Math.random() - 0.5) * 140,
          speed: 0.35 + Math.random() * 0.45,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.08 + Math.random() * 0.14,
        };
      });
    }

    update(dt) {
      this._time += dt;

      const { LOGICAL_WIDTH: W, LOGICAL_HEIGHT: H } = Config;
      for (const s of this._spores) {
        s.y += s.speedY * dt;
        if (s.y < -10) {
          s.y = H + 10;
          s.x = Math.random() * W;
        }
      }

      // Transition to placeholder simulation scene on Enter, Space, or click
      const kb = this.game.input.keyboard;
      const mouse = this.game.input.mouse;
      if (kb.wasPressed('Enter') || kb.wasPressed('Space') || mouse.wasPressed(0)) {
        this.game.scenes.switchTo('simulation');
      }
    }

    render(ctx) {
      const { LOGICAL_WIDTH: W, LOGICAL_HEIGHT: H, PALETTE } = Config;
      const cx = W * 0.5;
      const cy = H * 0.5;

      // Background gradient
      const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, W * 0.65);
      bg.addColorStop(0, '#12201c');
      bg.addColorStop(1, PALETTE.bgBottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle radiating hyphae strands
      ctx.save();
      for (const strand of this._strands) {
        const sway = Math.sin(this._time * strand.speed + strand.phase) * 24;
        const endX = cx + Math.cos(strand.angle) * strand.length;
        const endY = cy + Math.sin(strand.angle) * strand.length;
        const ctrlX = cx + Math.cos(strand.angle) * (strand.length * 0.5) + strand.bend + sway;
        const ctrlY = cy + Math.sin(strand.angle) * (strand.length * 0.5) - sway;

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
        ctx.strokeStyle = `rgba(120, 184, 155, ${strand.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Tip node
        ctx.beginPath();
        ctx.arc(endX, endY, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(216, 180, 108, ${(strand.alpha * 1.6).toFixed(3)})`;
        ctx.fill();
      }
      ctx.restore();

      // Floating spores
      ctx.save();
      for (const s of this._spores) {
        const x = s.x + Math.sin(this._time * s.driftFreq + s.phase) * s.driftAmp;
        ctx.beginPath();
        ctx.arc(x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(190, 224, 204, ${s.alpha.toFixed(3)})`;
        ctx.fill();
      }
      ctx.restore();

      // Subtle alchemical ring behind title
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy - 16, 150, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(216, 180, 108, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy - 16, 162, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(120, 184, 155, 0.10)';
      ctx.setLineDash([4, 8]);
      ctx.lineDashOffset = -this._time * 8;
      ctx.stroke();
      ctx.restore();

      // Main Game Title
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = '600 58px Georgia, "Times New Roman", serif';
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.shadowColor = 'rgba(120, 184, 155, 0.25)';
      ctx.shadowBlur = 24;
      ctx.fillText('HYPHAE NETWORK ALEMBIC', cx, cy - 28);
      ctx.shadowBlur = 0;

      // Decorative divider
      ctx.strokeStyle = 'rgba(216, 180, 108, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 120, cy + 16);
      ctx.lineTo(cx + 120, cy + 16);
      ctx.stroke();

      // Subtitle
      ctx.font = '400 18px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = PALETTE.accentGold;
      ctx.fillText('A Fungal Alchemy Simulation', cx, cy + 44);

      // Pulsing prompt
      const pulse = 0.55 + 0.45 * Math.sin(this._time * 2.8);
      ctx.font = '500 16px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = `rgba(238, 244, 239, ${pulse.toFixed(3)})`;
      ctx.fillText('Press ENTER or Click to Enter', cx, cy + 122);

      // Version footer
      ctx.font = '400 13px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText(Config.VERSION, cx, H - 30);
      ctx.restore();
    }
  }

  /**
   * Placeholder Simulation Scene (ready for Phase 2 expansion).
   */
  class SimulationScene extends Scene {
    update(_dt) {
      if (this.game.input.keyboard.wasPressed('Escape')) {
        this.game.scenes.switchTo('title');
      }
    }

    render(ctx) {
      const { LOGICAL_WIDTH: W, LOGICAL_HEIGHT: H, PALETTE } = Config;
      const mouse = this.game.input.mouse;

      // Background
      ctx.fillStyle = PALETTE.bgTop;
      ctx.fillRect(0, 0, W, H);

      // Subtle reference grid
      ctx.strokeStyle = PALETTE.gridLine;
      ctx.lineWidth = 1;
      const step = 40;
      ctx.beginPath();
      for (let x = step; x < W; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
      }
      for (let y = step; y < H; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
      }
      ctx.stroke();

      // Pointer reticle to confirm coordinate mapping
      if (mouse.isInside) {
        ctx.save();
        ctx.strokeStyle = 'rgba(216, 180, 108, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Placeholder message
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '500 22px Georgia, "Times New Roman", serif';
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.fillText('Simulation Canvas Ready', W * 0.5, H * 0.5 - 14);

      ctx.font = '400 15px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = PALETTE.textSecondary;
      ctx.fillText('Press ESC to return to the Title Screen', W * 0.5, H * 0.5 + 18);

      // Debug HUD
      ctx.textAlign = 'left';
      ctx.font = '13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText(
        `FPS: ${this.game.loop.fps}  |  Pointer: (${Math.round(mouse.x)}, ${Math.round(mouse.y)})`,
        18,
        26
      );
      ctx.restore();
    }
  }

  /* ==========================================================================
   * 8. Game Bootstrap
   * ========================================================================== */

  class Game {
    constructor(canvasId) {
      this.canvas = document.getElementById(canvasId);
      if (!this.canvas) {
        throw new Error(`Canvas element #${canvasId} not found.`);
      }

      this.ctx = this.canvas.getContext('2d');
      this.width = Config.LOGICAL_WIDTH;
      this.height = Config.LOGICAL_HEIGHT;

      this.events = new EventBus();
      this.input = new InputManager(this.canvas, this.width, this.height);
      this.assets = new AssetLoader();
      this.scenes = new SceneManager(this);

      this.loop = new GameLoop({
        fixedDt: Config.FIXED_DT,
        maxFrameDt: Config.MAX_FRAME_DT,
        onUpdate: (dt) => this._update(dt),
        onRender: (alpha) => this._render(alpha),
      });

      this._configureCanvas();
      this._registerScenes();
    }

    _configureCanvas() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * dpr);
      this.canvas.height = Math.round(this.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    _registerScenes() {
      this.scenes.register('title', new TitleScene(this));
      this.scenes.register('simulation', new SimulationScene(this));
    }

    async init() {
      await this.assets.loadAll();
      this.scenes.switchTo('title');
      this.loop.start();
    }

    _update(dt) {
      this.scenes.update(dt);
      this.input.endFrame();
    }

    _render(alpha) {
      this.ctx.clearRect(0, 0, this.width, this.height);
      this.scenes.render(this.ctx, alpha);
    }
  }

  /* ==========================================================================
   * 9. Entry Point
   * ========================================================================== */

  window.addEventListener('DOMContentLoaded', () => {
    const game = new Game('game-canvas');
    game.init();
    // Expose for debugging and future modular extensions
    window.HNA = game;
  });
})();
