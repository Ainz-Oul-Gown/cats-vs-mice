// js/game.js
( function () { // IIFE

    // --- Зависимости ---
    if (typeof window.glMatrix === 'undefined') {
        throw new Error( "Fatal: gl-matrix library not found." );
    }
    const {mat4} = window.glMatrix;
    if (typeof window.GameRenderer === 'undefined') {
        throw new Error( "Fatal: GameRenderer class not found." );
    }
    if (typeof window.WaveManager === 'undefined') {
        throw new Error( "Fatal: WaveManager class not found." );
    }
    if (typeof window.Mouse === 'undefined') {
        throw new Error( "Fatal: Mouse class not found." );
    }
    if (typeof window.Tower === 'undefined') {
        throw new Error( "Fatal: Tower class not found." );
    }
    if (typeof window.Projectile === 'undefined') {
        throw new Error( "Fatal: Projectile class not found." );
    }

    console.log( "Loading Game class (Orchestrator)..." );

    // --- Константы ---
    const DEFAULT_BASE_WIDTH = 1000;
    const NUM_PAUSE_FISH = 10;
    const NUM_PAUSE_BUBBLES = 30;
    const MIN_ZOOM = 0.3; // Минимальный зум
    const MAX_ZOOM = 3.0; // Максимальный зум
    const PAN_DRAG_THRESHOLD_SQ = 16; // Квадрат порога для начала панорамирования (4px)
    const PINCH_THRESHOLD = 2.0;      // Минимальное изменение расстояния (в пикс) для начала зума

    const QUALITY_CHECK_DURATION_MS = 3000; // Сколько мс измерять FPS для настройки качества
    const LOW_FPS_THRESHOLD = 35;          // Порог FPS для включения режима низкого качества

    const MOUSE_BASE_SIZE = 50; // Базовый размер стандартной мыши

    const MOUSE_SPRITESHEET_WIDTH = 1600;  // <--- БЫЛО 6400
    const MOUSE_SPRITESHEET_HEIGHT = 1200; // <--- БЫЛО 1600
    const MOUSE_DISPLAY_SIZE = 50;         // Можно оставить 50 или вернуть 64, по вкусу


    // TOWER_TYPES теперь определяется в main.js и доступен через window.TOWER_TYPES

    class Game {
        /**
         * Создает экземпляр игры.
         * @param {HTMLCanvasElement} canvas
         * @param {WebGLRenderingContext} gl
         * @param {object | null} ysdk
         * @param {object} shaderPrograms
         * @param {object} textures - Не-тайловые текстуры
         * @param {object} mapData - Данные карты Tiled
         * @param {object} tilesetImageObjects - Объект с загруженными Image тайлсетов { url: Image }
         * @param {Array<object>} waveConfig - Конфигурация волн для уровня.
         * @param {number} timeBetweenWaves - Время между волнами для уровня.
         * @param {object} playerData - Загруженные данные игрока {progress, coins, upgrades, ...}.
         */
        constructor ( canvas , gl , ysdk , shaderPrograms , textures , mapData , tilesetImageObjects , waveConfig , timeBetweenWaves, playerData ) {
            this.canvas = canvas;
            this.gl = gl;
            this.mapData = mapData;
            this.textures = textures || {};
            this.tilesetImageObjects = tilesetImageObjects;

            if (!gl) { throw new Error( "WebGL context not provided!" ); }
            if (!mapData) { throw new Error( "Map data not provided!" ); }
            if (!window.availableLevels) console.error( "Game Constructor: window.availableLevels not found!" );
            this.availableLevels = window.availableLevels || [];
            if (!window.currentLevelPath) console.error( "Game Constructor: window.currentLevelPath not found!" );
            this.currentLevelPath = window.currentLevelPath || null;
            if (!this.currentLevelPath) console.error( "Game Constructor: currentLevelPath is missing!" );

            this.playerData = this._initializeGamePlayerData(playerData); // Сохраняем и нормализуем playerData
            console.log("Game constructor received and processed playerData:", this.playerData);
            this.ysdk = ysdk; // Сохраняем SDK

            // --- Настройки Качества ---
            this.qualityCheckStartTime = 0; this.qualityCheckFrameCount = 0; this.qualityCheckComplete = false;
            this.lowQualityMode = false; this.showPauseAnimations = true;

            // --- FPS Счетчик ---
            this.frameCount = 0; this.lastFpsUpdateTime = 0; this.fps = 0;

            // --- Состояние Камеры ---
            this.cameraX = 0; this.cameraY = 0; this.cameraZoom = 1.0;
            this.minZoom = MIN_ZOOM; this.maxZoom = MAX_ZOOM;

            // Рассчитываем мировые размеры карты (НУЖНЫ ДО applyBaseUpgradesOnSetup)
            this.mapWidthPixels = ( mapData?.width * mapData?.tilewidth ) || DEFAULT_BASE_WIDTH;
            this.mapHeightPixels = ( mapData?.height * mapData?.tileheight ) || ( DEFAULT_BASE_WIDTH * 9 / 16 );

            // Центрируем камеру и устанавливаем начальный зум (НУЖНЫ ДО applyBaseUpgradesOnSetup)
            this.cameraX = this.mapWidthPixels / 2;
            this.cameraY = this.mapHeightPixels / 2;
            const initialCanvasWidth = canvas.width || window.innerWidth;
            const initialCanvasHeight = canvas.height || window.innerHeight;
            if (initialCanvasWidth > 0 && initialCanvasHeight > 0 && this.mapWidthPixels > 0 && this.mapHeightPixels > 0) {
                const zoomX = initialCanvasWidth / this.mapWidthPixels;
                const zoomY = initialCanvasHeight / this.mapHeightPixels;
                this.cameraZoom = Math.min( zoomX , zoomY );
                this.cameraZoom = Math.max( this.minZoom , Math.min( this.maxZoom , this.cameraZoom ) );
                console.log( `Initial camera zoom set to fit map: ${this.cameraZoom.toFixed( 2 )}` );
            } else { this.cameraZoom = 1.0; }
            this.projectionMatrix = mat4.create();
            this.recalculateMinZoom();
            this.updateProjectionMatrix();

            // --- Инициализация пути ПЕРЕД применением улучшений ---
            this.path = [];
            this.initPathFromMapData(); // <--- Инициализируем путь ЗДЕСЬ

            // Инициализация свойств базы (дефолтные значения)
            this.baseMaxHealth = 20;
            this.health = this.baseMaxHealth; // Временное значение
            this.baseTurret = null;
            this.baseShield = { max: 0, current: 0, regenRate: 0 };
            this.baseRepairTimer = 0;
            this.baseRepairInterval = Infinity;

            // --- Применяем улучшения ПОСЛЕ инициализации пути и размеров ---
            this.applyBaseUpgradesOnSetup(); // <--- Теперь вызов ЗДЕСЬ
            // this.health теперь будет перезаписан в applyBaseUpgradesOnSetup

            // --- Основные Игровые состояния ---
            this.lastTime = 0; this.deltaTime = 0; this.isPaused = false; this.isRunning = false;
            this.animationFrameId = null;
            this.resources = 100; // Базовые ресурсы
            this.applyStartingResourceBonus(); // Применяем бонус к ресурсам
            this.health = this.baseMaxHealth; // Гарантируем, что здоровье = макс после апгрейдов
            this.baseShield.current = this.baseShield.max; // Устанавливаем щит полным

            this.gameSpeed = 1.0; this.availableSpeeds = [ 1.0 , 2.0 , 3.0 ];
            this.uiSpeedButtons = {
                1 : document.getElementById( 'ui-speed-1x' ) ,
                2 : document.getElementById( 'ui-speed-2x' ) ,
                3 : document.getElementById( 'ui-speed-3x' ) ,
            };
            this.autoSpeedX1Enabled = false;
            if (!this.uiSpeedButtons[ 1 ] || !this.uiSpeedButtons[ 2 ] || !this.uiSpeedButtons[ 3 ]) {
                console.warn( "Game Constructor: Не удалось найти все кнопки скорости в DOM!" );
            }
            this.selectedTower = null;

            // --- Конфигурация Волн ---
            this.waveConfig = waveConfig || [];
            this.timeBetweenWaves = timeBetweenWaves || 10.0;
            // this.totalWaves больше не нужен здесь, управляется WaveManager

            // --- Игровые объекты ---
            this.towers = []; this.enemies = []; this.projectiles = [];

            // --- Сетка ---
            this.gridCols = this.mapData?.width || 0; this.gridRows = this.mapData?.height || 0;
            this.mapTileWidth = this.mapData?.tilewidth || 16; this.mapTileHeight = this.mapData?.tileheight || 16;
            this.grid = [];
            this.initGrid(); // Инициализируем сетку ПОСЛЕ всего остального

            // --- Данные для эффекта волны ---
            this.activeRipples = [];

            // --- Объекты для анимации паузы ---
            this.pauseFish = []; this.pauseBubbles = [];
            this.initPauseAnimationObjects(); // Можно вызвать в конце

            // --- UI Элементы (основные) ---
            this.uiResources = document.getElementById( 'ui-resources' );
            this.uiHealth = document.getElementById( 'ui-health' );
            // --- VVV Добавляем ссылки для щита VVV ---
            this.uiShieldContainer = document.getElementById( 'ui-shield-container' );
            this.uiShield = document.getElementById( 'ui-shield' );
            this.uiWaveInfo = document.getElementById( 'ui-wave-info' );
            this.uiFps = document.getElementById( 'ui-fps' );
            this.uiPauseButton = document.getElementById( 'ui-pause-button' );
            this.uiOpenPauseMenuButton = document.getElementById( 'ui-open-pause-menu-button' );

            // --- Состояние Ввода для Камеры и Клика ---
            this.isPanning = false; this.isPinching = false; this.didPanOrPinch = false;
            this.activePointers = new Map(); this.lastPinchDistance = null;
            this.lastPanX = undefined; this.lastPanY = undefined;

            // --- Состояние Выбора Башни ---
            this.currentlyPlacingTowerType = 'standard'; // По умолчанию выбрана стандартная

            // --- СОЗДАНИЕ МОДУЛЕЙ ---
            try {
                this.renderer = new window.GameRenderer(gl, shaderPrograms, this.textures, this.mapData, tilesetImageObjects);
                this.waveManager = new window.WaveManager(this, waveConfig, timeBetweenWaves);
            } catch (error) {
                console.error( "Fatal error creating Game modules (Renderer or WaveManager):" , error );
                throw error;
            }

            // --- Конфигурации врагов ---
            this.enemyConfigs = {
                'standard': { health: 100, speed: 50,  reward: 5,  sizeFactor: 1.0,  isFlying: false },
                'armored':  { health: 300, speed: 35,  reward: 10, sizeFactor: 1.2,  isFlying: false },
                'scout':    { health: 70,  speed: 120, reward: 4,  sizeFactor: 0.8,  isFlying: false },
                'flying':   { health: 120, speed: 70,  reward: 8,  sizeFactor: 0.9,  isFlying: true  }
            };
            this.mouseSheetWidth = MOUSE_SPRITESHEET_WIDTH;
            this.mouseSheetHeight = MOUSE_SPRITESHEET_HEIGHT;

            console.log( 'Game instance (Orchestrator) created.' );
        } // ==================== КОНЕЦ КОНСТРУКТОРА ====================

        /**
         * Вспомогательный метод для инициализации и проверки playerData внутри Game.
         * @param {object | null | undefined} data - Данные, полученные от main.js.
         * @returns {object} - Нормализованный объект playerData.
         */
        _initializeGamePlayerData(data) {
            const pData = data || {}; // Если пришел null/undefined, создаем пустой объект
            pData.progress = pData.progress || {};
            pData.coins = pData.coins || 0;
            pData.unlockedTowers = Array.isArray(pData.unlockedTowers) ? pData.unlockedTowers : ['standard'];
            if (!pData.unlockedTowers.includes('standard')) {
                pData.unlockedTowers.push('standard');
            }
            pData.upgrades = pData.upgrades || {}; // Гарантируем upgrades
            pData.savedLevel = pData.savedLevel || null;
            // gameSettings здесь не нужны, они обрабатываются в main.js
            return pData;
        }

        /**
         * Применяет купленные улучшения к начальным параметрам базы.
         * Вызывается один раз при создании экземпляра Game.
         */
        applyBaseUpgradesOnSetup() {
            console.log("Применение улучшений базы при инициализации...");
            const baseUpgrades = this.playerData?.upgrades?.base || {};

            // Сбрасываем к дефолту перед применением
            this.baseMaxHealth = 20;
            this.baseShield = { max: 0, current: 0, regenRate: 0 };
            this.baseRepairInterval = Infinity;
            this.baseTurret = null;

            // --- Улучшения Здоровья ---
            let bonusHealth = 0;
            if ((baseUpgrades.base_hp_1 || 0) >= 1) bonusHealth += 5; // Уровень 1
            if ((baseUpgrades.base_hp_2 || 0) >= 1) bonusHealth += 8; // Уровень 2
            if ((baseUpgrades.base_hp_3 || 0) >= 1) bonusHealth += 12; // Уровень 3
            this.baseMaxHealth += bonusHealth;
            this.health = this.baseMaxHealth; // Устанавливаем начальное здоровье равным максимальному
            console.log(` -> Базовое здоровье увеличено на ${bonusHealth}. Итого: ${this.baseMaxHealth}`);

            // --- Улучшения Щита ---
            if ((baseUpgrades.base_shield_1 || 0) >= 1) {
                this.baseShield.max = 25; // Легкий щит
                this.baseShield.regenRate = 0.1; // Примерная скорость регенерации (10% за волну?)
                console.log(` -> Активирован Легкий Щит (${this.baseShield.max} HP).`);
            }
            if ((baseUpgrades.base_shield_2 || 0) >= 1) {
                this.baseShield.max = 75; // Тяжелый щит (перезаписывает легкий)
                console.log(` -> Щит улучшен до Тяжелого (${this.baseShield.max} HP).`);
            }
            if ((baseUpgrades.base_shield_regen_1 || 0) >= 1) {
                this.baseShield.regenRate = 0.2; // Улучшенная регенерация
                console.log(` -> Регенерация щита улучшена.`);
            }
            this.baseShield.current = this.baseShield.max; // Щит изначально полный

            // --- Пассивный Ремонт ---
            if ((baseUpgrades.base_repair_1 || 0) >= 1) {
                this.baseRepairInterval = 60; // 1 HP в 60 секунд
                console.log(` -> Активирован Нано-Ремонт (1 HP / ${this.baseRepairInterval}с).`);
                // TODO: Улучшение ремонта 'base_repair_2' должно изменять this.baseRepairInterval
            } else {
                this.baseRepairInterval = Infinity; // Ремонт отключен
            }

            // --- Базовая Турель ---
            if ((baseUpgrades.base_turret_1 || 0) >= 1) {
                console.log(" -> Активация базовой турели...");
                // Создаем "виртуальную" башню для базы
                // Координаты - примерные, можно уточнить
                const baseX = this.mapWidthPixels * (this.path[this.path.length - 1]?.x || 0.5);
                const baseY = this.mapHeightPixels * (this.path[this.path.length - 1]?.y || 1.0) - 30; // Чуть выше конца пути

                // Базовые характеристики турели
                let turretConfig = {
                    type: 'base_turret', // Уникальный тип
                    range: 100, fireRate: 0.4, damage: 10,
                    colorRGBA: [0.9, 0.9, 0.1, 1.0], // Цвет для отладки
                    projectileSpeed: 500, projectileColorRGBA: [1.0, 1.0, 0.8, 1.0], projectileBaseSize: 4,
                    shootsProjectile: true, canTargetGround: true, canTargetAir: true // Бьет всех
                };

                // Применяем улучшения к турели
                if ((baseUpgrades.base_turret_rate_1 || 0) >= 1) {
                    turretConfig.fireRate *= 1.2; // +20%
                    console.log("   -> Скорострельность турели улучшена.");
                }
                if ((baseUpgrades.base_turret_dmg_1 || 0) >= 1) {
                    turretConfig.damage += 5; // +5 урона
                    console.log("   -> Урон турели улучшен.");
                }

                // Создаем экземпляр Tower для турели
                // Используем специальную конфигурацию
                try {
                    // Передаем null вместо стандартного конфига, т.к. мы его создали сами
                    this.baseTurret = new window.Tower(baseX, baseY, turretConfig);
                    // Устанавливаем уровень в 0, т.к. это не стандартная башня с уровнями
                    this.baseTurret.level = 0;
                    // Важно: Базовая турель не должна получать баффы от других башен
                    // Можно добавить флаг или переопределить recalculateStats
                    this.baseTurret.isBaseDefense = true; // Добавим флаг
                    console.log(" -> Экземпляр базовой турели создан.");
                } catch (e) {
                    console.error("Ошибка создания базовой турели:", e);
                    this.baseTurret = null;
                }
            } else {
                this.baseTurret = null; // Турель не куплена
            }

            // --- Другие пассивные бонусы ---
            if ((baseUpgrades.base_resource_1 || 0) >= 1) {
                const startBonus = Math.floor(this.resources * 0.1);
                this.resources += startBonus;
                console.log(` -> Получен бонус к стартовым ресурсам: +${startBonus} (10%). Итого: ${this.resources}`);
            }

        } // Конец applyBaseUpgradesOnSetup

        /** Применяет бонус к стартовым ресурсам, если он куплен */
        applyStartingResourceBonus() {
            const baseUpgrades = this.playerData?.upgrades?.base || {};
            if ((baseUpgrades.base_resource_1 || 0) >= 1) {
                const startBonus = Math.floor(this.resources * 0.1); // Считаем бонус от ТЕКУЩИХ ресурсов
                this.resources += startBonus;
                console.log(` -> Получен бонус к стартовым ресурсам: +${startBonus} (10%). Итого: ${this.resources}`);
            }
        }

        /**
         * Начисляет бонусы от ферм, срабатывающие в начале волны.
         * Вызывается из WaveManager.
         */
        handleWaveStartBonuses() {
            let totalBonus = 0;
            for (const tower of this.towers) {
                if (tower.type === 'resource' && tower.waveStartBonusValue > 0) {
                    totalBonus += tower.waveStartBonusValue;
                }
            }
            if (totalBonus > 0) {
                this.resources += totalBonus;
                console.log(`Начислен бонус начала волны от ферм: +${totalBonus} ресурсов. Итого: ${Math.floor(this.resources)}`);
                this.updateUI(); // Обновляем отображение ресурсов
            }
        } // Конец handleWaveStartBonuses


        /**
         * Продает выделенную башню.
         * Возвращает 70% от общей вложенной стоимости, удаляет башню с поля и обновляет сетку.
         */
        sellSelectedTower() {
            // 1. Проверяем, выделена ли башня
            if (!this.selectedTower) {
                console.warn("sellSelectedTower: No tower selected.");
                return; // Ничего не делаем, если башня не выбрана
            }

            const towerToSell = this.selectedTower;
            console.log(`Attempting to sell tower: ${towerToSell.type} (Level ${towerToSell.level + 1}) at [${towerToSell.x.toFixed(0)}, ${towerToSell.y.toFixed(0)}]`);

            // 2. Рассчитываем сумму возврата (70% от общей стоимости)
            const totalCost = towerToSell.getTotalCost(); // Используем новый метод

// --- VVV Учитываем бонус к продаже от Фермы VVV ---
            let refundPercent = 0.70; // Базовый процент возврата
            if (towerToSell.type === 'resource' && towerToSell.sellValueIncreaseBonus > 0) {
                refundPercent += towerToSell.sellValueIncreaseBonus;
                // Ограничим на всякий случай (хотя ограничение есть в applyTowerTypeUpgrades)
                refundPercent = Math.min(refundPercent, 0.95); // Максимум 95% возврата
                console.log(` -> Sell bonus applied! New refund percent: ${refundPercent * 100}%`);
            }

            const refundAmount = Math.floor(totalCost * 0.7); // Округляем вниз
            console.log(` -> Total cost: ${totalCost}, Refund (70%): ${refundAmount}`);

            // 3. Добавляем ресурсы игроку
            this.resources += refundAmount;

            // 4. Удаляем башню из массива башен
            const towerIndex = this.towers.findIndex(t => t === towerToSell);
            if (towerIndex > -1) {
                this.towers.splice(towerIndex, 1);
                console.log(` -> Tower removed from towers array (index ${towerIndex}).`);
            } else {
                console.error("sellSelectedTower: Selected tower not found in the towers array!");
                // Продолжаем, но это странно
            }

            // 5. Обновляем сетку: делаем ячейку снова доступной для строительства
            const gridCoords = this.getGridCoordsFromWorld(towerToSell.x, towerToSell.y);
            if (gridCoords) {
                const cell = this.grid[gridCoords.row]?.[gridCoords.col];
                if (cell) {
                    cell.tower = null; // Убираем ссылку на башню
                    cell.buildable = true; // Делаем ячейку доступной
                    cell.debugColorRGBA = [1.0, 1.0, 1.0, 0.1]; // Возвращаем цвет дебаг-сетки (опционально)
                    console.log(` -> Grid cell [${gridCoords.col}, ${gridCoords.row}] marked as buildable.`);
                } else {
                    console.error(`sellSelectedTower: Grid cell not found at [${gridCoords.col}, ${gridCoords.row}]!`);
                }
            } else {
                console.error(`sellSelectedTower: Could not get grid coordinates for the sold tower!`);
            }

            // 6. Сбрасываем выделение
            this.selectedTower = null;
            console.log(" -> Tower deselected.");

            // --- VVV Проигрываем звук продажи (можно использовать звук постройки временно) VVV ---
            console.log("Game: Attempting to play 'tower_placed' sound (for selling)...");
            if (window.audioManager) {
                window.audioManager.playSound('tower_placed'); // TODO: Заменить на звук продажи, если он появится
            } else {
                console.warn("Game: Cannot play sound for selling, audioManager not found.");
            }
            if (window.audioManager) { window.audioManager.playSound('tower_placed'); }

            // ===>>> ВОТ ИСПРАВЛЕНИЕ: Пересчитываем статы СРАЗУ ПОСЛЕ улучшения <<<===
            console.log(`AttemptUpgrade: Forcing recalculateStats for upgraded tower (${this.selectedTower.type})`);
            // Передаем текущий список башен для контекста (хотя Аура себя не баффает)
            this.selectedTower.recalculateStats(this.towers);
            // Теперь this.selectedTower.buffValue должно быть актуальным
            console.log(`AttemptUpgrade: Stats recalculated. Current buffValue: ${this.selectedTower.buffValue?.toFixed(3)}`);
            // ===>>> КОНЕЦ ИСПРАВЛЕНИЯ <<<===

            // Обновляем UI ресурсов
            this.updateUI();
            // Обновляем панель информации о башне (теперь она прочитает АКТУАЛЬНЫЕ статы)
            if (typeof window.updateTowerSelectionUI === 'function') {
                setTimeout(window.updateTowerSelectionUI, 0);
            }

            console.log(`Tower sold successfully. Resources: ${Math.floor(this.resources)}`);
        } // Конец sellSelectedTower

        /** Пытается улучшить выделенную башню. */
        attemptUpgradeSelectedTower() {
            // 1. Проверка, выделена ли вообще какая-то башня
            if (!this.selectedTower) {
                console.log("Upgrade attempt: No tower selected.");
                return; // Выход, если башня не выбрана
            }

            // 2. Получаем данные для следующего уровня улучшения у самой башни
            const upgradeData = this.selectedTower.getNextUpgradeData();

            // 3. Проверка, возможно ли улучшение (не макс. уровень?)
            if (!upgradeData) {
                console.log(`Upgrade attempt: Tower ${this.selectedTower.type} is at max level (${this.selectedTower.level + 1}) or cannot be upgraded.`);
                // TODO: Показать сообщение игроку (например, анимацией кнопки улучшения)
                return; // Выход, если улучшать некуда
            }

            // 4. Получаем стоимость улучшения
            const cost = upgradeData.cost;
            console.log(`Upgrade attempt for ${this.selectedTower.type}: Level ${this.selectedTower.level + 1} -> ${this.selectedTower.level + 2}. Cost=${cost}, Have=${Math.floor(this.resources)}`);

            // 5. Проверка наличия достаточного количества ресурсов
            if (this.resources >= cost) {
                // --- Ресурсов достаточно, производим улучшение ---
                console.log("Upgrade attempt: Resources sufficient.");

                // 5.1 Списываем ресурсы
                this.resources -= cost;

                // 5.2 Вызываем метод upgrade у самой башни
                // Этот метод должен вернуть true при успехе, false при внутренней ошибке
                const success = this.selectedTower.upgrade();

                // 5.3 Обработка результата улучшения
                if (success) { // Если башня успешно улучшилась
                    console.log(`Tower upgraded successfully to level ${this.selectedTower.level}`); // level уже увеличен внутри upgrade()

                    // --- VVV Лог ПЕРЕД попыткой проигрывания звука VVV ---
                    console.log("Game: Attempting to play 'tower_placed' sound (for upgrade)...");
                    // --- ^^^ ---
                    // 5.3.1 Проигрываем звук (используем тот же, что и при постройке)
                    if (window.audioManager) {
                         window.audioManager.playSound('tower_placed');
                    } else {
                         console.warn("Game: Cannot play 'tower_placed' sound for upgrade, audioManager not found.");
                    }
                    // --- ^^^ Конец блока звука ^^^ ---

                    // 5.3.2 Обновляем UI ресурсов
                    this.updateUI();
                    // 5.3.3 Обновляем панель информации о башне (т.к. статы/стоимость изменились)
                    if (typeof window.updateTowerSelectionUI === 'function') {
                        // Вызываем асинхронно, чтобы дать DOM время обновиться, если нужно
                        setTimeout(window.updateTowerSelectionUI, 0);
                    }
                    // TODO: Добавить визуальный эффект УЛУЧШЕНИЯ на самой башне
                } else {
                    // Неожиданная ситуация: upgrade() вернул false, хотя ресурсы проверили
                    console.error(`Upgrade failed unexpectedly for tower ${this.selectedTower.type} after resource check!`);
                    // Возвращаем ресурсы игроку на всякий случай
                    this.resources += cost;
                    // Возможно, стоит обновить UI еще раз
                    this.updateUI();
                }
            } else { // Не хватает ресурсов
                console.log("Upgrade attempt: Not enough resources.");
                // TODO: Показать сообщение игроку (например, анимацией кнопки/цены)
            }
        } // Конец функции attemptUpgradeSelectedTower

        /** Пересоздает объекты для анимации паузы. */
        resetPauseAnimation () {
            console.log( "Game: Resetting pause animation objects..." );
            this.initPauseAnimationObjects();
        }

        /** Активирует режим паузы БЕЗ показа меню паузы. */
        pauseSimple () {
            if (this.isRunning && !this.isPaused) {
                this.isPaused = true;
                console.log( 'Game: Paused (Simple)' );
                //this.activeRipples = []; // Сброс эффектов
                if (this.uiPauseButton) this.uiPauseButton.textContent = '▶️'; // Обновляем иконку UI
            }
        }

        /** Обновляет Матрицу Проекции на основе текущей камеры и размера GL буфера. */
        updateProjectionMatrix () {
            if (!this.gl) return;
            const canvasWidth = this.gl.drawingBufferWidth;
            const canvasHeight = this.gl.drawingBufferHeight;
            if (canvasWidth <= 0 || canvasHeight <= 0) return;
            const worldViewWidth = canvasWidth / this.cameraZoom;
            const worldViewHeight = canvasHeight / this.cameraZoom;
            const left = this.cameraX - worldViewWidth / 2;
            const right = this.cameraX + worldViewWidth / 2;
            const top = this.cameraY - worldViewHeight / 2; // Y растет вниз, top < bottom
            const bottom = this.cameraY + worldViewHeight / 2;
            mat4.ortho( this.projectionMatrix , left , right , bottom , top , -1 , 1 );
        }

        /** Извлекает и обрабатывает узлы пути из объекта Polyline слоя "PathDefinition" карты Tiled. */
        initPathFromMapData () {
            this.path = [];
            if (!this.mapData) {
                console.warn( "Game: Cannot init path, mapData missing." );
                return;
            }
            const pathLayer = this.mapData.layers.find( layer => layer.name === "PathDefinition" && layer.type === "objectgroup" );
            if (!pathLayer || !pathLayer.objects) {
                console.warn( "Game: Layer 'PathDefinition' not found or empty." );
                return;
            }
            const pathObject = pathLayer.objects.find( obj => obj.polyline );
            if (!pathObject || !pathObject.polyline || pathObject.polyline.length < 2) {
                console.warn( "Game: Polyline object not found or has < 2 points in 'PathDefinition'." );
                return;
            }

            if (this.mapWidthPixels <= 0 || this.mapHeightPixels <= 0) {
                console.error( "Game: Cannot convert path nodes - invalid map dimensions." );
                return;
            }

            // Конвертируем координаты точек полилинии (относительные к объекту)
            // в относительные координаты карты (0-1)
            this.path = pathObject.polyline.map( point => ( {
                x : ( pathObject.x + point.x ) / this.mapWidthPixels ,
                y : ( pathObject.y + point.y ) / this.mapHeightPixels
            } ) );
            console.log( `Game: Path initialized from Polyline with ${this.path.length} nodes.` );
        }

        /** Инициализирует игровую сетку, блокируя ячейки пути и NoBuild зон. */
        initGrid () {
            console.log( "Game: Initializing TILE-BASED grid logic..." );
            if (!this.mapData || this.gridCols <= 0 || this.gridRows <= 0 || this.mapTileWidth <= 0 || this.mapTileHeight <= 0) {
                console.warn( "Game: Cannot initialize grid - invalid map data or dimensions." );
                this.grid = [];
                return;
            }

            const pathVisualLayer = this.mapData.layers.find( layer => layer.name === "PathVisuals" && layer.type === "tilelayer" );
            if (!pathVisualLayer) {
                console.warn( "Game: 'PathVisuals' tile layer not found. Path cells won't be blocked by tiles." );
            } else if (pathVisualLayer.width !== this.gridCols || pathVisualLayer.height !== this.gridRows) {
                console.error( "Game: 'PathVisuals' layer dimensions mismatch map dimensions! Path blocking may be incorrect." );
            } else {
                console.log( "Game: Found 'PathVisuals' layer for path blocking." );
            }

            let noBuildRects = [];
            const noBuildLayer = this.mapData.layers.find( layer => layer.name === "NoBuildZones" && layer.type === "objectgroup" );
            if (noBuildLayer && noBuildLayer.objects) {
                noBuildRects = noBuildLayer.objects.map( obj => ( {
                    x : obj.x || 0 ,
                    y : obj.y || 0 ,
                    width : obj.width || 0 ,
                    height : obj.height || 0
                } ) ).filter( rect => rect.width > 0 && rect.height > 0 );
                console.log( `Game: Found ${noBuildRects.length} NoBuildZone rectangles (World Coords).` );
            } else {
                console.warn( "Game: 'NoBuildZones' object layer not found or has no objects." );
            }

            this.grid = [];
            for (let r = 0; r < this.gridRows; r++) {
                this.grid[ r ] = [];
                for (let c = 0; c < this.gridCols; c++) {
                    const cellWorldCenterX = ( c + 0.5 ) * this.mapTileWidth;
                    const cellWorldCenterY = ( r + 0.5 ) * this.mapTileHeight;
                    let canBuild = true;

                    // Блокировка по слою пути
                    if (pathVisualLayer && pathVisualLayer.data) {
                        const layerIndex = r * this.gridCols + c;
                        if (layerIndex >= 0 && layerIndex < pathVisualLayer.data.length && pathVisualLayer.data[ layerIndex ] > 0) {
                            canBuild = false;
                        }
                    }

                    // Блокировка по NoBuild зонам (если еще не запрещено)
                    if (canBuild && noBuildRects.length > 0) {
                        for (const rect of noBuildRects) {
                            if (cellWorldCenterX >= rect.x && cellWorldCenterX < ( rect.x + rect.width ) && cellWorldCenterY >= rect.y && cellWorldCenterY < ( rect.y + rect.height )) {
                                canBuild = false;
                                break;
                            }
                        }
                    }

                    this.grid[ r ][ c ] = {
                        buildable : canBuild , tower : null ,
                        centerX : cellWorldCenterX , centerY : cellWorldCenterY ,
                        debugColorRGBA : ( canBuild ? [ 1.0 , 1.0 , 1.0 , 0.1 ] : null )
                    };
                }
            }
            // Восстанавливаем башни в сетке (если они были)
            for (const tower of this.towers) {
                const gridCoords = this.getGridCoordsFromWorld( tower.x , tower.y );
                if (gridCoords) {
                    const {col , row} = gridCoords;
                    if (this.grid[ row ]?.[ col ]) {
                        this.grid[ row ][ col ].buildable = false;
                        this.grid[ row ][ col ].tower = tower;
                        this.grid[ row ][ col ].debugColorRGBA = null;
                    }
                } else {
                    console.warn( `Game: Tower at World(${tower.x.toFixed( 0 )}, ${tower.y.toFixed( 0 )}) is outside the grid.` );
                }
            }
            console.log( "Game: TILE-BASED Grid initialized." );
        }

        /** Создает объекты (рыбки, пузырьки) для фоновой анимации в режиме паузы. */
        initPauseAnimationObjects () {
            this.pauseFish = [];
            this.pauseBubbles = [];
            let width = window.innerWidth;
            let height = window.innerHeight;
            if (this.gl) {
                width = this.gl.drawingBufferWidth;
                height = this.gl.drawingBufferHeight;
            } else if (this.canvas) {
                width = this.canvas.width;
                height = this.canvas.height;
            }
            if (width <= 0) width = DEFAULT_BASE_WIDTH;
            if (height <= 0) height = width * ( 9 / 16 );

            for (let i = 0; i < NUM_PAUSE_FISH; i++) {
                this.pauseFish.push( {
                    x : Math.random() * width ,
                    y : Math.random() * height ,
                    size : 15 + Math.random() * 15 ,
                    speedX : ( Math.random() - 0.5 ) * 40 ,
                    speedY : ( Math.random() - 0.5 ) * 15 ,
                    currentVisualSize : 0
                } );
            }

            const minBubbleSize = 8;
            const maxBubbleSize = 25;
            const minBubbleSpeedY = 20;
            const speedFactor = 1.5;
            for (let i = 0; i < NUM_PAUSE_BUBBLES; i++) {
                const size = minBubbleSize + Math.random() * ( maxBubbleSize - minBubbleSize );
                const speedY = -( minBubbleSpeedY + ( size - minBubbleSize ) * speedFactor );
                const initialY = height + 5 + Math.random() * height * 0.8;
                let color;
                if (size < 12) color = [ 1.7 , 1.8 , 2.0 , 0.35 + Math.random() * 0.1 ]; else if (size < 16) color = [ 1.7 , 1.8 , 2.0 , 0.32 + Math.random() * 0.1 ]; else if (size < 20) color = [ 1.7 , 1.8 , 2.0 , 0.29 + Math.random() * 0.15 ]; else color = [ 1.7 , 1.8 , 2.0 , 0.25 + Math.random() * 0.15 ];
                this.pauseBubbles.push( {
                    x : Math.random() * width ,
                    y : initialY ,
                    size : size ,
                    speedY : speedY ,
                    colorRGBA : color ,
                    currentVisualSize : 0
                } );
            }
            console.log( `Game: Pause animation objects initialized (${this.pauseFish.length} fish, ${this.pauseBubbles.length} bubbles).` );
        }

        /** Обновляет положение и состояние объектов анимации паузы. */
        updatePauseAnimation ( deltaTime ) {
            if (!this.showPauseAnimations) return;
            if (!this.gl) return;
            const width = this.gl.drawingBufferWidth;
            const height = this.gl.drawingBufferHeight;
            if (width <= 0 || height <= 0) return;

            let screenScaleFactor = 1.0;
            if (this.mapWidthPixels > 0) screenScaleFactor = width / this.mapWidthPixels;
            else screenScaleFactor = width / DEFAULT_BASE_WIDTH;

            for (const fish of this.pauseFish) {
                fish.x += fish.speedX * deltaTime;
                fish.y += fish.speedY * deltaTime;
                fish.currentVisualSize = Math.max( 5 , fish.size * screenScaleFactor );
                const halfSize = fish.currentVisualSize / 2;
                if (fish.speedX > 0 && fish.x - halfSize > width) fish.x = -halfSize; else if (fish.speedX < 0 && fish.x + halfSize < 0) fish.x = width + halfSize;
                if (fish.speedY > 0 && fish.y - halfSize > height) fish.y = -halfSize; else if (fish.speedY < 0 && fish.y + halfSize < 0) fish.y = height + halfSize;
            }
            for (const bubble of this.pauseBubbles) {
                bubble.y += bubble.speedY * deltaTime;
                bubble.currentVisualSize = Math.max( 3 , bubble.size * screenScaleFactor );
                const halfSize = bubble.currentVisualSize / 2;
                if (bubble.y + halfSize < 0) {
                    bubble.y = height + halfSize + Math.random() * height * 0.2;
                    bubble.x = Math.random() * width;
                    const minBubbleSize = 8;
                    const maxBubbleSize = 25;
                    bubble.size = minBubbleSize + Math.random() * ( maxBubbleSize - minBubbleSize );
                    const minBubbleSpeedY = 20;
                    const speedFactor = 1.5;
                    bubble.speedY = -( minBubbleSpeedY + ( bubble.size - minBubbleSize ) * speedFactor );
                    bubble.colorRGBA[ 3 ] = 0.4 + Math.random() * 0.3;
                }
            }
        }

        /** Обновляет текстовое содержимое элементов UI. */
        updateUI () {
            if (this.uiPauseButton) this.uiPauseButton.textContent = this.isPaused ? '▶️' : '⏸️';
            if (this.uiResources) this.uiResources.textContent = Math.floor( this.resources ); // Отображаем целые ресурсы
            if (this.uiHealth) {
                this.uiHealth.textContent = this.health;
                this.uiHealth.style.color = this.health < 5 ? 'red' : 'white';
            }
            // --- VVV Обновление Щита VVV ---
            if (this.uiShieldContainer && this.uiShield) {
                const shieldMax = this.baseShield?.max || 0;
                const shieldCurrent = this.baseShield?.current || 0;

                // Показываем контейнер только если есть максимальный щит
                const showShield = shieldMax > 0;
                this.uiShieldContainer.classList.toggle('hidden', !showShield);

                if (showShield) {
                    // Обновляем текст щита
                    this.uiShield.textContent = `${Math.round(shieldCurrent)}/${shieldMax}`;

                    // Добавляем классы для стилизации в CSS
                    this.uiShield.classList.toggle('low', shieldCurrent > 0 && shieldCurrent <= shieldMax * 0.3); // Меньше 30%
                    this.uiShield.classList.toggle('broken', shieldCurrent <= 0); // Щит пробит
                }
            }
            // --- ^^^ Конец обновления Щита ^^^ ---

            if (this.uiWaveInfo && this.waveManager) {
                let waveText = "";
                const currentWaveNum = this.waveManager.getCurrentWaveNumber();
                const allWavesLaunched = this.waveManager.areAllWavesLaunched();
                // ---> ПОЛУЧАЕМ ПРАВИЛЬНОЕ ЗНАЧЕНИЕ ЗДЕСЬ <---
                const totalLogicalWaves = this.waveManager.getTotalWaves();

                if (this.waveManager.isWaveActive()) {
                    // ---> ИСПОЛЬЗУЕМ ПРАВИЛЬНОЕ ЗНАЧЕНИЕ <---
                    waveText = `Волна: ${currentWaveNum} / ${totalLogicalWaves}`;
                } else {
                    if (!allWavesLaunched) {
                        waveText = `След. волна: ${this.waveManager.getTimeToNextWave().toFixed(1)}с`;
                    } else if (this.enemies.length > 0) {
                        // ---> ИСПОЛЬЗУЕМ ПРАВИЛЬНОЕ ЗНАЧЕНИЕ <---
                        waveText = `Волна: ${currentWaveNum} / ${totalLogicalWaves} (Зачистка...)`;
                    } else if (this.health > 0 && this.isRunning) {
                        waveText = `Победа!`;
                    } else {
                        waveText = this.health <= 0 ? `Поражение` : `Ожидание...`;
                    }
                }
                this.uiWaveInfo.textContent = waveText;
            } else if (this.uiWaveInfo) {
                this.uiWaveInfo.textContent = 'Загрузка...';
            }

            if (this.uiFps) this.uiFps.textContent = this.fps.toFixed( 1 );
        }

        /** Обновляет внешний вид кнопок скорости. */
        updateSpeedButtonsUI () {
            // console.log(`Обновление UI кнопок скорости. Текущая скорость: ${this.gameSpeed}`);
            for (const speedKey in this.uiSpeedButtons) {
                const button = this.uiSpeedButtons[ speedKey ];
                if (button) {
                    button.classList.toggle( 'active' , parseFloat( speedKey ) === this.gameSpeed );
                }
            }
        }

        /** Запускает или перезапускает игровой процесс. */
        start () {
            this.isRunning = true;
            this.isPaused = false;
            this.lastTime = performance.now();
            this.resources = 100;
            this.health = 20; // Стартовые значения
            this.enemies = [];
            this.towers = [];
            this.projectiles = [];
            this.activeRipples = [];
            this.gameSpeed = 1.0;
            this.baseMaxHealth = 20; // Сбрасываем к дефолту перед применением улучшений
            this.applyBaseUpgradesOnSetup(); // Применяет улучшения к базе (HP, щит, турель, ремонт)
            // this.health уже установлен в applyBaseUpgradesOnSetup
            this.applyStartingResourceBonus(); // Применяет бонус к ресурсам ПОСЛЕ установки базовых

            this.health = this.baseMaxHealth; // Устанавливаем стартовое здоровье
            this.baseShield.current = this.baseShield.max; // Восстанавливаем щит при рестарте
            this.baseRepairTimer = 0; // Сбрасываем таймер ремонта


            // Сброс камеры
            this.cameraX = this.mapWidthPixels / 2;
            this.cameraY = this.mapHeightPixels / 2;
            this.recalculateMinZoom(); // Обновляем мин. зум
            const initialCanvasWidth = this.gl.drawingBufferWidth;
            const initialCanvasHeight = this.gl.drawingBufferHeight;
            if (initialCanvasWidth > 0 && initialCanvasHeight > 0) {
                const zoomX = initialCanvasWidth / this.mapWidthPixels;
                const zoomY = initialCanvasHeight / this.mapHeightPixels;
                this.cameraZoom = Math.min( zoomX , zoomY );
                this.cameraZoom = Math.max( this.minZoom , Math.min( this.maxZoom , this.cameraZoom ) );
            } else {
                this.cameraZoom = 1.0;
            }
            this.updateProjectionMatrix(); // Обновляем проекцию

            if (this.waveManager) this.waveManager.reset();
            this.initGrid(); // Переинициализируем сетку

            // Сброс FPS и качества
            this.frameCount = 0;
            this.lastFpsUpdateTime = performance.now();
            this.fps = 0;
            this.qualityCheckStartTime = performance.now();
            this.qualityCheckFrameCount = 0;
            this.qualityCheckComplete = false;
            this.lowQualityMode = false;
            if (this.renderer) this.renderer.setQualityMode( this.lowQualityMode );
            this.lastFrameTimestamp = performance.now(); // Для FPS limit

            this.updateUI();
            this.updateSpeedButtonsUI();
            if (this.uiPauseButton) this.uiPauseButton.textContent = '⏸️';
            // hideInGamePauseMenu() вызывается из main.js перед start

            if (this.animationFrameId) cancelAnimationFrame( this.animationFrameId );
            this.gameLoop( this.lastTime );
            console.log( 'Game: Loop started.' );
        }

        /** Останавливает игровой цикл. */
        stop () {
            if (!this.isRunning) return;
            console.log( 'Game.stop(): Остановка игрового цикла...' );
            this.isRunning = false;
            // this.isPaused = true; // Ставим на паузу на всякий случай
            if (this.animationFrameId) {
                cancelAnimationFrame( this.animationFrameId );
                this.animationFrameId = null;
                console.log( 'Game.stop(): Кадр анимации отменен.' );
            }
            // Не скрываем меню паузы здесь, это делает main.js при выходе в меню
            console.log( 'Game.stop(): Последовательность остановки завершена.' );
        }

        /** Активирует режим паузы и ПОКАЗЫВАЕТ меню паузы. */
        pause () {
            if (this.isRunning && !this.isPaused) {
                this.isPaused = true;
                console.log( 'Game: Paused (with Menu)' );
                //this.activeRipples = [];
                if (this.uiPauseButton) this.uiPauseButton.textContent = '▶️';
                // Показ меню паузы теперь инициируется из main.js через window.showInGamePauseMenu
                if (typeof window.showInGamePauseMenu === 'function') {
                    window.showInGamePauseMenu();
                } else {
                    console.warn( "Game.pause: Функция window.showInGamePauseMenu не найдена." );
                }
            }
        }

        /** Снимает игру с паузы и СКРЫВАЕТ меню паузы. */
        resume () {
            if (this.isRunning && this.isPaused) {
                this.isPaused = false;
                console.log( 'Game: Resumed' );
                this.lastTime = performance.now(); // Сбрасываем время для расчета deltaTime
                this.activeRipples = [];
                this.updateSpeedButtonsUI(); // Обновляем кнопки скорости
                if (this.uiPauseButton) this.uiPauseButton.textContent = '⏸️';
                // Скрытие меню паузы теперь инициируется из main.js через window.hideInGamePauseMenu
                if (typeof window.hideInGamePauseMenu === 'function') {
                    window.hideInGamePauseMenu();
                } else {
                    console.warn( "Game.resume: Функция window.hideInGamePauseMenu не найдена." );
                }
                this.lastFrameTimestamp = performance.now(); // Сброс для FPS limit
            }
        }

        /** Устанавливает новую скорость игры. */
        setGameSpeed ( speed ) {
            if (this.availableSpeeds.includes( speed )) {
                if (this.gameSpeed !== speed) {
                    this.gameSpeed = speed;
                    console.log( `Game: Скорость установлена на ${this.gameSpeed}x` );
                    this.updateSpeedButtonsUI(); // Обновляем UI кнопок
                }
            } else {
                console.warn( `Game: Недопустимая скорость игры: ${speed}.` );
            }
        }

        /** Пересчитывает минимальный зум, чтобы карта помещалась на экране. */
        recalculateMinZoom () {
            if (!this.gl || !this.mapWidthPixels || !this.mapHeightPixels || this.mapWidthPixels <= 0 || this.mapHeightPixels <= 0) {
                this.minZoom = 0.1;
                return;
            }
            const canvasWidth = this.gl.drawingBufferWidth;
            const canvasHeight = this.gl.drawingBufferHeight;
            if (canvasWidth <= 0 || canvasHeight <= 0) {
                this.minZoom = 0.1;
                return;
            }
            const zoomToFitWidth = canvasWidth / this.mapWidthPixels;
            const zoomToFitHeight = canvasHeight / this.mapHeightPixels;
            // Минимальный зум теперь - чтобы карта вписалась
            this.minZoom = Math.max( zoomToFitWidth , zoomToFitHeight );
            this.minZoom = Math.max( MIN_ZOOM , this.minZoom ); // Не меньше абсолютного минимума
            this.maxZoom = MAX_ZOOM; // Макс зум константа
            console.log( `Recalculated minZoom: ${this.minZoom.toFixed( 3 )} (max: ${this.maxZoom})` );
            // Корректируем текущий зум, если он вышел за новые рамки
            const oldZoom = this.cameraZoom;
            this.cameraZoom = Math.max( this.minZoom , Math.min( this.maxZoom , this.cameraZoom ) );
            if (this.cameraZoom !== oldZoom) {
                console.log( `Adjusting current cameraZoom (${oldZoom.toFixed( 3 )}) to ${this.cameraZoom.toFixed( 3 )}.` );
                this.updateProjectionMatrix(); // Обновляем матрицу, если зум изменился
            }
        }

        /** Главная функция игрового цикла. */
        gameLoop ( currentTime ) {
            // Запрос следующего кадра как можно раньше
            if (this.isRunning) {
                this.animationFrameId = requestAnimationFrame( this.gameLoop.bind( this ) );
            } else {
                this.animationFrameId = null;
                return; /* Выход, если игра остановлена */
            }

            try {
                // Расчет времени кадра
                const rawDeltaTime = ( currentTime - this.lastTime ) / 1000.0;
                this.lastTime = currentTime;
                this.deltaTime = Math.min( rawDeltaTime , 0.1 ); // Ограничение шага
                const effectiveDeltaTime = this.isPaused ? 0 : ( this.deltaTime * this.gameSpeed );
                const currentTimeSeconds = currentTime / 1000.0;

                // Проверка качества (если еще не завершена)
                if (!this.qualityCheckComplete) {
                    this.qualityCheckFrameCount++;
                    const qualityCheckElapsed = currentTime - this.qualityCheckStartTime;
                    if (qualityCheckElapsed >= QUALITY_CHECK_DURATION_MS) {
                        const avgFps = ( this.qualityCheckFrameCount / qualityCheckElapsed ) * 1000;
                        this.lowQualityMode = avgFps < LOW_FPS_THRESHOLD;
                        this.qualityCheckComplete = true;
                        console.log( `Quality Check Complete: Avg FPS = ${avgFps.toFixed( 1 )}. Low Quality Mode: ${this.lowQualityMode}` );
                        if (this.renderer) this.renderer.setQualityMode( this.lowQualityMode );
                    }
                }

                // Очистка старых эффектов ряби
                if (this.renderer?.rippleFadeTime && this.activeRipples.length > 0) {
                    const fadeTime = this.renderer.rippleFadeTime;
                    this.activeRipples = this.activeRipples.filter( ripple => ( currentTimeSeconds - ripple.startTime ) <= fadeTime );
                }

                // Расчет FPS
                this.frameCount++;
                const timeSinceLastFpsUpdate = currentTime - this.lastFpsUpdateTime;
                if (timeSinceLastFpsUpdate >= 1000) {
                    this.fps = this.frameCount / ( timeSinceLastFpsUpdate / 1000.0 );
                    this.frameCount = 0;
                    this.lastFpsUpdateTime = currentTime;
                }

                // Обновление UI и анимации паузы
                this.updateUI();
                // Обновление анимации паузы (ТОЛЬКО если игра на паузе)
                if (this.isPaused) {
                    this.updatePauseAnimation(this.deltaTime); // Передаем реальное deltaTime, т.к. анимация должна идти всегда с одинаковой скоростью
                }

                // Обновление игровой логики
                this.update( effectiveDeltaTime ); // Передаем effectiveDeltaTime

                // Отрисовка сцены
                if (this.renderer) {
                    const cameraInfo = { x: this.cameraX, y: this.cameraY, zoom: this.cameraZoom };

                    // --- VVV Определяем, можно ли строить ВЫБРАННУЮ башню ---
                    let canAffordSelectedType = false;
                    if (this.currentlyPlacingTowerType && window.TOWER_TYPES) {
                        const config = window.TOWER_TYPES[this.currentlyPlacingTowerType];
                        if (config) {
                            canAffordSelectedType = this.resources >= config.cost;
                        }
                    }
                    // --- ^^^ ---

                    this.renderer.drawScene(
                        this.projectionMatrix, currentTime / 1000.0, this.isPaused, cameraInfo,
                        this.towers, this.enemies, this.projectiles, this.grid,
                        this.showPauseAnimations ? this.pauseFish : [],
                        this.showPauseAnimations ? this.pauseBubbles : [],
                        this.activeRipples,
                        this.selectedTower,
                        this.currentlyPlacingTowerType,
                        canAffordSelectedType // <-- VVV Передаем новый параметр VVV
                    );
                } else {
                    console.error( "Game: Renderer not available for drawing!" );
                    this.stop();
                }

            } catch (error) {
                console.error( "Error inside gameLoop:" , error );
                this.stop();
            }
        }

                /** Обновляет состояние всех игровых объектов и систем. Вызывается каждый кадр. */
        update ( effectiveDeltaTime ) {
             // 1. Проверка наличия WebGL контекста (на всякий случай)
             if (!this.gl) {
                  console.error("Game.update: WebGL context lost or not available!");
                  this.stop(); // Останавливаем игру при потере контекста
                  return;
             }

             // 2. Выход, если игра на паузе
             // effectiveDeltaTime будет равен 0, если isPaused=true или gameSpeed=0
             if (effectiveDeltaTime <= 0) {
                 // Никакой логики игры не обновляем, только рендеринг будет работать
                 return;
             }

             // 3. Получаем актуальные размеры карты (на случай, если они могут меняться)
             const mapW = this.mapWidthPixels;
             const mapH = this.mapHeightPixels;
             // Добавим проверку на валидность размеров карты
             if (mapW <= 0 || mapH <= 0) {
                 console.error("Game.update: Invalid map dimensions!", mapW, mapH);
                 return; // Не можем обновить логику без размеров карты
             }


             // 4. Обновляем WaveManager (управление волнами)
             if (this.waveManager) {
                 // Передаем время с учетом скорости (для спавна) и реальное время (для таймера между волнами)
                 this.waveManager.update( effectiveDeltaTime , this.deltaTime );
             } else {
                 console.warn("Game.update: WaveManager not found!");
             }

            // --- VVV ЛОГИКА ПАССИВНОГО РЕМОНТА БАЗЫ VVV ---
            if (this.health < this.baseMaxHealth && this.baseRepairInterval < Infinity) {
                this.baseRepairTimer += effectiveDeltaTime;
                if (this.baseRepairTimer >= this.baseRepairInterval) {
                    this.baseRepairTimer -= this.baseRepairInterval;
                    this.health = Math.min(this.baseMaxHealth, this.health + 1); // Лечим 1 HP
                    console.log(`База отремонтирована на 1 HP. Текущее здоровье: ${this.health}`);
                    this.updateUI(); // Обновляем UI здоровья
                }
            }
            // --- ^^^ ---

             // 5. Обновляем врагов (движение, проверка состояния)
             // Идем по массиву с конца, чтобы безопасно удалять элементы
             for (let i = this.enemies.length - 1; i >= 0; i--) {
                 const enemy = this.enemies[ i ];

                 // Вызываем метод update самого врага
                 enemy.update( effectiveDeltaTime , mapW , mapH );

                 // Проверяем, активен ли враг ПОСЛЕ обновления
                 if (!enemy.isActive) {
                     // Обрабатываем причину деактивации
                     if (enemy.justDied) { // Враг был убит
                         this.resources += enemy.reward; // Начисляем награду
                         // console.log(`Enemy died, reward: ${enemy.reward}. Total resources: ${Math.floor(this.resources)}`);
                         // TODO: Добавить звук смерти врага, если он есть
                         // if (window.audioManager) window.audioManager.playSound('enemy_death');
                     } else if (enemy.reachedEnd) { // Враг дошел до базы
                         let damageToHealth = 1; // Урон, который пройдет до здоровья
                         if (this.baseShield.current > 0) { // Если щит есть
                             const shieldDamage = Math.min(this.baseShield.current, 1); // Урон по щиту не больше 1
                             this.baseShield.current -= shieldDamage;
                             damageToHealth = 1 - shieldDamage; // Урон здоровью = 1 - поглощенный щитом
                             // console.log(`Щит поглотил ${shieldDamage}. Осталось: ${this.baseShield.current}`);
                             // --- VVV Вызываем updateUI ЗДЕСЬ, чтобы сразу обновить щит VVV ---
                             this.updateUI(); // Обновляем UI немедленно после изменения щита
                         }

                         // Применяем урон к здоровью, если он прошел
                         if (damageToHealth > 0) {
                             this.health -= damageToHealth;
                             // console.warn(`Враг прошел! Урон здоровью: ${damageToHealth}. Здоровье: ${this.health}`);
                             if (window.audioManager) audioManager.playSound('enemy_leaked');
                             // --- VVV Вызываем updateUI и здесь, если урон прошел по здоровью VVV ---
                             this.updateUI(); // Обновляем UI немедленно после изменения здоровья
                             // --- ^^^ ---
                         }
                         // --- ^^^ Конец логики щита ^^^ ---
                         // Проигрываем звук утечки
                         if (window.audioManager) {
                              window.audioManager.playSound('enemy_leaked');
                         } else {
                              console.warn("Game: Cannot play 'enemy_leaked' sound, audioManager not found.");
                         }
                         // --- ^^^ Конец блока звука ^^^ ---

                         // Проверяем, не закончилось ли здоровье базы
                         if (this.health <= 0 && this.isRunning) {
                             console.log("Game Over triggered by enemy leak.");
                             this.gameOver(); // Запускаем процесс проигрыша
                             return; // Прерываем текущий кадр update, т.к. игра окончена
                         }
                     }
                     // Удаляем неактивного врага из массива
                     this.enemies.splice( i , 1 );
                 }
             } // Конец цикла по врагам

                    // --- VVV ЛОГИКА БАЗОВОЙ ТУРЕЛИ VVV ---
                    let baseTurretProjectiles = [];
                    if (this.baseTurret) {
                        // Переопределяем recalculateStats, чтобы она не получала баффы
                        this.baseTurret.recalculateStats = () => { /* Пустая функция */ };
                        // Фильтруем цели для турели (бьет всех)
                        const turretTargets = this.enemies.filter(enemy => enemy.isActive);
                        // Обновляем турель (передаем пустой список allTowers, чтобы не баффалась)
                        const turretResult = this.baseTurret.update(effectiveDeltaTime, turretTargets, this.isPaused, []);
                        if (turretResult?.projectileData) {
                            baseTurretProjectiles.push(turretResult.projectileData);
                            // TODO: Звук выстрела базовой турели?
                        }
                    }
                    // --- ^^^ ---


                    // Обновляем башни игроков
                    const projectilesToCreate = [];
                    let generatedResources = 0;
                    for (const tower of this.towers) {
                        // Пропускаем базовую турель, если вдруг она попала в массив towers
                        if (tower === this.baseTurret || tower.isBaseDefense) continue;

                        // --- VVV Применяем улучшения к БАЗОВЫМ статам башни ЗДЕСЬ VVV ---
                        // Делаем это перед recalculateStats, который учитывает баффы от других башен
                        this.applyTowerTypeUpgrades(tower); // Вызываем новый метод
                        // --- ^^^ ---
                        // Фильтруем цели для башни на основе ее возможностей и типа врага
                        const targetableEnemies = this.enemies.filter(enemy =>
                            (enemy.isFlying && (tower.canTargetAir ?? false)) || // Атакуем летуна, если башня может бить воздух
                            (!enemy.isFlying && (tower.canTargetGround ?? true)) // Атакуем наземного, если башня может бить землю (по умолчанию true)
                        );

                        // Вызываем метод update башни, передавая отфильтрованный список врагов
                        const updateResult = tower.update(effectiveDeltaTime, targetableEnemies, this.isPaused, this.towers);

                        // Если башня что-то вернула (создала снаряд, ресурсы и т.д.)
                        if (updateResult) {
                            if (updateResult.generateResources) {
                                generatedResources += updateResult.generateResources;
                            }
                            if (updateResult.projectileData) {
                                projectilesToCreate.push(updateResult.projectileData);
                            }
                            // if (updateResult.meleeAttackData) {
                            //     meleeAttacks.push(updateResult.meleeAttackData);
                            // }
                            // TODO: Звук выстрела/атаки башни
                        }
                    } // Конец цикла по башням

            // Добавляем сгенерированные ресурсы
            if (generatedResources > 0) {
                this.resources += generatedResources;
            }

            const allProjectilesToCreate = [...projectilesToCreate, ...baseTurretProjectiles];


                    // 7. Создаем новые снаряды на основе данных от башен
             for (const data of allProjectilesToCreate) {
                 if (data.isIceEffect === true) {
                     console.log(`%cGame.js about to create Projectile with data:`, 'color: orange; font-weight: bold;', data);
                 }

                 const newProjectile = new window.Projectile(
                     data.startX, data.startY, data.target, data.damage, data.speed,
                     data.colorRGBA, data.baseSize, data.aoeRadius, data.aoeDamage,
                     data.slowFactor, data.slowDuration,
                     // --- VVV Убедись, что эти параметры передаются из data VVV ---
                     data.stunFactor, data.stunDuration, data.isCrit,
                     data.isIceEffect // <-- Передаем значение из data!
                     // --- ^^^ ---
                 );

                 // Добавляем снаряд в игру, только если он был успешно создан и активен
                 if (newProjectile.isActive) { this.projectiles.push( newProjectile ); }
             }

             // 8. Обновляем существующие снаряды (движение, проверка столкновений)
             // Идем по массиву с конца для безопасного удаления
                    for (let i = this.projectiles.length - 1; i >= 0; i--) {
                        const p = this.projectiles[ i ];
                        const targetBaseSize = p.target?.baseSize || 0;
                        const hitResult = p.update( effectiveDeltaTime , mapW , mapH , targetBaseSize );

                        if (hitResult !== false) {
                            this.projectiles.splice( i , 1 );
                            if (typeof hitResult === 'object' && hitResult.targetHit) {
                                // Применяем AoE эффект, если он есть
                                // --- VVV Передаем параметры стана в applyAoEEffects VVV ---
                                if (hitResult.aoeRadius > 0 && ( hitResult.aoeDamage > 0 || hitResult.slowFactor > 0 || hitResult.stunFactor > 0 )) {
                                    this.applyAoEEffects(
                                        hitResult.impactX, hitResult.impactY, hitResult.aoeRadius,
                                        hitResult.aoeDamage, hitResult.slowFactor, hitResult.slowDuration,
                                        hitResult.stunFactor, hitResult.stunDuration,
                                        hitResult.isIceEffect, // <<< НОВЫЙ ПАРАМЕТР
                                        p.target
                                    );
                                }
                                // --- ^^^ ---
                            }
                        }
                    } // Конец цикла по снарядам

                // 9. Проверка на победу
             // Условия: игра запущена, здоровье > 0,
             // *ХОТЯ БЫ ОДНА ВОЛНА БЫЛА ЗАПУЩЕНА*, все волны запущены,
             // текущая волна неактивна, и на поле 0 врагов.
             if ( this.isRunning &&
                this.health > 0 &&
                // --- VVV ДОБАВЛЕНО УСЛОВИЕ VVV ---
                this.waveManager?.getCurrentWaveNumber() > 0 && // Убедимся, что хотя бы одна волна была запущена/пройдена
                // --- ^^^ ---
                this.waveManager?.areAllWavesLaunched() &&
               !this.waveManager?.isWaveActive() &&
                this.enemies.length === 0
              )
           {
               console.log("Victory condition met!");
               this.gameWin(); // Запускаем процесс победы
           }

             // 10. Обновляем UI в конце кадра (убрано отсюда, т.к. updateUI вызывается в gameLoop)
             // this.updateUI();

         } // Конец функции update

        /**
         * Применяет купленные улучшения ИЗ ДЕРЕВА к базовым характеристикам конкретной башни.
         * Вызывается перед tower.recalculateStats в методе update.
         * @param {Tower} tower - Экземпляр башни для модификации.
         */
        applyTowerTypeUpgrades(tower) {
            const towerType = tower.type;
            const towerUpgrades = this.playerData?.upgrades?.[towerType] || {};

            // --- Получаем "чистые" базовые статы для ТЕКУЩЕГО УРОВНЯ башни ---
            let currentLevelBaseStats = { ...tower.baseConfig }; // Копия конфига Ур.1
            for (let i = 0; i < tower.level; i++) {
                const lvlUpgradeData = tower.baseConfig.upgrades?.[i];
                if (lvlUpgradeData) {
                    for(const key in lvlUpgradeData) {
                        if (key.startsWith('delta')) {
                            const statKey = key.substring(5).charAt(0).toLowerCase() + key.substring(6);
                            currentLevelBaseStats[statKey] = (currentLevelBaseStats[statKey] || 0) + (lvlUpgradeData[key] || 0);
                        } else if (key !== 'upgradeCost' && key !== 'colorRGBA' && key !== 'projectileColorRGBA') {
                            // Если это не дельта, а абсолютное значение - перезаписываем (хотя мы перешли на дельты)
                            // currentLevelBaseStats[key] = lvlUpgradeData[key];
                        }
                    }
                }
            }
            // Применяем "чистые" статы к рабочим базовым статам башни
            tower.baseRange = currentLevelBaseStats.range ?? 0;
            tower.baseFireRate = currentLevelBaseStats.fireRate ?? 0;
            // ... присваиваем ВСЕ остальные tower.base... = currentLevelBaseStats... ...
            tower.baseDamage = currentLevelBaseStats.damage ?? 0;
            tower.baseAoeRadius = currentLevelBaseStats.aoeRadius ?? 0;
            tower.baseAoeDamage = currentLevelBaseStats.aoeDamage ?? 0;
            tower.baseSlowFactor = currentLevelBaseStats.slowFactor ?? 0;
            tower.baseSlowDuration = currentLevelBaseStats.slowDuration ?? 0;
            tower.baseResourceRate = currentLevelBaseStats.resourceRate ?? 0;
            tower.baseBuffRadius = currentLevelBaseStats.buffRadius ?? 0;
            tower.baseBuffValue = currentLevelBaseStats.buffValue ?? 0;
            tower.baseProjectileSpeed = currentLevelBaseStats.projectileSpeed ?? 500;
            tower.baseProjectileBaseSize = currentLevelBaseStats.projectileBaseSize ?? 4;

            // --- Сбрасываем флаги/бонусы способностей ПЕРЕД применением улучшений дерева ---
            tower.waveStartBonusValue = 0; // Ферма
            tower.sellValueIncreaseBonus = 0; // Ферма
            tower.hasDualEffect = false; // Аура
            tower.canUseDualMode = false;
            tower.hasShrapnel = false;
            tower.hasDoubleTap = false;
            tower.armorPiercingBonus = 0;
            tower.hasIceSplash = false;
            tower.hasCritChance = false;
            tower.critChanceValue = 0;
            tower.critDamageMultiplier = 1.5; // Дефолтный множитель крита
            tower.airDamageBonus = 0;
            tower.hasConcussionStun = false;
            tower.stunFactor = 0.8; // Сила замедления стана (80%)
            tower.stunDuration = 0.5; // Длительность стана
            tower.hasMeleeCleave = false;
            // Сбросить другие флаги, если они появятся

            // Если улучшений из дерева нет, выходим
            if (Object.keys(towerUpgrades).length === 0) {
                return;
            }

            // --- Применяем бонусы от ДЕРЕВА к рабочим базовым статам ---
            for (const nodeId in towerUpgrades) {
                const purchasedLevel = towerUpgrades[nodeId];
                if (purchasedLevel <= 0) continue;
                const nodeData = window.UPGRADE_TREES[towerType]?.nodes.find(n => n.id === nodeId);
                if (!nodeData) continue;

                // --- Применение Stat Boost ---
                if (nodeData.type === 'stat_boost') {
                    const stat = nodeData.stat;
                    const baseValueKey = `base${stat.charAt(0).toUpperCase() + stat.slice(1)}`;
                    const initialBaseValue = tower.baseConfig[stat] ?? 0; // Изначальное значение Ур.1
                    if (tower[baseValueKey] !== undefined) {
                        let bonusPerLevel = nodeData.value;
                        let totalLevelMultiplier = purchasedLevel;
                        let totalBonus = 0;
                        // --- VVV Уточняем расчет % от базы для Ауры VVV ---
                        if (nodeData.valueType === 'percent' || nodeData.valueType === 'percent_of_base') {
                            // Для Ауры (buffValue, buffRadius) и Фермы (resourceRate) считаем % от ИЗНАЧАЛЬНОЙ базы
                            totalBonus = initialBaseValue * (bonusPerLevel * totalLevelMultiplier);
                        } else { // flat
                            totalBonus = bonusPerLevel * totalLevelMultiplier;
                        }
                        // --- ^^^ ---
                        tower[baseValueKey] += totalBonus;
                    }
                }
                // --- Применение Multi Stat Boost (Глубокая заморозка) ---
                else if (nodeData.type === 'multi_stat_boost' && nodeData.effects) {
                    nodeData.effects.forEach(effect => {
                        const stat = effect.stat;
                        const baseValueKey = `base${stat.charAt(0).toUpperCase() + stat.slice(1)}`;
                        const initialBaseValue = tower.baseConfig[stat] ?? 0;
                        if (tower[baseValueKey] !== undefined) {
                            let bonusPerLevel = effect.value;
                            let totalLevelMultiplier = purchasedLevel; // У этого узла maxLevel = 1
                            let totalBonus = 0;
                            if (effect.valueType === 'percent' || effect.valueType === 'percent_of_base') {
                                totalBonus = initialBaseValue * (bonusPerLevel * totalLevelMultiplier);
                            } else { // flat
                                totalBonus = bonusPerLevel * totalLevelMultiplier;
                            }
                            tower[baseValueKey] += totalBonus;
                        }
                    });
                }
                // --- Применение New Ability ---
                else if (nodeData.type === 'new_ability') {
                    if (nodeData.abilityId === 'std_shrapnel') tower.hasShrapnel = true;
                    if (nodeData.abilityId === 'std_double_tap') tower.hasDoubleTap = true;
                    if (nodeData.abilityId === 'ice_splash') {
                        tower.hasIceSplash = true;
                        // Можно задать параметры сплеша здесь или жестко в tower.update
                        // tower.iceSplashDamage = 5;
                        // tower.iceSplashRadius = 25;
                    }
                    if (nodeData.abilityId === 'aoe_stun') tower.hasConcussionStun = true;
                    if (nodeData.abilityId === 'melee_cleave') tower.hasMeleeCleave = true;
                    if (nodeData.abilityId === 'sniper_crit_chance') { // Корректируем ID способности крита
                        tower.hasCritChance = true;
                        tower.critChanceValue = nodeData.value; // Запоминаем шанс крита
                    }
                    if (nodeData.abilityId === 'buff_dual_effect') {
                        tower.hasDualEffect = true;
                        console.log(`Activated ability: ${nodeId} (Dual Buff Effect) for ${towerType}`);
                    }
                }

                else if (nodeData.type === 'unlock_mode') {
                    if (towerType === 'buff' && nodeData.modeId === 'dual') {
                        tower.canUseDualMode = true; // Разрешаем использовать двойной режим
                        // Добавляем 'dual' в список доступных режимов, если его там нет
                        if (!tower.availableBuffModes.includes('dual')) {
                            tower.availableBuffModes.push('dual');
                        }
                        console.log(`Unlocked DUAL buff mode for tower ${tower.type}`);
                    }
                    // Можно добавить другие разблокируемые режимы здесь
                }
                // --- Применение Passive Bonus ---
                else if (nodeData.type === 'passive_bonus') {
                    if (nodeData.bonusId === 'armor_piercing' || nodeData.bonusId === 'melee_armor_piercing') {
                        tower.armorPiercingBonus += nodeData.value * purchasedLevel;
                    }
                    if (nodeData.bonusId === 'sniper_air_damage') {
                        tower.airDamageBonus += nodeData.value * purchasedLevel;
                    }
                    if (nodeData.bonusId === 'sniper_crit_damage') {
                        tower.critDamageMultiplier = nodeData.value; // Устанавливаем новый множитель
                    }
                    if (nodeData.bonusId === 'wave_start_bonus') {
                        // Суммируем бонус от всех уровней (если maxLevel > 1)
                        tower.waveStartBonusValue += nodeData.value * purchasedLevel;
                        console.log(`Applied passive bonus: ${nodeId} (wave_start_bonus +${nodeData.value * purchasedLevel}) for ${towerType}`);
                    }
                    if (nodeData.bonusId === 'sell_value_increase') {
                        // Суммируем бонус к ПРОЦЕНТУ возврата
                        tower.sellValueIncreaseBonus += nodeData.value * purchasedLevel;
                        // Ограничиваем максимальный бонус, чтобы не продать дороже 100%
                        // 0.7 (базовый возврат) + 0.1 (бонус) = 0.8 (80%) - пример
                        tower.sellValueIncreaseBonus = Math.min(tower.sellValueIncreaseBonus, 0.2); // Макс бонус 20% -> итого 90%
                        console.log(`Applied passive bonus: ${nodeId} (sell_value_increase +${(nodeData.value * purchasedLevel * 100).toFixed(0)}%) for ${towerType}`);
                    }
                }
            } // Конец цикла по купленным улучшениям дерева

            // Финальная проверка и логирование (для отладки)
            // console.log(`Tower ${tower.type} Lvl ${tower.level+1} final base stats after tree upgrades:`, {
            //     dmg: tower.baseDamage, rate: tower.baseFireRate, range: tower.baseRange, slowF: tower.baseSlowFactor, slowD: tower.baseSlowDuration, //...
            //     critChance: tower.critChanceValue, critMult: tower.critDamageMultiplier, armorPierce: tower.armorPiercingBonus, airDmg: tower.airDamageBonus, //...
            //     hasCleave: tower.hasMeleeCleave, hasStun: tower.hasConcussionStun //...
            // });

        } // Конец applyTowerTypeUpgrades

        /**
         * Применяет урон, замедление и/или стан по области.
         * @param {number} impactX - Центр AoE X.
         * @param {number} impactY - Центр AoE Y.
         * @param {number} radius - Радиус AoE.
         * @param {number} damage - Урон в AoE.
         * @param {number} slowFactor - Фактор замедления в AoE.
         * @param {number} slowDuration - Длительность замедления в AoE.
         * @param {number} [stunFactor=0] - Фактор стана в AoE. // <<< Новый параметр
         * @param {number} [stunDuration=0] - Длительность стана в AoE. // <<< Новый параметр
         * @param {Mouse} [excludeTarget=null] - Цель, которую нужно исключить.
         */
        applyAoEEffects ( impactX , impactY , radius , damage , slowFactor , slowDuration , stunFactor = 0, stunDuration = 0, isIceEffect = false, excludeTarget = null ) { // <<< НОВЫЙ ПАРАМЕТР
            const radiusSq = radius * radius;
            for (const enemy of this.enemies) {
                // Игнорируем неактивных, исключенную цель и летающих (если AoE не бьет по воздуху - пока бьет)
                if (!enemy.isActive || enemy === excludeTarget /* || enemy.isFlying */ ) continue;
                const dx = enemy.worldX - impactX; const dy = enemy.worldY - impactY;
                const distanceSq = dx * dx + dy * dy;
                if (distanceSq <= radiusSq) {
                    // --- VVV Передаем все параметры в takeDamage VVV ---
                    enemy.takeDamage(damage, slowFactor, slowDuration, stunFactor, stunDuration, isIceEffect);
                    // --- ^^^ ---
                }
            }
        } // Конец applyAoEEffects

        /** Размещает башню выбранного типа в указанной ячейке сетки. */
        placeTower ( col , row ) {
            console.log(`--- placeTower called: Col=${col}, Row=${row} ---`); // Лог начала вызова

            // --- Проверки возможности постройки ---
            // 1. Проверка координат сетки
            if (!this.grid || row < 0 || row >= this.gridRows || col < 0 || col >= this.gridCols || !this.grid[ row ]?.[ col ]) {
                console.warn( `Game: Invalid TILE coords for placeTower: [${col}, ${row}]` );
                return; // Выход, если координаты некорректны
            }
            // 2. Получение данных ячейки
            const cell = this.grid[ row ][ col ];
            // 3. Проверка, можно ли строить в этой ячейке (доступна и пуста)
            if (!cell.buildable || cell.tower) {
                console.log( `Game: Cannot build at TILE [${col}, ${row}] (Buildable: ${cell.buildable}, Tower: ${!!cell.tower})` );
                return; // Выход, если строить нельзя
            }

            // 4. Получение типа башни, которую пытаемся поставить
            const towerTypeKey = this.currentlyPlacingTowerType;
            if (!towerTypeKey) { // Доп. проверка на всякий случай
                console.warn("placeTower called with no tower type selected.");
                return; // Выход, если тип не выбран
            }

            // 5. Получение конфигурации для этого типа башни
            const towerConfig = window.TOWER_TYPES[ towerTypeKey ]; // Берем из глобальных
            if (!towerConfig) {
                console.error( `Game: Unknown tower type selected: '${towerTypeKey}'` );
                return; // Выход, если конфиг не найден
            }

            // 6. Проверка наличия ресурсов у игрока
            if (this.resources < towerConfig.cost) {
                console.log( `Game: Not enough resources for ${towerTypeKey} tower! Need ${towerConfig.cost}, have ${Math.floor( this.resources )}` );
                // TODO: Визуальная обратная связь игроку (например, мигание индикатора ресурсов)
                return; // Выход, если ресурсов не хватает
            }

            // --- Все проверки пройдены, строим башню ---
            console.log(`Game: Placing tower ${towerTypeKey} at [${col}, ${row}]...`);

            // 1. Списываем ресурсы
            this.resources -= towerConfig.cost;

            // 2. Определяем мировые координаты центра ячейки
            const towerWorldX = cell.centerX;
            const towerWorldY = cell.centerY;

            // 3. Создаем новый экземпляр башни
            const newTower = new window.Tower( towerWorldX , towerWorldY , towerConfig );

            // ===> НОВЫЙ ВЫЗОВ: Применяем улучшения дерева СРАЗУ к новой башне <===
            console.log(`placeTower: Applying tree upgrades immediately to new tower (${newTower.type})...`);
            this.applyTowerTypeUpgrades(newTower);
// Добавим лог, чтобы проверить флаг после применения улучшений
            console.log(`placeTower: ... Tree upgrades applied. Resulting canUseDualMode: ${newTower.canUseDualMode}, availableBuffModes: [${newTower.availableBuffModes?.join(', ')}]`);
// ===> КОНЕЦ НОВОГО ВЫЗОВА <===

            // 4. Добавляем башню в общий список
            this.towers.push(newTower);

            // 5. Обновляем состояние ячейки сетки
            cell.buildable = false; // Ячейка больше не доступна для постройки
            cell.tower = newTower;  // Сохраняем ссылку на башню в ячейке
            cell.debugColorRGBA = null; // Убираем цвет дебаг-сетки, если он был

            for (const tower of this.towers) {
                // Вызываем recalculateStats для КАЖДОЙ башни, передавая ей текущий список всех башен
                // Базовая турель проигнорирует баффы внутри recalculateStats, если там есть проверка isBaseDefense
                tower.recalculateStats(this.towers);
            }

            // --- VVV Лог ПЕРЕД попыткой проигрывания звука VVV ---
            console.log("Game: Attempting to play 'tower_placed' sound...");
            // --- ^^^ ---

            // 6. Проигрываем звук установки башни (если AudioManager доступен)
            if (window.audioManager) {
                 window.audioManager.playSound('tower_placed');
            } else {
                 // Предупреждение, если AudioManager не найден (на всякий случай)
                 console.warn("Game: Cannot play 'tower_placed' sound, audioManager not found.");
            }

            // 7. Логируем успешное размещение и обновляем UI
            console.log( `Game: Placed ${towerTypeKey} tower at TILE [${col}, ${row}]. Resources left: ${Math.floor( this.resources )}` );
            this.updateUI(); // Обновляем отображение ресурсов

            // 8. Опционально: Обновляем панель ВЫДЕЛЕННОЙ башни, если она есть
            if (this.selectedTower && typeof window.updateTowerSelectionUI === 'function') {
                console.log("placeTower: Triggering UI update for selected tower after stat recalculation.");
                setTimeout(window.updateTowerSelectionUI, 0); // Обновляем асинхронно
            }
        } // Конец функции placeTower

        /** Создает и добавляет нового врага (мышь) указанного типа. */
        spawnEnemy(waveConfig) {
            // Проверка основных зависимостей
            if (!this.path || this.path.length === 0 || !this.gl) {
                console.warn("Game: Cannot spawn enemy - Path or GL context missing.");
                return;
            }
            const mapW = this.mapWidthPixels;
            const mapH = this.mapHeightPixels;
            if (mapW <= 0 || mapH <= 0) {
                console.warn("Game: Cannot spawn enemy - Invalid map dimensions.");
                return;
            }

            // --- Определяем тип (ОБЯЗАТЕЛЬНОЕ ПОЛЕ в waveConfig теперь!) ---
            // Если тип не указан, спавнить не будем или выведем ошибку
            const enemyType = waveConfig.type;
            if (!enemyType) {
                console.error("Game: Cannot spawn enemy - 'type' is missing in waveConfig:", waveConfig);
                return; // Тип обязателен
            }

            // Формируем ключ для текстуры
            const textureKey = `mouse_${enemyType}`;
            const enemyTexture = this.textures[textureKey];

            // Проверяем текстуру
            if (!enemyTexture) {
                console.error(`Game: Cannot spawn enemy - Texture '${textureKey}' not found!`);
                console.log("Available texture keys:", Object.keys(this.textures));
                return;
            }

            // --- VVV НОВАЯ ЛОГИКА ПОЛУЧЕНИЯ КОНФИГА VVV ---

            // 1. Получаем базовый конфиг для данного типа врага
            const baseConfig = this.enemyConfigs[enemyType];
            if (!baseConfig) {
                // Если для указанного типа нет базового конфига (ошибка в enemyConfigs)
                console.error(`Game: Cannot spawn enemy - Base config not found for type '${enemyType}'! Check this.enemyConfigs in Game constructor.`);
                return;
            }

            // 2. Создаем финальный конфиг:
            //    - Берем значение из waveConfig, ЕСЛИ оно там ЕСТЬ (не undefined).
            //    - Иначе берем значение из baseConfig.
            const finalConfig = {
                // Статы, которые МОЖНО переопределить в waveConfig
                health: waveConfig.health !== undefined ? waveConfig.health : baseConfig.health,
                speed:  waveConfig.speed  !== undefined ? waveConfig.speed  : baseConfig.speed,
                reward: waveConfig.reward !== undefined ? waveConfig.reward : baseConfig.reward,

                // Статы, которые ВСЕГДА берутся из базового конфига типа
                sizeFactor: baseConfig.sizeFactor,
                isFlying:   baseConfig.isFlying
            };
            // --- ^^^ КОНЕЦ НОВОЙ ЛОГИКИ КОНФИГА ^^^ ---

            // Логируем перед созданием (можно закомментировать после отладки)
            console.log(`Spawning enemy: Type=${enemyType}, TextureKey=${textureKey}, Config=`, finalConfig);

            try {
                // Создаем новый экземпляр Mouse
                const newMouse = new window.Mouse(
                    enemyType,                  // Тип ('standard', 'armored', ...)
                    finalConfig,                // Финальный конфиг (статы)
                    this.path,                  // Путь на карте
                    mapW,                       // Ширина карты
                    mapH,                       // Высота карты
                    enemyTexture,               // КОНКРЕТНАЯ WebGL текстура
                    this.mouseSheetWidth,       // Ожидаемая ширина листа спрайтов
                    this.mouseSheetHeight,      // Ожидаемая высота листа спрайтов
                    MOUSE_BASE_SIZE             // Базовый размер для расчета displaySize
                );


                // Если мышь успешно создана и активна, добавляем ее в массив
                if (newMouse.isActive) {
                    this.enemies.push(newMouse);
                } else {
                    // Предупреждение, если конструктор Mouse по какой-то причине вернул неактивную мышь
                    console.warn(`Game: Failed to spawn an active enemy of type ${enemyType}. Constructor returned inactive state.`);
                }
            } catch (error) {
                // Обработка ошибок, которые могли возникнуть ВНУТРИ конструктора Mouse
                console.error(`Game: Error creating Mouse instance (Type: ${enemyType}):`, error);
            }
        } // Конец spawnEnemy

        /** Вызывается при победе. */
        gameWin () {
            if (!this.isRunning) return;
            console.log( "ПОБЕДА! Все волны зачищены!" );
            const finalHealth = this.health;
            this.isRunning = false; // Останавливаем логику перед stop
            this.stop(); // Останавливаем цикл рендеринга
            if (typeof window.handleGameEnd === 'function') {
                setTimeout( () => window.handleGameEnd( 'win' , finalHealth ) , 10 );
            } else {
                console.error( "Функция window.handleGameEnd не найдена" );
                if (typeof window.showMainMenu === 'function') setTimeout( window.showMainMenu , 50 );
            }
        }

        /** Вызывается при проигрыше. */
        gameOver () {
            if (!this.isRunning) return;
            console.error( "ПОРАЖЕНИЕ! Здоровье базы иссякло." );
            this.isRunning = false; // Останавливаем логику перед stop
            this.stop(); // Останавливаем цикл рендеринга
            if (typeof window.handleGameEnd === 'function') {
                setTimeout( () => window.handleGameEnd( 'lose' ) , 10 );
            } else {
                console.error( "Функция window.handleGameEnd не найдена" );
                if (typeof window.showMainMenu === 'function') setTimeout( window.showMainMenu , 50 );
            }
        }

        /** Обрабатывает ресайз окна/canvas. */
        onResize () {
            console.log( 'Game: Resize detected.' );
            if (this.gl && this.gl.drawingBufferWidth > 0 && this.gl.drawingBufferHeight > 0) {
                if (this.renderer) {
                    try {
                        this.renderer.createFramebuffers();
                    } catch (e) {
                        console.error( "Game: Error recreating framebuffer on resize:" , e );
                        this.stop();
                        alert( "Ошибка рендеринга после изменения размера." );
                        return;
                    }
                } else {
                    console.error( "Game: Cannot resize - Renderer not available!" );
                }
                this.recalculateMinZoom(); // Пересчитываем зум
            } else {
                console.warn( "Game: Skipping framebuffer recreation on resize due to zero dimensions or missing GL context." );
            }
            // initGrid() не нужен при ресайзе, сетка привязана к карте
            this.initPauseAnimationObjects(); // Пересоздаем анимацию паузы под новый размер
            this.updateProjectionMatrix(); // Обновляем матрицу проекции
            console.log( 'Game: Resize processed.' );
        }

        /** Обрабатывает НАЖАТИЕ указателя (мышь или палец). */
        handlePointerDown ( event ) {
            this.activePointers.set( event.pointerId , {
                id : event.pointerId ,
                x : event.clientX ,
                y : event.clientY ,
                startX : event.clientX ,
                startY : event.clientY
            } );
            if (this.activePointers.size === 1) {
                this.isPanning = false;
                this.isPinching = false;
                this.didPanOrPinch = false;
                this.lastPinchDistance = null;
                if (this.canvas) this.canvas.style.cursor = 'grab';
            } else if (this.activePointers.size === 2) {
                this.isPanning = false;
                this.lastPinchDistance = this.calculatePinchDistance();
                this.isPinching = false;
                if (this.canvas) this.canvas.style.cursor = 'default';
            }
        }

        /** Обрабатывает ДВИЖЕНИЕ указателя. */
        handlePointerMove ( event ) {
            const pointerInfo = this.activePointers.get( event.pointerId );
            if (!pointerInfo) return;
            pointerInfo.x = event.clientX;
            pointerInfo.y = event.clientY;

            // Пан одним пальцем/мышью
            if (this.activePointers.size === 1 && !this.isPinching) {
                const dxSinceStart = pointerInfo.x - pointerInfo.startX;
                const dySinceStart = pointerInfo.y - pointerInfo.startY;
                const distSq = dxSinceStart * dxSinceStart + dySinceStart * dySinceStart;
                if (!this.isPanning && distSq >= PAN_DRAG_THRESHOLD_SQ) {
                    this.isPanning = true;
                    this.didPanOrPinch = true;
                    if (this.canvas) this.canvas.style.cursor = 'grabbing';
                }
                if (this.isPanning) {
                    if (this.lastPanX === undefined) {
                        this.lastPanX = pointerInfo.startX;
                        this.lastPanY = pointerInfo.startY;
                    }
                    const dx = event.clientX - this.lastPanX;
                    const dy = event.clientY - this.lastPanY;
                    if (Math.abs( dx ) > 0 || Math.abs( dy ) > 0) {
                        const worldDx = dx / this.cameraZoom;
                        const worldDy = dy / this.cameraZoom;
                        this.moveCamera( -worldDx , -worldDy );
                    }
                    this.lastPanX = event.clientX;
                    this.lastPanY = event.clientY;
                }
            }
            // Зум двумя пальцами
            else if (this.activePointers.size === 2) {
                this.isPanning = false;
                const currentDistance = this.calculatePinchDistance();
                if (currentDistance !== null && this.lastPinchDistance !== null) {
                    const distanceChange = Math.abs( currentDistance - this.lastPinchDistance );
                    if (!this.isPinching && distanceChange >= PINCH_THRESHOLD) {
                        this.isPinching = true;
                        this.didPanOrPinch = true;
                    }
                    if (this.isPinching) {
                        const zoomFactor = currentDistance / this.lastPinchDistance;
                        const midpoint = this.calculateMidpoint();
                        if (midpoint) {
                            const rect = this.canvas.getBoundingClientRect();
                            const canvasX = midpoint.x - rect.left;
                            const canvasY = midpoint.y - rect.top;
                            const worldBeforeZoom = this.screenToWorldCoords( canvasX , canvasY );
                            if (worldBeforeZoom) {
                                const oldZoom = this.cameraZoom;
                                let newZoom = oldZoom * zoomFactor;
                                this.cameraZoom = Math.max( this.minZoom , Math.min( this.maxZoom , newZoom ) );
                                if (this.cameraZoom !== oldZoom) {
                                    this.updateProjectionMatrix();
                                    const worldAfterZoom = this.screenToWorldCoords( canvasX , canvasY );
                                    if (worldAfterZoom) {
                                        const dx = worldBeforeZoom.x - worldAfterZoom.x;
                                        const dy = worldBeforeZoom.y - worldAfterZoom.y;
                                        this.moveCamera( dx , dy );
                                    }
                                }
                            }
                        }
                    }
                    this.lastPinchDistance = currentDistance;
                }
            }
        }

        /** Обрабатывает ОТПУСКАНИЕ указателя. */
        handlePointerUp ( event ) {
            const pointerInfo = this.activePointers.get( event.pointerId );
            if (!pointerInfo) return;
            this.activePointers.delete( event.pointerId );

            if (this.activePointers.size === 0) { // Последний палец/мышь отпущен
                if (!this.didPanOrPinch) { // Если не было жеста, считаем кликом
                    const rect = this.canvas.getBoundingClientRect();
                    const canvasX = event.clientX - rect.left;
                    const canvasY = event.clientY - rect.top;
                    this.handleMapClick( canvasX , canvasY );
                }
                this.isPanning = false;
                this.isPinching = false;
                this.didPanOrPinch = false;
                this.lastPinchDistance = null;
                delete this.lastPanX;
                delete this.lastPanY;
                if (this.canvas) this.canvas.style.cursor = 'default'; // Или 'grab'
            } else if (this.activePointers.size === 1) { // Закончили пинч, остался один палец
                this.isPinching = false;
                this.lastPinchDistance = null;
                delete this.lastPanX;
                delete this.lastPanY; // Сбросить пан для оставшегося пальца
                if (this.canvas) this.canvas.style.cursor = 'grab';
            }
        }

        /** Вычисляет расстояние между первыми двумя активными указателями. */
        calculatePinchDistance () {
            if (this.activePointers.size < 2) return null;
            const pointers = Array.from( this.activePointers.values() );
            const p1 = pointers[ 0 ];
            const p2 = pointers[ 1 ];
            const dx = p1.x - p2.x;
            const dy = p1.y - p2.y;
            return Math.sqrt( dx * dx + dy * dy );
        }

        /** Вычисляет среднюю точку между первыми двумя указателями (в client коорд). */
        calculateMidpoint () {
            if (this.activePointers.size < 2) return null;
            const pointers = Array.from( this.activePointers.values() );
            const p1 = pointers[ 0 ];
            const p2 = pointers[ 1 ];
            return {x : ( p1.x + p2.x ) / 2 , y : ( p1.y + p2.y ) / 2};
        }

        /** Перемещает камеру и обновляет матрицу проекции, ограничивая выход за карту. */
        moveCamera ( worldDx , worldDy ) {
            this.cameraX += worldDx;
            this.cameraY += worldDy;
            if (this.gl && this.mapWidthPixels > 0 && this.mapHeightPixels > 0) {
                const halfViewWidth = ( this.gl.drawingBufferWidth / this.cameraZoom ) / 2;
                const halfViewHeight = ( this.gl.drawingBufferHeight / this.cameraZoom ) / 2;
                const minX = halfViewWidth;
                const maxX = this.mapWidthPixels - halfViewWidth;
                const minY = halfViewHeight;
                const maxY = this.mapHeightPixels - halfViewHeight;
                if (minX < maxX) this.cameraX = Math.max( minX , Math.min( maxX , this.cameraX ) ); else this.cameraX = this.mapWidthPixels / 2;
                if (minY < maxY) this.cameraY = Math.max( minY , Math.min( maxY , this.cameraY ) ); else this.cameraY = this.mapHeightPixels / 2;
            }
            this.updateProjectionMatrix();
        }

        /** Обрабатывает колесо мыши для зума. */
        handleWheel ( event ) {
            event.preventDefault(); // Предотвращаем прокрутку страницы
            const scrollAmount = event.deltaY;
            const zoomSpeedFactor = 0.08;
            const zoomAmount = 1.0 - ( scrollAmount * 0.001 * zoomSpeedFactor * 10 );
            const rect = this.canvas.getBoundingClientRect();
            const canvasX = event.clientX - rect.left;
            const canvasY = event.clientY - rect.top;
            const worldBeforeZoom = this.screenToWorldCoords( canvasX , canvasY );
            if (!worldBeforeZoom) return;
            const oldZoom = this.cameraZoom;
            let newZoom = oldZoom * zoomAmount;
            this.cameraZoom = Math.max( this.minZoom , Math.min( this.maxZoom , newZoom ) );
            if (this.cameraZoom === oldZoom) return;
            this.updateProjectionMatrix();
            const worldAfterZoom = this.screenToWorldCoords( canvasX , canvasY );
            if (!worldAfterZoom) return;
            const dx = worldBeforeZoom.x - worldAfterZoom.x;
            const dy = worldBeforeZoom.y - worldAfterZoom.y;
            this.moveCamera( dx , dy );
        }

        /** Обрабатывает клик по карте (после проверки жестов). */
        // Внутри класса Game в файле js/game.js

        /**
         * Обрабатывает клик по карте (после проверки жестов пана/пинча).
         * Выбирает башню, пытается улучшить выделенную или построить новую.
         * @param {number} canvasX - Координата X клика относительно Canvas.
         * @param {number} canvasY - Координата Y клика относительно Canvas.
         */
        handleMapClick(canvasX, canvasY) {
            console.log(`--- handleMapClick triggered: Screen(${canvasX.toFixed(0)}, ${canvasY.toFixed(0)}) ---`); // Лог начала

            // --- VVV ДОБАВЬ ЭТОТ БЛОК В САМОЕ НАЧАЛО ФУНКЦИИ VVV ---
            // Если игра на паузе, создаем рябь вместо взаимодействия с башнями/сеткой
            if (this.isPaused) {
                console.log(" -> Игра на паузе. Создаем эффект ряби.");
                // Необязательно: Конвертируем в мировые координаты, если они понадобятся позже
                // const worldCoords = this.screenToWorldCoords(canvasX, canvasY);

                // Добавляем данные для ряби (шейдер использует КООРДИНАТЫ ЭКРАНА)
                this.activeRipples.push({
                    screenX: canvasX, // Используем координаты клика на canvas
                    screenY: canvasY,
                    startTime: performance.now() / 1000.0 // Текущее время в секундах
                });

                // Необязательно, но полезно: ограничиваем количество одновременно активных кругов ряби
                const maxShaderRipples = 5; // Должно совпадать с MAX_RIPPLES в рендерере/шейдере
                if (this.activeRipples.length > maxShaderRipples) {
                    this.activeRipples.shift(); // Удаляем самый старый круг
                }
                // Необязательно: проиграть звук для ряби
                // if (window.audioManager) window.audioManager.playSound('ripple_sound'); // Нужно добавить 'ripple_sound' в soundFiles

            }
            // --- ^^^ КОНЕЦ ДОБАВЛЕННОГО БЛОКА ^^^ ---

            // 1. Конвертируем координаты экрана в мировые
            const worldCoords = this.screenToWorldCoords(canvasX, canvasY);

            // Если клик вне области карты (не удалось конвертировать) - снимаем выделение и выходим
            if (!worldCoords) {
                console.log(" -> Failed to convert to world coordinates (likely outside map)");
                if (this.selectedTower) {
                    console.log("Deselecting tower due to click outside map.");
                    this.selectedTower = null;
                    // Обновляем UI, чтобы убрать панель улучшения
                    if (typeof window.updateTowerSelectionUI === 'function') setTimeout(window.updateTowerSelectionUI, 0);
                }
                return; // Выход из функции
            }
            console.log(` -> World(${worldCoords.x.toFixed(0)}, ${worldCoords.y.toFixed(0)})`);

            // 2. Получаем координаты ячейки сетки по мировым координатам
            const gridCoords = this.getGridCoordsFromWorld(worldCoords.x, worldCoords.y);

            // Если клик вне сетки (но внутри карты) - снимаем выделение и выходим
            if (!gridCoords) {
                console.log(" -> Outside grid");
                if (this.selectedTower) {
                    console.log("Deselecting tower due to click outside grid.");
                    this.selectedTower = null;
                    // Обновляем UI
                    if (typeof window.updateTowerSelectionUI === 'function') setTimeout(window.updateTowerSelectionUI, 0);
                }
                return; // Выход из функции
            }
            console.log(` -> Grid[${gridCoords.col}, ${gridCoords.row}]`);

            // 3. Получаем данные ячейки сетки
            // Используем безопасный доступ ?. на случай, если gridCoords некорректны
            const cell = this.grid[gridCoords.row]?.[gridCoords.col];

            // 4. Логика в зависимости от того, что в ячейке
            if (cell?.tower) { // Клик на башню
                console.log("Clicked on existing tower.");
                if (this.selectedTower === cell.tower) { // Повторный клик на ВЫДЕЛЕННУЮ башню
                    // --- VVV ИЗМЕНЕНО: Убрано исключение для баффера VVV ---
                    console.log("Re-clicked selected tower. Attempting upgrade..."); // Общий лог
                    this.attemptUpgradeSelectedTower(); // Пытаемся улучшить ЛЮБУЮ выделенную башню
                    // --- ^^^ ---
                } else { // Клик на ДРУГУЮ башню -> ВЫДЕЛЯЕМ ее
                    this.selectedTower = cell.tower;
                    console.log(`Selected new tower: ${this.selectedTower.type}, Level ${this.selectedTower.level + 1}, BuffType: ${this.selectedTower.buffType || 'N/A'}`);
                    if (typeof window.showTowerPanel === 'function') window.showTowerPanel();
                    if (typeof window.updateTowerSelectionUI === 'function') setTimeout(window.updateTowerSelectionUI, 0);
                }
            } else { // Клик на пустую/недоступную ячейку
                console.log("Clicked on empty/invalid/non-buildable cell.");

                const wasTowerSelected = !!this.selectedTower;

                // Снимаем выделение в любом случае при клике на пустую клетку
                if (this.selectedTower) {
                    console.log("Deselecting previous tower.");
                    this.selectedTower = null;
                    // Обновляем UI, чтобы показать список башен для постройки
                    if (typeof window.updateTowerSelectionUI === 'function') setTimeout(window.updateTowerSelectionUI, 0);
                }

                // Пытаемся ПОСТРОИТЬ башню, если выполнены все условия:
                // (Логика постройки остается без изменений)
                const towerPanel = document.getElementById('tower-selection-panel');
                const isPanelVisible = towerPanel && !towerPanel.classList.contains('panel-hidden');

                if (!wasTowerSelected && this.currentlyPlacingTowerType && isPanelVisible && cell && cell.buildable)
                {
                    console.log(`Action: Attempting to place tower type: ${this.currentlyPlacingTowerType}`);
                    this.placeTower(gridCoords.col, gridCoords.row); // Вызываем постройку
                } else {
                    // Логируем причину, почему постройка не началась
                    if (wasTowerSelected) console.log("Action: Deselected tower.");
                    else if (!this.currentlyPlacingTowerType) console.log("Action: No tower type selected for placement.");
                    else if (!isPanelVisible) console.log("Action: Cannot place tower, panel is hidden.");
                    else if (!cell || !cell.buildable) console.log("Action: Cannot place tower here (cell not buildable or invalid).");
                }
            }
        } // Конец handleMapClick
            // --- ^^^ Конец новой логики клика ^^^ ---



        /** Конвертирует координаты экрана в мировые. */
        screenToWorldCoords ( screenX , screenY ) {
            if (!this.gl || this.cameraZoom <= 0) return null;
            const canvasWidth = this.gl.drawingBufferWidth;
            const canvasHeight = this.gl.drawingBufferHeight;
            if (canvasWidth <= 0 || canvasHeight <= 0) return null;
            const worldViewWidth = canvasWidth / this.cameraZoom;
            const worldViewHeight = canvasHeight / this.cameraZoom;
            const worldLeft = this.cameraX - worldViewWidth / 2;
            const worldTop = this.cameraY - worldViewHeight / 2;
            const worldX = worldLeft + ( screenX / canvasWidth ) * worldViewWidth;
            const worldY = worldTop + ( screenY / canvasHeight ) * worldViewHeight;
            return {x : worldX , y : worldY};
        }

        /** Конвертирует мировые координаты в координаты тайловой сетки. */
        getGridCoordsFromWorld ( worldX , worldY ) {
            if (this.mapTileWidth <= 0 || this.mapTileHeight <= 0) return null;
            const col = Math.floor( worldX / this.mapTileWidth );
            const row = Math.floor( worldY / this.mapTileHeight );
            if (col >= 0 && col < this.gridCols && row >= 0 && row < this.gridRows) {
                return {col , row};
            }
            return null;
        }

        // --- VVV ИСПРАВЛЕННЫЙ МЕТОД VVV ---
        /**
         * Устанавливает тип башни для следующего размещения и ТРИГГЕРИТ обновление UI.
         * @param {string} type - Ключ типа башни (e.g., 'standard', 'sniper').
         */
        selectTowerToPlace(type) {
            console.log(`==> selectTowerToPlace called with type: ${type}`); // <-- ЛОГ ЗДЕСЬ
            const isValidType = window.TOWER_TYPES && window.TOWER_TYPES[type];
            if (type === null || isValidType) {
                if (this.selectedTower) { this.selectedTower = null; }
                console.log(`Game: Selecting tower type for placement: ${type}`);
                this.currentlyPlacingTowerType = type;


                // --- ^^^ ---

                if (typeof window.updateTowerSelectionUI === 'function') { setTimeout(window.updateTowerSelectionUI, 0); }
                else { console.error("Game.selectTowerToPlace: window.updateTowerSelectionUI not found!"); }
            } else { console.warn(`Game: Attempted to select unknown tower type: ${type}`); }
        }

        /**
         * Устанавливает режим выбора цели для ВЫДЕЛЕННОЙ башни.
         * @param {string} newMode - Новый режим ('nearest', 'strongest', 'air_priority').
         */
        setSelectedTowerTargetingMode(newMode) {
            if (this.selectedTower && typeof this.selectedTower.setTargetingMode === 'function') {
                const changed = this.selectedTower.setTargetingMode(newMode);
                if (changed) {
                    console.log(`Game: Targeting mode for selected tower set to ${newMode}`);
                    if (typeof window.updateTowerSelectionUI === 'function') {
                        setTimeout(window.updateTowerSelectionUI, 0); // Обновляем UI
                    }
                } else {
                    console.log(`Game: Targeting mode not changed (already ${newMode} or not supported).`);
                }
            } else {
                console.warn("Cannot set targeting mode: No tower selected or method missing.");
            }
        }

        /**
         * Устанавливает тип баффа для ВЫДЕЛЕННОЙ башни (если это баффер).
         * @param {string} newType - Новый тип баффа (e.g., 'damage_multiplier').
         */
        setSelectedTowerBuffType(newType) {
            // Проверяем, что башня выделена, это баффер и у нее есть метод setBuffType
            if (this.selectedTower && this.selectedTower.type === 'buff' && typeof this.selectedTower.setBuffType === 'function') {
                const changed = this.selectedTower.setBuffType(newType);
                if (changed) {
                    console.log(`Game: Buff type for selected tower ${this.selectedTower.type} set to ${newType}. Triggering recalculation...`);

                    // ===> ДОБАВЛЕННЫЙ БЛОК: Принудительный пересчет статов <===
                    // Перебираем ВСЕ башни (включая себя, хотя recalculateStats себя игнорирует)
                    // чтобы они обновили свои баффы от ИЗМЕНИВШЕГОСЯ баффера.
                    for (const tower of this.towers) {
                        // Вызываем recalculateStats для КАЖДОЙ башни, передавая ей текущий список всех башен
                        tower.recalculateStats(this.towers);
                    }
                    console.log("Game: Stats recalculated for all towers after buff type change.");
                    // ===> КОНЕЦ ДОБАВЛЕННОГО БЛОКА <===

                    // Обновляем UI, чтобы показать изменение (например, подсветить активную кнопку)
                    if (typeof window.updateTowerSelectionUI === 'function') {
                        setTimeout(window.updateTowerSelectionUI, 0); // Асинхронно обновляем UI
                    }
                } else {
                    console.log(`Game: Buff type not changed (already ${newType} or not supported).`);
                }
            } else {
                console.warn("Cannot set buff type: No buff tower selected or method missing.");
            }
        }


        // --- ^^^ КОНЕЦ ИСПРАВЛЕНИЯ ^^^ ---

    } // Конец класса Game

    window.Game = Game;

} )(); // Конец IIFE