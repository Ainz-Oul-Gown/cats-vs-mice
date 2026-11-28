// js/main.js
( function () { // Начало IIFE

    // --- Получаем нужные модули из глобального glMatrix ---
    if ( typeof window.glMatrix === 'undefined' ) {
        console.error("Fatal: gl-matrix library (glMatrix object) not found in main.js. Ensure script loading order.");
        return;
    }
    const { mat4 } = window.glMatrix;

    // --- Глобальные переменные модуля ---
    let ysdkInstance = null;
    let gameInstance = null;
    let canvasElement = null;
    let gl = null;
    let currentLevelPath = null; // Путь к текущему или последнему загруженному уровню
    let playerData = {}; // Данные игрока из SDK
    let audioContext = null; // Для Web Audio API
    let audioManager = null; // TODO: Создать или использовать простой объект
    window.shaderPrograms = {}; // Хранилище для скомпилированных программ (инициализируется в initWebGLCore)

    // --- DOM Элементы ---
    const loadingOverlay = document.getElementById('loading-overlay');
    const mainMenuScreen = document.getElementById('main-menu');
    const levelSelectScreen = document.getElementById('level-select-screen');
    const gameContainer = document.getElementById('game-container');
    const sdkStatusDiv = document.getElementById('sdk-status');
    const inGamePauseMenu = document.getElementById('in-game-pause-menu');
    const settingsOverlay = document.getElementById('settings-overlay');
    const settingsOverlayCloseButton = document.getElementById('settings-overlay-close-button');
    const uiSpeedButton1x = document.getElementById('ui-speed-1x');
    const uiSpeedButton2x = document.getElementById('ui-speed-2x');
    const uiSpeedButton3x = document.getElementById('ui-speed-3x');
    const uiSpeedButtons = { // Сохраняем их в объекте для удобства
        1 : uiSpeedButton1x ,
        2 : uiSpeedButton2x ,
        3 : uiSpeedButton3x ,
    };

    // Кнопки главного меню
    const startNewGameButton = document.getElementById('start-new-game-button');
    const continueGameButton = document.getElementById('continue-game-button');
    const levelSelectButton = document.getElementById('level-select-button');
    const settingsButton = document.getElementById('settings-button'); // Кнопка в главном меню

    // Экран выбора уровня
    const levelGrid = document.getElementById('level-grid');
    const levelSelectBackButton = document.getElementById('level-select-back-button');

    // Элементы управления настройками (внутри оверлея)
    const volumeMasterSlider = document.getElementById('volume-master');
    const volumeMasterValue = document.getElementById('volume-master-value');
    const volumeMusicSlider = document.getElementById('volume-music');
    const volumeMusicValue = document.getElementById('volume-music-value');
    const volumeSfxSlider = document.getElementById('volume-sfx');
    const volumeSfxValue = document.getElementById('volume-sfx-value');
    const qualitySelect = document.getElementById('quality-toggle');
    const muteToggleButton = document.getElementById('mute-toggle-button');
    const showFpsToggle = document.getElementById('show-fps-toggle'); // Чекбокс
    const uiFpsContainer = document.querySelector('.ui-top-left'); // Контейнер FPS
    const pauseAnimToggle = document.getElementById('pause-anim-toggle');

    // Кнопки внутриигрового меню паузы
    const resumeGameButton = document.getElementById('resume-game-button');
    const inGameSettingsButton = document.getElementById('in-game-settings-button'); // Кнопка в меню паузы
    const exitToMainMenuButton = document.getElementById('exit-to-main-menu-button');

    // Кнопки игрового UI
    const uiPauseButton = document.getElementById('ui-pause-button'); // Кнопка ⏸️
    const uiOpenPauseMenuButton = document.getElementById('ui-open-pause-menu-button'); // Кнопка "Меню"

    // Оверлеи конца игры
    const winScreen = document.getElementById('win-screen');
    const loseScreen = document.getElementById('lose-screen');

    // Кнопки экрана победы
    const winRetryButton = document.getElementById('win-retry-button');
    const winNextLevelButton = document.getElementById('win-next-level-button');
    const winMainMenuButton = document.getElementById('win-main-menu-button');

    // Кнопки экрана поражения
    const loseRetryButton = document.getElementById('lose-retry-button');
    const loseReviveButton = document.getElementById('lose-revive-button');
    const loseMainMenuButton = document.getElementById('lose-main-menu-button');

    // Панель выбора башен
    const towerSelectionPanel = document.getElementById('tower-selection-panel');
    const towerListContainer = document.getElementById('tower-list');
    const toggleTowerPanelButton = document.getElementById('toggle-tower-panel-button'); // <-- Добавляем кнопку


    // --- Список доступных уровней ---
    // Сделай это глобальным, чтобы Game.js мог получить доступ
    window.availableLevels = [
        { path : 'maps/level1.json' , name : 'Начало' , difficulty : 1 } ,
        { path : 'maps/level2.json' , name : 'Остров Сокровищ' , difficulty : 2 } ,
        // { path: 'maps/level3.json', name: 'Уровень 3', difficulty: 3 },
    ];
    const defaultStartLevel = window.availableLevels.length > 0 ? window.availableLevels[ 0 ].path : null;
    const MAX_STARS = 3; // Максимальное количество звезд

    // --- Вспомогательные функции WebGL ---

    /** Загружает исходный код шейдера */
    async function fetchShaderSource ( sourcePath ) {
        const response = await fetch(sourcePath);
        if ( !response.ok ) throw new Error(`Ошибка загрузки шейдера: ${sourcePath} - ${response.statusText}`);
        return await response.text();
    }

    /** Загружает изображение */
    function loadImage ( url ) {
        return new Promise(( resolve , reject ) => {
            const image = new Image();
            image.onload = () => {
                console.log(`Изображение загружено: ${url}`);
                resolve(image);
            };
            image.onerror = ( err ) => {
                console.error(`Ошибка загрузки изображения: ${url}` , err);
                reject(new Error(`Ошибка загрузки изображения: ${url}`));
            };
            image.src = url;
        });
    }

    /** Загружает текстуру WebGL */
    function loadTexture ( gl , url ) {
        return new Promise(( resolve , reject ) => {
            if ( !gl ) return reject(new Error("Нет WebGL контекста для loadTexture"));
            const texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D , texture);
            const pixel = new Uint8Array([ 0 , 0 , 255 , 255 ]); // Синий пока грузится
            gl.texImage2D(gl.TEXTURE_2D , 0 , gl.RGBA , 1 , 1 , 0 , gl.RGBA , gl.UNSIGNED_BYTE , pixel);

            const image = new Image();
            image.onload = function () {
                try {
                    gl.bindTexture(gl.TEXTURE_2D , texture);
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL , false);
                    gl.texImage2D(gl.TEXTURE_2D , 0 , gl.RGBA , gl.RGBA , gl.UNSIGNED_BYTE , image);
                    if ( isPowerOf2(image.width) && isPowerOf2(image.height) ) {
                        gl.generateMipmap(gl.TEXTURE_2D);
                        gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_MIN_FILTER , gl.LINEAR_MIPMAP_LINEAR);
                    } else {
                        gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_WRAP_S , gl.CLAMP_TO_EDGE);
                        gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_WRAP_T , gl.CLAMP_TO_EDGE);
                        gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_MIN_FILTER , gl.LINEAR);
                    }
                    gl.texParameteri(gl.TEXTURE_2D , gl.TEXTURE_MAG_FILTER , gl.LINEAR);
                    console.log(`Текстура загружена: ${url}`);
                    resolve(texture);
                } catch ( glError ) {
                    console.error(`WebGL ошибка обработки текстуры ${url}:` , glError);
                    reject(glError);
                }
            };
            image.onerror = ( err ) => {
                console.error(`Ошибка загрузки изображения текстуры: ${url}` , err);
                reject(new Error(`Ошибка загрузки изображения текстуры: ${url}`));
            };
            image.src = url;
        });
    }

    /** Проверка на степень двойки */
    function isPowerOf2 ( value ) {
        return ( value & ( value - 1 ) ) === 0;
    }

    /** Компилирует шейдер */
    function compileShader ( gl , type , source , sourcePath = 'unknown' ) {
        if ( !gl ) return null;
        const shader = gl.createShader(type);
        gl.shaderSource(shader , source);
        gl.compileShader(shader);
        if ( !gl.getShaderParameter(shader , gl.COMPILE_STATUS) ) {
            const errorMsg = `Ошибка компиляции шейдера (${sourcePath}): ${gl.getShaderInfoLog(shader)}`;
            console.error(errorMsg);
            alert(errorMsg);
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    /** Инициализирует шейдерную программу */
    async function initShaderProgram ( gl , vsPath , fsPath ) {
        if ( !gl ) return null;
        console.log(`Загрузка шейдера: ${vsPath} + ${fsPath}`);
        let vsSource , fsSource;
        try {
            [ vsSource , fsSource ] = await Promise.all([ fetchShaderSource(vsPath) , fetchShaderSource(fsPath) ]);
        } catch ( error ) {
            console.error("Ошибка загрузки исходников шейдера:" , error);
            return null;
        }

        const vertexShader = compileShader(gl , gl.VERTEX_SHADER , vsSource , vsPath);
        const fragmentShader = compileShader(gl , gl.FRAGMENT_SHADER , fsSource , fsPath);
        if ( !vertexShader || !fragmentShader ) return null;

        const shaderProgram = gl.createProgram();
        gl.attachShader(shaderProgram , vertexShader);
        gl.attachShader(shaderProgram , fragmentShader);
        console.log(`Линковка программы для: ${vsPath} + ${fsPath}`);
        gl.linkProgram(shaderProgram);

        if ( !gl.getProgramParameter(shaderProgram , gl.LINK_STATUS) ) {
            const errorMsg = `Не удалось инициализировать шейдерную программу: ${gl.getProgramInfoLog(shaderProgram)}`;
            console.error(`ОШИБКА ЛИНКОВКИ для ${vsPath} + ${fsPath}: ${errorMsg}`);
            alert(`Ошибка линковки шейдера (${vsPath.split('/').pop()}/${fsPath.split('/').pop()}): ${errorMsg}`);
            return null;
        }
        console.log(`Шейдерная программа слинкована (${vsPath} + ${fsPath})`);
        return shaderProgram;
    }

    // --- Функции управления UI ---

    /** Показывает экран победы */
    function showWinScreen () {
        console.log("--- Показ экрана победы ---");
        if ( winScreen ) {
            if ( winNextLevelButton ) {
                console.log("Проверка кнопки 'Следующий уровень'. Текущий уровень:" , window.currentLevelPath);
                const currentLevelIndex = window.availableLevels.findIndex(l => l.path === window.currentLevelPath);
                console.log("Индекс текущего уровня:" , currentLevelIndex);
                if ( currentLevelIndex === - 1 ) {
                    console.error("Не удалось найти текущий уровень в списке availableLevels!");
                    winNextLevelButton.disabled = true;
                    winNextLevelButton.classList.add('hidden');
                } else {
                    const nextLevelIndex = currentLevelIndex + 1;
                    console.log("Индекс следующего уровня:" , nextLevelIndex , "Всего уровней:" , window.availableLevels.length);
                    if ( nextLevelIndex >= 0 && nextLevelIndex < window.availableLevels.length ) {
                        const nextLevelPath = window.availableLevels[ nextLevelIndex ].path;
                        console.log("Следующий уровень существует:" , nextLevelPath);
                        console.log("Кнопка 'Следующий' должна быть доступна.");
                        winNextLevelButton.disabled = false;
                        winNextLevelButton.classList.remove('hidden');
                    } else {
                        console.log("Это был последний уровень. Кнопка 'Следующий' скрыта.");
                        winNextLevelButton.disabled = true;
                        winNextLevelButton.classList.add('hidden');
                    }
                }
            } else {
                console.error("Кнопка #win-next-level-button не найдена в DOM!");
            }
            showScreenOrOverlay(winScreen);
            console.log("Показан экран победы (оверлей).");
        } else {
            console.error("Элемент #win-screen не найден!");
            showMainMenu();
        }
        console.log("--- Конец показа экрана победы ---");
    }

    /** Показывает экран поражения */
    function showLoseScreen () {
        if ( loseScreen ) {
            if ( loseReviveButton ) loseReviveButton.disabled = true; // Кнопка "Возродиться" пока всегда выключена
            showScreenOrOverlay(loseScreen);
            console.log("Показан экран поражения.");
        } else {
            console.error("Элемент #lose-screen не найден!");
            showMainMenu();
        }
    }

    /** Показывает указанный экран ИЛИ оверлей, скрывая остальные ЭКРАНЫ */
    function showScreenOrOverlay ( elementToShow ) {
        // Скрываем все главные экраны и меню
        [ mainMenuScreen , levelSelectScreen ].forEach(screen => {
            if ( screen ) {
                screen.classList.remove('visible');
                screen.classList.add('hidden');
            }
        });

        const isGameEndOverlay = elementToShow === winScreen || elementToShow === loseScreen;
        // Скрываем игровой контейнер, ТОЛЬКО если показывается не игровой контейнер И не оверлей конца игры, И не оверлей настроек, И не меню паузы
        if ( gameContainer && elementToShow !== gameContainer && !isGameEndOverlay && elementToShow !== settingsOverlay && elementToShow !== inGamePauseMenu ) {
            gameContainer.classList.add('hidden');
            gameContainer.classList.remove('visible');
            if ( towerSelectionPanel ) towerSelectionPanel.classList.add('hidden'); // Скрываем панель башен при выходе из игры
        }

        // Скрываем оверлей настроек, если показывается что-то другое
        if ( settingsOverlay && elementToShow !== settingsOverlay ) {
            settingsOverlay.classList.remove('visible');
            settingsOverlay.classList.add('hidden');
        }
        // Скрываем меню паузы, если показывается что-то другое (кроме настроек)
        if ( inGamePauseMenu && elementToShow !== inGamePauseMenu && elementToShow !== settingsOverlay ) {
            inGamePauseMenu.classList.remove('visible');
            inGamePauseMenu.classList.add('hidden');
        }
        // Скрываем оверлеи конца игры, если показывается что-то другое
        if ( winScreen && elementToShow !== winScreen ) {
            winScreen.classList.remove('visible');
            winScreen.classList.add('hidden');
        }
        if ( loseScreen && elementToShow !== loseScreen ) {
            loseScreen.classList.remove('visible');
            loseScreen.classList.add('hidden');
        }

        // Показываем нужный элемент
        if ( elementToShow ) {
            elementToShow.classList.remove('hidden');
            elementToShow.classList.add('visible');
            console.log(`Показ элемента: #${elementToShow.id}`);
        } else {
            // Если elementToShow === null, показываем игру (gameContainer)
            if ( gameContainer && !gameContainer.classList.contains('visible') ) {
                gameContainer.classList.remove('hidden');
                gameContainer.classList.add('visible');
                console.log(`Показ элемента: #${gameContainer.id}`);
                if ( towerSelectionPanel ) towerSelectionPanel.classList.remove('hidden'); // Показываем панель башен при показе игры
                resizeCanvas(); // Адаптировать размер при показе игры
            } else if ( gameContainer ) {
                console.log("Скрытие всех экранов/оверлеев, игра уже видна.");
                if ( towerSelectionPanel ) towerSelectionPanel.classList.remove('hidden'); // Убедимся, что панель башен видна
            } else {
                console.log("Скрытие всех экранов/оверлеев (игра не найдена).");
            }
        }
    }

    /** Показывает внутриигровое меню паузы */
    function showInGamePauseMenu () {
        if ( inGamePauseMenu ) {
            inGamePauseMenu.classList.remove('hidden');
            inGamePauseMenu.classList.add('visible');
            console.log("Показано меню паузы в игре.");
        }
    }

    window.showInGamePauseMenu = showInGamePauseMenu;

    /** Скрывает внутриигровое меню паузы */
    function hideInGamePauseMenu () {
        if ( inGamePauseMenu ) {
            inGamePauseMenu.classList.remove('visible');
            inGamePauseMenu.classList.add('hidden');
            console.log("Скрыто меню паузы в игре.");
        }
    }

    window.hideInGamePauseMenu = hideInGamePauseMenu;

    /** Показывает главное меню */
    function showMainMenu () {
        if ( continueGameButton ) {
            const savedLevel = playerData?.savedLevel;
            if ( savedLevel && window.availableLevels.some(l => l.path === savedLevel) ) {
                continueGameButton.classList.remove('hidden');
                continueGameButton.disabled = false;
                continueGameButton.textContent = `Продолжить (${getLevelName(savedLevel)})`;
            } else {
                continueGameButton.classList.add('hidden');
                continueGameButton.disabled = true;
            }
        }
        if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
        showScreenOrOverlay(mainMenuScreen);
    }

    /** Показывает экран выбора уровня */
    function showLevelSelect () {
        populateLevelGrid();
        showScreenOrOverlay(levelSelectScreen);
    }

    window.showLevelSelect = showLevelSelect;

    /** Показывает оверлей настроек */
    function showSettingsOverlay () {
        loadSettings();
        if ( settingsOverlay ) {
            settingsOverlay.classList.remove('hidden');
            settingsOverlay.classList.add('visible');
            console.log("Показан оверлей настроек.");
        }
    }

    /** Скрывает оверлей настроек */
    function hideSettingsOverlay () {
        saveSettings();
        if ( settingsOverlay ) {
            settingsOverlay.classList.remove('visible');
            settingsOverlay.classList.add('hidden');
            console.log("Скрыт оверлей настроек.");
        }
    }

    /** Показывает игровой контейнер */
    function showGame () {
        showScreenOrOverlay(null);
    }

    /** Заполняет сетку выбора уровней */
    function populateLevelGrid () {
        if ( !levelGrid ) return;
        levelGrid.innerHTML = '';
        const progress = playerData?.progress || {};
        let firstLockedFound = false;

        window.availableLevels.forEach(( level , index ) => {
            const levelDiv = document.createElement('div');
            levelDiv.classList.add('level-icon');
            levelDiv.dataset.levelPath = level.path;

            const nameSpan = document.createElement('span');
            nameSpan.classList.add('level-name');
            nameSpan.textContent = level.name || `Уровень ${index + 1}`;
            levelDiv.appendChild(nameSpan);

            const metaDiv = document.createElement('div');
            metaDiv.classList.add('level-meta');

            const difficultyContainer = document.createElement('div');
            difficultyContainer.classList.add('difficulty-indicators');
            for ( let i = 0 ; i < level.difficulty ; i ++ ) {
                const indicator = document.createElement('span');
                indicator.classList.add('difficulty-indicator' , `difficulty-${level.difficulty}`);
                difficultyContainer.appendChild(indicator);
            }
            metaDiv.appendChild(difficultyContainer);

            const starsContainer = document.createElement('div');
            starsContainer.classList.add('stars-indicators');
            const levelResult = progress[ level.path ];
            const starsEarned = levelResult?.stars || 0;

            for ( let i = 0 ; i < MAX_STARS ; i ++ ) {
                const starSpan = document.createElement('span');
                starSpan.classList.add('star');
                starSpan.textContent = i < starsEarned ? '★' : '☆';
                if ( i < starsEarned ) starSpan.classList.add('filled');
                starsContainer.appendChild(starSpan);
            }
            metaDiv.appendChild(starsContainer);
            levelDiv.appendChild(metaDiv);

            let isLocked = false;
            if ( index > 0 ) {
                const prevLevelPath = window.availableLevels[ index - 1 ].path;
                const prevLevelResult = progress[ prevLevelPath ];
                if ( !prevLevelResult || prevLevelResult.stars < 1 ) {
                    isLocked = true;
                }
            }

            if ( isLocked ) {
                levelDiv.classList.add('locked');
                levelDiv.title = "Пройдите предыдущий уровень";
            } else {
                levelDiv.addEventListener('click' , () => {
                    startGame(level.path);
                });
            }
            levelGrid.appendChild(levelDiv);
        });
    }

    /**
     * Создает или обновляет панель справа:
     * Либо список башен для постройки, либо информацию о выделенной башне.
     * На макс. уровне показывает текущие статы.
     */
    function updateTowerSelectionUI() {
        if (!towerListContainer) {
            console.error("UI Error: Container #tower-list not found!");
            return;
        }
        if (!window.TOWER_TYPES) {
            console.warn("Tower types not available yet for UI update.");
            towerListContainer.innerHTML = '<p>Загрузка...</p>';
            return;
        }
        // Получаем mapTileWidth только если gameInstance существует
        const mapTileWidth = gameInstance?.mapData?.tilewidth;
        // Заметьте: проверку mapTileWidth перенесли внутрь блоков, где она нужна

        towerListContainer.innerHTML = ''; // Очищаем панель

        if (gameInstance && gameInstance.selectedTower) {
            // --- РИСУЕМ ПАНЕЛЬ ИНФОРМАЦИИ/УЛУЧШЕНИЯ ДЛЯ ВЫДЕЛЕННОЙ БАШНИ ---
            if (!mapTileWidth) { // Если нет данных карты, не можем отобразить инфо
                towerListContainer.innerHTML = '<p>Ожидание данных карты...</p>';
                return; // Выходим, если нет mapTileWidth
            }
            const tower = gameInstance.selectedTower;
            const config = tower.baseConfig;
            const nextUpgrade = tower.getNextUpgradeData();

            const infoPanel = document.createElement('div');
            infoPanel.classList.add(nextUpgrade ? 'upgrade-panel' : 'maxlevel-panel');

            // --- Заголовок (Тип + Уровень) ---
            const title = document.createElement('h3');
            title.classList.add('panel-title');
            title.textContent = `${config.name || tower.type} (Ур. ${tower.level + 1})`;
            infoPanel.appendChild(title);

            // --- VVV Отображение и управление режимом цели (ТОЛЬКО для снайпера) VVV ---
            if (tower.type === 'sniper') {
                const targetModeDiv = document.createElement('div');
                targetModeDiv.classList.add('targeting-mode-selector');

                const currentModeLabel = document.createElement('span');
                currentModeLabel.classList.add('current-mode-label');
                let modeText = 'Цель: ';
                switch (tower.targetingMode) {
                    case 'nearest': modeText += 'Ближайший'; break;
                    case 'strongest': modeText += 'Сильнейший'; break;
                    default: modeText += 'Неизвестно';
                }
                currentModeLabel.textContent = modeText;
                targetModeDiv.appendChild(currentModeLabel);

                const buttonContainer = document.createElement('div');
                buttonContainer.classList.add('mode-buttons');

                // Кнопка "Ближайший"
                const nearestButton = document.createElement('button');
                nearestButton.textContent = 'Ближ.';
                nearestButton.title = 'Атаковать ближайшего врага';
                nearestButton.classList.add('mode-button');
                nearestButton.disabled = tower.targetingMode === 'nearest'; // Выключить, если уже активен
                nearestButton.addEventListener('click', (e) => {
                    e.stopPropagation(); // Предотвратить всплытие на панель улучшения
                    if (gameInstance) {
                        gameInstance.setSelectedTowerTargetingMode('nearest');
                    }
                });
                buttonContainer.appendChild(nearestButton);

                // Кнопка "Сильнейший"
                const strongestButton = document.createElement('button');
                strongestButton.textContent = 'Силь.';
                strongestButton.title = 'Атаковать врага с макс. здоровьем';
                strongestButton.classList.add('mode-button');
                strongestButton.disabled = tower.targetingMode === 'strongest'; // Выключить, если уже активен
                strongestButton.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (gameInstance) {
                        gameInstance.setSelectedTowerTargetingMode('strongest');
                    }
                });
                buttonContainer.appendChild(strongestButton);

                targetModeDiv.appendChild(buttonContainer);
                infoPanel.appendChild(targetModeDiv); // Добавляем блок выбора цели в панель
            }
            // --- ^^^ КОНЕЦ блока режима цели ^^^ ---

            // --- VVV Логика отображения в зависимости от уровня VVV ---

            if (nextUpgrade) {
                // --- Есть следующее улучшение ---
                infoPanel.classList.add('clickable');

                const nextLevelDiv = document.createElement('div');
                nextLevelDiv.classList.add('next-level-info');

                // --- VVV СНАЧАЛА СТАТЫ VVV ---
                const statsTitle = document.createElement('p');
                statsTitle.classList.add('next-stats-title');
                statsTitle.textContent = `→ Уровень ${tower.level + 2}:`;
                nextLevelDiv.appendChild(statsTitle);

                const statsList = document.createElement('ul');
                statsList.classList.add('next-stats-list');
                // Отображаем ИЗМЕНЕНИЯ статов следующего уровня
                for (const statKey in nextUpgrade.stats) {
                    // Пропускаем ненужные + размер снаряда
                    if (statKey === 'upgradeCost' || statKey === 'colorRGBA' || statKey === 'projectileColorRGBA' || statKey === 'projectileBaseSize') continue; // <--- ДОБАВЛЕНА ПРОВЕРКА projectileBaseSize

                    let label = statKey;
                    let value = nextUpgrade.stats[statKey];
                    let baseValueKey = `base${statKey.charAt(0).toUpperCase() + statKey.slice(1)}`;
                    let baseValue = tower[baseValueKey];

                    // Форматирование
                    if (mapTileWidth) { // Проверяем наличие mapTileWidth здесь
                        if (statKey === 'range' || statKey === 'aoeRadius' || statKey === 'buffRadius') { label = 'Дальность'; value = `${Math.round(value / mapTileWidth)}`; baseValue = baseValue !== undefined ? `${Math.round(baseValue / mapTileWidth)}` : '?'; }
                        else if (statKey === 'fireRate') { label = 'Скоростр.'; value = `${value.toFixed(1)}/с`; baseValue = baseValue !== undefined ? `${baseValue.toFixed(1)}/с` : '?'; }
                        else if (statKey === 'damage') { label = 'Урон'; }
                        else if (statKey === 'aoeDamage') { label = 'Урон AoE'; }
                        else if (statKey === 'slowFactor') { label = 'Замедление'; value = `${(value * 100).toFixed(0)}%`; baseValue = baseValue !== undefined ? `${(baseValue * 100).toFixed(0)}%` : '?'; }
                        else if (statKey === 'slowDuration') { label = 'Длит. замед.'; value = `${value.toFixed(1)}с`; baseValue = baseValue !== undefined ? `${baseValue.toFixed(1)}с` : '?'; }
                        else if (statKey === 'resourceRate') { label = 'Генерация'; value = `${value.toFixed(1)}/с`; baseValue = baseValue !== undefined ? `${baseValue.toFixed(1)}/с` : '?'; }
                        else if (statKey === 'projectileBaseSize') { label = 'Размер снаряда'; }
                        else if (statKey === 'projectileSpeed') { label = 'Скор. снаряда'; }
                        else if (statKey === 'buffValue') { label = 'Сила ауры'; value = `+${(value * 100).toFixed(0)}%`; baseValue = baseValue !== undefined ? `+${(baseValue * 100).toFixed(0)}%` : '?'; }
                        else { label = statKey; } // Имя по умолчанию
                    } else {
                        label = statKey; // Если нет mapTileWidth, показываем как есть
                        baseValue = baseValue !== undefined ? baseValue : '?';
                    }

                    if (baseValue !== undefined) {
                        const li = document.createElement('li');
                        li.innerHTML = `<span class="stat-label">${label}:</span> <span class="stat-value-prev">${baseValue}</span> → <span class="stat-value-next">${value}</span>`;
                        statsList.appendChild(li);
                    }
                }
                nextLevelDiv.appendChild(statsList);

                // --- VVV ПОТОМ СТОИМОСТЬ VVV ---
                const costText = document.createElement('p');
                costText.classList.add('upgrade-cost');
                costText.innerHTML = `Улучшить: <span class="cost-value">$${nextUpgrade.cost}</span>`;
                nextLevelDiv.appendChild(costText); // Добавляем стоимость ПОСЛЕ списка статов
                // --- ^^^ КОНЕЦ СТОИМОСТИ ^^^ ---

                infoPanel.appendChild(nextLevelDiv);

                // Основной обработчик клика (срабатывает и на мышь, и на тап)
                infoPanel.addEventListener('click', () => {
                    // Логика попытки улучшения (только если не пауза)
                    if (gameInstance && typeof gameInstance.attemptUpgradeSelectedTower === 'function') {
                        gameInstance.attemptUpgradeSelectedTower();
                    }
                    // Убираем эффект на всякий случай после клика, если он не пропал сам
                    setTimeout(() => infoPanel.classList.remove('hover-effect'), 50);
                });

                // Обработчики для имитации ховера на тач-устройствах
                let touchTimeout = null;
                infoPanel.addEventListener('touchstart', (e) => {
                    // Убираем эффект с других возможных активных панелей (на всякий случай)
                    document.querySelectorAll('.upgrade-panel.hover-effect').forEach(el => el.classList.remove('hover-effect'));
                    // Добавляем эффект к текущей
                    infoPanel.classList.add('hover-effect');
                    // Ставим таймер для автоматического снятия, если нет touchend
                    clearTimeout(touchTimeout); // Чистим предыдущий таймер, если был
                    touchTimeout = setTimeout(300); // Немного дольше, чтобы эффект был заметен

                }, { passive: true });

                const removeHoverEffect = () => {
                    clearTimeout(touchTimeout);
                    infoPanel.classList.remove('hover-effect');
                };
                // Убираем эффект при окончании или отмене касания
                infoPanel.addEventListener('touchend', removeHoverEffect);
                infoPanel.addEventListener('touchcancel', removeHoverEffect);
                // Также убираем эффект, если палец ушел с элемента (для некоторых сценариев)
                infoPanel.addEventListener('touchmove', (e) => {
                    // Простая проверка - если палец сильно сдвинулся, убираем ховер
                    // Можно реализовать более точную проверку попадания event.touches[0] в границы элемента
                    if (touchTimeout) { // Если таймер еще активен (т.е. палец еще на элементе)
                        // Проверка, что касание еще существует
                        if (e.touches.length > 0) {
                            const touch = e.touches[0];
                            const rect = infoPanel.getBoundingClientRect();
                            // Проверяем, находится ли точка касания ВНЕ элемента
                            if (touch.clientX < rect.left || touch.clientX > rect.right || touch.clientY < rect.top || touch.clientY > rect.bottom) {
                                removeHoverEffect(); // Убираем ховер, если палец ушел
                            }
                        } else {
                            removeHoverEffect(); // Убираем ховер, если касаний больше нет
                        }
                    }
                }, { passive: true });

            } else {
                // --- Максимальный уровень ---
                infoPanel.classList.remove('clickable'); // Не кликабельно

                const currentStatsTitle = document.createElement('p');
                currentStatsTitle.classList.add('current-stats-title'); // Другой класс для заголовка
                currentStatsTitle.textContent = "Характеристики (Макс):";
                infoPanel.appendChild(currentStatsTitle);

                const statsList = document.createElement('ul');
                statsList.classList.add('current-stats-list'); // Другой класс для списка

                // Собираем ТЕКУЩИЕ характеристики башни
                const currentStats = [];
                // Используем tower.damage, tower.range и т.д., которые УЧИТЫВАЮТ БАФФЫ
                if (tower.type !== 'resource' && tower.type !== 'buff') {
                    if (tower.damage > 0 || tower.aoeDamage > 0) currentStats.push({ label: "Урон", value: `${tower.damage.toFixed(0)}` + (tower.aoeDamage > 0 ? ` (+${tower.aoeDamage.toFixed(0)} AoE)` : '') });
                    if (tower.range > 0 || tower.aoeRadius > 0) currentStats.push({ label: "Дальность", value: `${mapTileWidth ? Math.round(tower.range / mapTileWidth) : tower.range.toFixed(0)} т.` + (tower.aoeRadius > 0 ? ` (${mapTileWidth ? Math.round(tower.aoeRadius / mapTileWidth) : tower.aoeRadius.toFixed(0)} AoE)` : '') });
                    if (tower.fireRate > 0) currentStats.push({ label: "Скорострельность", value: `${tower.fireRate.toFixed(1)}/сек` });
                    if (tower.slowFactor > 0) currentStats.push({ label: "Замедление", value: `${(tower.slowFactor * 100).toFixed(0)}% (${tower.slowDuration.toFixed(1)}с)` });
                } else if (tower.type === 'resource') {
                    currentStats.push({ label: "Генерация", value: `${tower.resourceRate.toFixed(1)}/сек` });
                } else if (tower.type === 'buff') {
                    currentStats.push({ label: "Радиус ауры", value: `${mapTileWidth ? Math.round(tower.buffRadius / mapTileWidth) : tower.buffRadius.toFixed(0)} т.` });
                    let buffText = '';
                    if (tower.buffType === 'damage_multiplier') buffText = `Урон +${(tower.buffValue * 100).toFixed(0)}%`;
                    else if (tower.buffType === 'fireRate_multiplier') buffText = `Скорость +${(tower.buffValue * 100).toFixed(0)}%`;
                    else buffText = 'Усиление';
                    currentStats.push({ label: "Эффект", value: buffText });
                }

                // Отображаем текущие статы
                currentStats.forEach(stat => {
                    const li = document.createElement('li');
                    // Используем ту же разметку, но без prev/next классов
                    li.innerHTML = `<span class="stat-label">${stat.label}:</span> <span class="stat-value">${stat.value}</span>`;
                    statsList.appendChild(li);
                });

                infoPanel.appendChild(statsList);

            } // Конец if (nextUpgrade) / else

            // TODO: Кнопка Продать (может быть здесь всегда)
            // ...

            towerListContainer.appendChild(infoPanel);
             // Добавляем созданную панель

        } else {
            // --- РИСУЕМ СПИСОК БАШЕН ДЛЯ ПОСТРОЙКИ ---
            if ( !mapTileWidth ) { // Если нет данных карты, не можем отобразить инфо
                towerListContainer.innerHTML = '<p>Ожидание данных карты...</p>';
                return;
            }
            for ( const type in window.TOWER_TYPES ) {
                const config = window.TOWER_TYPES[ type ];
                if ( !config ) continue;
                const button = document.createElement('div');
                button.classList.add('tower-button');
                button.dataset.towerType = type;
                const descriptions = {
                    standard : "Универсальная атака." ,
                    sniper : "Дальний, мощный выстрел." ,
                    aoe : "Урон по области." ,
                    melee : "Атака вблизи." ,
                    slow : "Замедляет врагов." ,
                    resource : "Генерирует ресурсы." ,
                    buff : "Усиливает башни рядом."
                };
                const descriptionText = config.description || descriptions[ type ] || 'Нажмите для выбора';
                button.title = `${config.name || type.charAt(0).toUpperCase() + type.slice(1)}\n${descriptionText}\nЦена: ${config.cost}`;
                button.classList.toggle('selected' , type === gameInstance?.currentlyPlacingTowerType);

                const topDiv = document.createElement('div');
                topDiv.classList.add('tower-top');
                const imgDiv = document.createElement('div');
                imgDiv.classList.add('tower-image');
                const iconMap = {
                    standard : '🔫' ,
                    sniper : '🔭' ,
                    aoe : '💥' ,
                    melee : '⚔️' ,
                    slow : '❄️' ,
                    resource : '💰' ,
                    buff : '✨'
                };
                imgDiv.textContent = iconMap[ type ] || type.substring(0 , 1).toUpperCase();
                const textInfoDiv = document.createElement('div');
                textInfoDiv.classList.add('tower-text-info');
                const nameDiv = document.createElement('div');
                nameDiv.classList.add('tower-name');
                nameDiv.textContent = config.name || type.charAt(0).toUpperCase() + type.slice(1);
                const descDiv = document.createElement('div');
                descDiv.classList.add('tower-description');
                descDiv.textContent = descriptionText;
                textInfoDiv.appendChild(nameDiv);
                textInfoDiv.appendChild(descDiv);
                topDiv.appendChild(imgDiv);
                topDiv.appendChild(textInfoDiv);

                const bottomDiv = document.createElement('div');
                bottomDiv.classList.add('tower-bottom');
                const statsToShow = [];
                statsToShow.push({ label : "Цена" , value : `$${config.cost || 0}` });
                if ( config.type === 'resource' ) {
                    statsToShow.push({
                        label : "Генерация" ,
                        value : `${( config.resourceRate || 0 ).toFixed(1)}/с`
                    });
                } else if ( config.type === 'buff' ) {
                    statsToShow.push({
                        label : "Радиус ауры" ,
                        value : `${Math.round(( config.buffRadius || 0 ) / mapTileWidth)}`
                    });
                    let buffText = '';
                    if ( config.buffType === 'damage_multiplier' ) buffText = `Урон +${( config.buffValue * 100 ).toFixed(0)}%`; else if ( config.buffType === 'fireRate_multiplier' ) buffText = `Скорость +${( config.buffValue * 100 ).toFixed(0)}%`; else buffText = 'Усиление';
                    statsToShow.push({ label : "Эффект" , value : buffText });
                } else {
                    if ( config.damage > 0 || config.aoeDamage > 0 ) {
                        statsToShow.push({
                            label : "Урон" ,
                            value : `${config.damage || 0}` + ( config.aoeDamage > 0 ? ` (+${config.aoeDamage} AoE)` : '' )
                        });
                    }
                    if ( config.range > 0 || config.aoeRadius > 0 ) {
                        statsToShow.push({
                            label : "Дальность" ,
                            value : `${Math.round(( config.range || 0 ) / mapTileWidth)}` + ( config.aoeRadius > 0 ? ` (${Math.round(config.aoeRadius / mapTileWidth)} AoE)` : '' )
                        });
                    }
                    if ( config.fireRate > 0 ) {
                        statsToShow.push({
                            label : "Скорострельность" ,
                            value : `${( config.fireRate || 0 ).toFixed(1)}/с`
                        });
                    }
                    if ( config.slowFactor > 0 ) {
                        statsToShow.push({
                            label : "Замедление" ,
                            value : `${( config.slowFactor * 100 ).toFixed(0)}% (${config.slowDuration}с)`
                        });
                    }
                }
                statsToShow.forEach(stat => {
                    const item = document.createElement('div');
                    item.classList.add('stat-item');
                    const labelSpan = document.createElement('span');
                    labelSpan.classList.add('stat-label');
                    labelSpan.textContent = stat.label;
                    const valueSpan = document.createElement('span');
                    valueSpan.classList.add('stat-value');
                    valueSpan.textContent = stat.value;
                    item.appendChild(labelSpan);
                    item.appendChild(valueSpan);
                    bottomDiv.appendChild(item);
                });

                button.appendChild(topDiv);
                button.appendChild(bottomDiv);
                button.addEventListener('click' , () => {
                    if ( gameInstance && typeof gameInstance.selectTowerToPlace === 'function' ) {
                        gameInstance.selectTowerToPlace(type);
                    }
                });
                towerListContainer.appendChild(button);
            }
        }
    }

    // Экспорт функции в window
    window.updateTowerSelectionUI = updateTowerSelectionUI;


    // --- Функции Настроек ---

    /** Сохраняет настройки. Приоритет: Yandex SDK, затем localStorage. */
    async function saveSettings () {
        if ( !window.localStorage && !ysdkInstance ) {
            console.warn("Невозможно сохранить настройки: localStorage и SDK недоступны.");
            return;
        }
        const settings = {
            volumeMaster : volumeMasterSlider?.value ,
            volumeMusic : volumeMusicSlider?.value ,
            volumeSfx : volumeSfxSlider?.value ,
            quality : qualitySelect?.value ,
            isMuted : muteToggleButton?.textContent.includes("Вкл") ,
            showFps : showFpsToggle?.checked ,
            pauseAnimations : pauseAnimToggle?.checked
        };
        console.log("Подготовка к сохранению настроек:" , settings);
        let savedTo = '';
        if ( ysdkInstance ) {
            try {
                const player = await ysdkInstance.getPlayer({ scopes : false });
                let currentPlayerData = await player.getData() || {};
                currentPlayerData.gameSettings = settings;
                await player.setData(currentPlayerData , true);
                playerData = currentPlayerData;
                savedTo = 'Yandex SDK';
                console.log("Настройки сохранены в SDK.");
            } catch ( sdkError ) {
                console.error("Ошибка сохранения настроек в Yandex SDK:" , sdkError);
                if ( window.localStorage ) {
                    try {
                        localStorage.setItem('gameSettings' , JSON.stringify(settings));
                        playerData.gameSettings = settings;
                        savedTo = 'localStorage (ошибка SDK)';
                        console.log(`Настройки сохранены в ${savedTo}.`);
                    } catch ( lsError ) {
                        console.error("Ошибка сохранения настроек в localStorage (fallback):" , lsError);
                    }
                }
            }
        } else {
            console.warn("SDK не инициализирован. Сохранение настроек в localStorage.");
            if ( window.localStorage ) {
                try {
                    localStorage.setItem('gameSettings' , JSON.stringify(settings));
                    playerData.gameSettings = settings;
                    savedTo = 'localStorage (SDK недоступен)';
                    console.log(`Настройки сохранены в ${savedTo}.`);
                } catch ( lsError ) {
                    console.error("Ошибка сохранения настроек в localStorage:" , lsError);
                }
            }
        }
        if ( !savedTo ) {
            console.warn("Не удалось сохранить настройки ни в SDK, ни в localStorage.");
            playerData.gameSettings = settings;
            console.log("Локальный playerData.gameSettings обновлен, но сохранение не удалось.");
        }
        applySettings(settings);
    }

    /** Загружает настройки. Приоритет: Yandex SDK (из playerData), затем localStorage. */
    function loadSettings () {
        let settings = {};
        let loadedFrom = 'defaults';
        if ( playerData && playerData.gameSettings && Object.keys(playerData.gameSettings).length > 0 ) {
            settings = playerData.gameSettings;
            loadedFrom = 'Yandex SDK';
        } else if ( window.localStorage ) {
            try {
                const saved = localStorage.getItem('gameSettings');
                if ( saved ) {
                    settings = JSON.parse(saved);
                    loadedFrom = 'localStorage';
                }
            } catch ( e ) {
                console.error("Ошибка загрузки настроек из localStorage:" , e);
                settings = {};
            }
        }
        console.log(`Настройки загружены из: ${loadedFrom}` , settings);
        if ( volumeMasterSlider ) {
            volumeMasterSlider.value = settings.volumeMaster ?? 0.8;
            updateVolumeLabel(volumeMasterValue , volumeMasterSlider.value);
        }
        if ( volumeMusicSlider ) {
            volumeMusicSlider.value = settings.volumeMusic ?? 0.6;
            updateVolumeLabel(volumeMusicValue , volumeMusicSlider.value);
        }
        if ( volumeSfxSlider ) {
            volumeSfxSlider.value = settings.volumeSfx ?? 0.9;
            updateVolumeLabel(volumeSfxValue , volumeSfxSlider.value);
        }
        if ( qualitySelect ) {
            qualitySelect.value = settings.quality ?? 'high';
        }
        if ( showFpsToggle ) {
            showFpsToggle.checked = settings.showFps ?? true;
        }
        if ( pauseAnimToggle ) {
            pauseAnimToggle.checked = settings.pauseAnimations ?? true;
        }
        applySettings(settings);
        updateMuteButtonText(settings.isMuted ?? false);
    }

    /** Применяет настройки к игре и UI. */
    function applySettings ( settings = null ) {
        if ( !settings ) {
            settings = playerData?.gameSettings || {};
            try {
                if ( !settings || Object.keys(settings).length === 0 ) {
                    const s = localStorage.getItem('gameSettings');
                    if ( s ) settings = JSON.parse(s);
                }
            } catch {
            }
            settings = settings || {};
        }
        console.log("Применение настроек:" , settings);
        const lowQuality = settings.quality === 'low';
        if ( gameInstance?.renderer ) gameInstance.renderer.setQualityMode(lowQuality);
        if ( gameInstance ) gameInstance.lowQualityMode = lowQuality;
        const shouldShowFps = settings?.showFps ?? true;
        if ( uiFpsContainer ) {
            uiFpsContainer.classList.toggle('fps-hidden' , !shouldShowFps);
        }
        const showPauseAnims = settings?.pauseAnimations ?? true;
        if ( gameInstance ) {
            if ( showPauseAnims && !gameInstance.showPauseAnimations && typeof gameInstance.resetPauseAnimation === 'function' ) {
                gameInstance.resetPauseAnimation();
            }
            gameInstance.showPauseAnimations = showPauseAnims;
        }
        updateMuteButtonText(settings.isMuted ?? false); // TODO: audioManager
    }

    /** Обновляет текстовую метку громкости */
    function updateVolumeLabel ( labelElement , value ) {
        if ( labelElement ) labelElement.textContent = `${Math.round(value * 100)}%`;
    }

    /** Обновляет текст кнопки Mute */
    function updateMuteButtonText ( isMuted ) {
        if ( muteToggleButton ) muteToggleButton.textContent = isMuted ? "Вкл. звук" : "Выкл. звук";
    }

    /** Переключает состояние Mute */
    function toggleMute () {
        console.warn("Функция Mute не реализована");
        const nowMuted = !muteToggleButton?.textContent.includes("Вкл");
        updateMuteButtonText(nowMuted);
        saveSettings();
    }

    // --- Обработчики Событий ---

    /** Обрабатывает изменение размера окна */
    function resizeCanvas () {
        if ( !canvasElement || !gl ) return;
        const container = document.getElementById('game-container');
        if ( !container ) return;
        const width = container.clientWidth;
        const height = container.clientHeight;
        if ( canvasElement.width !== width || canvasElement.height !== height ) {
            canvasElement.width = width;
            canvasElement.height = height;
            console.log(`Canvas resized to: ${width}x${height}`);
            try {
                const bw = gl.drawingBufferWidth;
                const bh = gl.drawingBufferHeight;
                gl.viewport(0 , 0 , bw , bh);
                console.log(`WebGL viewport set to: ${bw}x${bh}`);
            } catch ( e ) {
                console.error("Error setting viewport:" , e);
                return;
            }
            if ( gameInstance?.onResize ) try {
                gameInstance.onResize();
            } catch ( e ) {
                console.error("Error calling gameInstance.onResize:" , e);
            }
        }
    }

    /** Обрабатывает НАЖАТИЕ указателя на Canvas */
    function handlePointerDownEvent ( event ) {
        if ( !gameInstance || !canvasElement || !gameContainer.classList.contains('visible') ) return;
        if ( inGamePauseMenu?.classList.contains('visible') || settingsOverlay?.classList.contains('visible') ) return;
        // Игнорируем клики на панели башен для размещения башни
        if ( towerSelectionPanel && towerSelectionPanel.contains(event.target) ) {
            return;
        }
        if ( event.pointerType === 'touch' || event.target === canvasElement ) event.preventDefault();
        if ( gameInstance?.handlePointerDown ) try {
            gameInstance.handlePointerDown(event);
        } catch ( e ) {
            console.error("Error in gameInstance.handlePointerDown:" , e);
        }
    }

    /** Обрабатывает ДВИЖЕНИЕ указателя (на window) */
    function handlePointerMoveEvent ( event ) {
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        if ( inGamePauseMenu?.classList.contains('visible') || settingsOverlay?.classList.contains('visible') ) return;
        if ( gameInstance?.handlePointerMove ) try {
            gameInstance.handlePointerMove(event);
        } catch ( e ) {
            console.error("Error in gameInstance.handlePointerMove:" , e);
        }
    }

    /** Обрабатывает ОТПУСКАНИЕ указателя (на window) */
    function handlePointerUpEvent ( event ) {
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        if ( gameInstance?.handlePointerUp ) try {
            gameInstance.handlePointerUp(event);
        } catch ( e ) {
            console.error("Error in gameInstance.handlePointerUp:" , e);
        }
    }

    /** Обрабатывает колесо мыши на Canvas */
    function handleWheelEvent ( event ) {
        if ( !gameInstance || !canvasElement || !gameContainer.classList.contains('visible') ) return;
        if ( inGamePauseMenu?.classList.contains('visible') || settingsOverlay?.classList.contains('visible') ) return;
        // Не зумим, если колесо над панелью башен
        if ( towerSelectionPanel && towerSelectionPanel.contains(event.target) ) {
            return;
        }
        if ( gameInstance?.handleWheel ) try {
            gameInstance.handleWheel(event);
        } catch ( e ) {
            console.error("Error in gameInstance.handleWheel:" , e);
        }
    }

    /** Отключает действие по умолчанию */
    function preventDefaultAction ( e ) {
        e.preventDefault();
    }

    /** Переключает состояние паузы игры (между pauseSimple и resume). */
    function toggleSimplePause () {
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        if ( settingsOverlay?.classList.contains('visible') || inGamePauseMenu?.classList.contains('visible') ) return;
        if ( gameInstance.isPaused ) {
            if ( gameInstance?.resume ) gameInstance.resume();
        } else {
            if ( gameInstance?.pauseSimple ) gameInstance.pauseSimple();
        }
    }

    /** Обрабатывает нажатия клавиш */
    function handleKeyDown ( event ) {
        if ( event.code === 'Escape' ) {
            if ( settingsOverlay?.classList.contains('visible') ) {
                hideSettingsOverlay();
            } else if ( gameInstance && gameContainer.classList.contains('visible') ) {
                toggleInGamePauseMenuVisibility();
            }
            event.preventDefault();
            return;
        }
        if ( event.code === 'Space' && gameInstance && gameContainer.classList.contains('visible') && !settingsOverlay?.classList.contains('visible') && !inGamePauseMenu?.classList.contains('visible') ) {
            toggleSimplePause();
            event.preventDefault();
            return;
        }
        if ( !gameInstance || !gameContainer.classList.contains('visible') || settingsOverlay?.classList.contains('visible') || inGamePauseMenu?.classList.contains('visible') ) {
            return;
        }
        let handled = false;
        switch (event.code) {
            case 'Digit1':
                if ( gameInstance?.setGameSpeed ) gameInstance.setGameSpeed(1.0);
                handled = true;
                break;
            case 'Digit2':
                if ( gameInstance?.setGameSpeed ) gameInstance.setGameSpeed(2.0);
                handled = true;
                break;
            case 'Digit3':
                if ( gameInstance?.setGameSpeed ) gameInstance.setGameSpeed(3.0);
                handled = true;
                break;
        }
        if ( handled ) event.preventDefault();
    }

    /** Обрабатывает изменение видимости вкладки */
    function handleVisibilityChange () {
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        if ( document.hidden && !gameInstance.isPaused ) {
            if ( settingsOverlay?.classList.contains('visible') ) hideSettingsOverlay();
            if ( gameInstance?.pause ) gameInstance.pause();
        }
    }

    /** Обработчик паузы от SDK (реклама) */
    function handleSdkPause () {
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        if ( !gameInstance.isPaused ) {
            if ( settingsOverlay?.classList.contains('visible') ) hideSettingsOverlay();
            if ( gameInstance?.pause ) gameInstance.pause();
        }
    }

    /** Обработчик возобновления от SDK (реклама) */
    function handleSdkResume () {
        if ( !gameInstance || !gameContainer.classList.contains('visible') ) return;
        console.log('SDK реклама завершена, остаемся на паузе в меню.');
    }

    /** Показывает/скрывает меню паузы (для Esc / кнопки Меню UI) */
    function toggleInGamePauseMenuVisibility() {
        if (!gameInstance || !gameContainer.classList.contains('visible')) {
            //console.log("toggleInGamePauseMenuVisibility: Игра не запущена или не видна.");
            return;
        }
        if (settingsOverlay?.classList.contains('visible')) {
            //console.log("toggleInGamePauseMenuVisibility: Заблокировано оверлеем настроек.");
            return; // Не трогаем, если открыты настройки
        }

        if (inGamePauseMenu?.classList.contains('visible')) {
            // Если меню паузы СЕЙЧАС видно, то мы его СКРЫВАЕМ
            hideInGamePauseMenu();
            //console.log("toggleInGamePauseMenuVisibility: Меню паузы скрыто. Игра остается на паузе (если была).");
            // Не вызываем resume здесь
        } else {
            // --- Если меню паузы СЕЙЧАС НЕ видно ---

            // Проверяем, нужно ли ставить игру на паузу ИЛИ она уже на паузе
            if (!gameInstance.isPaused) {
                // Игра НЕ на паузе: ставим паузу и показываем меню через gameInstance.pause()
                if (gameInstance?.pause) {
                    //console.log("toggleInGamePauseMenuVisibility: Игра не на паузе. Вызов gameInstance.pause() для показа меню и установки паузы.");
                    gameInstance.pause(); // Этот метод ставит паузу и вызывает showInGamePauseMenu
                } else {
                    console.warn("toggleInGamePauseMenuVisibility: gameInstance.pause() не найден.");
                    // Запасной вариант (не рекомендуется):
                    // if(gameInstance) gameInstance.isPaused = true;
                    // showInGamePauseMenu();
                }
            } else {
                // --- VVV ИГРА УЖЕ НА ПАУЗЕ (например, через pauseSimple) VVV ---
                // Просто ПОКАЗЫВАЕМ меню, не меняя состояние паузы.
                //console.log("toggleInGamePauseMenuVisibility: Игра уже была на паузе, просто показываем меню.");
                showInGamePauseMenu(); // Используем нашу функцию показа меню
                // --- ^^^ КОНЕЦ ДОБАВЛЕННОГО БЛОКА ^^^ ---
            }
        }
    }

    /** Настраивает все обработчики событий */
    function setupEventHandlers ( sdk ) {
        console.log("Настройка обработчиков событий...");
        window.addEventListener('resize' , resizeCanvas);
        document.addEventListener('visibilitychange' , handleVisibilityChange);
        window.addEventListener('keydown' , handleKeyDown);
        window.addEventListener('pointermove' , handlePointerMoveEvent);
        window.addEventListener('pointerup' , handlePointerUpEvent);
        window.addEventListener('pointercancel' , handlePointerUpEvent);
        window.addEventListener('pointerleave' , handlePointerUpEvent);
        if ( canvasElement ) {
            canvasElement.addEventListener('contextmenu' , preventDefaultAction);
            canvasElement.addEventListener('pointerdown' , handlePointerDownEvent);
            canvasElement.addEventListener('wheel' , handleWheelEvent , { passive : false });
            canvasElement.style.touchAction = "none";
        }
        // Кнопки главного меню
        startNewGameButton?.addEventListener('click' , () => {
            startGame(defaultStartLevel);
        });
        continueGameButton?.addEventListener('click' , () => {
            startGame(playerData?.savedLevel || defaultStartLevel);
        });
        levelSelectButton?.addEventListener('click' , showLevelSelect);
        settingsButton?.addEventListener('click' , showSettingsOverlay);
        levelSelectBackButton?.addEventListener('click' , showMainMenu);
        // Настройки
        settingsOverlayCloseButton?.addEventListener('click' , hideSettingsOverlay);
        volumeMasterSlider?.addEventListener('input' , () => {
            updateVolumeLabel(volumeMasterValue , volumeMasterSlider.value); /* TODO: audio */
        });
        volumeMusicSlider?.addEventListener('input' , () => {
            updateVolumeLabel(volumeMusicValue , volumeMusicSlider.value); /* TODO: audio */
        });
        volumeSfxSlider?.addEventListener('input' , () => {
            updateVolumeLabel(volumeSfxValue , volumeSfxSlider.value); /* TODO: audio */
        });
        qualitySelect?.addEventListener('change' , saveSettings);
        muteToggleButton?.addEventListener('click' , toggleMute);
        showFpsToggle?.addEventListener('change' , saveSettings);
        pauseAnimToggle?.addEventListener('change' , saveSettings);
        // Меню паузы
        resumeGameButton?.addEventListener('click' , () => {
            hideInGamePauseMenu();
            if ( gameInstance?.resume ) gameInstance.resume();
        });
        inGameSettingsButton?.addEventListener('click' , showSettingsOverlay);
        exitToMainMenuButton?.addEventListener('click' , () => {
            hideInGamePauseMenu();
            if ( gameInstance?.stop ) gameInstance.stop();
            gameInstance = null;
            showMainMenu();
        });
        // Кнопки скорости
        console.log("Привязка кнопок скорости...");
        for ( const speedKey in uiSpeedButtons ) {
            const button = uiSpeedButtons[ speedKey ];
            const speedValue = parseFloat(speedKey);
            if ( button ) {
                button.addEventListener('click' , ( ( speedToSet ) => {
                    return () => {
                        if ( gameInstance && gameInstance.isRunning ) {
                            if ( gameInstance.setGameSpeed ) gameInstance.setGameSpeed(speedToSet); else console.error("setGameSpeed не найден!");
                        } else console.warn(`Игра не запущена.`);
                    };
                } )(speedValue));
                console.log(`Обработчик ${speedValue}x привязан.`);
            } else console.warn(`Кнопка ${speedKey}x не найдена.`);
        }
        // Кнопки игрового UI
        uiPauseButton?.addEventListener('click' , toggleSimplePause);
        uiOpenPauseMenuButton?.addEventListener('click' , toggleInGamePauseMenuVisibility);
        // SDK
        if ( sdk?.adv?.on ) {
            try {
                sdk.adv.on('pause' , handleSdkPause);
                sdk.adv.on('resume' , handleSdkResume);
            } catch ( err ) {
                console.error("Ошибка привязки слушателей SDK adv:" , err);
            }
        }
        // Кнопки конца игры
        console.log("Привязка кнопок конца игры...");
        winRetryButton?.addEventListener('click' , () => {
            if ( window.currentLevelPath ) startGame(window.currentLevelPath); else {
                console.error("Нет пути уровня!");
                showMainMenu();
            }
        });
        winNextLevelButton?.addEventListener('click' , () => {
            const cIdx = window.availableLevels.findIndex(l => l.path === window.currentLevelPath);
            const nIdx = cIdx + 1;
            if ( nIdx >= 0 && nIdx < window.availableLevels.length ) {
                const nPath = window.availableLevels[ nIdx ].path;
                const pRes = playerData?.progress?.[ window.currentLevelPath ];
                if ( pRes && pRes.stars > 0 ) startGame(nPath); else {
                    console.warn(`Уровень ${window.currentLevelPath} не пройден.`);
                    showLevelSelect();
                }
            } else {
                console.log("След. уровня нет.");
                showMainMenu();
            }
        });
        winMainMenuButton?.addEventListener('click' , showMainMenu);
        loseRetryButton?.addEventListener('click' , () => {
            if ( window.currentLevelPath ) startGame(window.currentLevelPath); else {
                console.error("Нет пути уровня!");
                showMainMenu();
            }
        });
        loseReviveButton?.addEventListener('click' , () => {
            alert("Функция возрождения пока не доступна.");
        });
        loseMainMenuButton?.addEventListener('click' , showMainMenu);

        // --- VVV Обработчик для кнопки переключения панели VVV ---
        if (toggleTowerPanelButton && towerSelectionPanel) {
            // Удаляем предыдущие листенеры на всякий случай (если setup вызывается повторно)
            // Простой способ - клонировать и заменить, но это сломает другие вещи.
            // Лучше убедиться, что setup вызывается только один раз.
            // Мы добавим проверку, чтобы не вешать листенер повторно.
            if (!toggleTowerPanelButton.dataset.listenerAttached) { // Проверка флага
                toggleTowerPanelButton.addEventListener('click', (event) => { // <--- Добавляем event
                    event.stopPropagation(); // <--- Останавливаем всплытие
                    const isHidden = towerSelectionPanel.classList.toggle('panel-hidden');
                    console.log(`Tower panel toggled. Hidden: ${isHidden}`);

                    if (isHidden && gameInstance) {
                        if (!gameInstance.selectedTower) {
                            gameInstance.selectTowerToPlace(null); // Сбрасываем тип постройки
                        }
                    }
                    // Добавим: если панель ПОКАЗАЛИ, обновить ее содержимое
                    else if (!isHidden) {
                        if (typeof window.updateTowerSelectionUI === 'function') setTimeout(window.updateTowerSelectionUI, 0);
                    }
                });
                toggleTowerPanelButton.dataset.listenerAttached = 'true'; // Ставим флаг
                console.log("Toggle button listener attached.");
            }

        } else {
            console.error("Toggle panel button or tower panel not found!");
        }
        // --- ^^^ ---
        // Первоначальное обновление UI башен
        updateTowerSelectionUI();
    }

    function showTowerPanel() {
        if (towerSelectionPanel && towerSelectionPanel.classList.contains('panel-hidden')) {
            console.log("showTowerPanel called");
            towerSelectionPanel.classList.remove('panel-hidden');
        }
    }
    window.showTowerPanel = showTowerPanel; // Экспорт

    function hideTowerPanel() {
        if (towerSelectionPanel && !towerSelectionPanel.classList.contains('panel-hidden')) {
            console.log("hideTowerPanel called");
            towerSelectionPanel.classList.add('panel-hidden');
        }
    }
    window.hideTowerPanel = hideTowerPanel; // Экспорт


    /** Инициализирует WebGL контекст и шейдеры */
    async function initWebGLCore () {
        console.log("Инициализация ядра WebGL...");
        canvasElement = document.getElementById('game-canvas');
        if ( !canvasElement ) {
            console.error("Фатально: Canvas 'game-canvas' не найден!");
            return false;
        }
        try {
            gl = canvasElement.getContext('webgl' , {
                alpha : true ,
                antialias : false ,
                depth : false ,
                stencil : false ,
                powerPreference : 'low-power' ,
                premultipliedAlpha : false ,
                preserveDrawingBuffer : false
            }) || canvasElement.getContext('experimental-webgl');
            if ( !gl ) throw new Error("WebGL не поддерживается.");
            console.log("WebGL контекст получен.");
        } catch ( error ) {
            console.error("Фатально: Не удалось получить WebGL контекст." , error);
            alert(`Ошибка WebGL: ${error.message}`);
            return false;
        }
        console.log("Загрузка шейдеров...");
        try {
            const vsBasicPath = 'shaders/basic.vert';
            const fsBasicPath = 'shaders/basic.frag';
            const vsTexturePath = 'shaders/texture.vert';
            const fsRipplePath = 'shaders/ripple.frag';
            const fsTexturePath = 'shaders/texture.frag';
            const fsBubblePath = 'shaders/bubble.frag';
            const vsTilemapPath = 'shaders/tilemap.vert';
            const fsTilemapPath = 'shaders/tilemap.frag';
            const vsCirclePath = 'shaders/circle.vert';
            const fsCirclePath = 'shaders/circle.frag';
            [ window.shaderPrograms.basic , window.shaderPrograms.ripple , window.shaderPrograms.texture , window.shaderPrograms.bubble , window.shaderPrograms.tilemap , window.shaderPrograms.circle ] = await Promise.all([ initShaderProgram(gl , vsBasicPath , fsBasicPath) , initShaderProgram(gl , vsTexturePath , fsRipplePath) , initShaderProgram(gl , vsTexturePath , fsTexturePath) , initShaderProgram(gl , vsTexturePath , fsBubblePath) , initShaderProgram(gl , vsTilemapPath , fsTilemapPath) , initShaderProgram(gl , vsCirclePath , fsCirclePath) ]);
            if ( Object.values(window.shaderPrograms).some(p => !p) ) {
                throw new Error("Не удалось инициализировать одну или несколько шейдерных программ.");
            }
            console.log("Шейдеры загружены и скомпилированы.");
        } catch ( error ) {
            console.error("Ошибка инициализации шейдеров:" , error);
            return false;
        }
        return true;
    }

    /** Запускает игру с указанным уровнем */
    async function startGame ( levelPath ) {
        if ( !levelPath ) {
            console.error("Не указан путь к уровню!");
            showMainMenu();
            return;
        }
        const levelIndex = window.availableLevels.findIndex(l => l.path === levelPath);
        if ( levelIndex === - 1 ) {
            console.error(`Уровень ${levelPath} не найден!`);
            showMainMenu();
            return;
        }
        let isLocked = false;
        if ( levelIndex > 0 ) {
            const prevLPath = window.availableLevels[ levelIndex - 1 ].path;
            const prevLRes = playerData?.progress?.[ prevLPath ];
            if ( !prevLRes || prevLRes.stars < 1 ) isLocked = true;
        }
        if ( isLocked ) {
            console.warn(`Уровень ${levelPath} заблокирован.`);
            alert("Сначала пройдите предыдущий уровень!");
            showLevelSelect();
            return;
        }
        console.log(`Запуск игры с уровнем: ${levelPath}`);
        if ( !gl || !window.shaderPrograms?.basic ) {
            console.error("WebGL/шейдеры не инициализированы.");
            alert("Ошибка инициализации графики.");
            showMainMenu();
            return;
        }
        if ( gameInstance ) {
            console.warn("Остановка предыдущей игры...");
            if ( gameInstance.stop ) gameInstance.stop();
            gameInstance = null;
        }
        if ( loadingOverlay ) loadingOverlay.classList.remove('hidden');
        showScreenOrOverlay(null);
        window.currentLevelPath = levelPath;
        let mapData = null;
        let tilesetURLs = [];
        let fishTexture = null;
        let tilesetImageObjects = {};
        let levelWaveConfig = null;
        let levelTimeBetweenWaves = null;
        try {
            console.log(`Загрузка карты: ${levelPath}`);
            const response = await fetch(levelPath);
            if ( !response.ok ) throw new Error(`Не удалось загрузить карту: ${response.statusText}`);
            mapData = await response.json();
            console.log("Карта загружена.");
            let timeProp = null;
            let wavesProp = null;
            if ( mapData.properties && Array.isArray(mapData.properties) ) {
                timeProp = mapData.properties.find(p => p.name === "timeBetweenWaves");
                wavesProp = mapData.properties.find(p => p.name === "waves");
            }
            if ( timeProp && ( timeProp.type === 'float' || timeProp.type === 'int' ) && typeof timeProp.value === 'number' && timeProp.value > 0 ) {
                levelTimeBetweenWaves = timeProp.value;
            } else {
                console.warn(`timeBetweenWaves не найдено/некорректно в ${levelPath}. Дефолт: 10.0с.`);
                levelTimeBetweenWaves = 10.0;
            }
            if ( wavesProp && wavesProp.type === 'string' && typeof wavesProp.value === 'string' ) {
                try {
                    levelWaveConfig = JSON.parse(wavesProp.value);
                    if ( !Array.isArray(levelWaveConfig) ) throw new Error("Parsed 'waves' is not array.");
                    console.log(`${levelWaveConfig.length} волн из карты.`);
                } catch ( e ) {
                    console.error(`Ошибка парсинга 'waves' ${levelPath}:` , e);
                    console.error("JSON:" , wavesProp.value);
                    levelWaveConfig = [];
                }
            } else {
                console.warn(`'waves' не найдено/не строка в ${levelPath}. Волн нет.`);
                levelWaveConfig = [];
            }
            if ( mapData.tilesets?.length > 0 ) {
                const mapURL = new URL(levelPath , window.location.href);
                mapData.tilesets.forEach(ts => {
                    if ( ts.image ) {
                        try {
                            const rURL = new URL(ts.image , mapURL);
                            const p = rURL.pathname;
                            if ( !tilesetURLs.includes(p) ) tilesetURLs.push(p);
                            ts.resolvedImagePath = p;
                        } catch ( e ) {
                            console.error(`Ошибка URL тайлсета '${ts.image}':` , e);
                        }
                    }
                });
            } else if ( mapData?.layers?.some(l => l.type === 'tilelayer' && l.data?.some(gid => gid > 0)) ) {
                throw new Error("Есть тайлы, но нет URL тайлсетов.");
            }
        } catch ( error ) {
            console.error(`Ошибка загрузки карты ${levelPath}:` , error);
            alert(`Ошибка загрузки уровня.`);
            if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
            showMainMenu();
            return;
        }
        try {
            console.log("Загрузка ресурсов...");
            const promises = [ loadTexture(gl , 'public/images/fish_paused.png').then(tex => fishTexture = tex) ];
            tilesetURLs.forEach(url => promises.push(loadImage(url).then(img => tilesetImageObjects[ url ] = img)));
            await Promise.all(promises);
            console.log("Ресурсы загружены.");
            if ( !fishTexture ) throw new Error("Рыбка не загрузилась.");
            if ( tilesetURLs.length > 0 && Object.keys(tilesetImageObjects).length !== tilesetURLs.length ) throw new Error("Не все тайлсеты загружены.");
        } catch ( error ) {
            console.error("Ошибка загрузки ресурсов:" , error);
            alert(`Ошибка загрузки ресурсов: ${error.message}.`);
            if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
            showMainMenu();
            return;
        }
        try {
            const textures = { fish : fishTexture };
            gameInstance = new window.Game(canvasElement , gl , ysdkInstance , window.shaderPrograms , textures , mapData , tilesetImageObjects , levelWaveConfig , levelTimeBetweenWaves);
            console.log("Экземпляр Game создан.");
            updateTowerSelectionUI();
            applySettings();
            setTimeout(() => {
                if ( gameInstance?.start ) {
                    gameInstance.start();
                    if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
                } else throw new Error("Нет gameInstance.start().");
            } , 50);
        } catch ( error ) {
            console.error("Фатально: Ошибка создания/запуска Game." , error);
            alert(`Критическая ошибка: ${error.message}.`);
            gameInstance = null;
            if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
            showMainMenu();
        }
    }

    // --- Точка Входа ---

    async function main () {
        console.log("Запуск основного скрипта...");
        if ( loadingOverlay ) loadingOverlay.classList.remove('hidden');

        // --- Определяем TOWER_TYPES здесь ---
        const TOWER_TYPES_LOCAL = {
            'standard' : {
                type : 'standard' ,
                name : 'Пушка' ,
                cost : 50 ,
                range : 120 ,
                fireRate : 1.2 ,
                damage : 30 ,
                colorRGBA : [ 0.0 , 0.807 , 0.819 , 1.0 ] ,
                projectileSpeed : 700 ,
                projectileColorRGBA : [ 0.678 , 1.0 , 0.184 , 1.0 ] ,
                projectileBaseSize : 5 ,
                shootsProjectile : true ,
                upgrades : [ {
                    upgradeCost : 40 ,
                    range : 135 ,
                    fireRate : 1.4 ,
                    damage : 38 ,
                    projectileBaseSize : 5.5 ,
                    colorRGBA : [ 0.1 , 0.85 , 0.86 , 1.0 ]
                } , {
                    upgradeCost : 70 ,
                    range : 150 ,
                    fireRate : 1.6 ,
                    damage : 45 ,
                    projectileBaseSize : 6.0 ,
                    colorRGBA : [ 0.2 , 0.9 , 0.91 , 1.0 ]
                } ]
            } ,
            'sniper' : {
                type : 'sniper' ,
                name : 'Снайпер' ,
                cost : 150 ,
                range : 350 ,
                fireRate : 0.5 ,
                damage : 150 ,
                colorRGBA : [ 0.6 , 0.1 , 0.8 , 1.0 ] ,
                projectileSpeed : 1500 ,
                projectileColorRGBA : [ 1.0 , 0.0 , 1.0 , 1.0 ] ,
                projectileBaseSize : 4 ,
                shootsProjectile : true ,
                targetingMode: 'nearest',
                upgrades : [ {
                    upgradeCost : 120 ,
                    range : 400 ,
                    fireRate : 0.55 ,
                    damage : 190
                } , { upgradeCost : 200 , range : 450 , fireRate : 0.6 , damage : 240 } ]
            } ,
            'aoe' : {
                type : 'aoe' ,
                name : 'Бомбарда' ,
                cost : 100 ,
                range : 100 ,
                fireRate : 0.8 ,
                damage : 20 ,
                aoeRadius : 40 ,
                aoeDamage : 15 ,
                colorRGBA : [ 1.0 , 0.5 , 0.0 , 1.0 ] ,
                projectileSpeed : 400 ,
                projectileColorRGBA : [ 1.0 , 0.6 , 0.2 , 1.0 ] ,
                projectileBaseSize : 8 ,
                shootsProjectile : true ,
                upgrades : [ {
                    upgradeCost : 80 ,
                    range : 110 ,
                    damage : 25 ,
                    aoeRadius : 45 ,
                    aoeDamage : 20 ,
                    projectileBaseSize : 9
                } , {
                    upgradeCost : 130 ,
                    range : 120 ,
                    damage : 30 ,
                    aoeRadius : 50 ,
                    aoeDamage : 25 ,
                    projectileBaseSize : 10
                } ]
            } ,
            'melee' : {
                type : 'melee' ,
                name : 'Шипы' ,
                cost : 80 ,
                range : 40 ,
                fireRate : 2.5 ,
                damage : 45 ,
                colorRGBA : [ 0.8 , 0.2 , 0.2 , 1.0 ] ,
                shootsProjectile : false ,
                upgrades : [ { upgradeCost : 60 , fireRate : 2.8 , damage : 55 } , {
                    upgradeCost : 100 ,
                    fireRate : 3.2 ,
                    damage : 70
                } ]
            } ,
            'slow' : {
                type : 'slow' ,
                name : 'Лёд' ,
                cost : 70 ,
                range : 130 ,
                fireRate : 1.0 ,
                damage : 5 ,
                slowFactor : 0.4 ,
                slowDuration : 1.5 ,
                colorRGBA : [ 0.4 , 0.7 , 1.0 , 1.0 ] ,
                projectileSpeed : 600 ,
                projectileColorRGBA : [ 0.8 , 0.9 , 1.0 , 0.8 ] ,
                projectileBaseSize : 6 ,
                shootsProjectile : true ,
                upgrades : [ {
                    upgradeCost : 50 ,
                    range : 140 ,
                    slowFactor : 0.45 ,
                    slowDuration : 1.8
                } , { upgradeCost : 80 , range : 150 , slowFactor : 0.5 , slowDuration : 2.2 } ]
            } ,
            'resource' : {
                type : 'resource' ,
                name : 'Ферма' ,
                cost : 75 ,
                range : 0 ,
                fireRate : 0 ,
                damage : 0 ,
                resourceRate : 2.5 ,
                colorRGBA : [ 0.2 , 0.8 , 0.3 , 1.0 ] ,
                shootsProjectile : false ,
                upgrades : [ { upgradeCost : 50 , resourceRate : 3.5 } , { upgradeCost : 75 , resourceRate : 4.8 } ]
            } ,
            'buff' : {
                type : 'buff' ,
                name : 'Аура' ,
                cost : 120 ,
                range : 0 ,
                fireRate : 0 ,
                damage : 0 ,
                buffRadius : 80 ,
                buffType : 'damage_multiplier' ,
                buffValue : 0.15 ,
                colorRGBA : [ 1.0 , 1.0 , 0.5 , 1.0 ] ,
                shootsProjectile : false ,
                upgrades : [ { upgradeCost : 90 , buffRadius : 95 , buffValue : 0.20 } , {
                    upgradeCost : 150 ,
                    buffRadius : 110 ,
                    buffValue : 0.25
                } ]
            }
        };
        window.TOWER_TYPES = TOWER_TYPES_LOCAL; // Экспорт
        // --- ^^^ ---

        const glOk = await initWebGLCore();
        if ( !glOk ) {
            if ( loadingOverlay ) loadingOverlay.textContent = "Ошибка WebGL!";
            return;
        }
        setupEventHandlers(null); // Базовые обработчики

        console.log("Инициализация Yandex SDK...");
        if ( typeof YaGames === 'undefined' ) {
            console.warn("SDK Яндекс Игр не найден! Запуск без SDK.");
            if ( sdkStatusDiv ) sdkStatusDiv.textContent = "SDK Error";
            ysdkInstance = null;
            playerData = {};
            try {
                const lp = localStorage.getItem('gameProgress');
                const lsl = localStorage.getItem('savedLevelPath');
                const lset = localStorage.getItem('gameSettings');
                if ( lp ) playerData.progress = JSON.parse(lp);
                if ( lsl ) playerData.savedLevel = lsl;
                if ( lset ) playerData.gameSettings = JSON.parse(lset);
                playerData.progress = playerData.progress || {};
                playerData.gameSettings = playerData.gameSettings || {};
                console.log("Данные из localStorage.");
            } catch ( e ) {
                console.error("Ошибка загрузки из localStorage:" , e);
                playerData.progress = {};
                playerData.gameSettings = {};
            }
            loadSettings();
            showMainMenu();
            if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
        } else {
            try {
                ysdkInstance = await YaGames.init();
                console.log('SDK Yandex Games initialized.');
                if ( sdkStatusDiv ) sdkStatusDiv.textContent = "SDK OK";
                setupEventHandlers(ysdkInstance);
                console.log("Загрузка данных игрока SDK...");
                try {
                    const player = await ysdkInstance.getPlayer({ scopes : false });
                    playerData = await player.getData() || {};
                    console.log("Данные SDK:" , JSON.stringify(playerData));
                    let lf = 'SDK';
                    if ( !playerData || Object.keys(playerData).length === 0 || !playerData.progress || !playerData.gameSettings ) {
                        console.log("Данные SDK неполные. Пробуем localStorage...");
                        lf = 'localStorage (SDK fallback)';
                        try {
                            const lp = localStorage.getItem('gameProgress');
                            const lsl = localStorage.getItem('savedLevelPath');
                            const lset = localStorage.getItem('gameSettings');
                            playerData = playerData || {};
                            if ( lp && !playerData.progress ) {
                                playerData.progress = JSON.parse(lp);
                            }
                            if ( lsl && !playerData.savedLevel ) {
                                playerData.savedLevel = lsl;
                            }
                            if ( lset && !playerData.gameSettings ) {
                                playerData.gameSettings = JSON.parse(lset);
                            }
                            playerData.progress = playerData.progress || {};
                            playerData.gameSettings = playerData.gameSettings || {};
                        } catch ( e ) {
                            console.error("Ошибка localStorage:" , e);
                            playerData = playerData || {};
                            playerData.progress = playerData.progress || {};
                            playerData.gameSettings = playerData.gameSettings || {};
                        }
                    }
                    console.log(`Данные загружены из: ${lf}`);
                } catch ( err ) {
                    console.error("Не удалось загрузить данные SDK:" , err);
                    console.log("Пробуем localStorage...");
                    playerData = {};
                    try {
                        const lp = localStorage.getItem('gameProgress');
                        const lsl = localStorage.getItem('savedLevelPath');
                        const lset = localStorage.getItem('gameSettings');
                        if ( lp ) playerData.progress = JSON.parse(lp);
                        if ( lsl ) playerData.savedLevel = lsl;
                        if ( lset ) playerData.gameSettings = JSON.parse(lset);
                        playerData.progress = playerData.progress || {};
                        playerData.gameSettings = playerData.gameSettings || {};
                        console.log("Данные из localStorage.");
                    } catch ( e ) {
                        console.error("Ошибка localStorage (catch SDK):" , e);
                        playerData.progress = {};
                        playerData.gameSettings = {};
                    }
                }
                loadSettings();
                showMainMenu();
                if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
                if ( ysdkInstance?.features?.LoadingAPI?.ready ) ysdkInstance.features.LoadingAPI.ready();
            } catch ( err ) {
                console.error('Критическая ошибка SDK init:' , err);
                if ( sdkStatusDiv ) sdkStatusDiv.textContent = "SDK Error!";
                ysdkInstance = null;
                console.log("Пробуем localStorage (ошибка init)...");
                playerData = {};
                try {
                    const lp = localStorage.getItem('gameProgress');
                    const lsl = localStorage.getItem('savedLevelPath');
                    const lset = localStorage.getItem('gameSettings');
                    if ( lp ) playerData.progress = JSON.parse(lp);
                    if ( lsl ) playerData.savedLevel = lsl;
                    if ( lset ) playerData.gameSettings = JSON.parse(lset);
                    playerData.progress = playerData.progress || {};
                    playerData.gameSettings = playerData.gameSettings || {};
                    console.log("Данные из localStorage.");
                } catch ( e ) {
                    console.error("Ошибка localStorage:" , e);
                    playerData.progress = {};
                    playerData.gameSettings = {};
                }
                loadSettings();
                showMainMenu();
                if ( loadingOverlay ) loadingOverlay.classList.add('hidden');
            }
        }
        updateTowerSelectionUI(); // Финальное обновление UI башен
    }

    // --- Обработка конца игры ---
    window.handleGameEnd = async function ( result , health ) {
        console.log(`Игра завершена: ${result}, Здоровье: ${health}`);
        if ( result === 'win' ) {
            if ( typeof window.savePlayerProgress === 'function' && window.currentLevelPath ) {
                try {
                    await window.savePlayerProgress(window.currentLevelPath , health);
                    console.log("Прогресс сохранен.");
                } catch ( err ) {
                    console.error("Ошибка сохранения прогресса:" , err);
                } finally {
                    setTimeout(showWinScreen , 500);
                }
            } else {
                console.warn("Не удалось сохранить прогресс.");
                setTimeout(showWinScreen , 500);
            }
        } else if ( result === 'lose' ) {
            setTimeout(showLoseScreen , 500);
        } else {
            console.error(`Неизвестный результат: ${result}`);
            showMainMenu();
        }
    };

    // --- Сохранение прогресса ---
    window.savePlayerProgress = async function ( levelPath , remainingHealth ) {
        if ( !levelPath ) {
            console.error("Нет levelPath для сохранения");
            return;
        }
        const stars = calculateStars(remainingHealth);
        console.log(`Уровень ${levelPath}: ${remainingHealth} HP (${stars} звезды). Сохранение...`);
        const cIdx = window.availableLevels.findIndex(l => l.path === levelPath);
        let nPath = null;
        if ( cIdx !== - 1 && cIdx + 1 < window.availableLevels.length ) nPath = window.availableLevels[ cIdx + 1 ].path;
        let currentProgress = playerData.progress || {};
        const exRes = currentProgress[ levelPath ];
        if ( !exRes || stars > exRes.stars || ( stars === exRes.stars && remainingHealth > ( exRes.maxHealth || 0 ) ) ) {
            currentProgress[ levelPath ] = { stars : stars , maxHealth : remainingHealth };
            console.log(`Лок. прогресс ${levelPath} обновлен.`);
        } else {
            console.log(`Лок. прогресс ${levelPath} НЕ обновлен.`);
        }
        const progressDataToSave = currentProgress;
        const nextLevelToSave = nPath;
        let savedTo = '';
        if ( ysdkInstance ) {
            try {
                const player = await ysdkInstance.getPlayer();
                let sdkPlayerData = await player.getData() || {};
                sdkPlayerData.progress = progressDataToSave;
                sdkPlayerData.savedLevel = nextLevelToSave;
                await player.setData(sdkPlayerData , true);
                playerData = sdkPlayerData;
                savedTo = 'Yandex SDK';
                console.log("Прогресс сохранен в SDK.");
            } catch ( err ) {
                console.error("Ошибка сохранения в SDK:" , err);
                if ( window.localStorage ) {
                    try {
                        localStorage.setItem('gameProgress' , JSON.stringify(progressDataToSave));
                        if ( nextLevelToSave ) localStorage.setItem('savedLevelPath' , nextLevelToSave); else localStorage.removeItem('savedLevelPath');
                        playerData.progress = progressDataToSave;
                        playerData.savedLevel = nextLevelToSave;
                        savedTo = 'localStorage (SDK fallback)';
                        console.log(`Прогресс сохранен в ${savedTo}.`);
                    } catch ( lsError ) {
                        console.error("Ошибка localStorage (fallback):" , lsError);
                    }
                }
            }
        } else {
            console.warn("SDK не инициализирован. Сохранение в localStorage.");
            if ( window.localStorage ) {
                try {
                    localStorage.setItem('gameProgress' , JSON.stringify(progressDataToSave));
                    if ( nextLevelToSave ) localStorage.setItem('savedLevelPath' , nextLevelToSave); else localStorage.removeItem('savedLevelPath');
                    playerData.progress = progressDataToSave;
                    playerData.savedLevel = nextLevelToSave;
                    savedTo = 'localStorage (SDK unavailable)';
                    console.log(`Прогресс сохранен в ${savedTo}.`);
                } catch ( lsError ) {
                    console.error("Ошибка localStorage:" , lsError);
                }
            }
        }
        if ( !savedTo ) {
            console.warn("Не удалось сохранить прогресс.");
            playerData.progress = progressDataToSave;
            playerData.savedLevel = nextLevelToSave;
        }
    }

    /** Рассчитывает количество звезд. */
    function calculateStars ( health ) {
        if ( health <= 0 ) return 0;
        if ( health >= 15 ) return 3;
        if ( health >= 10 ) return 2;
        return 1;
    }

    /** Вспомогательная функция для имени уровня. */
    function getLevelName ( path ) {
        const lInfo = window.availableLevels.find(l => l.path === path);
        return lInfo?.name || path?.split('/').pop() || 'Неизвестный';
    }

    // --- Запуск ---
    if ( document.readyState === 'loading' ) document.addEventListener('DOMContentLoaded' , main);
    else main();

} )(); // Конец IIFE