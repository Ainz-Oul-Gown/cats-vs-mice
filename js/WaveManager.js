// js/WaveManager.js
(function() {

    console.log("Loading WaveManager class (Multi-Batch Support - Debugging)..."); // Добавим Debugging

    class WaveManager {
        constructor(gameInstance, waveBatchConfig, timeBetweenWaves) {
            if (!gameInstance) throw new Error("WaveManager requires a valid Game instance!");
            this.game = gameInstance;
            this.waveBatchConfig = Array.isArray(waveBatchConfig) ? waveBatchConfig : [];
            if (this.waveBatchConfig.length === 0) console.warn("WaveManager: Wave batch configuration is empty!");
            this.timeBetweenWaves = typeof timeBetweenWaves === 'number' && timeBetweenWaves > 0 ? timeBetweenWaves : 10.0;

            // Определяем общее количество логических волн ПОСЛЕ проверки конфига
            this.totalLogicalWaves = 0;
            if (this.waveBatchConfig.length > 0) {
                this.totalLogicalWaves = this.waveBatchConfig.reduce((max, batch) => Math.max(max, batch.waveNumber || 0), 0);
            }
            console.log(`WaveManager: Max waveNumber found in config: ${this.totalLogicalWaves}`); // Лог максимального номера

            this.reset(); // Вызываем reset для инициализации состояния

            console.log(`WaveManager instance created. Configured for ${this.waveBatchConfig.length} batches across ${this.totalLogicalWaves} logical waves.`);
        }

        reset() {
            this.currentLogicalWave = 0; // Начинаем с НУЛЕВОЙ (еще не запущенной)
            this.currentBatchIndexInConfig = -1;
            this.enemiesSpawnedInBatch = 0;
            this.batchSpawnTimer = 0;
            this.batchDelayTimer = 0;
            this.waveIsActive = false;       // Волна НЕ активна
            this.waitingForNextWave = true;  // Начинаем с ожидания ПЕРВОЙ волны
            this.waveTimer = this.timeBetweenWaves; // Таймер до ПЕРВОЙ волны
            this.previousGameSpeedBeforeAutoX1 = null;
            console.log("WaveManager state reset. Initial waveTimer:", this.waveTimer);
        }

        update(effectiveDeltaTime, rawDeltaTime) {
            if (!this.game.isRunning || this.waveBatchConfig.length === 0) return;

            // --- ЛОГ СОСТОЯНИЯ В НАЧАЛЕ UPDATE ---
            // console.log(`Update Start: LogicalWave=${this.currentLogicalWave}, BatchIdx=${this.currentBatchIndexInConfig}, WaveActive=${this.waveIsActive}, WaitingNext=${this.waitingForNextWave}, WaveTimer=${this.waveTimer.toFixed(1)}, Enemies=${this.game.enemies.length}`);

            // 1. Логика ожидания МЕЖДУ логическими волнами
            if (this.waitingForNextWave) {
                // --- VVV ИЗМЕНЕНИЕ: Проверяем номер волны относительно общего количества VVV ---
                if (this.currentLogicalWave >= this.totalLogicalWaves) {
                    // Все волны УЖЕ БЫЛИ запущены, больше не ждем
                    this.waitingForNextWave = false;
                    // console.log("All waves previously launched, waitingForNextWave set to false.");
                    return; // Просто выходим, ничего не делаем
                }
                // --- ^^^ ---

                if (effectiveDeltaTime > 0) {
                    this.waveTimer -= effectiveDeltaTime;
                }

                if (this.waveTimer <= 0) {
                    // Таймер вышел, запускаем СЛЕДУЮЩУЮ волну
                    console.log("WAIT TIMER ENDED - Calling startNextLogicalWave...");
                    this.startNextLogicalWave(); // Эта функция увеличит currentLogicalWave
                }
                return; // В этом кадре ждали или только что запустили волну
            }

            // 2. Логика активной ЛОГИЧЕСКОЙ волны (спавн пачек)
            if (this.waveIsActive) {
                if (this.currentBatchIndexInConfig < 0) {
                    // Первая проверка пачки для текущей волны
                    // console.log(`Wave ${this.currentLogicalWave}: Finding first batch...`);
                    this.findNextBatch();
                    if (this.currentBatchIndexInConfig < 0) {
                        console.warn(`WaveManager: No batches found for logical wave ${this.currentLogicalWave}. Ending spawning now.`);
                        this.endLogicalWaveSpawning();
                        return;
                    }
                }

                // --- Проверка текущей пачки (добавлена для надежности) ---
                const currentBatch = this.waveBatchConfig[this.currentBatchIndexInConfig];
                // Убедимся, что пачка существует и принадлежит ТЕКУЩЕЙ логической волне
                if (!currentBatch || currentBatch.waveNumber !== this.currentLogicalWave) {
                    console.error(`WaveManager: State inconsistency! currentBatchIndex ${this.currentBatchIndexInConfig} invalid or for wrong wave (expected ${this.currentLogicalWave}, got ${currentBatch?.waveNumber}). Ending spawning.`);
                    this.endLogicalWaveSpawning();
                    return;
                }
                // --- Конец проверки ---


                // Обработка задержки перед пачкой
                if (this.batchDelayTimer > 0) {
                    if (effectiveDeltaTime > 0) { this.batchDelayTimer -= effectiveDeltaTime; }
                    if (this.batchDelayTimer > 0) { return; } // Ждем конца задержки
                }

                // Обработка спавна врагов внутри пачки
                if (effectiveDeltaTime > 0) { this.batchSpawnTimer -= effectiveDeltaTime; }

                if (this.batchSpawnTimer <= 0 && this.enemiesSpawnedInBatch < currentBatch.count) {
                    try {
                        // console.log(`Spawning enemy from batch ${this.currentBatchIndexInConfig} (Type: ${currentBatch.type})`); // Лог спавна
                        this.game.spawnEnemy(currentBatch);
                        this.enemiesSpawnedInBatch++;
                        this.batchSpawnTimer += currentBatch.interval || 1.0;
                    } catch (error) { /* ... */ }
                }

                // Проверка завершения ТЕКУЩЕЙ ПАЧКИ
                if (this.enemiesSpawnedInBatch >= currentBatch.count) {
                    // console.log(`Batch ${this.currentBatchIndexInConfig} (Type: ${currentBatch.type}) completed.`);
                    this.findNextBatch(); // Ищем следующую пачку для ЭТОЙ ЖЕ волны
                    if (this.currentBatchIndexInConfig < 0) {
                        // Больше пачек для этой логической волны нет
                        console.log(`No more batches found for wave ${this.currentLogicalWave}. Ending spawning.`);
                        this.endLogicalWaveSpawning(); // Завершаем спавн этой волны
                    }
                }
            } // Конец if (this.waveIsActive)

            // 3. Проверка на ПОЛНОЕ завершение ЛОГИЧЕСКОЙ волны
            // Условие: Спавн НЕ активен, Ожидание НЕ активно, Врагов НЕТ
            if (!this.waveIsActive && !this.waitingForNextWave && this.game.enemies.length === 0) {
                //console.log(`CHECKING WAVE CLEAR: Logical Wave ${this.currentLogicalWave} COMPLETELY CLEARED!`); // Используем текущий номер волны (который УЖЕ прошел)

                // Логика авто x1 скорости
                if (this.game?.autoSpeedX1Enabled && typeof this.game.setGameSpeed === 'function') { /* ... */ }

                // --- VVV ПРОВЕРКА: Есть ли еще волны для запуска VVV ---
                if (this.currentLogicalWave < this.totalLogicalWaves) {
                    // Если текущая завершенная волна НЕ последняя
                    this.waitingForNextWave = true; // Начинаем ОЖИДАТЬ следующую
                    this.waveTimer = this.timeBetweenWaves; // Устанавливаем таймер
                    console.log(`>>> Transitioning to WAIT state for wave ${this.currentLogicalWave + 1}. Timer set to ${this.waveTimer.toFixed(1)}s.`);
                } else {
                    // Это была последняя волна
                    console.log(">>> All logical waves launched and cleared. No more waiting.");
                    // Здесь можно установить флаг победы в игре, если нужно
                }
                // --- ^^^ ---
            }
        } // Конец update

        /** Начинает следующую ЛОГИЧЕСКУЮ волну */
        startNextLogicalWave() {
            if (!this.game.isRunning) { console.warn("Cannot start wave, game not running."); return; }
            if (this.waveIsActive) { console.warn("Cannot start wave, another wave is already active."); return; }
            // --- VVV Увеличиваем номер ВОЛНЫ ПЕРЕД НАЧАЛОМ VVV ---
            this.currentLogicalWave++; // Теперь это номер ВОЛНЫ, которая СЕЙЧАС начнется (1, 2, 3...)
            // --- ^^^ ---

            console.log(`>>> Starting Logical Wave ${this.currentLogicalWave}...`); // Лог номера НАЧИНАЮЩЕЙСЯ волны

            // --- VVV Вызов метода игры для бонусов начала волны VVV ---
            if (this.game && typeof this.game.handleWaveStartBonuses === 'function') {
                try {
                    this.game.handleWaveStartBonuses();
                } catch (e) {
                    console.error("Error calling game.handleWaveStartBonuses:", e);
                }
            } else {
                console.warn("WaveManager: game.handleWaveStartBonuses() not found or game instance missing.");
            }

            // Восстановление скорости игры
            if (this.game?.autoSpeedX1Enabled && this.previousGameSpeedBeforeAutoX1 !== null) { /* ... */ }

            this.waitingForNextWave = false; // Перестаем ждать
            this.waveIsActive = true;        // Волна активна (спавн начнется)
            this.currentBatchIndexInConfig = -1; // Сбрасываем индекс пачки
            this.enemiesSpawnedInBatch = 0;
            this.batchSpawnTimer = 0;
            this.batchDelayTimer = 0;
        }

        /** Ищет индекс следующей пачки для ТЕКУЩЕЙ логической волны */
        findNextBatch() {
            let foundIndex = -1;
            const targetWaveNum = this.currentLogicalWave; // Ищем пачки для ТЕКУЩЕГО номера волны
            // console.log(`findNextBatch: Searching for batches for wave ${targetWaveNum} starting from index ${this.currentBatchIndexInConfig + 1}`);
            for (let i = this.currentBatchIndexInConfig + 1; i < this.waveBatchConfig.length; i++) {
                if (this.waveBatchConfig[i]?.waveNumber === targetWaveNum) {
                    foundIndex = i;
                    break;
                }
                if (this.waveBatchConfig[i]?.waveNumber > targetWaveNum) {
                    // console.log(`Batch ${i} has waveNumber ${this.waveBatchConfig[i]?.waveNumber}, which is > target ${targetWaveNum}. Stopping search.`);
                    break;
                }
            }

            if (foundIndex !== -1) {
                this.currentBatchIndexInConfig = foundIndex;
                this.enemiesSpawnedInBatch = 0;
                this.batchSpawnTimer = 0;
                this.batchDelayTimer = this.waveBatchConfig[foundIndex]?.delay || 0;
                // console.log(`  -> Found Batch: Index ${foundIndex}, Type: ${this.waveBatchConfig[foundIndex]?.type}, Delay: ${this.batchDelayTimer.toFixed(1)}s`);
            } else {
                this.currentBatchIndexInConfig = -1;
                // console.log(`  -> No more batches found for wave ${targetWaveNum}.`);
            }
        }

        /** Завершает спавн пачек для текущей логической волны */
        endLogicalWaveSpawning() {
            // console.log(`endLogicalWaveSpawning: Setting waveIsActive = false for wave ${this.currentLogicalWave}.`);
            this.waveIsActive = false; // Спавн ЗАКОНЧЕН
            // НЕ устанавливаем waitingForNextWave здесь!
        }

        // --- Методы для получения информации (Геттеры) ---

        /** Возвращает номер ТЕКУЩЕЙ активной или следующей ОЖИДАЕМОЙ волны (для UI, нумерация с 1). */
        getCurrentWaveNumber() {
            // Если ждем первую волну (currentLogicalWave == 0), показываем 1.
            // Иначе показываем номер текущей запущенной волны.
            if (this.waitingForNextWave && this.currentLogicalWave === 0) {
                return 1; // Ожидание первой
            }
            // Если волны закончились и ждем зачистки последней
            if (!this.waitingForNextWave && this.currentLogicalWave >= this.totalLogicalWaves) {
                return this.totalLogicalWaves; // Показываем номер последней волны
            }
            // В остальных случаях показываем номер текущей запущенной/ожидаемой волны
            return this.currentLogicalWave;
        }

        /** Возвращает общее количество ЛОГИЧЕСКИХ волн. */
        getTotalWaves() {
            return this.totalLogicalWaves;
        }

        /** Возвращает true, если идет спавн пачек ИЛИ остались враги из текущей волны. */
        isWaveActive() {
            // Волна активна, если идет спавн ИЛИ если спавн закончен, но враги еще есть
            return this.waveIsActive || (!this.waitingForNextWave && this.game.enemies.length > 0);
        }

        /** Возвращает оставшееся время до старта следующей ЛОГИЧЕСКОЙ волны (в секундах). */
        getTimeToNextWave() {
            // Возвращаем таймер только если мы в состоянии ожидания
            if (this.waitingForNextWave && this.currentLogicalWave < this.totalLogicalWaves) {
                return Math.max(0, this.waveTimer);
            }
            return 0;
        }

        /** Возвращает примерное количество врагов, которых еще предстоит заспавнить в ТЕКУЩЕЙ ЛОГИЧЕСКОЙ волне. */
        getRemainingEnemiesInWave() {
            if (!this.waveIsActive) return 0; // Если спавн не идет, то 0

            let remaining = 0;
            const targetWaveNum = this.currentLogicalWave + 1;

            // Считаем остаток в текущей пачке
            if (this.currentBatchIndexInConfig >= 0 && this.currentBatchIndexInConfig < this.waveBatchConfig.length) {
                const currentBatch = this.waveBatchConfig[this.currentBatchIndexInConfig];
                if (currentBatch.waveNumber === targetWaveNum) {
                    remaining += Math.max(0, currentBatch.count - this.enemiesSpawnedInBatch);
                }
            }

            // Добавляем счетчики всех ПОСЛЕДУЮЩИХ пачек в ЭТОЙ ЖЕ логической волне
            for (let i = this.currentBatchIndexInConfig + 1; i < this.waveBatchConfig.length; i++) {
                const batch = this.waveBatchConfig[i];
                if (batch.waveNumber === targetWaveNum) {
                    remaining += batch.count || 0;
                } else if (batch.waveNumber > targetWaveNum) {
                    break; // Дошли до следующей волны
                }
            }
            return remaining;
        }

        // areAllWavesLaunched - немного изменена логика
        /** Проверяет, были ли ЗАПУЩЕНЫ все ЛОГИЧЕСКИЕ волны. */
        areAllWavesLaunched() {
            // Все волны были запущены, если номер текущей волны равен общему числу
            // (потому что currentLogicalWave увеличивается ДО старта волны)
            return this.currentLogicalWave >= this.totalLogicalWaves;
        }

    } // --- Конец класса WaveManager ---

    window.WaveManager = WaveManager;
    console.log("WaveManager class loaded (Multi-Batch Support).");

})(); // --- Конец IIFE ---