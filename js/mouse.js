// js/mouse.js
(function() {
    console.log("Loading Mouse class (WebGL version)...");

    class Mouse {
        /**
         * Создает экземпляр врага (мышь).
         * @param {Array<object>} relativePath - Массив точек пути {x, y} (0-1).
         * @param {number} speed - Базовая скорость в МИРОВЫХ ЕДИНИЦАХ (пикселях карты) в секунду.
         * @param {number} health - Начальное здоровье.
         * @param {number} baseMapWidth - Базовая ширина карты, относительно которой задан путь (если нужно). Не используется для скорости.
         * @param {number} reward - Награда за убийство.
         * @param {number} mapWidthPx - Актуальная ширина карты в МИРОВЫХ единицах для позиционирования.
         * @param {number} mapHeightPx - Актуальная высота карты в МИРОВЫХ единицах для позиционирования.
         */
        constructor(relativePath, speed = 50, health = 100, baseMapWidth = 1000, reward = 5, mapWidthPx, mapHeightPx) {
            // Проверка наличия пути
            if (!relativePath || relativePath.length === 0) {
                console.error("Mouse Constructor: Relative path is empty or invalid!");
                this.isActive = false;
                return; // Не создаем мышь без пути
            }
            this.relativePath = relativePath;

            // Основные характеристики
            this.speed = speed; // Базовая скорость в мировых единицах/сек
            this.health = health;
            this.maxHealth = health;
            // this.baseMapWidth = baseMapWidth; // Можно сохранить, если понадобится для чего-то еще
            this.reward = reward;

            // Визуальные характеристики
            this.baseSize = 10; // Базовый размер для отрисовки (в мировых единицах)
            this.currentVisualSize = this.baseSize; // Для рендерера

            // Свойства для движения и состояния
            this.pathIndex = 0; // Индекс СЛЕДУЮЩЕЙ точки пути
            this.isActive = true; // Активна ли мышь в игре
            this.worldX = 0; // Текущая МИРОВАЯ X координата
            this.worldY = 0; // Текущая МИРОВАЯ Y координата
            this.justDied = false; // Флаг для Game.js, что мышь только что умерла (для награды)
            this.reachedEnd = false; // Флаг для Game.js, что мышь дошла до конца (для урона базе)

            // Свойства для эффектов (замедление)
            this.speedMultiplier = 1.0; // Текущий множитель скорости (1.0 = норма)
            this.slowTimer = 0; // Таймер оставшейся длительности замедления (сек)

            // Начальное позиционирование
            // Проверяем наличие размеров карты
            if (mapWidthPx > 0 && mapHeightPx > 0 && this.relativePath.length > 0) {
                // Телепортируемся в начальную точку пути
                this.teleportToPathIndex(0, mapWidthPx, mapHeightPx);
                // Сразу устанавливаем цель на следующую точку
                this.pathIndex = 1;
            } else {
                console.error("Mouse Constructor: Invalid map dimensions or empty path provided for initial positioning!");
                this.isActive = false; // Не можем разместить мышь без корректных данных
            }
        }

        /**
         * Перемещает мышь точно в указанную точку пути (используя МИРОВЫЕ координаты).
         * @param {number} index - Индекс точки в relativePath.
         * @param {number} mapWidthPx - Полная ширина карты в МИРОВЫХ единицах.
         * @param {number} mapHeightPx - Полная высота карты в МИРОВЫХ единицах.
         */
        teleportToPathIndex(index, mapWidthPx, mapHeightPx) {
            // Проверка валидности индекса и размеров карты
            if (index < 0 || index >= this.relativePath.length || !mapWidthPx || !mapHeightPx || mapWidthPx <= 0 || mapHeightPx <= 0) {
                console.warn(`Mouse.teleportToPathIndex: Invalid index (${index}) or map dimensions (${mapWidthPx}x${mapHeightPx}).`);
                return;
            }
            const pointRel = this.relativePath[index];
            // Конвертируем относительные координаты пути в мировые
            this.worldX = pointRel.x * mapWidthPx;
            this.worldY = pointRel.y * mapHeightPx;

            // Лог для отладки начальной позиции
            if (index === 0) {
                console.log(`Mouse teleported to start: Rel(${pointRel.x.toFixed(2)}, ${pointRel.y.toFixed(2)}) -> World(${this.worldX.toFixed(0)}, ${this.worldY.toFixed(0)}) using Map(${mapWidthPx}x${mapHeightPx})`);
            }
        }

        /**
         * Обновляет состояние мыши (движение, эффекты).
         * @param {number} deltaTime - Время, прошедшее с прошлого кадра (в секундах).
         * @param {number} mapWidthPx - Полная ширина карты в МИРОВЫХ единицах.
         * @param {number} mapHeightPx - Полная высота карты в МИРОВЫХ единицах.
         */
        update(deltaTime, mapWidthPx, mapHeightPx) {
            // Выходим, если мышь неактивна или нет размеров карты
            if (!this.isActive || !mapWidthPx || !mapHeightPx || mapWidthPx <= 0 || mapHeightPx <= 0) {
                return;
            }

            // Обновление таймера замедления
            if (this.slowTimer > 0) {
                this.slowTimer -= deltaTime;
                if (this.slowTimer <= 0) {
                    this.speedMultiplier = 1.0; // Эффект закончился, восстанавливаем скорость
                    this.slowTimer = 0;
                }
            }

            // Рассчитываем ТЕКУЩУЮ скорость с учетом замедления
            const currentSpeed = this.speed * this.speedMultiplier;

            // Проверяем, есть ли еще точки пути
            if (this.pathIndex >= this.relativePath.length) {
                // Мышь дошла до последней точки, но еще не деактивирована
                this.isActive = false;
                this.reachedEnd = true;
                // console.log("Mouse reached end of path."); // Debug
                return; // Выходим из update
            }

            // Получаем МИРОВЫЕ координаты следующей целевой точки
            const targetPointRel = this.relativePath[this.pathIndex];
            const targetWorldX = targetPointRel.x * mapWidthPx;
            const targetWorldY = targetPointRel.y * mapHeightPx;

            // Вектор и расстояние до цели
            const dx = targetWorldX - this.worldX;
            const dy = targetWorldY - this.worldY;
            const distanceToTargetSq = dx * dx + dy * dy; // Квадрат расстояния

            // Расстояние, которое мышь пройдет за этот кадр
            const moveDistance = currentSpeed * deltaTime;
            const moveDistanceSq = moveDistance * moveDistance; // Квадрат для сравнения

            // Проверяем, достигли ли мы цели (или перелетели ее)
            // Используем квадраты для эффективности, избегая sqrt
            if (moveDistanceSq >= distanceToTargetSq && distanceToTargetSq > 0) {
                // Перемещаемся точно в целевую точку
                this.worldX = targetWorldX;
                this.worldY = targetWorldY;
                // Переключаемся на следующую точку пути
                this.pathIndex++;
                // Проверяем, была ли это последняя точка
                if (this.pathIndex >= this.relativePath.length) {
                    this.isActive = false;
                    this.reachedEnd = true;
                    // console.log("Mouse reached end of path after final move."); // Debug
                }
            } else if (distanceToTargetSq > 0) { // Двигаемся только если есть куда
                // Цель еще не достигнута, двигаемся в ее направлении
                // Теперь вычисляем корень, т.к. он нужен для нормализации вектора
                const distanceToTarget = Math.sqrt(distanceToTargetSq);
                // Рассчитываем компоненты смещения
                const moveX = (dx / distanceToTarget) * moveDistance;
                const moveY = (dy / distanceToTarget) * moveDistance;
                // Обновляем позицию
                this.worldX += moveX;
                this.worldY += moveY;
            }
            // Если distanceToTargetSq === 0, мы уже в точке, ждем следующего кадра для переключения pathIndex (хотя это маловероятно)
        }

        /**
         * Уменьшает здоровье мыши и применяет эффекты (замедление).
         * @param {number} amount - Количество урона.
         * @param {number} [slowFactor=0] - Фактор замедления (0 до 1). 0 = нет замедления.
         * @param {number} [slowDuration=0] - Длительность замедления (сек).
         */
        takeDamage(amount, slowFactor = 0, slowDuration = 0) {
            // Не наносим урон неактивной мыши
            if (!this.isActive) return;

            this.health -= amount;

            // Проверка смерти
            if (this.health <= 0) {
                this.health = 0;
                this.isActive = false;
                this.justDied = true; // Устанавливаем флаг для награды
                this.speedMultiplier = 1.0; // Сбрасываем эффекты при смерти
                this.slowTimer = 0;
                // console.log("Mouse died."); // Debug
                return; // Выходим, дальнейшие эффекты не применяем
            }

            // Применение замедления, если оно передано
            if (slowFactor > 0 && slowDuration > 0) {
                // Рассчитываем новый множитель скорости
                const newMultiplier = 1.0 - slowFactor;
                // Применяем САМЫЙ сильный эффект замедления (наименьший множитель)
                this.speedMultiplier = Math.min(this.speedMultiplier, newMultiplier);
                // Обновляем таймер САМЫМ долгим эффектом (если новый эффект дольше текущего)
                this.slowTimer = Math.max(this.slowTimer, slowDuration);
            }
        }

        // Геттеры для удобства доступа к координатам (совместимость со старым кодом)
        get x() { return this.worldX; }
        get y() { return this.worldY; }

    } // Конец класса Mouse

    window.Mouse = Mouse;
    console.log("Mouse class loaded (WebGL version, with slow effect support).");
})(); // Конец IIFE