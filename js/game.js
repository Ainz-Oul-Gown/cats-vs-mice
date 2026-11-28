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
         */
        constructor ( canvas , gl , ysdk , shaderPrograms , textures , mapData , tilesetImageObjects , waveConfig , timeBetweenWaves ) {
            this.canvas = canvas;
            this.gl = gl;
            this.mapData = mapData;
            this.textures = textures || {};
            // pathData используется только в старом isBuildAreaClear, сейчас сетка важнее
            // this.pathData = window.gamePathData;

            if (!gl) {
                throw new Error( "WebGL context not provided!" );
            }
            if (!mapData) {
                throw new Error( "Map data not provided!" );
            }

            if (!window.availableLevels) console.error( "Game Constructor: window.availableLevels not found!" );
            this.availableLevels = window.availableLevels || [];
            if (!window.currentLevelPath) console.error( "Game Constructor: window.currentLevelPath not found!" );
            this.currentLevelPath = window.currentLevelPath || null;
            if (!this.currentLevelPath) console.error( "Game Constructor: currentLevelPath is missing!" );

            this.ysdk = ysdk; // Сохраняем SDK

            // --- Настройки Качества ---
            this.qualityCheckStartTime = 0;
            this.qualityCheckFrameCount = 0;
            this.qualityCheckComplete = false;
            this.lowQualityMode = false; // Флаг низкого качества
            this.showPauseAnimations = true; // Флаг для настроек


            // --- FPS Счетчик ---
            this.frameCount = 0;
            this.lastFpsUpdateTime = 0;
            this.fps = 0;

            // --- Состояние Камеры ---
            this.cameraX = 0;
            this.cameraY = 0;
            this.cameraZoom = 1.0;
            this.minZoom = MIN_ZOOM;
            this.maxZoom = MAX_ZOOM;

            // Рассчитываем мировые размеры карты
            this.mapWidthPixels = ( mapData?.width * mapData?.tilewidth ) || DEFAULT_BASE_WIDTH;
            this.mapHeightPixels = ( mapData?.height * mapData?.tileheight ) || ( DEFAULT_BASE_WIDTH * 9 / 16 );

            // Центрируем камеру и устанавливаем начальный зум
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
            } else {
                this.cameraZoom = 1.0;
            }
            this.projectionMatrix = mat4.create();
            this.recalculateMinZoom(); // Первый расчет минимального зума
            this.updateProjectionMatrix(); // Первоначальный расчет проекции

            // --- Основные Игровые состояния ---
            this.lastTime = 0;
            this.deltaTime = 0;
            this.isPaused = false;
            this.isRunning = false;
            this.animationFrameId = null;
            this.resources = 100;
            this.health = 20; // Начальные значения
            this.gameSpeed = 1.0;
            this.availableSpeeds = [ 1.0 , 2.0 , 3.0 ];
            this.uiSpeedButtons = { // Сохраняем ссылки на кнопки скорости UI
                1 : document.getElementById( 'ui-speed-1x' ) ,
                2 : document.getElementById( 'ui-speed-2x' ) ,
                3 : document.getElementById( 'ui-speed-3x' ) ,
            };
            if (!this.uiSpeedButtons[ 1 ] || !this.uiSpeedButtons[ 2 ] || !this.uiSpeedButtons[ 3 ]) {
                console.warn( "Game Constructor: Не удалось найти все кнопки скорости в DOM!" );
            }

            this.selectedTower = null;


            // --- Конфигурация Волн ---
            // Принимаем из аргументов, проверенных в main.js
            this.waveConfig = waveConfig || []; // Используем пустой массив, если пришли некорректные данные
            this.timeBetweenWaves = timeBetweenWaves || 10.0; // Значение по умолчанию
            this.totalWaves = this.waveConfig.length;

            // --- Игровые объекты ---
            this.towers = [];
            this.enemies = [];
            this.projectiles = [];

            // --- Инициализация пути из карты ---
            this.path = [];
            this.initPathFromMapData(); // Загружаем путь из Polyline объекта Tiled

            // --- Параметры Сетки (основаны на карте) ---
            this.gridCols = this.mapData?.width || 0;
            this.gridRows = this.mapData?.height || 0;
            this.mapTileWidth = this.mapData?.tilewidth || 16;
            this.mapTileHeight = this.mapData?.tileheight || 16;
            this.grid = []; // Сетка для размещения башен

            // --- Данные для эффекта волны ---
            this.activeRipples = [];

            // --- Объекты для анимации паузы ---
            this.pauseFish = [];
            this.pauseBubbles = [];

            // --- UI Элементы (основные) ---
            this.uiResources = document.getElementById( 'ui-resources' );
            this.uiHealth = document.getElementById( 'ui-health' );
            this.uiWaveInfo = document.getElementById( 'ui-wave-info' );
            this.uiFps = document.getElementById( 'ui-fps' ); // Элемент для FPS
            this.uiPauseButton = document.getElementById( 'ui-pause-button' ); // Кнопка паузы/воспр.
            this.uiOpenPauseMenuButton = document.getElementById( 'ui-open-pause-menu-button' ); // Кнопка "Меню"
            // Меню паузы и кнопки внутри него управляются из main.js

            // --- Состояние Ввода для Камеры и Клика ---
            this.isPanning = false;
            this.isPinching = false;
            this.didPanOrPinch = false; // Был ли жест пана/пинча с момента нажатия
            this.activePointers = new Map(); // Отслеживание активных пальцев/мыши
            this.lastPinchDistance = null; // Для расчета зума пинчем
            this.lastPanX = undefined; // Для расчета пана
            this.lastPanY = undefined;

            // --- Состояние Выбора Башни ---
            this.currentlyPlacingTowerType = 'standard'; // Тип башни по умолчанию

            // --- СОЗДАНИЕ МОДУЛЕЙ ---
            try {
                this.renderer = new window.GameRenderer( gl , shaderPrograms , this.textures , this.mapData , tilesetImageObjects );
                this.waveManager = new window.WaveManager( this , this.waveConfig , this.timeBetweenWaves );
            } catch (error) {
                console.error( "Fatal error creating Game modules (Renderer or WaveManager):" , error );
                throw error;
            }

            // --- ИНИЦИАЛИЗАЦИЯ ---
            this.initGrid(); // Инициализируем сетку (зависит от mapData)
            this.initPauseAnimationObjects(); // Анимация паузы (зависит от размеров canvas)
            // bindUIEvents() теперь в main.js

            console.log( 'Game instance (Orchestrator) created.' );
        }

        /**
         * Пытается улучшить выделенную башню.
         */
        attemptUpgradeSelectedTower() {
            if (!this.selectedTower) {
                console.log("Upgrade attempt: No tower selected.");
                return;
            }

            const upgradeData = this.selectedTower.getNextUpgradeData();
            if (!upgradeData) {
                console.log("Upgrade attempt: Tower is at max level or cannot be upgraded.");
                // TODO: Показать сообщение игроку
                return;
            }

            const cost = upgradeData.cost;
            console.log(`Upgrade attempt: Cost=${cost}, Have=${Math.floor(this.resources)}`);

            if (this.resources >= cost) {
                // Достаточно ресурсов
                this.resources -= cost; // Списываем ресурсы
                const success = this.selectedTower.upgrade(); // Вызываем улучшение у башни

                if (success) {
                    console.log(`Tower upgraded successfully to level ${this.selectedTower.level}`);
                    this.updateUI(); // Обновляем UI ресурсов
                    // Обновляем панель информации о башне (т.к. изменился уровень и след. стоимость)
                    if (typeof window.updateTowerSelectionUI === 'function') {
                        setTimeout(window.updateTowerSelectionUI, 0);
                    }
                    // TODO: Визуальный эффект улучшения
                } else {
                    // На всякий случай возвращаем ресурсы, если upgrade() вернул false
                    // (хотя проверка на maxLevel должна была сработать раньше)
                    this.resources += cost;
                    console.error("Upgrade failed unexpectedly after resource check!");
                }
            } else {
                console.log("Upgrade attempt: Not enough resources.");
                // TODO: Показать сообщение игроку
            }
        }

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
                this.activeRipples = []; // Сброс эффектов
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
            if (this.uiWaveInfo && this.waveManager) {
                let waveText = "";
                const currentWaveNum = this.waveManager.getCurrentWaveNumber();
                const allWavesLaunched = this.waveManager.areAllWavesLaunched();
                if (this.waveManager.isWaveActive()) waveText = `Волна: ${currentWaveNum} / ${this.totalWaves}`;
                else {
                    if (!allWavesLaunched) waveText = `След. волна: ${this.waveManager.getTimeToNextWave().toFixed( 1 )}с`; else if (this.enemies.length > 0) waveText = `Волна: ${currentWaveNum} / ${this.totalWaves} (Зачистка...)`; else if (this.health > 0 && this.isRunning) waveText = `Победа!`; else waveText = this.health <= 0 ? `Поражение` : `Ожидание...`;
                }
                this.uiWaveInfo.textContent = waveText;
            } else if (this.uiWaveInfo) this.uiWaveInfo.textContent = 'Загрузка...';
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
                this.activeRipples = [];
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
                this.updatePauseAnimation( this.deltaTime );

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

        /** Обновляет состояние всех игровых объектов и систем. */
        update ( effectiveDeltaTime ) {
            if (!this.gl) return;
            const mapW = this.mapWidthPixels;
            const mapH = this.mapHeightPixels;

            // 1. Обновляем WaveManager
            if (this.waveManager) {
                this.waveManager.update( effectiveDeltaTime , this.deltaTime );
            }

            // 2. Обновляем врагов
            for (let i = this.enemies.length - 1; i >= 0; i--) {
                const enemy = this.enemies[ i ];
                enemy.update( effectiveDeltaTime , mapW , mapH );
                if (!enemy.isActive) {
                    if (enemy.justDied) this.resources += enemy.reward; else if (enemy.reachedEnd) {
                        this.health--;
                        if (this.health <= 0 && this.isRunning) {
                            this.gameOver();
                            return; /* Выход из update при проигрыше */
                        }
                    }
                    this.enemies.splice( i , 1 );
                }
            }

            // 3. Обновляем башни -> Собираем данные для создания снарядов/ресурсов
            const projectilesToCreate = [];
            const meleeAttacks = [];
            let generatedResources = 0;
            for (const tower of this.towers) {
                const updateResult = tower.update(effectiveDeltaTime, this.enemies, this.isPaused, this.towers);
                if (updateResult) {
                    if (updateResult.generateResources) generatedResources += updateResult.generateResources;
                    if (updateResult.projectileData) projectilesToCreate.push( updateResult.projectileData );
                    if (updateResult.meleeAttackData) meleeAttacks.push( updateResult.meleeAttackData );
                }
            }
            if (generatedResources > 0) this.resources += generatedResources;

            // Создаем снаряды
            for (const data of projectilesToCreate) {
                const newProjectile = new window.Projectile( data.startX , data.startY , data.target , data.damage , data.speed , data.colorRGBA , data.baseSize , data.aoeRadius , data.aoeDamage , data.slowFactor , data.slowDuration );
                if (newProjectile.isActive) this.projectiles.push( newProjectile );
            }
            // Обработка эффектов ближнего боя (если нужно)
            // for (const attack of meleeAttacks) { /* создать эффект удара */ }

            // 4. Обновляем снаряды -> Обрабатываем попадания и AoE
            for (let i = this.projectiles.length - 1; i >= 0; i--) {
                const p = this.projectiles[ i ];
                const targetBaseSize = p.target?.baseSize || 0;
                const hitResult = p.update( effectiveDeltaTime , mapW , mapH , targetBaseSize );
                if (hitResult === false) continue; // Снаряд летит дальше
                this.projectiles.splice( i , 1 ); // Удаляем снаряд
                if (typeof hitResult === 'object' && hitResult.targetHit) { // Если было попадание с данными
                    if (hitResult.aoeRadius > 0 && ( hitResult.aoeDamage > 0 || hitResult.slowFactor > 0 )) {
                        this.applyAoEEffects( hitResult.impactX , hitResult.impactY , hitResult.aoeRadius , hitResult.aoeDamage , hitResult.slowFactor , hitResult.slowDuration , p.target );
                    }
                }
            }

            // 5. Проверка на победу
            if (this.isRunning && this.health > 0 && this.waveManager?.areAllWavesLaunched() && !this.waveManager?.isWaveActive() && this.enemies.length === 0) {
                this.gameWin();
            }
        }

        /** Применяет урон и/или замедление по области. */
        applyAoEEffects ( impactX , impactY , radius , damage , slowFactor , slowDuration , excludeTarget = null ) {
            const radiusSq = radius * radius;
            let affectedCount = 0;
            for (const enemy of this.enemies) {
                if (!enemy.isActive || enemy === excludeTarget) continue;
                const dx = enemy.worldX - impactX;
                const dy = enemy.worldY - impactY;
                const distanceSq = dx * dx + dy * dy;
                if (distanceSq <= radiusSq) {
                    enemy.takeDamage( damage , slowFactor , slowDuration );
                    affectedCount++;
                }
            }
            // if (affectedCount > 0) console.log(`AoE affected ${affectedCount} enemies.`);
        }

        /** Размещает башню выбранного типа в указанной ячейке сетки. */
        placeTower ( col , row ) {
            console.log(`--- placeTower called: Col=${col}, Row=${row} ---`);
            if (!this.grid || row < 0 || row >= this.gridRows || col < 0 || col >= this.gridCols || !this.grid[ row ]?.[ col ]) {
                console.warn( `Game: Invalid TILE coords for placeTower: [${col}, ${row}]` );
                return;
            }
            const cell = this.grid[ row ][ col ];
            if (!cell.buildable || cell.tower) {
                console.log( `Game: Cannot build at TILE [${col}, ${row}] (Buildable: ${cell.buildable}, Tower: ${!!cell.tower})` );
                return;
            }

            const towerTypeKey = this.currentlyPlacingTowerType;
            if (!towerTypeKey) { // Доп. проверка на всякий случай
                console.warn("placeTower called with no tower type selected.");
                return;
            }

            const towerConfig = window.TOWER_TYPES[ towerTypeKey ]; // Берем из глобальных
            if (!towerConfig) {
                console.error( `Game: Unknown tower type selected: '${towerTypeKey}'` );
                return;
            }
            if (this.resources < towerConfig.cost) {
                console.log( `Game: Not enough resources for ${towerTypeKey} tower! Need ${towerConfig.cost}, have ${Math.floor( this.resources )}` );
                return;
            }

            this.resources -= towerConfig.cost;
            const towerWorldX = cell.centerX;
            const towerWorldY = cell.centerY;
            const newTower = new window.Tower( towerWorldX , towerWorldY , towerConfig );

            this.towers.push( newTower );
            cell.buildable = false;
            cell.tower = newTower;
            cell.debugColorRGBA = null;
            console.log( `Game: Placed ${towerTypeKey} tower at TILE [${col}, ${row}]. Resources: ${Math.floor( this.resources )}` );
            this.updateUI();
            // this.selectTowerToPlace('standard'); // Опционально: сбросить выбор после постройки
        }

        /** Создает и добавляет нового врага (мышь). */
        spawnEnemy ( waveConfig ) {
            if (!this.path || this.path.length === 0 || !this.gl) return;
            const mapW = this.mapWidthPixels;
            const mapH = this.mapHeightPixels;
            if (mapW <= 0 || mapH <= 0) {
                console.warn( "Game: Cannot spawn enemy - Invalid map dimensions." );
                return;
            }
            try {
                const newMouse = new window.Mouse( this.path , waveConfig.speed , waveConfig.health , this.mapWidthPixels , waveConfig.reward , mapW , mapH );
                if (newMouse.isActive) {
                    this.enemies.push( newMouse );
                } else {
                    console.warn( "Game: Failed to spawn an active enemy." );
                }
            } catch (error) {
                console.error( "Game: Error creating Mouse instance:" , error );
            }
        }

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

            // 4a. Если в ячейке есть башня
            if (cell?.tower) {
                console.log("Clicked on existing tower.");
                // Проверяем, кликнули ли на уже выделенную башню
                if (this.selectedTower === cell.tower) {
                    // Повторный клик -> Попытка УЛУЧШЕНИЯ (только если не пауза)
                    console.log("Re-clicked selected tower. Attempting upgrade...");
                    this.attemptUpgradeSelectedTower(); // Метод сам проверит ресурсы и т.д.
                } else {
                    // Клик на другую башню -> ВЫДЕЛЯЕМ ее
                    this.selectedTower = cell.tower;
                    console.log(`Selected new tower: ${this.selectedTower.type}, Level ${this.selectedTower.level + 1}`);
                    // Показываем панель, если она была скрыта
                    if (typeof window.showTowerPanel === 'function') {
                        window.showTowerPanel();
                    }
                    // Обновляем UI, чтобы показать инфо о новой башне
                    if (typeof window.updateTowerSelectionUI === 'function') setTimeout(window.updateTowerSelectionUI, 0);
                }
            }
            // 4b. Если клик на пустую или недоступную для постройки ячейку
            else {
                console.log("Clicked on empty/invalid/non-buildable cell.");

                // Запоминаем, была ли башня выделена ДО этого клика
                const wasTowerSelected = !!this.selectedTower;

                // Снимаем выделение в любом случае при клике на пустую клетку
                if (this.selectedTower) {
                    console.log("Deselecting previous tower.");
                    this.selectedTower = null;
                    // Обновляем UI, чтобы показать список башен для постройки
                    if (typeof window.updateTowerSelectionUI === 'function') setTimeout(window.updateTowerSelectionUI, 0);
                }

                // Пытаемся ПОСТРОИТЬ башню, если выполнены все условия:
                // - Башня НЕ была выделена до клика
                // - Выбран ВАЛИДНЫЙ тип башни для постройки (не null)
                // - Панель башен ВИДНА (проверка через DOM, если элемент найден)
                // - Ячейка существует И она доступна для постройки
                const towerPanel = document.getElementById('tower-selection-panel'); // Получаем панель здесь для проверки
                const isPanelVisible = towerPanel && !towerPanel.classList.contains('panel-hidden');

                if (!wasTowerSelected && this.currentlyPlacingTowerType && isPanelVisible && cell && cell.buildable)
                {
                    console.log(`Action: Attempting to place tower type: ${this.currentlyPlacingTowerType}`);
                    this.placeTower(gridCoords.col, gridCoords.row); // Вызываем постройку
                } else {
                    // Логируем причину, почему постройка не началась
                    if (wasTowerSelected) console.log("Action: Deselected tower."); // Просто сняли выделение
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
         * @param {string} newMode - Новый режим ('nearest', 'strongest').
         */
        setSelectedTowerTargetingMode(newMode) {
            if (this.selectedTower && typeof this.selectedTower.setTargetingMode === 'function') {
                const changed = this.selectedTower.setTargetingMode(newMode);
                if (changed) {
                    console.log(`Game: Targeting mode for selected tower set to ${newMode}`);
                    // Обновляем UI, чтобы отобразить изменение (например, подсветить активную кнопку)
                    if (typeof window.updateTowerSelectionUI === 'function') {
                        // Небольшая задержка, чтобы текущий event listener успел завершиться
                        setTimeout(window.updateTowerSelectionUI, 0);
                    }
                } else {
                    console.log(`Game: Targeting mode not changed (already ${newMode} or not supported).`);
                }
            } else {
                console.warn("Cannot set targeting mode: No tower selected or method missing.");
            }
        }


        // --- ^^^ КОНЕЦ ИСПРАВЛЕНИЯ ^^^ ---

    } // Конец класса Game

    window.Game = Game;

} )(); // Конец IIFE