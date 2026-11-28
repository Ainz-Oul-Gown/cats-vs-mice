// js/WaveManager.js
(function() { // IIFE для инкапсуляции

    console.log("Loading WaveManager class...");

    /**
     * Класс WaveManager отвечает за управление логикой волн врагов:
     * отслеживание номера текущей волны, таймеры между волнами и спавна врагов,
     * запуск новых волн и вызов спавна врагов в основном классе Game.
     */
    class WaveManager {
        /**
         * Создает экземпляр менеджера волн.
         * @param {Game} gameInstance - Ссылка на основной объект игры (для доступа к game.isRunning, game.enemies, game.gameSpeed и вызова game.spawnEnemy).
         * @param {Array<object>} waveConfig - Массив с конфигурацией каждой волны.
         * @param {number} timeBetweenWaves - Время в секундах между окончанием одной волны и началом следующей.
         */
        constructor(gameInstance, waveConfig, timeBetweenWaves) {
            // Проверяем наличие ссылки на Game
            if (!gameInstance) {
                throw new Error("WaveManager requires a valid Game instance!");
            }
            this.game = gameInstance; // Сохраняем ссылку на основной класс игры

            // Проверяем и сохраняем конфигурацию волн
            this.waveConfig = Array.isArray(waveConfig) ? waveConfig : [];
            if (this.waveConfig.length === 0) {
                console.warn("WaveManager: Wave configuration is empty or invalid!");
            }

            // Сохраняем время между волнами
            this.timeBetweenWaves = typeof timeBetweenWaves === 'number' && timeBetweenWaves > 0 ? timeBetweenWaves : 10.0;

            // --- Внутреннее состояние менеджера волн ---
            this.waveNumber = 0; // Номер текущей запущенной волны (0 - до старта первой)
            this.waveTimer = this.timeBetweenWaves; // Таймер до старта следующей волны
            this.waveIsActive = false; // Флаг, активна ли сейчас волна (идет спавн или враги еще на поле)
            this.waveEnemiesSpawned = 0; // Счетчик заспавненных врагов в текущей волне
            this.waveEnemySpawnTimer = 0; // Таймер до спавна следующего врага ВНУТРИ волны

            console.log(`WaveManager instance created. Configured for ${this.waveConfig.length} waves.`);
        }

        /**
         * Сбрасывает состояние менеджера волн к начальному (перед стартом первой волны).
         * Вызывается при старте или рестарте игры из Game.start().
         */
        reset() {
            this.waveNumber = 0;
            this.waveTimer = this.timeBetweenWaves; // Сбрасываем таймер до первой волны
            this.waveIsActive = false;
            this.waveEnemiesSpawned = 0;
            this.waveEnemySpawnTimer = 0;
            console.log("WaveManager state reset.");
        }

        /**
         * Обновляет логику волн: таймеры, спавн врагов, переход между волнами.
         * Вызывается каждый кадр из Game.update().
         * @param {number} effectiveDeltaTime - Время с учетом скорости (0 на паузе). Нужен для спавна врагов внутри волны.
         * @param {number} rawDeltaTime - Реальное время кадра (для таймера между волнами).
         */
        update(effectiveDeltaTime, rawDeltaTime) {
            // Лог для отладки вызова и состояния
            // console.log(`WaveManager.update() called. Game running: ${this.game?.isRunning}, Paused: ${this.game?.isPaused}, rawDT: ${rawDeltaTime?.toFixed(3)}`);

            // ---- Проверка, запущена ли игра ----
            if (!this.game.isRunning) {
                // console.log('WaveManager.update(): Skipping update because game is not running.');
                return; // Если игра остановлена, ничего не делаем
            }
            // ------------------------------------

            // Проверяем конфиг (на всякий случай, если игра запущена без конфига)
            if (!this.waveConfig || this.waveConfig.length === 0) {
                return;
            }


            if (this.waveIsActive) {
                // --- Логика Активной Волны ---

                // Спавн врагов и таймер внутри волны работают только если НЕ пауза (effectiveDeltaTime > 0)
                if (effectiveDeltaTime > 0) {
                    this.waveEnemySpawnTimer -= effectiveDeltaTime;

                    const currentWaveIndex = this.waveNumber - 1;
                    // Проверяем валидность индекса волны
                    if (currentWaveIndex >= 0 && currentWaveIndex < this.waveConfig.length) {
                        const currentWaveConfig = this.waveConfig[currentWaveIndex];

                        // Проверяем, пора ли спавнить и есть ли еще кого спавнить
                        if (this.waveEnemySpawnTimer <= 0 && this.waveEnemiesSpawned < currentWaveConfig.count) {
                            try {
                                this.game.spawnEnemy(currentWaveConfig); // Вызываем спавн в Game
                                this.waveEnemiesSpawned++;
                                // Сбрасываем таймер на интервал из конфига (уже учтен effectiveDeltaTime)
                                // Важно: если interval очень маленький, может спавнить несколько за кадр
                                this.waveEnemySpawnTimer += currentWaveConfig.interval; // Добавляем интервал к остатку таймера
                                // console.log(`Wave ${this.waveNumber}: Spawned enemy ${this.waveEnemiesSpawned}/${currentWaveConfig.count}`);
                            } catch (error) {
                                console.error("WaveManager: Error calling game.spawnEnemy:", error);
                            }
                        }
                    } else {
                        // Обработка ситуации с невалидным индексом (например, остановить волну)
                        console.error(`WaveManager: Invalid wave index ${currentWaveIndex} during active wave.`);
                        this.waveIsActive = false;
                    }
                } // Конец if (effectiveDeltaTime > 0) для спавна

                // Проверка завершения волны (проверяется всегда, даже на паузе)
                // Волна считается завершенной, если все враги заспавнены И на поле нет врагов
                const currentWaveIndexCheck = this.waveNumber - 1;
                if (currentWaveIndexCheck >= 0 && currentWaveIndexCheck < this.waveConfig.length) {
                    const currentWaveConfigCheck = this.waveConfig[currentWaveIndexCheck];
                    if (this.waveEnemiesSpawned >= currentWaveConfigCheck.count && this.game.enemies.length === 0) {
                        console.log(`WaveManager: Wave ${this.waveNumber} cleared!`);
                        this.waveIsActive = false; // Деактивируем текущую волну

                        // Если есть следующая волна, запускаем таймер ожидания
                        if (this.waveNumber < this.waveConfig.length) {
                            this.waveTimer = this.timeBetweenWaves; // Начинаем отсчет
                            console.log(`WaveManager: Timer for wave ${this.waveNumber + 1} started (${this.timeBetweenWaves.toFixed(1)}s).`);
                        } else {
                            // Все волны запущены и последняя зачищена
                            console.log("WaveManager: All waves launched and cleared.");
                            // Логика победы обрабатывается в Game.update()
                        }
                    }
                }

            } else { // --- Логика Ожидания Следующей Волны (waveIsActive === false) ---

                // Проверяем, есть ли еще не запущенные волны
                if (this.waveNumber < this.waveConfig.length) {

                    // --- ИЗМЕНЕНИЕ: Используем effectiveDeltaTime, чтобы таймер останавливался на паузе ---
                    // const timeToDecrease = rawDeltaTime * this.game.gameSpeed; // Старая строка
                    const timeToDecrease = effectiveDeltaTime; // Новая строка (будет 0 на паузе)
                    // --------------------------------------------------------------------

                    if (timeToDecrease > 0) { // Уменьшаем только если не пауза и время идет
                        this.waveTimer -= timeToDecrease;
                        // console.log(`WaveManager: Decreasing waveTimer (${this.waveTimer.toFixed(1)}) by ${timeToDecrease.toFixed(3)}`);
                    }

                    // Если таймер истек (это может случиться только если игра не на паузе)
                    if (this.waveTimer <= 0) {
                        this.startNextWave();
                    }
                }
                // Если все волны запущены (this.waveNumber >= this.waveConfig.length),
                // то просто ничего не делаем в этом блоке else. Ждем, пока Game определит победу.
            }
        }

        /**
         * Запускает следующую по номеру волну врагов.
         * Устанавливает флаг waveIsActive и сбрасывает счетчики спавна.
         */
        startNextWave() {
            // Дополнительная проверка: не запускаем, если игра остановлена
            if (!this.game.isRunning) {
                console.warn("WaveManager: Attempted to start next wave while game is not running.");
                return;
            }
            // Не запускаем, если все волны уже были запущены или текущая еще активна
            if (this.waveNumber >= this.waveConfig.length || this.waveIsActive) {
                return;
            }

            this.waveNumber++; // Увеличиваем номер волны
            console.log(`WaveManager: Starting Wave ${this.waveNumber}...`);

            // Получаем конфигурацию для новой волны
            const currentWaveIndex = this.waveNumber - 1;
            if (currentWaveIndex < 0 || currentWaveIndex >= this.waveConfig.length) {
                console.error(`WaveManager: Cannot start wave - invalid config index ${currentWaveIndex}.`);
                // Возможно, стоит сбросить состояние или остановить игру
                return;
            }
            const currentWaveConfig = this.waveConfig[currentWaveIndex];

            // Устанавливаем флаг активности волны и сбрасываем счетчики/таймеры
            this.waveIsActive = true;
            this.waveEnemiesSpawned = 0;
            // Начинаем спавн сразу или с небольшой задержкой
            // Устанавливаем таймер первого врага на основе интервала
            this.waveEnemySpawnTimer = currentWaveConfig.interval; // Первый враг появится через 'interval' секунд

            // Можно добавить небольшую начальную задержку, если нужно
            // this.waveEnemySpawnTimer = Math.max(0.1, currentWaveConfig.interval * 0.1);
        }

        // --- Методы для получения информации о состоянии (Геттеры) ---

        /** Возвращает номер текущей или последней запущенной волны. */
        getCurrentWaveNumber() {
            return this.waveNumber;
        }

        /** Возвращает true, если волна сейчас активна (идет спавн или есть враги с этой волны). */
        isWaveActive() {
            return this.waveIsActive;
        }

        /** Возвращает оставшееся время до старта следующей волны (в секундах). */
        getTimeToNextWave() {
            // Если волна активна или все волны запущены, таймер не идет
            if (this.waveIsActive || this.waveNumber >= this.waveConfig.length) {
                return 0;
            }
            // Возвращаем положительное значение таймера
            return Math.max(0, this.waveTimer);
        }

        /** Возвращает количество врагов, которых еще предстоит заспавнить в текущей активной волне. */
        getRemainingEnemiesInWave() {
            // Если волна не активна или это до старта первой волны, возвращаем 0
            if (!this.waveIsActive || this.waveNumber === 0) return 0;

            const currentWaveIndex = this.waveNumber - 1;
            if (currentWaveIndex < 0 || currentWaveIndex >= this.waveConfig.length) return 0; // Ошибка

            const cfg = this.waveConfig[currentWaveIndex];
            return cfg ? Math.max(0, cfg.count - this.waveEnemiesSpawned) : 0;
        }

        /**
         * Проверяет, были ли запущены все волны из конфигурации.
         * @returns {boolean} - true, если все волны были начаты.
         */
        areAllWavesLaunched() {
            return this.waveNumber >= this.waveConfig.length;
        }

    } // --- Конец класса WaveManager ---

    // Делаем класс WaveManager доступным глобально
    window.WaveManager = WaveManager;
    console.log("WaveManager class loaded.");

})(); // --- Конец IIFE ---