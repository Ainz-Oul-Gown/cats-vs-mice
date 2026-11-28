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
         */
        constructor(startWorldX, startWorldY, target, damage, speed,
                    colorRGBA = [1.0, 1.0, 0.0, 1.0], baseSize = 4,
                    aoeRadius = 0, aoeDamage = 0, slowFactor = 0, slowDuration = 0) { // <-- Новые параметры
            this.worldX = startWorldX;
            this.worldY = startWorldY;
            this.target = target;
            this.damage = damage;
            this.speed = speed;
            this.colorRGBA = colorRGBA;
            this.baseSize = baseSize;

            // --- Сохраняем доп. параметры ---
            this.aoeRadius = aoeRadius;
            this.aoeDamage = aoeDamage;
            this.slowFactor = slowFactor;
            this.slowDuration = slowDuration;
            // ------------------------------

            this.isActive = true; // Флаг активности (внутренний)

            this.velocityX = 0;
            this.velocityY = 0;
            // --- VVV ИЗМЕНЕННАЯ ЛОГИКА НАПРАВЛЕНИЯ/АКТИВАЦИИ VVV ---
            if (target?.isActive) { // Проверяем, что цель есть И она активна
                // Цель валидна, рассчитываем начальную скорость к ней
                this.updateVelocityTowardsTarget(); // Используем существующий метод
                // Дополнительная проверка на случай, если updateVelocity не сработал (дистанция 0)
                if (this.velocityX === 0 && this.velocityY === 0) {
                    console.warn("Projectile velocity is zero after initial calculation (target likely at same position). Deactivating.");
                    this.isActive = false;
                }
            } else {
                // Цели нет ИЛИ она неактивна ПРИ СОЗДАНИИ снаряда
                if (target) { // Цель была передана, но она неактивна
                    console.warn(`Projectile created targeting an inactive unit (Type: ${target.constructor.name}). Deactivating projectile.`);
                } else { // Цель вообще не была передана (null/undefined)
                    console.warn("Projectile created without a target. Deactivating projectile.");
                }
                this.isActive = false; // <-- ГЛАВНОЕ: Деактивируем снаряд сразу
                // Скорость оставляем 0, т.к. он неактивен
                this.velocityX = 0;
                this.velocityY = 0;
            }
            // --- ^^^ ---
        }


        /**
         * Обновляет вектор скорости по направлению к текущей цели.
         * Вызывается, если цель еще жива.
         */
        updateVelocityTowardsTarget() {
            if (!this.target || !this.target.isActive) {
                // Цель потеряна - снаряд летит прямолинейно дальше
                // VelocityX и VelocityY не меняются
                return;
            }

            const dx = this.target.worldX - this.worldX;
            const dy = this.target.worldY - this.worldY;
            const distance = Math.sqrt(dx * dx + dy * dy);

            if (distance > 0.1) { // Небольшой порог, чтобы избежать деления на ноль
                this.velocityX = (dx / distance) * this.speed;
                this.velocityY = (dy / distance) * this.speed;
            } else if (distance > 0) {
                // Очень близко - нацеливаемся точно, но скорость может быть большой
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
            if (!this.isActive) return true; // Уже неактивен (уничтожен)

            // --- VVV Обновляем направление, ЕСЛИ снаряд самонаводящийся (опционально) ---
            // Если хотим самонаводящиеся снаряды (не для всех типов башен):
            if (this.target?.isActive) { // И если цель еще жива
                this.updateVelocityTowardsTarget();
            }
            // --- ^^^ Если снаряды должны лететь прямолинейно, закомментировать блок выше ---

            // 1. Рассчитываем, какое расстояние снаряд ПРОЙДЕТ за этот кадр
            const moveDistance = this.speed * deltaTime;
            let hitDetected = false;
            let hitInfo = null;

            // 2. Проверка столкновения (только если есть ЦЕЛЬ)
            if (this.target?.isActive) {
                const dx = this.target.worldX - this.worldX;
                const dy = this.target.worldY - this.worldY;
                const distanceSq = dx * dx + dy * dy; // Квадрат расстояния до центра цели

                const collisionDistance = (this.baseSize / 2) + (targetBaseSize / 2);
                const collisionDistanceSq = collisionDistance * collisionDistance;

                // ПРОВЕРКА "ПЕРЕПРЫГИВАНИЯ" и близости
                if ((moveDistance * moveDistance >= distanceSq) || (distanceSq <= collisionDistanceSq)) {
                    hitDetected = true;
                    // Наносим урон и применяем эффекты к ОСНОВНОЙ цели
                    this.target.takeDamage(this.damage, this.slowFactor, this.slowDuration);

                    // Готовим информацию о попадании для Game.js
                    hitInfo = {
                        targetHit: true,
                        impactX: this.target.worldX, // Точка контакта - центр цели
                        impactY: this.target.worldY,
                        aoeRadius: this.aoeRadius,
                        aoeDamage: this.aoeDamage,
                        slowFactor: this.slowFactor, // Передаем, чтобы AoE тоже мог замедлять
                        slowDuration: this.slowDuration
                    };
                    // console.log("Projectile hit target:", hitInfo); // Debug
                }
            }

            // 3. Если столкновение обнаружено, деактивируем и возвращаем результат
            if (hitDetected) {
                this.isActive = false;
                return hitInfo; // Возвращаем объект с информацией о попадании
            }

            // 4. Если столкновения не было, двигаем снаряд
            this.worldX += this.velocityX * deltaTime;
            this.worldY += this.velocityY * deltaTime;

            // 5. Проверка выхода за границы КАРТЫ
            const radius = this.baseSize / 2;
            if (this.worldX < -radius || this.worldX > mapWidthPx + radius ||
                this.worldY < -radius || this.worldY > mapHeightPx + radius) {
                this.isActive = false;
                return true; // Уничтожен (вылетел за карту), без AoE
            }

            // 6. Запасная проверка столкновения ПОСЛЕ перемещения (на всякий случай)
            //    (Особенно важно, если цель тоже движется)
            if (this.target?.isActive) {
                const dx_after = this.target.worldX - this.worldX;
                const dy_after = this.target.worldY - this.worldY;
                const distanceSq_after = dx_after * dx_after + dy_after * dy_after;
                const collisionDistance_final = (this.baseSize / 2) + (targetBaseSize / 2);
                const collisionDistanceSq_final = collisionDistance_final * collisionDistance_final;

                if (distanceSq_after <= collisionDistanceSq_final) {
                    hitDetected = true;
                    // Наносим урон и эффекты (если еще не нанесли выше)
                    // Повторное нанесение урона не страшно, т.к. снаряд сразу деактивируется
                    this.target.takeDamage(this.damage, this.slowFactor, this.slowDuration);
                    hitInfo = {
                        targetHit: true,
                        impactX: this.worldX, // Точка контакта - текущая позиция снаряда
                        impactY: this.worldY,
                        aoeRadius: this.aoeRadius,
                        aoeDamage: this.aoeDamage,
                        slowFactor: this.slowFactor,
                        slowDuration: this.slowDuration
                    };
                    this.isActive = false;
                    return hitInfo; // Уничтожен с попаданием
                }
            }

            // 7. Если ни столкновения, ни выхода за границу не было
            return false; // Снаряд все еще активен
        } // Конец update

        get x() { return this.worldX; }
        get y() { return this.worldY; }

    } // Конец класса Projectile

    window.Projectile = Projectile;
    console.log("Projectile class loaded (WebGL version, AoE/Slow support).");
})();