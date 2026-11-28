// js/tower.js
(function() {
    console.log("Loading Tower class (WebGL version)...");

    const TARGETING_MODES = {
        NEAREST: 'nearest',
        STRONGEST: 'strongest',
        AIR_PRIORITY: 'air_priority'
        // Можно добавить другие: 'weakest', 'first', 'last'
    };

    const BUFF_TYPES = {
        DAMAGE: 'damage_multiplier',
        FIRE_RATE: 'fireRate_multiplier'
        // Можно добавить 'range_flat', 'slow_increase' и т.д.
    };


    class Tower {
        /**
         * Создает экземпляр башни.
         * @param {number} worldX - Мировая X координата центра башни.
         * @param {number} worldY - Мировая Y координата центра башни.
         * @param {object} config - Конфигурация башни из TOWER_TYPES.
         */
        constructor(worldX, worldY, config) {
            this.worldX = worldX;
            this.worldY = worldY;
            this.baseConfig = config; // Сохраняем ссылку на базовую конфигурацию

            // --- Общие параметры ---
            this.type = config.type || 'unknown';
            this.cost = config.cost || 50; // Стоимость постройки
            this.colorRGBA = [...(config.colorRGBA || [1.0, 0.65, 0.0, 1.0])]; // Копируем цвет
            this.baseSize = 13; // Можно сделать разным для разных типов

            // --- VVV Уровни и Статы VVV ---
            this.level = 0; // Начинаем с уровня 0 (базовые статы)
            this.maxLevel = config.upgrades ? config.upgrades.length : 0; // Макс. уровень = кол-во апгрейдов


            // --- VVV Базовые характеристики (изменяются улучшениями УРОВНЕЙ и ДЕРЕВА) VVV ---
            // Инициализируем значениями из конфига (это статы Уровня 1)
            this.baseRange = config.range || 0;
            this.baseFireRate = config.fireRate || 0;
            this.baseDamage = config.damage || 0;
            this.baseAoeRadius = config.aoeRadius || 0;
            this.baseAoeDamage = config.aoeDamage || 0;
            this.baseSlowFactor = config.slowFactor || 0;
            this.baseSlowDuration = config.slowDuration || 0;
            this.baseResourceRate = config.resourceRate || 0;
            this.baseBuffRadius = config.buffRadius || 0;
            this.baseBuffValue = config.buffValue || 0;
            this.baseProjectileSpeed = config.projectileSpeed || 500;
            this.baseProjectileBaseSize = config.projectileBaseSize || 4;
            // --- ^^^ Свойства configBase... больше не нужны ^^^ ---

            // --- VVV Возможности атаки (из конфига) VVV ---
            this.canTargetGround = config.canTargetGround ?? (config.type !== 'resource' && config.type !== 'buff'); // По умолчанию атакующие бьют землю
            this.canTargetAir = config.canTargetAir ?? false; // По умолчанию НЕ бьют воздух
            // --- ^^^ ---

            // --- VVV ОБНОВЛЕНО для учета нового режима VVV ---
            // Режим выбора цели (применяется только если башня может атаковать)
            // Устанавливаем режим из конфига, по умолчанию 'nearest'
            // Снайперу по умолчанию даем 'air_priority', если у него есть такая возможность
            let defaultMode = TARGETING_MODES.NEAREST;
            if (config.type === 'sniper' && config.validTargetingModes?.includes(TARGETING_MODES.AIR_PRIORITY)) {
                defaultMode = TARGETING_MODES.AIR_PRIORITY;
            }
            // Берем режим из конфига, если он валиден, иначе ставим дефолтный
            this.targetingMode = config.validTargetingModes?.includes(config.targetingMode)
                ? config.targetingMode
                : defaultMode;

            // Определяем доступные режимы (пока только снайперу даем все)
            this.validTargetingModes = config.type === 'sniper'
                ? config.validTargetingModes || [TARGETING_MODES.NEAREST, TARGETING_MODES.STRONGEST, TARGETING_MODES.AIR_PRIORITY]
                : [TARGETING_MODES.NEAREST]; // Для остальных башен - только ближайший
            // --- ^^^ ---


            // --- VVV Логика режимов для БАФФ башни VVV ---
            this.validBuffTypes = config.validBuffTypes || (config.type === 'buff' ? [window.BUFF_TYPES.DAMAGE, window.BUFF_TYPES.FIRE_RATE] : []);
            // Режим баффа по умолчанию (damage или fireRate)
            let defaultBuffType = config.buffType || (this.validBuffTypes.length > 0 ? this.validBuffTypes[0] : null);
            this.buffType = this.validBuffTypes.includes(defaultBuffType) ? defaultBuffType : (this.validBuffTypes.length > 0 ? this.validBuffTypes[0] : null);

            // Доступные РЕЖИМЫ (включая 'dual')
            this.availableBuffModes = [...this.validBuffTypes]; // Начинаем с базовых
            this.canUseDualMode = false; // Флаг, разблокирован ли двойной режим
            this.currentBuffMode = this.buffType; // Текущий активный режим (изначально равен типу)


            // --- Текущие характеристики (инициализируются базовыми, обновляются баффами) ---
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
            this.projectileColorRGBA = config.projectileColorRGBA || [1.0, 1.0, 0.0, 1.0];

            // --- Параметры стрельбы/баффа ---
            this.shootsProjectile = config.shootsProjectile !== undefined ? config.shootsProjectile : (this.baseFireRate > 0);
            this.buffType = config.buffType || null; // Тип баффа, если это бафф-башня

            // --- Динамические свойства ---
            this.fireCooldown = 0; // Время до следующего выстрела/действия
            this.target = null; // Текущая цель (объект Mouse)

            this.activeBuffs = {
                [BUFF_TYPES.DAMAGE]: false,
                [BUFF_TYPES.FIRE_RATE]: false
                // Добавить другие типы, если они появятся
            };

            // --- VVV Инициализация свойств для способностей VVV ---
            this.waveStartBonusValue = 0;   // Для бонуса фермы в начале волны
            this.sellValueIncreaseBonus = 0; // Для бонуса к цене продажи фермы (0 до 1)
            //this.hasDualEffect = false;     // Для двойного эффекта ауры
            this.dualEffectMultiplier = 0.7; // Множитель силы для двойного эффекта (70%)
            this.hasShrapnel = false;
            this.hasDoubleTap = false;
            this.armorPiercingBonus = 0;
            this.hasIceSplash = false;
            this.hasCritChance = false;
            this.critChanceValue = 0;
            this.critDamageMultiplier = 1.5; // Дефолтный множитель крита
            this.airDamageBonus = 0;
            this.hasConcussionStun = false;
            this.stunFactor = 0.8; // Параметры стана по умолчанию
            this.stunDuration = 0.5;
            this.hasMeleeCleave = false;
            this.isBaseDefense = false;

        }

        // --- VVV Новый метод для смены РЕЖИМА баффа VVV ---
        /**
         * Устанавливает новый режим работы ауры (damage, fireRate или dual).
         * @param {string} newMode - Новый режим ('damage_multiplier', 'fireRate_multiplier', 'dual').
         * @returns {boolean} - true, если режим успешно изменен.
         */
        setBuffMode(newMode) {
            if (this.type !== 'buff') {
                console.warn(`Tower ${this.type} is not a buff tower. Cannot set buff mode.`);
                return false;
            }

            // Проверяем, доступен ли этот режим для башни
            let isValidMode = this.validBuffTypes.includes(newMode);
            if (newMode === 'dual' && this.canUseDualMode) {
                isValidMode = true; // Двойной режим тоже валиден, если разблокирован
            }

            if (isValidMode) {
                if (this.currentBuffMode !== newMode) {
                    console.log(`Tower ${this.type} changing buff MODE from ${this.currentBuffMode} to ${newMode}`);
                    this.currentBuffMode = newMode;
                    // Пересчет статов у других башен произойдет в их следующем update
                    return true;
                }
                return false; // Режим уже такой
            }

            console.warn(`Tower ${this.type} cannot set buff mode to: ${newMode} (valid types: ${this.validBuffTypes.join(', ')}, dual unlocked: ${this.canUseDualMode})`);
            return false;
        }


        /**
         * Устанавливает новый режим выбора цели для башни (если поддерживается).
         * @param {string} newMode - Новый режим ('nearest', 'strongest', 'air_priority').
         * @returns {boolean} - true, если режим успешно изменен, иначе false.
         */
        setTargetingMode(newMode) {
            if (this.validTargetingModes.includes(newMode)) {
                if (this.targetingMode !== newMode) {
                    console.log(`Tower ${this.type} changing target mode from ${this.targetingMode} to ${newMode}`);
                    this.targetingMode = newMode;
                    this.target = null; // Сброс цели для нового поиска
                    this.fireCooldown = Math.min(this.fireCooldown, 0.1); // Быстрее найти новую цель
                    return true;
                }
                return false; // Режим уже такой
            }
            console.warn(`Tower ${this.type} does not support targeting mode: ${newMode}`);
            return false; // Режим не поддерживается
        }

        // --- VVV НОВЫЙ МЕТОД: Установка типа баффа VVV ---
        /**
         * Устанавливает новый тип баффа для башни (если поддерживается).
         * @param {string} newType - Новый тип баффа (из BUFF_TYPES).
         * @returns {boolean} - true, если тип успешно изменен, иначе false.
         */
        setBuffType(newType) {
            // Проверяем, что это бафф-башня и тип валиден для нее
            if (this.type === 'buff' && this.validBuffTypes.includes(newType)) {
                if (this.buffType !== newType) {
                    console.log(`Tower ${this.type} changing buff type from ${this.buffType} to ${newType}`);
                    this.buffType = newType;
                    // Важно: recalculateStats у ДРУГИХ башен произойдет в их следующем update.
                    // Не нужно вызывать recalculateStats для этой башни, так как она сама не получает свои баффы.
                    return true;
                }
                return false; // Тип уже такой
            }
            console.warn(`Tower ${this.type} cannot set buff type to: ${newType}`);
            return false; // Тип не поддерживается или башня не баффер
        }
        // --- ^^^ ---


        /**
         * Возвращает данные для следующего уровня улучшения.
         * @returns {object | null} - Объект с { cost: number, stats: object } или null, если макс. уровень.
         */
        getNextUpgradeData() {
            if (this.level >= this.maxLevel) return null;
            const nextLevelIndex = this.level; // Индекс 0 для апгрейда до уровня 1, и т.д.
            const upgradeData = this.baseConfig.upgrades[nextLevelIndex];
            if (!upgradeData) return null;
            return { cost: upgradeData.upgradeCost || 0, stats: upgradeData };
        }

        /**
         * Повышает уровень башни, ПРИМЕНЯЯ ДЕЛЬТЫ к базовым статам.
         */
        upgrade() {
            if (this.level >= this.maxLevel) return false;

            const upgradeIndex = this.level; // Индекс улучшения, которое нужно применить (0 для перехода на уровень 1 и т.д.)
            const upgradeData = this.baseConfig.upgrades[upgradeIndex];
            if (!upgradeData) return false;

            console.log(`Upgrading tower ${this.type} from level ${this.level + 1} to ${this.level + 2}`);
            this.level++; // Повышаем уровень

            // --- VVV Применяем ПРИРОСТ (дельты) к базовым статам VVV ---
            this.baseRange += upgradeData.deltaRange || 0;
            this.baseFireRate += upgradeData.deltaFireRate || 0;
            this.baseDamage += upgradeData.deltaDamage || 0;
            this.baseAoeRadius += upgradeData.deltaAoeRadius || 0;
            this.baseAoeDamage += upgradeData.deltaAoeDamage || 0;
            this.baseSlowFactor += upgradeData.deltaSlowFactor || 0;
            this.baseSlowDuration += upgradeData.deltaSlowDuration || 0;
            this.baseResourceRate += upgradeData.deltaResourceRate || 0;
            this.baseBuffRadius += upgradeData.deltaBuffRadius || 0;
            this.baseBuffValue += upgradeData.deltaBuffValue || 0;
            this.baseProjectileSpeed += upgradeData.deltaProjectileSpeed || 0;
            this.baseProjectileBaseSize += upgradeData.deltaProjectileBaseSize || 0;
            // --- ^^^ ---

            // Обновляем цвета, если они указаны в апгрейде уровня
            if (upgradeData.colorRGBA) this.colorRGBA = [...upgradeData.colorRGBA];
            if (upgradeData.projectileColorRGBA) this.projectileColorRGBA = upgradeData.projectileColorRGBA;

            // Сброс кулдауна
            this.fireCooldown = 0;

            // ВАЖНО: Пересчет ТЕКУЩИХ статов (this.range и т.д.) с учетом баффов
            // и бонусов дерева произойдет в следующем game.update -> applyTowerTypeUpgrades -> this.recalculateStats
            return true;
        }

        /**
         * Рассчитывает ОБЩУЮ стоимость, вложенную в башню (начальная + все улучшения).
         * @returns {number} - Общая стоимость башни.
         */
        getTotalCost() {
            let totalCost = this.cost; // Начинаем с начальной стоимости
            // Суммируем стоимость всех УЖЕ ПРИМЕНЕННЫХ улучшений
            if (this.baseConfig.upgrades && this.level > 0) {
                for (let i = 0; i < this.level; i++) { // Идем до this.level - 1
                    const upgradeData = this.baseConfig.upgrades[i];
                    if (upgradeData && upgradeData.upgradeCost) {
                        totalCost += upgradeData.upgradeCost;
                    } else {
                        // Предупреждение, если стоимость улучшения не найдена (не должно быть, но на всякий случай)
                        console.warn(`Tower ${this.type}: Missing upgradeCost for level index ${i} during getTotalCost calculation.`);
                    }
                }
            }
            return totalCost;
        }

        // js/tower.js (внутри IIFE -> класс Tower)

        /**
         * Пересчитывает текущие характеристики (damage, fireRate, range и т.д.)
         * на основе БАЗОВЫХ (уже включающих бонусы дерева) и действующих
         * баффов от соседних башен.
         * Учитывает режим работы баффера (damage, fireRate, dual).
         * @param {Array<Tower>} allTowers - Массив всех башен на поле.
         */
        recalculateStats(allTowers) {
            // --- Проверка на базовую турель (она не получает баффы) ---
            if (this.isBaseDefense) {
                // Просто устанавливаем текущие статы равными базовым
                // (Базовые статы турели уже установлены в game.js при ее создании)
                this.range = this.baseRange;
                this.fireRate = this.baseFireRate;
                this.damage = this.baseDamage;
                this.aoeRadius = this.baseAoeRadius;
                this.aoeDamage = this.baseAoeDamage;
                this.slowFactor = this.baseSlowFactor;
                this.slowDuration = this.baseSlowDuration;
                this.projectileSpeed = this.baseProjectileSpeed;
                this.projectileBaseSize = this.baseProjectileBaseSize;
                // Обнуляем флаги баффов на всякий случай
                this.activeBuffs[BUFF_TYPES.DAMAGE] = false;
                this.activeBuffs[BUFF_TYPES.FIRE_RATE] = false;
                return; // Выход, баффы не применяем
            }
            // --- Конец проверки на базовую турель ---

            // --- Сброс ТЕКУЩИХ статов к БАЗОВЫМ ---
            // this.base... статы уже содержат бонусы от уровней башни И от дерева улучшений
            this.range = this.baseRange;
            this.fireRate = this.baseFireRate;
            this.damage = this.baseDamage;
            this.aoeRadius = this.baseAoeRadius;
            this.aoeDamage = this.baseAoeDamage;
            this.slowFactor = this.baseSlowFactor;
            this.slowDuration = this.baseSlowDuration;
            this.resourceRate = this.baseResourceRate; // Важно и для Фермы
            this.buffRadius = this.baseBuffRadius;     // Важно и для Ауры
            this.buffValue = this.baseBuffValue;       // Важно и для Ауры
            this.projectileSpeed = this.baseProjectileSpeed;
            this.projectileBaseSize = this.baseProjectileBaseSize;

            // Сбрасываем флаги активных баффов ПЕРЕД проверкой
            this.activeBuffs[BUFF_TYPES.DAMAGE] = false;
            this.activeBuffs[BUFF_TYPES.FIRE_RATE] = false;

            // --- Накопители баффов от ДРУГИХ башен ---
            let appliedDamageMultiplier = 1.0; // Начинаем с 1.0 (100%)
            let appliedFireRateMultiplier = 1.0; // Начинаем с 1.0 (100%)
            // Можно добавить другие накопители, если появятся баффы других типов

            // --- Применяем баффы от других башен ---
            if (allTowers) {
                for (const potentialBuffer of allTowers) {
                    // --- Пропускаем невалидные источники баффа ---
                    if (
                        potentialBuffer === this ||          // Не баффаем сами себя
                        potentialBuffer.type !== 'buff' ||   // Только башни типа 'buff'
                        potentialBuffer.isBaseDefense ||     // Базовая турель не баффает
                        potentialBuffer.buffRadius <= 0      // Баффер должен иметь радиус
                    ) {
                        continue; // Переходим к следующей башне
                    }

                    // --- Проверка дистанции ---
                    const dx = potentialBuffer.worldX - this.worldX;
                    const dy = potentialBuffer.worldY - this.worldY;
                    const distanceSq = dx * dx + dy * dy;

                    // Если ЭТА башня (this) находится в радиусе баффера (potentialBuffer)
                    if (distanceSq <= (potentialBuffer.buffRadius * potentialBuffer.buffRadius)) {

                        // --- Определяем, какой бафф применяет баффер ---
                        const bufferMode = potentialBuffer.currentBuffMode; // Текущий РЕЖИМ баффера
                        const bufferValue = potentialBuffer.buffValue;     // Базовая СИЛА баффа

                        // --- Применение баффа в зависимости от режима ---
                        if (bufferMode === 'dual' && potentialBuffer.canUseDualMode) { // Двойной режим (и он разблокирован у баффера)
                            // Применяем ОБА баффа с уменьшенной силой
                            const reducedBuffValue = bufferValue * potentialBuffer.dualEffectMultiplier; // Множитель 70%
                            appliedDamageMultiplier += reducedBuffValue;
                            appliedFireRateMultiplier += reducedBuffValue;
                            this.activeBuffs[BUFF_TYPES.DAMAGE] = true;    // Ставим ОБА флага
                            this.activeBuffs[BUFF_TYPES.FIRE_RATE] = true;
                            // console.log(`Tower [${this.type}] got DUAL buff from ${potentialBuffer.type}`); // Отладочный лог
                        } else if (bufferMode === window.BUFF_TYPES.DAMAGE) { // Режим урона
                            appliedDamageMultiplier += bufferValue;
                            this.activeBuffs[BUFF_TYPES.DAMAGE] = true;     // Ставим флаг урона
                            // console.log(`Tower [${this.type}] got DAMAGE buff from ${potentialBuffer.type}`); // Отладочный лог
                        } else if (bufferMode === window.BUFF_TYPES.FIRE_RATE) { // Режим скорости
                            appliedFireRateMultiplier += bufferValue;
                            this.activeBuffs[BUFF_TYPES.FIRE_RATE] = true;  // Ставим флаг скорости
                            // console.log(`Tower [${this.type}] got FIRE_RATE buff from ${potentialBuffer.type}`); // Отладочный лог
                        }
                        // Если у баффера не установлен режим (маловероятно), ничего не делаем

                    } // Конец if (в радиусе)
                } // Конец for по башням
            } // Конец if (allTowers)

            // --- Применяем накопленные множители баффов к ТЕКУЩИМ характеристикам ---
            // this.damage, this.fireRate и т.д. уже содержат базу уровня + бонусы дерева
            this.damage *= appliedDamageMultiplier;
            this.fireRate *= appliedFireRateMultiplier;
            // Если будут другие баффы (например, плоский бонус к дальности), применяем их здесь
            // this.range += appliedRangeBonus;

            // --- Ограничения и округления финальных значений ---
            this.damage = Math.max(0, Math.round(this.damage)); // Урон не может быть отрицательным
            this.fireRate = Math.max(0.1, this.fireRate);       // Минимальная скорострельность
            this.range = Math.max(1, this.range);               // Минимальная дальность
            // Убедимся, что радиус и значение баффа не отрицательны (на случай, если они сами баффаются)
            this.buffRadius = Math.max(0, this.buffRadius);
            this.buffValue = Math.max(0, this.buffValue);
            // Можно добавить округление/ограничение и для других статов при необходимости

        } // Конец recalculateStats

        /**
         * Основная логика обновления башни за кадр.
         * @param {number} effectiveDeltaTime - Время кадра с учетом скорости игры (0 на паузе).
         * @param {Array<Mouse>} enemies - Отфильтрованный список врагов, которых эта башня МОЖЕТ атаковать.
         * @param {boolean} isPaused - Находится ли игра на паузе.
         * @param {Array<Tower>} allTowers - Полный список всех башен для расчета баффов.
         * @returns {object | null} - Данные для создания снаряда/применения эффекта или null.
         */
        update(effectiveDeltaTime, enemies, isPaused, allTowers) {
            // Не обновляем на паузе, кроме ресурсных и бафф-башен
            if (isPaused && this.type !== 'resource' && this.type !== 'buff') {
                return null;
            }

            let result = null;

            try {
                // Генерация ресурсов (не зависит от паузы, но зависит от времени)
                if (this.type === 'resource' && effectiveDeltaTime > 0) {
                    result = { generateResources: this.resourceRate * effectiveDeltaTime };
                    return result; // Выходим, больше ничего не делаем
                }
                // Бафф-башня просто существует, эффекты применяются другими башнями в recalculateStats
                if (this.type === 'buff') {
                    return null; // Ничего не возвращает
                }

                // --- Логика атакующих/замедляющих башен ---
                // Пересчитываем статы (учитываем баффы)
                this.recalculateStats(allTowers);

                // Уменьшаем кулдаун выстрела, если время идет
                if (effectiveDeltaTime > 0 && this.fireCooldown > 0) {
                    this.fireCooldown -= effectiveDeltaTime;
                }

                // --- VVV Логика атаки MELEE с CLEAVE VVV ---
                if (this.type === 'melee') {
                    if (this.fireCooldown <= 0) {
                        let targetsHit = [];
                        const rangeSq = this.range * this.range;
                        let attackMade = false; // Флаг, что атака произошла

                        for (const enemy of enemies) { // Идем по всем потенциальным целям
                            if (!enemy.isActive) continue;

                            const dx = enemy.worldX - this.worldX;
                            const dy = enemy.worldY - this.worldY;
                            const distanceSq = dx * dx + dy * dy;

                            if (distanceSq <= rangeSq) { // Если враг в радиусе
                                let finalMeleeDamage = this.damage;
                                // Применяем бонус бронебойности
                                if (this.armorPiercingBonus > 0 && enemy.type === 'armored') {
                                    finalMeleeDamage *= (1 + this.armorPiercingBonus);
                                }
                                enemy.takeDamage(Math.round(finalMeleeDamage));
                                targetsHit.push(enemy);
                                attackMade = true;

                                // Если нет клива, атакуем только первого найденного и выходим из цикла
                                if (!this.hasMeleeCleave) {
                                    break;
                                }
                            }
                        } // Конец цикла по врагам

                        if (attackMade) {
                            this.fireCooldown = (this.fireRate > 0) ? (1 / this.fireRate) : 9999;
                            // Возвращаем данные о melee-атаке (можно массив целей)
                            result = { meleeAttackData: { targets: targetsHit, damage: this.damage } };
                            // Для melee НЕ сбрасываем цель, т.к. ее нет как таковой
                        }
                    }
                    return result; // Завершаем update для melee здесь
                }
                // --- ^^^ Конец логики MELEE ---

                // Проверка текущей цели: активна ли и в радиусе ли?
                if (this.target) {
                    const dx = this.target.worldX - this.worldX;
                    const dy = this.target.worldY - this.worldY;
                    const distanceSq = dx * dx + dy * dy;
                    const currentRangeSq = this.range * this.range;
                    if (!this.target.isActive || distanceSq > currentRangeSq) {
                        this.target = null; // Цель невалидна
                    }
                }

                // Если цели нет или она стала невалидной, ищем новую
                if (!this.target) {
                    // Передаем УЖЕ ОТФИЛЬТРОВАННЫЙ список врагов
                    this.findTarget(enemies);
                }

                // Атака, если есть цель и кулдаун прошел
                if (this.target && this.fireCooldown <= 0) {
                    if (!this.target.isActive) { this.target = null; }
                    else {
                        this.fireCooldown = (this.fireRate > 0) ? (1 / this.fireRate) : 9999;

                        let finalDamage = this.damage;
                        let finalAoeRadius = this.aoeRadius;
                        let finalAoeDamage = this.aoeDamage;
                        let finalSlowFactor = this.slowFactor;
                        let finalSlowDuration = this.slowDuration;
                        let projectileStunFactor = 0; // Параметры стана для снаряда
                        let projectileStunDuration = 0;
                        let isCrit = false; // Флаг крита

                        // --- Применяем бонусы/способности СНАЙПЕРА ---
                        if (this.type === 'sniper') {
                            // Крит
                            if (this.hasCritChance && Math.random() < this.critChanceValue) {
                                finalDamage *= this.critDamageMultiplier;
                                isCrit = true;
                                console.log(`Sniper CRIT! Damage: ${finalDamage.toFixed(0)}`);
                            }
                            // Бонус по воздушным
                            if (this.target.isFlying && this.airDamageBonus > 0) {
                                finalDamage *= (1 + this.airDamageBonus);
                                console.log(`Sniper bonus vs Air applied. Damage: ${finalDamage.toFixed(0)}`);
                            }
                        }

                        // --- Применяем бонусы/способности БОМБАРДЫ ---
                        if (this.type === 'aoe') {
                            // Урон основной цели уже учтен в this.damage
                            // Радиус и урон AoE учтены в this.aoeRadius/Damage
                            // Стан (Контузия)
                            if (this.hasConcussionStun) {
                                projectileStunFactor = this.stunFactor;
                                projectileStunDuration = this.stunDuration;
                                console.log(`Bombard applies Stun: Factor=${projectileStunFactor}, Duration=${projectileStunDuration}`);
                            }
                        }

                        // --- Применяем бонусы/способности ПУШКИ ---
                        if (this.type === 'standard') {
                            // Шрапнель
                            if (this.hasShrapnel) {
                                finalAoeRadius = Math.max(finalAoeRadius, 15);
                                finalAoeDamage = Math.max(finalAoeDamage, Math.floor(finalDamage * 0.15));
                            }
                            // Двойной выстрел (сработает *после* этого выстрела)
                            if (this.hasDoubleTap && Math.random() < 0.15) { // 15% шанс
                                console.log(`Tower ${this.type}: Double Tap triggered!`);
                                this.fireCooldown = 0.05; // Очень короткий кулдаун для второго выстрела
                            }
                        }

                        // --- Применяем бонусы/способности ЛЬДА ---
                        if (this.type === 'slow') {
                            // Ледяной Осколок
                            if (this.hasIceSplash) {
                                finalAoeRadius = Math.max(finalAoeRadius, 25);
                                finalAoeDamage = Math.max(finalAoeDamage, 5); // Урон осколка
                            }
                            // Глубокая заморозка уже учтена в baseSlowFactor/Duration
                        }

                        // --- Создаем данные для снаряда ---
                        result = {
                            projectileData: {
                                startX: this.worldX, startY: this.worldY, target: this.target,
                                damage: Math.round(finalDamage),
                                speed: this.projectileSpeed,
                                colorRGBA: this.projectileColorRGBA, baseSize: this.projectileBaseSize,
                                aoeRadius: finalAoeRadius, aoeDamage: Math.round(finalAoeDamage),
                                slowFactor: finalSlowFactor, slowDuration: finalSlowDuration,
                                stunFactor: projectileStunFactor, stunDuration: projectileStunDuration,
                                isCrit: isCrit,
                                // --- VVV Передаем флаг ледяного эффекта VVV ---
                                isIceEffect: (this.type === 'slow')
                                // --- ^^^ ---
                            }
                        };

                        if (result?.projectileData) {
                            // Логируем ТОЛЬКО для башни slow, чтобы не засорять консоль
                            if (this.type === 'slow') {
                                console.log(`%cTower ${this.type} creating projectileData:`, 'color: magenta; font-weight: bold;', result.projectileData);
                            }
                        }

                    } // конец else (цель активна)
                } // конец if (есть цель и кд прошел)

            } catch (error) {
                console.error(`!!!!!!!! ERROR inside Tower ${this.type} update !!!!!!!!!!`);
                console.error(error);
                // Можно установить флаг this.isBroken = true;
            }

            return result; // Возвращаем данные для снаряда/ресурсов или null
        } // Конец update

        /**
         * Ищет цель в радиусе атаки согласно текущему режиму (this.targetingMode).
         * @param {Array<Mouse>} enemies - Список врагов, которых ЭТА башня МОЖЕТ атаковать (уже отфильтрован по типу).
         */
        findTarget(enemies) {
            if (this.type === 'melee' && this.hasMeleeCleave) {
                const rangeSq = this.range * this.range;
                for (const enemy of enemies) {
                    if (!enemy.isActive) continue;
                    const dx = enemy.worldX - this.worldX;
                    const dy = enemy.worldY - this.worldY;
                    if ((dx * dx + dy * dy) <= rangeSq) {
                        this.target = enemy; // Устанавливаем *любого* врага в радиусе как флаг, что есть кого бить
                        return; // Нашли первого - достаточно
                    }
                }
                this.target = null; // Никого не нашли
                return;
            }

            let bestTarget = null;
            const rangeSq = this.range * this.range; // Используем ТЕКУЩУЮ дальность

            let minDistanceSq = Infinity;
            let maxHealth = -1;
            // --- Для AIR_PRIORITY ---
            let bestAirTarget = null;      // Лучший воздушный
            let minAirDistanceSq = Infinity; // Ближайший воздушный (пока)
            let bestGroundTarget = null; // Лучший наземный (запасной)
            let minGroundDistanceSq = Infinity; // Ближайший наземный
            // -------------------------

            for (const enemy of enemies) { // Идем по УЖЕ отфильтрованным врагам
                if (!enemy.isActive) {
                    continue; // Пропускаем неактивных
                }

                const dx = enemy.worldX - this.worldX;
                const dy = enemy.worldY - this.worldY;
                const distanceSq = dx * dx + dy * dy;

                // 1. Проверка на РАДИУС
                if (distanceSq <= rangeSq) {
                    // 2. Проверка по РЕЖИМУ выбора цели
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
                        case TARGETING_MODES.AIR_PRIORITY:
                            // --- VVV Новая логика для AIR_PRIORITY VVV ---
                            if (enemy.isFlying) {
                                // Это воздушный враг
                                // Пока выбираем ближайшего воздушного
                                if (distanceSq < minAirDistanceSq) {
                                    minAirDistanceSq = distanceSq;
                                    bestAirTarget = enemy;
                                }
                            } else {
                                // Это наземный враг, рассматриваем как запасной вариант
                                // Пока выбираем ближайшего наземного
                                if (distanceSq < minGroundDistanceSq) {
                                    minGroundDistanceSq = distanceSq;
                                    bestGroundTarget = enemy;
                                }
                            }
                            // Выбор bestTarget произойдет после цикла
                            // --- ^^^ ---
                            break;
                        default: // Default nearest
                            if (distanceSq < minDistanceSq) {
                                minDistanceSq = distanceSq;
                                bestTarget = enemy;
                            }
                            break;
                    } // Конец switch
                } // Конец if (distanceSq <= rangeSq)
            } // Конец цикла for (const enemy of enemies)

            // --- VVV Финальное присваивание цели для AIR_PRIORITY VVV ---
            if (this.targetingMode === TARGETING_MODES.AIR_PRIORITY) {
                // Если нашли воздушную цель, выбираем её. Иначе выбираем лучшую наземную.
                bestTarget = bestAirTarget || bestGroundTarget;
                /*
                if (bestAirTarget) {
                    console.log(`AIR_PRIORITY: Found AIR target (Dist: ${Math.sqrt(minAirDistanceSq).toFixed(0)})`);
                } else if (bestGroundTarget) {
                    console.log(`AIR_PRIORITY: No AIR targets found. Found GROUND target (Dist: ${Math.sqrt(minGroundDistanceSq).toFixed(0)})`);
                } else {
                     console.log(`AIR_PRIORITY: No targets found.`);
                }
                */
            }
            // --- ^^^ ---

            this.target = bestTarget; // Присваиваем найденную цель (или null)
        } // Конец findTarget

        // Геттеры для координат
        get x() { return this.worldX; }
        get y() { return this.worldY; }

    } // Конец класса Tower

    window.Tower = Tower;
    console.log("Tower class loaded (WebGL version, Resource/Buff/Targeting support).");
})();