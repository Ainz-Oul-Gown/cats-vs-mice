// js/tower.js
(function() {
    console.log("Loading Tower class (WebGL version)...");

    const TARGETING_MODES = {
        NEAREST: 'nearest',
        STRONGEST: 'strongest'
        // Можно добавить другие: 'weakest', 'first', 'last'
    };

    class Tower {
        constructor(worldX, worldY, config) {
            this.worldX = worldX;
            this.worldY = worldY;
            this.baseConfig = config; // Сохраняем ссылку на базовую конфигурацию

            // --- Общие параметры ---
            this.type = config.type || 'unknown';
            this.cost = config.cost || 50; // Стоимость постройки
            this.colorRGBA = [...(config.colorRGBA || [1.0, 0.65, 0.0, 1.0])]; // Копируем цвет
            this.baseSize = 20; // Можно сделать разным

            // --- VVV Уровни и Статы VVV ---
            this.level = 0; // Начинаем с уровня 0
            this.maxLevel = config.upgrades ? config.upgrades.length : 0; // Макс. уровень = кол-во апгрейдов

            // --- Базовые характеристики (изменяются при апгрейде) ---
            this.baseRange = config.range || 0;
            this.baseFireRate = config.fireRate || 0;
            this.baseDamage = config.damage || 0;
            // Добавляем базовые значения для других статов, которые могут улучшаться
            this.baseAoeRadius = config.aoeRadius || 0;
            this.baseAoeDamage = config.aoeDamage || 0;
            this.baseSlowFactor = config.slowFactor || 0;
            this.baseSlowDuration = config.slowDuration || 0;
            this.baseResourceRate = config.resourceRate || 0;
            this.baseBuffRadius = config.buffRadius || 0;
            this.baseBuffValue = config.buffValue || 0;
            // Не забываем про параметры снаряда, если они могут меняться
            this.baseProjectileSpeed = config.projectileSpeed || 500;
            this.baseProjectileBaseSize = config.projectileBaseSize || 4;

            // Устанавливаем режим из конфига, по умолчанию 'nearest'
            this.targetingMode = (config.type === 'sniper' && config.targetingMode)
                ? config.targetingMode
                : TARGETING_MODES.NEAREST;
            this.validTargetingModes = (config.type === 'sniper')
                ? [TARGETING_MODES.NEAREST, TARGETING_MODES.STRONGEST]
                : [TARGETING_MODES.NEAREST]; // Другие башни пока только ближайшего

            // --- Текущие характеристики (базовые + баффы) ---
            // Инициализируем текущие значения базовыми
            this.range = this.baseRange;
            this.fireRate = this.baseFireRate;
            this.damage = this.baseDamage;
            this.aoeRadius = this.baseAoeRadius;
            this.aoeDamage = this.baseAoeDamage;
            this.slowFactor = this.baseSlowFactor;
            this.slowDuration = this.baseSlowDuration;
            this.resourceRate = this.baseResourceRate;
            this.buffRadius = this.baseBuffRadius;
            this.buffValue = this.baseBuffValue;
            this.projectileSpeed = this.baseProjectileSpeed;
            this.projectileBaseSize = this.baseProjectileBaseSize;
            // projectileColorRGBA пока не улучшается, но можно добавить в base_ и текущее
            this.projectileColorRGBA = config.projectileColorRGBA || [1.0, 1.0, 0.0, 1.0];


            // --- Параметры стрельбы/баффа ---
            this.shootsProjectile = config.shootsProjectile !== undefined ? config.shootsProjectile : (this.baseFireRate > 0);
            this.buffType = config.buffType || null;

            // --- Динамические свойства ---
            this.fireCooldown = 0;
            this.target = null;




            // Пересчитываем статы сразу после создания (на случай баффов при постройке рядом)
            // Но т.к. allTowers недоступен в конструкторе, это будет сделано в первом update
        }

        /**
         * Устанавливает новый режим выбора цели для башни (если поддерживается).
         * @param {string} newMode - Новый режим ('nearest', 'strongest', etc.).
         * @returns {boolean} - true, если режим успешно изменен, иначе false.
         */
        setTargetingMode(newMode) {
            // Проверяем, поддерживает ли эта башня такой режим
            if (this.validTargetingModes.includes(newMode)) {
                if (this.targetingMode !== newMode) {
                    console.log(`Tower ${this.type} changing target mode from ${this.targetingMode} to ${newMode}`);
                    this.targetingMode = newMode;
                    // Сбрасываем текущую цель, чтобы найти новую по новым правилам
                    this.target = null;
                    // Опционально: немного уменьшить кулдаун, чтобы быстрее выстрелить по новой цели
                    this.fireCooldown = Math.min(this.fireCooldown, 0.1);
                    return true; // Режим изменен
                }
                return false; // Режим уже был таким
            }
            console.warn(`Tower ${this.type} does not support targeting mode: ${newMode}`);
            return false; // Режим не поддерживается
        }


        /**
         * Возвращает данные для следующего уровня улучшения.
         * @returns {object | null} - Объект с { cost: number, stats: object } или null, если макс. уровень.
         */
        getNextUpgradeData() {
            if (this.level >= this.maxLevel) {
                return null; // Максимальный уровень достигнут
            }
            const nextLevelIndex = this.level; // Индекс в массиве upgrades
            const upgradeData = this.baseConfig.upgrades[nextLevelIndex];
            if (!upgradeData) return null; // На всякий случай

            // Возвращаем стоимость и сами статы следующего уровня
            return {
                cost: upgradeData.upgradeCost || 0,
                stats: upgradeData // Весь объект со статами для отображения
            };
        }

        /**
         * Повышает уровень башни, применяет новые базовые статы и пересчитывает текущие.
         * Стоимость проверяется в Game.js.
         * @returns {boolean} - true, если улучшение прошло успешно, false - если на макс. уровне.
         */
        upgrade() {
            if (this.level >= this.maxLevel) {
                console.log("Tower already at max level.");
                return false; // Уже на максимальном уровне
            }

            const nextLevelIndex = this.level;
            const upgradeStats = this.baseConfig.upgrades[nextLevelIndex];
            if (!upgradeStats) {
                console.error(`Upgrade data for level ${nextLevelIndex + 1} not found!`);
                return false;
            }

            console.log(`Upgrading tower ${this.type} to level ${this.level + 1}`);
            this.level++; // Повышаем уровень

            // Применяем НОВЫЕ БАЗОВЫЕ статы из данных апгрейда
            // Используем оператор ?? для сохранения старого значения, если новое не указано в апгрейде
            this.baseRange = upgradeStats.range ?? this.baseRange;
            this.baseFireRate = upgradeStats.fireRate ?? this.baseFireRate;
            this.baseDamage = upgradeStats.damage ?? this.baseDamage;
            this.baseAoeRadius = upgradeStats.aoeRadius ?? this.baseAoeRadius;
            this.baseAoeDamage = upgradeStats.aoeDamage ?? this.baseAoeDamage;
            this.baseSlowFactor = upgradeStats.slowFactor ?? this.baseSlowFactor;
            this.baseSlowDuration = upgradeStats.slowDuration ?? this.baseSlowDuration;
            this.baseResourceRate = upgradeStats.resourceRate ?? this.baseResourceRate;
            this.baseBuffRadius = upgradeStats.buffRadius ?? this.baseBuffRadius;
            this.baseBuffValue = upgradeStats.buffValue ?? this.baseBuffValue;
            this.baseProjectileSpeed = upgradeStats.projectileSpeed ?? this.baseProjectileSpeed;
            this.baseProjectileBaseSize = upgradeStats.projectileBaseSize ?? this.baseProjectileBaseSize;


            // Обновляем цвет, если он указан в апгрейде
            if (upgradeStats.colorRGBA) {
                this.colorRGBA = [...upgradeStats.colorRGBA];
            }
            // Обновляем цвет снаряда, если он указан
            if (upgradeStats.projectileColorRGBA) {
                this.projectileColorRGBA = upgradeStats.projectileColorRGBA;
            }

            // Пересчитываем ТЕКУЩИЕ статы (с учетом баффов)
            // Вызов recalculateStats будет сделан в следующем цикле update
            // Либо можно передать allTowers сюда, если Game это позволяет
            // this.recalculateStats(allTowers); // <- Потребует передачи allTowers

            // Сбрасываем кулдаун, чтобы башня могла выстрелить сразу с новыми статами
            this.fireCooldown = 0;

            return true; // Улучшение успешно
        }

        /**
         * Пересчитывает текущие характеристики (damage, fireRate, range и т.д.)
         * на основе БАЗОВЫХ и действующих баффов от соседних башен.
         * @param {Array<Tower>} allTowers - Массив всех башен на поле.
         */
        recalculateStats(allTowers) {
            // Сбрасываем к БАЗОВЫМ значениям (которые могли измениться при апгрейде)
            this.damage = this.baseDamage;
            this.fireRate = this.baseFireRate;
            this.range = this.baseRange;
            this.aoeRadius = this.baseAoeRadius;
            this.aoeDamage = this.baseAoeDamage;
            this.slowFactor = this.baseSlowFactor;
            this.slowDuration = this.baseSlowDuration;
            this.resourceRate = this.baseResourceRate;
            this.buffRadius = this.baseBuffRadius; // Сам радиус баффа этой башни не баффается
            this.buffValue = this.baseBuffValue; // Сила баффа этой башни не баффается
            this.projectileSpeed = this.baseProjectileSpeed;
            this.projectileBaseSize = this.baseProjectileBaseSize;

            // Накопители баффов
            let appliedDamageMultiplier = 1.0;
            let appliedFireRateMultiplier = 1.0;
            // Добавить другие, если нужно (e.g., range_flat_bonus = 0;)

            // Применяем баффы от других башен
            for (const potentialBuffer of allTowers) {
                if (potentialBuffer === this || potentialBuffer.type !== 'buff' || potentialBuffer.buffRadius <= 0) continue;
                const dx = potentialBuffer.worldX - this.worldX; const dy = potentialBuffer.worldY - this.worldY;
                const distanceSq = dx * dx + dy * dy;
                if (distanceSq <= (potentialBuffer.buffRadius * potentialBuffer.buffRadius)) {
                    switch (potentialBuffer.buffType) {
                        case 'damage_multiplier': appliedDamageMultiplier += potentialBuffer.buffValue; break;
                        case 'fireRate_multiplier': appliedFireRateMultiplier += potentialBuffer.buffValue; break;
                        // case 'range_flat': range_flat_bonus += potentialBuffer.buffValue; break;
                    }
                }
            }

            // Применяем накопленные баффы
            this.damage *= appliedDamageMultiplier;
            this.fireRate *= appliedFireRateMultiplier;
            // this.range += range_flat_bonus;

            // Ограничения/округления
            this.damage = Math.max(0, Math.round(this.damage)); // Урон не может быть отрицательным
            this.fireRate = Math.max(0.1, this.fireRate); // Минимальная скорострельность
            this.range = Math.max(1, this.range); // Минимальная дальность
        }

        // --- update() ---
        // Логика остается почти такой же, но использует текущие статы (this.damage, this.range...)
        // Важно: recalculateStats вызывается перед поиском цели/атакой
        update(effectiveDeltaTime, enemies, isPaused, allTowers) {
            //console.log(`Tower ${this.type} update start. Level: ${this.level}, Target: ${this.target ? 'Exists' : 'None'}, Cooldown: ${this.fireCooldown.toFixed(2)}`); // <-- ЛОГ В НАЧАЛЕ

            let result = null; // Переменная для хранения результата

            try { // <-- Обернем основную логику в try...catch

                // ... (логика resource/buff) ...
                if (this.type === 'resource') {
                    if (effectiveDeltaTime > 0) { result = { generateResources: this.resourceRate * effectiveDeltaTime }; }
                    // Выходим здесь для ресурсной башни
                    console.log(`Tower ${this.type} update end (Resource).`); // <-- ЛОГ В КОНЦЕ (здесь)
                    return result;
                }
                if (this.type === 'buff') {
                    // Бафф башня просто существует
                    console.log(`Tower ${this.type} update end (Buff).`); // <-- ЛОГ В КОНЦЕ (здесь)
                    return null;
                }


                // Пересчитываем статы
                this.recalculateStats(allTowers);
                // console.log(`Tower ${this.type} stats recalculated. Range: ${this.range.toFixed(1)}`); // <-- Доп. лог статов

                // Уменьшаем кулдаун...
                if (effectiveDeltaTime > 0 && this.fireCooldown > 0) { this.fireCooldown -= effectiveDeltaTime; }

                // Логика цели (проверка/поиск)...

                if (this.target) {
                    const dx = this.target.worldX - this.worldX;
                    const dy = this.target.worldY - this.worldY;
                    const distanceSq = dx * dx + dy * dy;
                    const currentRangeSq = this.range * this.range; // Используем текущий range
                    if (!this.target.isActive || distanceSq > currentRangeSq) {
                        // console.log(`Tower ${this.type} target invalidated: Active=${this.target?.isActive}, DistSq=${distanceSq.toFixed(0)}, RangeSq=${currentRangeSq.toFixed(0)}`);
                        this.target = null; // Цель невалидна
                    }
                }

                // Если цели нет, ищем новую (логика выбора внутри findTarget)
                if (!this.target) {
                    this.findTarget(enemies);
                }


                // Логика атаки
                if (this.target && this.fireCooldown <= 0) {
                    if (!this.target.isActive) {
                        console.log(`Tower ${this.type} firing cancelled: Target became inactive.`);
                        this.target = null;
                        // НЕ устанавливаем result, выстрел отменен
                    } else {
                        // console.log(`Tower ${this.type} firing at active target.`);
                        this.fireCooldown = (this.fireRate > 0) ? (1 / this.fireRate) : 9999;
                        if (this.shootsProjectile) {
                            result = { projectileData: { /* ... все данные ... */
                                    startX: this.worldX, startY: this.worldY, target: this.target,
                                    damage: this.damage, speed: this.projectileSpeed,
                                    colorRGBA: this.projectileColorRGBA, baseSize: this.projectileBaseSize,
                                    aoeRadius: this.aoeRadius, aoeDamage: this.aoeDamage,
                                    slowFactor: this.slowFactor, slowDuration: this.slowDuration
                                }};
                        } else if (this.type === 'melee') {
                            const dx_m = this.target.worldX - this.worldX; const dy_m = this.target.worldY - this.worldY; const dSq_m = dx_m * dx_m + dy_m * dy_m; const rSq_m = this.range * this.range;
                            if (dSq_m <= rSq_m) {
                                this.target.takeDamage(this.damage);
                                result = { meleeAttackData: { target: this.target, damage: this.damage } };
                            }
                        }
                    }
                }

            } catch (error) { // <-- Ловим ошибку ВНУТРИ update
                console.error(`!!!!!!!! ERROR inside Tower ${this.type} update !!!!!!!!!!`);
                console.error(error);
                // Важно: НЕ прерываем выполнение здесь, чтобы другие башни могли обновиться,
                // но эта башня, вероятно, перестанет работать корректно.
                // Можно добавить флаг `this.isBroken = true`, чтобы не пытаться ее обновлять дальше.
            }

            //console.log(`Tower ${this.type} update end. Target: ${this.target ? 'Exists' : 'None'}, Cooldown: ${this.fireCooldown.toFixed(2)}`); // <-- ЛОГ В КОНЦЕ
            return result; // Возвращаем накопленный результат (или null)

        } // Конец update

        /**
         * Ищет цель в радиусе атаки согласно текущему режиму (this.targetingMode).
         */
        findTarget(enemies) {
            let bestTarget = null;
            // Используем ТЕКУЩУЮ дальность this.range
            const rangeSq = this.range * this.range;

            // Переменные для критериев выбора
            let minDistanceSq = Infinity; // Для 'nearest'
            let maxHealth = -1;          // Для 'strongest'
            // Добавьте другие, если нужно (e.g., minHealth = Infinity для 'weakest')

            for (const enemy of enemies) {
                if (!enemy.isActive) {
                    continue; // Пропускаем неактивных врагов
                }

                const dx = enemy.worldX - this.worldX;
                const dy = enemy.worldY - this.worldY;
                const distanceSq = dx * dx + dy * dy;

                // Сначала проверяем, находится ли враг ВООБЩЕ в радиусе
                if (distanceSq <= rangeSq) {
                    // Теперь применяем логику выбора в зависимости от режима
                    switch (this.targetingMode) {
                        case TARGETING_MODES.NEAREST:
                            if (distanceSq < minDistanceSq) {
                                minDistanceSq = distanceSq;
                                bestTarget = enemy;
                            }
                            break;
                        case TARGETING_MODES.STRONGEST:
                            if (enemy.health > maxHealth) {
                                maxHealth = enemy.health;
                                bestTarget = enemy;
                            }
                            break;
                        // Добавьте сюда case для других режимов, если они появятся
                        default: // По умолчанию - ближайший (на всякий случай)
                            if (distanceSq < minDistanceSq) {
                                minDistanceSq = distanceSq;
                                bestTarget = enemy;
                            }
                            break;
                    }
                } // Конец if (distanceSq <= rangeSq)
            } // Конец for (const enemy of enemies)

            this.target = bestTarget; // Присваиваем найденную цель (или null)
        }

        get x() { return this.worldX; }
        get y() { return this.worldY; }

    } // Конец класса Tower

    window.Tower = Tower;
    console.log("Tower class loaded (WebGL version, Resource/Buff support).");
})();