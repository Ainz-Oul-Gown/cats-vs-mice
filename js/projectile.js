// js/projectile.js
(function() {
    console.log("Loading Projectile class (WebGL version)...");

    class Projectile {
        /**
         * Создает экземпляр снаряда.
         * @param {number} startWorldX - Мировая X координата старта.
         * @param {number} startWorldY - Мировая Y координата старта.
         * @param {Mouse} target - Цель (мышь).
         * @param {number} damage - Урон основной цели.
         * @param {number} speed - Скорость в МИРОВЫХ единицах/сек.
         * @param {number[]} [colorRGBA=[1.0, 1.0, 0.0, 1.0]] - Цвет [R,G,B,A].
         * @param {number} [baseSize=4] - Базовый размер в МИРОВЫХ единицах.
         * @param {number} [aoeRadius=0] - Радиус AoE взрыва.
         * @param {number} [aoeDamage=0] - Урон в AoE радиусе.
         * @param {number} [slowFactor=0] - Фактор замедления (0 до 1).
         * @param {number} [slowDuration=0] - Длительность замедления (сек).
         * @param {number} [stunFactor=0] - Фактор стана (замедления).
         * @param {number} [stunDuration=0] - Длительность стана (сек).
         * @param {boolean} [isCrit=false] - Был ли выстрел критическим.
         * @param {boolean} [isIceEffect=false] - Является ли это ледяным эффектом.
         */
        constructor(startWorldX, startWorldY, target, damage, speed,
                    colorRGBA = [1.0, 1.0, 0.0, 1.0], baseSize = 4,
                    aoeRadius = 0, aoeDamage = 0,
                    slowFactor = 0, slowDuration = 0,
                    stunFactor = 0, stunDuration = 0,
                    isCrit = false, isIceEffect = false // <<< Параметры добавлены
        ) {
            this.worldX = startWorldX;
            this.worldY = startWorldY;
            this.target = target;
            this.damage = damage;
            this.speed = speed;
            this.colorRGBA = colorRGBA;
            this.baseSize = baseSize;

            // Сохраняем доп. параметры
            this.aoeRadius = aoeRadius;
            this.aoeDamage = aoeDamage;
            this.slowFactor = slowFactor;
            this.slowDuration = slowDuration;
            this.stunFactor = stunFactor;
            this.stunDuration = stunDuration;
            this.isCrit = isCrit;
            this.isIceEffect = isIceEffect; // <<< Сохраняем флаг

            this.isActive = true; // Флаг активности

            this.velocityX = 0;
            this.velocityY = 0;

            // Логика определения начальной скорости / деактивации
            if (target?.isActive) {
                this.updateVelocityTowardsTarget();
                if (this.velocityX === 0 && this.velocityY === 0) {
                    // console.warn("Projectile velocity is zero after initial calculation. Deactivating."); // Можно раскомментировать для отладки
                    this.isActive = false;
                }
            } else {
                // if (target) console.warn(`Projectile created targeting an inactive unit. Deactivating.`);
                // else console.warn("Projectile created without a target. Deactivating.");
                this.isActive = false;
                this.velocityX = 0;
                this.velocityY = 0;
            }
            // Лог для отладки передачи флага льда
            // if(this.isIceEffect) console.log("Projectile Constructor: isIceEffect =", this.isIceEffect);
        }


        /**
         * Обновляет вектор скорости по направлению к текущей цели.
         */
        updateVelocityTowardsTarget() {
            if (!this.target || !this.target.isActive) {
                // Цель потеряна - летим прямо
                return;
            }

            const dx = this.target.worldX - this.worldX;
            const dy = this.target.worldY - this.worldY;
            const distance = Math.sqrt(dx * dx + dy * dy);

            if (distance > 0.1) {
                this.velocityX = (dx / distance) * this.speed;
                this.velocityY = (dy / distance) * this.speed;
            } else if (distance > 0) {
                // Очень близко
                this.velocityX = (dx / distance) * this.speed;
                this.velocityY = (dy / distance) * this.speed;
            }
            // Если distance === 0, оставляем старую скорость
        }

        /**
         * Обновляет позицию снаряда и проверяет столкновение.
         * @param {number} deltaTime - Время кадра.
         * @param {number} mapWidthPx - Ширина карты в МИРОВЫХ единицах.
         * @param {number} mapHeightPx - Высота карты в МИРОВЫХ единицах.
         * @param {number} targetBaseSize - Базовый размер цели (для расчета столкновения).
         * @returns {boolean | object} - false (активен), true (уничтожен без AoE), object (уничтожен с AoE/Hit).
         */
        update(deltaTime, mapWidthPx, mapHeightPx, targetBaseSize) {
            if (!this.isActive) return true;

            // <<< ЛОГ 1: Начало обновления >>>
             console.log(`Proj Update: Pos=(${this.worldX.toFixed(0)},${this.worldY.toFixed(0)}), Target=${this.target?.type || 'None'}, Active=${this.target?.isActive}, Ice=${this.isIceEffect}`);

            if (this.target?.isActive) {
                this.updateVelocityTowardsTarget();
            }

            const moveDistance = this.speed * deltaTime;
            let hitDetected = false;
            let hitInfo = null;

            // 1. Проверка столкновения ПЕРЕД движением
            if (this.target?.isActive) {
                const dx = this.target.worldX - this.worldX;
                const dy = this.target.worldY - this.worldY;
                const distanceSq = dx * dx + dy * dy;
                const collisionDistance = (this.baseSize / 2) + (targetBaseSize / 2);
                const collisionDistanceSq = collisionDistance * collisionDistance;

                // <<< ЛОГ 2: Проверка столкновения ПЕРЕД >>>
                 console.log(`  -> Check BEFORE move: DistSq=${distanceSq.toFixed(1)}, CollisionDistSq=${collisionDistanceSq.toFixed(1)}, MoveDistSq=${(moveDistance*moveDistance).toFixed(1)}`);

                if ((moveDistance * moveDistance >= distanceSq && distanceSq > 0) || (distanceSq <= collisionDistanceSq)) {
                    // <<< ЛОГ 3: Столкновение ОБНАРУЖЕНО ПЕРЕД >>>
                    console.log(`%c  HIT DETECTED (Before Move)! Target: ${this.target.type}. IceEffect: ${this.isIceEffect}`, 'color: orange; font-weight: bold;');
                    hitDetected = true;
                    this.target.takeDamage(
                        this.damage,
                        this.slowFactor, this.slowDuration,
                        this.stunFactor, this.stunDuration,
                        this.isIceEffect // <<< Передаем флаг
                    );

                    hitInfo = { /* ... параметры ... */ isIceEffect: this.isIceEffect };
                    // <<< ЛОГ 4: Информация о попадании >>>
                     console.log("     Hit Info:", hitInfo);
                }
            }

            if (hitDetected) {
                this.isActive = false;
                // <<< ЛОГ 5: Снаряд деактивирован (попадание перед) >>>
                 console.log("     Projectile deactivated (hit before move).");
                return hitInfo;
            }

            // 3. Двигаем снаряд
            this.worldX += this.velocityX * deltaTime;
            this.worldY += this.velocityY * deltaTime;

            // 4. Проверка выхода за границы КАРТЫ
            const radius = this.baseSize / 2;
            if (this.worldX < -radius || this.worldX > mapWidthPx + radius ||
                this.worldY < -radius || this.worldY > mapHeightPx + radius) {
                this.isActive = false;
                return true; // Уничтожен (вылетел), без информации о попадании
            }

            // 5. Запасная проверка столкновения ПОСЛЕ перемещения
            if (this.target?.isActive) {
                const dx_after = this.target.worldX - this.worldX;
                const dy_after = this.target.worldY - this.worldY;
                const distanceSq_after = dx_after * dx_after + dy_after * dy_after;
                const collisionDistance_final = (this.baseSize / 2) + (targetBaseSize / 2);
                const collisionDistanceSq_final = collisionDistance_final * collisionDistance_final;

                // <<< ЛОГ 7: Проверка столкновения ПОСЛЕ >>>
                console.log(`  -> Check AFTER move: DistSq=${distanceSq_after.toFixed(1)}, CollisionDistSq=${collisionDistanceSq_final.toFixed(1)}`);

                if (distanceSq_after <= collisionDistanceSq_final) {
                    // <<< ЛОГ 8: Столкновение ОБНАРУЖЕНО ПОСЛЕ >>>
                    console.log(`%c  HIT DETECTED (After Move)! Target: ${this.target.type}. IceEffect: ${this.isIceEffect}`, 'color: orange; font-weight: bold;');
                    hitDetected = true;
                    this.target.takeDamage(
                        this.damage,
                        this.slowFactor, this.slowDuration,
                        this.stunFactor, this.stunDuration,
                        this.isIceEffect);// <<< Передаем флаг
                    hitInfo = {
                        targetHit: true,
                        impactX: this.worldX, // Точка контакта - текущая позиция снаряда
                        impactY: this.worldY,
                        aoeRadius: this.aoeRadius, aoeDamage: this.aoeDamage,
                        slowFactor: this.slowFactor, slowDuration: this.slowDuration,
                        stunFactor: this.stunFactor, stunDuration: this.stunDuration,
                        isIceEffect: this.isIceEffect // <<< Передаем флаг
                    };
                    // <<< ЛОГ 9: Информация о попадании (после) >>>
                    console.log("     Hit Info (After Move):", hitInfo);
                    this.isActive = false;
                    return hitInfo; // Уничтожен с попаданием
                }
            }

            // 6. Если ни столкновения, ни выхода за границу не было
            return false; // Снаряд все еще активен
        } // Конец update

        // Геттеры
        get x() { return this.worldX; }
        get y() { return this.worldY; }

    } // Конец класса Projectile

    window.Projectile = Projectile;
    console.log("Projectile class loaded (WebGL version, AoE/Slow/Stun/Ice support)."); // Обновлен лог
})();